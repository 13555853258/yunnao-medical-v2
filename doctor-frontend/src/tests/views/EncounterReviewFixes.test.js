import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage } from 'element-plus'

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/caseAssistant'
import * as inpatientApi from '@/api/inpatient'
import EncounterHomepage from '@/views/case-assistant/components/EncounterHomepage.vue'
import EncounterQuality from '@/views/case-assistant/components/EncounterQuality.vue'
import QualityDefectList from '@/views/case-assistant/components/QualityDefectList.vue'
import EncounterNursing from '@/views/case-assistant/components/EncounterNursing.vue'
import EncounterArchive from '@/views/case-assistant/components/EncounterArchive.vue'
import EncounterDeadlines from '@/views/case-assistant/components/EncounterDeadlines.vue'

const activeEncounter = {
  encounter_no: 'ENC_001',
  case_no: 'CASE_001',
  patient_id: 'P10001',
  department: '呼吸内科',
  ward_id: 'WARD_001',
  bed_id: 'BED_001',
  attending_doctor_id: 'DOC_001',
  nursing_level: '二级护理',
  condition_level: '稳定',
  chief_complaint: '发热 2 天',
  admission_diagnosis: '发热待查',
  status: 'IN_HOSPITAL',
  version: 1
}

const archivedEncounter = { ...activeEncounter, status: 'ARCHIVED' }
const inHospitalEncounter = { ...activeEncounter, status: 'IN_HOSPITAL' }

const homepageV1 = {
  encounter_no: 'ENC_001',
  version: 1,
  status: 'DRAFT',
  fields: {
    patient_id: 'P10001',
    display_name: '张明',
    gender: 'MALE',
    admission_diagnosis: '发热待查',
    department: '呼吸内科',
    ward_id: 'WARD_001',
    attending_doctor_id: 'DOC_001',
    admitted_at_ms: '1700000000000',
    discharged_at_ms: '0',
    outcome: '好转',
    surgery: '',
    procedures: '',
    prescriptions: '',
    expenses: ''
  },
  field_states: {
    discharged_at_ms: 'MISSING',
    outcome: 'MANUAL',
    surgery: 'NOT_CONNECTED',
    procedures: 'NOT_CONNECTED',
    prescriptions: 'NOT_CONNECTED',
    expenses: 'NOT_CONNECTED'
  },
  diagnoses: [],
  generated_at_ms: 1700000000000,
  updated_at_ms: 1700000000000
}

const defectBase = {
  defect_id: 'DEF_1',
  rule_code: 'R1',
  rule_version: 1,
  severity: 'BLOCKER',
  blocking: true,
  category: 'COMPLETENESS',
  location: 'missing',
  message: '缺少必填内容',
  suggestion: '补充主诉',
  status: 'OPEN',
  source: 'DETERMINISTIC',
  created_at_ms: 1700000000000
}

const defectDet = { ...defectBase, defect_id: 'DEF_DET', message: '确定性缺陷描述' }
const defectAi = {
  ...defectBase,
  defect_id: 'DEF_AI',
  rule_code: 'R_AI',
  blocking: true,
  severity: 'BLOCKER',
  source: 'AI',
  status: 'NEEDS_DOCTOR_DECISION',
  message: 'AI 阻断问题描述'
}

const careTask = {
  task_id: 'TASK_1',
  encounter_no: 'ENC_001',
  task_name: '测量体温',
  task_kind: '生命体征测量',
  priority: 'NORMAL',
  requirements: '每日两次',
  status: 'DISPATCHED',
  source_id: 'SRC_1',
  source_name: '病区模拟护士站',
  source_type: 'SIM_NURSE',
  demo: true,
  due_at_ms: 1700003600000,
  dispatched_at_ms: 1700000000000
}

const nursingTask = {
  task_id: 'NTASK_1',
  encounter_no: 'ENC_001',
  task_type: 'VITAL_SIGNS',
  title: '测量体温',
  priority: 'NORMAL',
  requirements: '每日两次',
  status: 'PENDING',
  assigned_staff_id: 'CARE_DEMO_NURSE',
  source_type: 'MANUAL',
  source_id: '',
  version: 1,
  planned_at_ms: 1700000000000,
  due_at_ms: 1700003600000
}

const archiveData = {
  archive_id: 'ARC_1',
  encounter_no: 'ENC_001',
  case_no: 'CASE_001',
  status: 'READY',
  snapshot_version: 1,
  snapshot_hash: 'abc123',
  created_at_ms: 1700000000000,
  created_by: 'DOC_001'
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const mountedWrappers = []

function mountComponent(component, { props = {}, stubs = {} } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(component, {
    props,
    global: {
      plugins: [pinia, ElementPlus],
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        ...stubs
      }
    }
  })
  mountedWrappers.push(wrapper)
  return wrapper
}

function findButton(root, text) {
  return root.findAll('button').find((button) => button.text().trim() === text)
}

function findFormInput(root, label) {
  const item = root.findAll('.el-form-item').find((formItem) => {
    const labelEl = formItem.find('.el-form-item__label')
    return labelEl.exists() && labelEl.text().trim() === label && formItem.find('input, textarea').exists()
  })
  if (!item) throw new Error(`找不到表单项：${label}`)
  return item.find('input, textarea')
}

// append-to-body 的 el-dialog 会传送到 document.body，使用原生 DOM 查询
function findBodyDialogByButton(buttonText) {
  const dialog = Array.from(document.body.querySelectorAll('.el-dialog')).find((el) =>
    Array.from(el.querySelectorAll('button')).some((button) => button.textContent.trim() === buttonText)
  )
  if (!dialog) throw new Error(`找不到包含按钮“${buttonText}”的弹窗`)
  return dialog
}

function findDomButton(rootEl, text) {
  const button = Array.from(rootEl.querySelectorAll('button')).find((item) => item.textContent.trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
}

function findDomFormInput(rootEl, label) {
  const formItem = Array.from(rootEl.querySelectorAll('.el-form-item')).find((item) => {
    const labelEl = item.querySelector('.el-form-item__label')
    return Boolean(labelEl && labelEl.textContent.trim() === label && item.querySelector('input, textarea'))
  })
  if (!formItem) throw new Error(`找不到表单项：${label}`)
  return formItem.querySelector('input, textarea')
}

function setDomInput(el, value) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(el, value)
  else el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
})

beforeEach(() => {
  Object.values(api).forEach((fn) => {
    if (typeof fn?.mockReset === 'function') fn.mockReset()
  })
  api.listStandardPackages.mockResolvedValue({ packages: [] })
  api.listQualityDefects.mockResolvedValue({ defects: [] })
  Object.values(inpatientApi).forEach((fn) => {
    if (typeof fn?.mockReset === 'function') fn.mockReset()
  })
  inpatientApi.listDoctorNursingTasks.mockResolvedValue({ tasks: [] })
  api.getArchive.mockResolvedValue({ archive: null })
  api.listDocumentDeadlines.mockResolvedValue({ deadlines: [] })
  api.searchArchives.mockResolvedValue({ results: [] })
})

afterEach(() => {
  vi.restoreAllMocks()
  mountedWrappers.splice(0).forEach((wrapper) => {
    try {
      wrapper.unmount()
    } catch {
      // 忽略已卸载组件的重复清理
    }
  })
  document.body.innerHTML = ''
})

describe('M5 病案首页加载失败分支', () => {
  it('非 40401 错误只展示错误与重新加载，不展示生成入口且不调用 refreshHomepage', async () => {
    api.getHomepage.mockRejectedValueOnce(Object.assign(new Error('服务暂不可用'), { code: 50001 }))
    const wrapper = mountComponent(EncounterHomepage, { props: { encounter: activeEncounter } })
    await flushPromises()

    expect(wrapper.text()).toContain('服务暂不可用')
    expect(findButton(wrapper, '重新加载')).toBeTruthy()
    expect(findButton(wrapper, '从已确认住院数据生成病案首页')).toBeFalsy()
    expect(wrapper.text()).not.toContain('尚未生成病案首页')
    expect(api.refreshHomepage).not.toHaveBeenCalled()
    expect(api.updateHomepage).not.toHaveBeenCalled()
  })

  it('网络错误（无错误码）同样不展示生成入口，重新加载成功后恢复展示', async () => {
    api.getHomepage
      .mockRejectedValueOnce(new Error('网络异常，请检查连接'))
      .mockResolvedValueOnce({ homepage: homepageV1 })
    const wrapper = mountComponent(EncounterHomepage, { props: { encounter: activeEncounter } })
    await flushPromises()

    expect(wrapper.text()).toContain('网络异常，请检查连接')
    expect(findButton(wrapper, '从已确认住院数据生成病案首页')).toBeFalsy()
    expect(api.refreshHomepage).not.toHaveBeenCalled()

    await findButton(wrapper, '重新加载').trigger('click')
    await flushPromises()
    expect(api.getHomepage).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('首页状态')
  })
})

describe('M7 病案首页 409 冲突刷新', () => {
  it('刷新后载入最新服务端值并重置基线，未重新修改时不会再次提交旧值，核对修改后按最新版本保存', async () => {
    const homepageV2 = {
      ...homepageV1,
      version: 2,
      fields: {
        ...homepageV1.fields,
        admission_diagnosis: '社区获得性肺炎',
        outcome: '治愈（他人最新）'
      }
    }
    api.getHomepage
      .mockResolvedValueOnce({ homepage: homepageV1 })
      .mockResolvedValueOnce({ homepage: homepageV2 })
      .mockResolvedValueOnce({ homepage: homepageV2 })
    api.updateHomepage
      .mockRejectedValueOnce(Object.assign(new Error('版本冲突'), { code: 40901 }))
      .mockResolvedValueOnce({
        homepage: {
          ...homepageV2,
          version: 3,
          fields: { ...homepageV2.fields, outcome: '核对后修订' }
        }
      })

    const wrapper = mountComponent(EncounterHomepage, { props: { encounter: activeEncounter } })
    await flushPromises()
    await findButton(wrapper, '编辑首页字段').trigger('click')
    await flushPromises()

    const outcomeInput = findFormInput(wrapper, '转归')
    await outcomeInput.setValue('己方旧值')
    await findButton(wrapper, '保存首页修订').trigger('click')
    await flushPromises()

    expect(api.updateHomepage).toHaveBeenCalledTimes(1)
    expect(api.updateHomepage.mock.calls[0][1].expected_version).toBe(1)
    expect(api.updateHomepage.mock.calls[0][1].fields.outcome).toBe('己方旧值')
    expect(api.getHomepage).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('病案首页版本已变化，当前修改尚未保存')
    expect(findButton(wrapper, '保存首页修订').attributes('disabled')).toBeDefined()

    await findButton(wrapper, '刷新首页').trigger('click')
    await flushPromises()

    expect(api.getHomepage).toHaveBeenCalledTimes(3)
    expect(findFormInput(wrapper, '转归').element.value).toBe('治愈（他人最新）')
    expect(findFormInput(wrapper, '入院诊断').element.value).toBe('社区获得性肺炎')
    expect(wrapper.text()).not.toContain('病案首页版本已变化，当前修改尚未保存')
    expect(findButton(wrapper, '保存首页修订').attributes('disabled')).toBeUndefined()

    // 刷新后表单已是服务端最新值，未重新修改直接保存不会发出任何更新请求
    await findButton(wrapper, '保存首页修订').trigger('click')
    await flushPromises()
    expect(api.updateHomepage).toHaveBeenCalledTimes(1)

    // 医生基于最新值重新核对修改后，按最新版本号保存
    await findFormInput(wrapper, '转归').setValue('核对后修订')
    await findButton(wrapper, '保存首页修订').trigger('click')
    await flushPromises()

    expect(api.updateHomepage).toHaveBeenCalledTimes(2)
    const [encounterNo, payload] = api.updateHomepage.mock.calls[1]
    expect(encounterNo).toBe('ENC_001')
    expect(payload.expected_version).toBe(2)
    expect(payload.fields.outcome).toBe('核对后修订')
    expect(payload.changed_fields).toEqual(['outcome'])
  }, 30000)
})

describe('M8 请求期间输入禁用', () => {
  it('首页编辑保存挂起时表单输入禁用、按钮保持加载状态', async () => {
    const pending = deferred()
    api.getHomepage.mockResolvedValue({ homepage: homepageV1 })
    api.updateHomepage.mockReturnValue(pending.promise)

    const wrapper = mountComponent(EncounterHomepage, { props: { encounter: activeEncounter } })
    await flushPromises()
    await findButton(wrapper, '编辑首页字段').trigger('click')
    await flushPromises()

    await findFormInput(wrapper, '转归').setValue('治愈')
    await findButton(wrapper, '保存首页修订').trigger('click')
    await flushPromises()

    expect(api.updateHomepage).toHaveBeenCalledTimes(1)
    const outcomeInput = findFormInput(wrapper, '转归')
    expect(outcomeInput.attributes('disabled')).toBeDefined()
    expect(outcomeInput.element.disabled).toBe(true)
    expect(findFormInput(wrapper, '修改原因（必填）').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '保存首页修订').classes()).toContain('is-loading')
    expect(findButton(wrapper, '取消').attributes('disabled')).toBeDefined()

    pending.resolve({
      homepage: { ...homepageV1, version: 2, fields: { ...homepageV1.fields, outcome: '治愈' } }
    })
    await flushPromises()
  }, 20000)

  it('忽略 AI 误报提交挂起时输入禁用、按钮加载，提交调用 DISMISS 并隔离并发点击', async () => {
    const pending = deferred()
    api.adjudicateDefect.mockReturnValue(pending.promise)

    const wrapper = mountComponent(QualityDefectList, { props: { defects: [defectAi] } })
    await findButton(wrapper, 'AI 误报，忽略此条').trigger('click')
    await flushPromises()

    const dialog = findBodyDialogByButton('确认忽略')
    expect(dialog.textContent).toContain('确认是 AI 误报后，该问题不再阻断提交，并保留审计记录')
    const reasonInput = findDomFormInput(dialog, '忽略理由（选填，最多 1000 字）')
    setDomInput(reasonInput, 'AI 把正常病情描述误判为问题')
    await flushPromises()
    findDomButton(dialog, '确认忽略').click()
    await flushPromises()
    // 挂起期间再次点击不重复发起请求
    findDomButton(dialog, '确认忽略').click()
    await flushPromises()

    expect(api.adjudicateDefect).toHaveBeenCalledTimes(1)
    expect(api.adjudicateDefect).toHaveBeenCalledWith('DEF_AI', {
      decision: 'DISMISS',
      reason: 'AI 把正常病情描述误判为问题'
    })
    expect(api.submitDefectRemediation).not.toHaveBeenCalled()
    expect(reasonInput.disabled).toBe(true)
    expect(reasonInput.hasAttribute('disabled')).toBe(true)
    expect(findDomButton(dialog, '确认忽略').classList.contains('is-loading')).toBe(true)

    pending.resolve({})
    await flushPromises()
    expect(wrapper.emitted('updated')).toBeTruthy()
  }, 20000)

  it('确认已修改并解决按顺序调用修改说明与 RESOLVE，第二步失败时不假成功且可重试', async () => {
    const calls = []
    api.submitDefectRemediation.mockImplementation(async (id, payload) => {
      calls.push(['remediation', id, payload])
      return {}
    })
    api.adjudicateDefect.mockImplementation(async (id, payload) => {
      calls.push(['adjudicate', id, payload])
      if (calls.filter((item) => item[0] === 'adjudicate').length === 1) {
        throw new Error('第二步确认失败')
      }
      return {}
    })

    const wrapper = mountComponent(QualityDefectList, { props: { defects: [defectAi] } })
    await findButton(wrapper, '已修改，确认解决').trigger('click')
    await flushPromises()

    const dialog = findBodyDialogByButton('确认解决')
    expect(dialog.textContent).toContain('可填写你在文书正文中完成的修改说明或依据（选填）；提交后会记录说明并关闭这条 AI 问题，不会自动修改文书正文')
    const evidenceInput = findDomFormInput(dialog, '修改说明 / 依据（选填，最多 2000 字）')
    const reasonInput = findDomFormInput(dialog, '处理理由（选填，最多 1000 字）')
    setDomInput(evidenceInput, '已在病程记录中补充鉴别诊断')
    setDomInput(reasonInput, '已核对修改内容')
    await flushPromises()
    findDomButton(dialog, '确认解决').click()
    await flushPromises()

    expect(calls).toEqual([
      ['remediation', 'DEF_AI', { evidence: '已在病程记录中补充鉴别诊断', reason: '已核对修改内容' }],
      ['adjudicate', 'DEF_AI', { decision: 'RESOLVE', reason: '已核对修改内容' }]
    ])
    expect(wrapper.emitted('updated')).toBeTruthy()
    // 第二步失败：显示错误，不弹成功，弹窗保留便于重试
    expect(ElMessage.error).toHaveBeenCalledWith('第二步确认失败')
    expect(ElMessage.success).not.toHaveBeenCalledWith('已确认解决')
    expect(document.body.textContent).toContain('第二步确认失败')

    // 重试成功：再次提交修改说明并确认解决
    findDomButton(dialog, '确认解决').click()
    await flushPromises()
    expect(calls.filter((item) => item[0] === 'remediation')).toHaveLength(2)
    expect(calls.filter((item) => item[0] === 'adjudicate')).toHaveLength(2)
    expect(ElMessage.success).toHaveBeenCalledWith('已确认解决')
  }, 20000)

  it('忽略 AI 误报不填写理由也可直接提交成功', async () => {
    api.adjudicateDefect.mockResolvedValue({})
    ElMessage.success.mockClear()

    const wrapper = mountComponent(QualityDefectList, { props: { defects: [defectAi] } })
    await findButton(wrapper, 'AI 误报，忽略此条').trigger('click')
    await flushPromises()

    const dialog = findBodyDialogByButton('确认忽略')
    const reasonInput = findDomFormInput(dialog, '忽略理由（选填，最多 1000 字）')
    expect(reasonInput.value).toBe('')
    findDomButton(dialog, '确认忽略').click()
    await flushPromises()

    expect(api.adjudicateDefect).toHaveBeenCalledTimes(1)
    expect(api.adjudicateDefect).toHaveBeenCalledWith('DEF_AI', {
      decision: 'DISMISS',
      reason: ''
    })
    expect(api.submitDefectRemediation).not.toHaveBeenCalled()
    expect(ElMessage.success).toHaveBeenCalledWith('已忽略该问题')
    expect(wrapper.emitted('updated')).toBeTruthy()
  }, 20000)

  it('确认已修改并解决不填写任何理由也可按顺序提交成功', async () => {
    api.submitDefectRemediation.mockResolvedValue({})
    api.adjudicateDefect.mockResolvedValue({})
    ElMessage.success.mockClear()

    const wrapper = mountComponent(QualityDefectList, { props: { defects: [defectAi] } })
    await findButton(wrapper, '已修改，确认解决').trigger('click')
    await flushPromises()

    const dialog = findBodyDialogByButton('确认解决')
    expect(findDomFormInput(dialog, '修改说明 / 依据（选填，最多 2000 字）').value).toBe('')
    expect(findDomFormInput(dialog, '处理理由（选填，最多 1000 字）').value).toBe('')
    findDomButton(dialog, '确认解决').click()
    await flushPromises()

    expect(api.submitDefectRemediation).toHaveBeenCalledTimes(1)
    expect(api.submitDefectRemediation).toHaveBeenCalledWith('DEF_AI', { evidence: '', reason: '' })
    expect(api.adjudicateDefect).toHaveBeenCalledTimes(1)
    expect(api.adjudicateDefect).toHaveBeenCalledWith('DEF_AI', { decision: 'RESOLVE', reason: '' })
    expect(api.submitDefectRemediation.mock.invocationCallOrder[0]).toBeLessThan(
      api.adjudicateDefect.mock.invocationCallOrder[0]
    )
    expect(ElMessage.success).toHaveBeenCalledWith('已确认解决')
    expect(wrapper.emitted('updated')).toBeTruthy()
  }, 20000)

  it('非阻断 AI 建议也可忽略误报，调用 DISMISS 裁决且不提交修改说明', async () => {
    api.adjudicateDefect.mockResolvedValue({})
    const nonBlockingDefect = {
      ...defectAi,
      defect_id: 'DEF_AI_WARN_DISMISS',
      blocking: false,
      severity: 'WARNING',
      message: 'AI 非阻断建议描述'
    }
    const wrapper = mountComponent(QualityDefectList, { props: { defects: [nonBlockingDefect] } })
    expect(wrapper.text()).toContain('AI 建议（不影响提交）')
    await findButton(wrapper, 'AI 误报，忽略此条').trigger('click')
    await flushPromises()
    const dialog = findBodyDialogByButton('确认忽略')
    setDomInput(findDomFormInput(dialog, '忽略理由（选填，最多 1000 字）'), '该建议不适用于当前病情')
    await flushPromises()
    findDomButton(dialog, '确认忽略').click()
    await flushPromises()

    expect(api.adjudicateDefect).toHaveBeenCalledTimes(1)
    expect(api.adjudicateDefect).toHaveBeenCalledWith('DEF_AI_WARN_DISMISS', {
      decision: 'DISMISS',
      reason: '该建议不适用于当前病情'
    })
    expect(api.submitDefectRemediation).not.toHaveBeenCalled()
    expect(wrapper.emitted('updated')).toBeTruthy()
  }, 20000)

  it('非阻断 AI 建议也可确认解决，按顺序提交修改说明并调用 RESOLVE 裁决', async () => {
    api.submitDefectRemediation.mockResolvedValue({})
    api.adjudicateDefect.mockResolvedValue({})
    const nonBlockingDefect = {
      ...defectAi,
      defect_id: 'DEF_AI_WARN_RESOLVE',
      blocking: false,
      severity: 'WARNING',
      message: 'AI 非阻断建议描述'
    }
    const wrapper = mountComponent(QualityDefectList, { props: { defects: [nonBlockingDefect] } })
    expect(wrapper.text()).toContain('AI 建议（不影响提交）')
    await findButton(wrapper, '已修改，确认解决').trigger('click')
    await flushPromises()
    const dialog = findBodyDialogByButton('确认解决')
    setDomInput(findDomFormInput(dialog, '修改说明 / 依据（选填，最多 2000 字）'), '已根据建议补充说明')
    setDomInput(findDomFormInput(dialog, '处理理由（选填，最多 1000 字）'), '已核对修改内容')
    await flushPromises()
    findDomButton(dialog, '确认解决').click()
    await flushPromises()

    expect(api.submitDefectRemediation).toHaveBeenCalledWith('DEF_AI_WARN_RESOLVE', {
      evidence: '已根据建议补充说明',
      reason: '已核对修改内容'
    })
    expect(api.adjudicateDefect).toHaveBeenCalledWith('DEF_AI_WARN_RESOLVE', {
      decision: 'RESOLVE',
      reason: '已核对修改内容'
    })
    expect(wrapper.emitted('updated')).toBeTruthy()
  }, 20000)

  it('真实护理任务派发挂起时弹窗输入禁用并按契约提交', async () => {
    const taskPending = deferred()
    inpatientApi.createDoctorNursingTask.mockReturnValue(taskPending.promise)

    const nursing = mountComponent(EncounterNursing, { props: { encounter: inHospitalEncounter } })
    await flushPromises()
    await findButton(nursing, '新建护理任务').trigger('click')
    await flushPromises()

    const taskDialog = nursing.find('.el-dialog')
    const stationInput = findFormInput(taskDialog, '护士站编号（必填）')
    const titleInput = findFormInput(taskDialog, '任务标题（必填）')
    const requirementsInput = findFormInput(taskDialog, '护理要求（可选）')
    await stationInput.setValue('NS_DEMO_01')
    await titleInput.setValue('测量血压')
    await requirementsInput.setValue('每日两次')
    await taskDialog.findAll('button').find((button) => button.text().trim() === '派发任务').trigger('click')
    await flushPromises()

    expect(inpatientApi.createDoctorNursingTask).toHaveBeenCalledTimes(1)
    expect(inpatientApi.createDoctorNursingTask.mock.calls[0][0]).toMatchObject({
      encounter_no: 'ENC_001',
      nurse_station_id: 'NS_DEMO_01',
      task_type: 'VITAL_SIGNS',
      title: '测量血压',
      requirements: '每日两次',
      priority: 'NORMAL'
    })
    expect(stationInput.attributes('disabled')).toBeDefined()
    expect(titleInput.attributes('disabled')).toBeDefined()
    expect(requirementsInput.attributes('disabled')).toBeDefined()
    expect(taskDialog.findAll('button').find((button) => button.text().trim() === '派发任务').classes()).toContain('is-loading')
    taskPending.resolve({ task: careTask })
    await flushPromises()
  }, 20000)

  it('归档提交挂起时弹窗输入禁用', async () => {
    const archivePending = deferred()
    api.createArchive.mockReturnValue(archivePending.promise)
    const archive = mountComponent(EncounterArchive, {
      props: { encounter: { ...activeEncounter, status: 'DISCHARGED' } }
    })
    await flushPromises()
    await findButton(archive, '归档病案').trigger('click')
    await flushPromises()

    const archiveDialog = archive.find('.el-dialog')
    const archiveReasonInput = findFormInput(archiveDialog, '归档原因（必填）')
    expect(archiveReasonInput.attributes('disabled')).toBeUndefined()
    const confirmButton = archiveDialog.findAll('button').find((button) => button.text().trim() === '确认归档')
    await confirmButton.trigger('click')
    await flushPromises()

    expect(api.createArchive).toHaveBeenCalledWith('ENC_001', { reason: '病案归档' })
    expect(archiveReasonInput.attributes('disabled')).toBeDefined()
    expect(archiveReasonInput.element.disabled).toBe(true)
    expect(confirmButton.classes()).toContain('is-loading')
    expect(archiveDialog.findAll('button').find((button) => button.text().trim() === '取消').attributes('disabled')).toBeDefined()
    archivePending.resolve({ archive: archiveData })
    await flushPromises()
  }, 20000)
})

describe('M4 归档后写入口禁用与只读保护', () => {
  it('归档后缺陷列表只读，不展示整改/裁决按钮', () => {
    const wrapper = mountComponent(QualityDefectList, {
      props: { defects: [defectDet, defectAi], archived: true }
    })

    expect(wrapper.text()).toContain('确定性缺陷描述')
    expect(wrapper.text()).toContain('AI 阻断问题描述')
    expect(wrapper.text()).toContain('病案已归档，问题只读')
    expect(findButton(wrapper, 'AI 误报，忽略此条')).toBeFalsy()
    expect(findButton(wrapper, '已修改，确认解决')).toBeFalsy()
    expect(findButton(wrapper, '提交修改说明')).toBeFalsy()
    expect(findButton(wrapper, '医生确认')).toBeFalsy()
    expect(api.submitDefectRemediation).not.toHaveBeenCalled()
    expect(api.adjudicateDefect).not.toHaveBeenCalled()
  })

  it('归档状态在弹窗打开后到达时，忽略误报与确认解决方法内部阻止请求', async () => {
    const ignoreWrapper = mountComponent(QualityDefectList, { props: { defects: [defectAi] } })
    await findButton(ignoreWrapper, 'AI 误报，忽略此条').trigger('click')
    await flushPromises()
    const ignoreDialog = findBodyDialogByButton('确认忽略')
    setDomInput(findDomFormInput(ignoreDialog, '忽略理由（选填，最多 1000 字）'), '误报理由')
    await ignoreWrapper.setProps({ archived: true })
    await flushPromises()
    findDomButton(ignoreDialog, '确认忽略').click()
    await flushPromises()
    expect(api.adjudicateDefect).not.toHaveBeenCalled()
    ignoreWrapper.unmount()

    const resolveWrapper = mountComponent(QualityDefectList, { props: { defects: [defectAi] } })
    await findButton(resolveWrapper, '已修改，确认解决').trigger('click')
    await flushPromises()
    const resolveDialog = findBodyDialogByButton('确认解决')
    setDomInput(findDomFormInput(resolveDialog, '修改说明 / 依据（选填，最多 2000 字）'), '修改说明')
    setDomInput(findDomFormInput(resolveDialog, '处理理由（选填，最多 1000 字）'), '处理理由')
    await resolveWrapper.setProps({ archived: true })
    await flushPromises()
    findDomButton(resolveDialog, '确认解决').click()
    await flushPromises()
    expect(api.submitDefectRemediation).not.toHaveBeenCalled()
    expect(api.adjudicateDefect).not.toHaveBeenCalled()
    resolveWrapper.unmount()
  })

  it('归档后住院级质控只读，禁用发起质控并隐藏缺陷整改/裁决入口', async () => {
    api.listQualityDefects.mockResolvedValue({ defects: [defectDet, defectAi] })
    const wrapper = mountComponent(EncounterQuality, { props: { encounter: archivedEncounter } })
    await flushPromises()

    expect(findButton(wrapper, '开始住院级检查').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('历史问题只读')
    expect(wrapper.text()).toContain('AI 阻断问题描述')
    expect(findButton(wrapper, 'AI 误报，忽略此条')).toBeFalsy()
    expect(findButton(wrapper, '已修改，确认解决')).toBeFalsy()
    expect(findButton(wrapper, '提交修改说明')).toBeFalsy()
    expect(findButton(wrapper, '医生确认')).toBeFalsy()
  })

  it.each(['DECEASED', 'TRANSFERRED', 'LEFT_AGAINST_ADVICE'])('终末状态 %s 下住院级质控只读：禁用发起质控、不调用写接口并隐藏缺陷操作', async (status) => {
    api.listQualityDefects.mockResolvedValue({ defects: [defectDet, defectAi] })
    const wrapper = mountComponent(EncounterQuality, { props: { encounter: { ...activeEncounter, status } } })
    await flushPromises()

    const startButton = findButton(wrapper, '开始住院级检查')
    expect(startButton.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('住院记录已关闭')
    expect(wrapper.text()).toContain('历史问题只读')
    await startButton.trigger('click')
    await flushPromises()
    expect(api.createQualityRun).not.toHaveBeenCalled()
    expect(findButton(wrapper, 'AI 误报，忽略此条')).toBeFalsy()
    expect(findButton(wrapper, '已修改，确认解决')).toBeFalsy()
    expect(findButton(wrapper, '提交修改说明')).toBeFalsy()
    expect(findButton(wrapper, '医生确认')).toBeFalsy()
  })

  it('已出院待归档 DISCHARGED 下住院级质控可发起并展示缺陷整改/裁决入口', async () => {
    const dischargedEncounter = { ...activeEncounter, status: 'DISCHARGED' }
    api.listQualityDefects.mockResolvedValue({ defects: [defectDet, defectAi] })
    api.createQualityRun.mockResolvedValue({
      run: {
        run_id: 'RUN_DISCHARGED',
        deterministic_status: 'FAIL',
        ai_status: 'READY',
        defect_count: 2,
        blocker_count: 1,
        created_at_ms: 1700000000000
      }
    })
    const wrapper = mountComponent(EncounterQuality, { props: { encounter: dischargedEncounter } })
    await flushPromises()

    expect(wrapper.text()).not.toContain('历史问题只读')
    expect(wrapper.text()).not.toContain('不能开始新的住院级检查')
    const startButton = findButton(wrapper, '开始住院级检查')
    expect(startButton.attributes('disabled')).toBeUndefined()
    expect(findButton(wrapper, 'AI 误报，忽略此条')).toBeTruthy()
    expect(findButton(wrapper, '已修改，确认解决')).toBeTruthy()
    expect(findButton(wrapper, '提交修改说明')).toBeFalsy()
    expect(findButton(wrapper, '医生确认')).toBeFalsy()

    await startButton.trigger('click')
    await flushPromises()
    expect(api.createQualityRun).toHaveBeenCalledWith({ encounter_no: 'ENC_001' })
    expect(wrapper.text()).toContain('RUN_DISCHARGED')
  })

  it('已出院待归档状态护理任务只读：禁用新建与改派并提示仅已入院/在院可派发', async () => {
    inpatientApi.listDoctorNursingTasks.mockResolvedValue({ tasks: [nursingTask] })
    const wrapper = mountComponent(EncounterNursing, {
      props: { encounter: { ...activeEncounter, status: 'DISCHARGED' } }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('当前住院记录已处于终末或归档状态，护理任务只读，不能新建或改派。')
    const newTaskButton = findButton(wrapper, '新建护理任务')
    expect(newTaskButton.attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '改派')).toBeFalsy()
    await newTaskButton.trigger('click')
    await flushPromises()
    expect(inpatientApi.createDoctorNursingTask).not.toHaveBeenCalled()
    expect(inpatientApi.assignDoctorNursingTask).not.toHaveBeenCalled()
  })

  it('归档或终末后真实护理任务只读：禁用新建与改派，点击不调用写接口', async () => {
    inpatientApi.listDoctorNursingTasks.mockResolvedValue({ tasks: [nursingTask] })
    const wrapper = mountComponent(EncounterNursing, { props: { encounter: archivedEncounter } })
    await flushPromises()

    expect(wrapper.text()).toContain('当前住院记录已处于终末或归档状态，护理任务只读')
    expect(wrapper.text()).toContain('测量体温')
    expect(inpatientApi.listDoctorNursingTasks).toHaveBeenCalledWith({
      encounter_no: 'ENC_001',
      status: undefined,
      limit: 20,
      offset: 0
    })

    const newTaskButton = findButton(wrapper, '新建护理任务')
    expect(newTaskButton.attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '改派')).toBeFalsy()
    expect(findButton(wrapper, '确认完成')).toBeFalsy()
    await newTaskButton.trigger('click')
    await flushPromises()
    expect(inpatientApi.createDoctorNursingTask).not.toHaveBeenCalled()
    expect(inpatientApi.assignDoctorNursingTask).not.toHaveBeenCalled()
  })

  it('护理弹窗打开后遇到归档，提交创建或改派的方法内部阻止请求', async () => {
    const creator = mountComponent(EncounterNursing, { props: { encounter: inHospitalEncounter } })
    await flushPromises()
    await findButton(creator, '新建护理任务').trigger('click')
    await flushPromises()
    const taskDialog = creator.find('.el-dialog')
    await findFormInput(taskDialog, '护士站编号（必填）').setValue('NS_1')
    await findFormInput(taskDialog, '任务标题（必填）').setValue('测量血压')
    await creator.setProps({ encounter: archivedEncounter })
    await flushPromises()
    await taskDialog.findAll('button').find((button) => button.text().trim() === '派发任务').trigger('click')
    await flushPromises()
    expect(inpatientApi.createDoctorNursingTask).not.toHaveBeenCalled()
    expect(taskDialog.text()).toContain('当前住院记录已关闭或不在院')

    inpatientApi.listDoctorNursingTasks.mockResolvedValue({ tasks: [nursingTask] })
    const editor = mountComponent(EncounterNursing, { props: { encounter: inHospitalEncounter } })
    await flushPromises()
    await findButton(editor, '改派').trigger('click')
    await flushPromises()
    const assignDialog = editor.findAll('.el-dialog').find((dialog) => dialog.text().includes('确认改派'))
    expect(assignDialog).toBeTruthy()
    await findFormInput(assignDialog, '新负责人工号（必填）').setValue('CARE_2')
    await findFormInput(assignDialog, '改派原因（必填）').setValue('调整负责人')
    await editor.setProps({ encounter: archivedEncounter })
    await flushPromises()
    await assignDialog.findAll('button').find((button) => button.text().trim() === '确认改派').trigger('click')
    await flushPromises()
    expect(inpatientApi.assignDoctorNursingTask).not.toHaveBeenCalled()
    expect(assignDialog.text()).toContain('当前住院记录已关闭或不在院')
  })
})

describe('低风险稳定性修复', () => {
  it('归档加载失败时清除旧归档状态且隐藏执行归档入口，重新加载后可恢复', async () => {
    const dischargedEncounter = { ...activeEncounter, status: 'DISCHARGED' }
    api.getArchive.mockResolvedValueOnce({ archive: archiveData })
    const wrapper = mountComponent(EncounterArchive, { props: { encounter: dischargedEncounter } })
    await flushPromises()
    expect(wrapper.text()).toContain('住院归档')

    api.getArchive.mockRejectedValueOnce(new Error('归档加载失败'))
    await findButton(wrapper, '刷新归档信息').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('归档加载失败')
    expect(wrapper.text()).not.toContain('住院归档')
    expect(wrapper.text()).not.toContain('该住院记录尚未归档')
    expect(findButton(wrapper, '归档病案')).toBeFalsy()

    api.getArchive.mockResolvedValueOnce({ archive: null })
    await findButton(wrapper, '重新加载').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('该住院记录尚未归档')
    expect(findButton(wrapper, '归档病案')).toBeTruthy()
  })

  it('未出院住院记录不显示归档按钮并给出说明，已出院后方可归档', async () => {
    api.getArchive.mockResolvedValue({ archive: null })
    const wrapper = mountComponent(EncounterArchive, { props: { encounter: activeEncounter } })
    await flushPromises()
    expect(wrapper.text()).toContain('该住院记录尚未归档')
    expect(wrapper.text()).toContain('请先办理出院并完成必需文书，出院后方可归档。')
    expect(findButton(wrapper, '归档病案')).toBeFalsy()

    await wrapper.setProps({ encounter: { ...activeEncounter, status: 'DISCHARGED' } })
    await flushPromises()
    const archiveButton = findButton(wrapper, '归档病案')
    expect(archiveButton).toBeTruthy()
    expect(archiveButton.attributes('disabled')).toBeUndefined()
  })

  it('归档卡片与技术信息分离：主区域不直接展示原始哈希与清单字段', async () => {
    api.getArchive.mockResolvedValue({
      archive: {
        ...archiveData,
        snapshot_hash: 'snap-hash-raw-value',
        manifest_json: '{"documents":2}'
      }
    })
    const wrapper = mountComponent(EncounterArchive, {
      props: { encounter: { ...activeEncounter, status: 'ARCHIVED' } }
    })
    await flushPromises()
    const tech = wrapper.find('details.ca-tech-details')
    expect(tech.exists()).toBe(true)
    expect(tech.text()).toContain('技术信息（仅供核对）')
    expect(tech.text()).toContain('snap-hash-raw-value')
    expect(tech.text()).toContain('ARC_1')
    expect(wrapper.text()).not.toContain('SHA-256')
    expect(wrapper.text()).not.toContain('受控归档')
  })

  it('住院级质控卸载后在途轮询响应不会再次调用 loadDefects', async () => {
    const originalSetTimeout = globalThis.setTimeout
    let pollCallback = null
    api.createQualityRun.mockResolvedValue({
      run: {
        run_id: 'RUN_1',
        deterministic_status: 'FAIL',
        ai_status: 'PENDING',
        defect_count: 0,
        blocker_count: 0,
        created_at_ms: 1700000000000
      }
    })
    const pollPending = deferred()
    api.getQualityRun.mockReturnValue(pollPending.promise)
    const wrapper = mountComponent(EncounterQuality, { props: { encounter: activeEncounter } })
    await flushPromises()
    expect(api.listQualityDefects).toHaveBeenCalledTimes(1)

    const timerSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation((fn, delay, ...args) => {
      if (delay === 2000) {
        pollCallback = fn
        return 12345
      }
      return originalSetTimeout(fn, delay, ...args)
    })
    try {
      await findButton(wrapper, '开始住院级检查').trigger('click')
      await flushPromises()
    } finally {
      timerSpy.mockRestore()
    }
    expect(typeof pollCallback).toBe('function')
    expect(api.getQualityRun).not.toHaveBeenCalled()
    // 发起成功后正常刷新一次缺陷列表：挂载 1 次 + 发起后 1 次
    expect(api.listQualityDefects).toHaveBeenCalledTimes(2)

    pollCallback()
    expect(api.getQualityRun).toHaveBeenCalledWith('RUN_1')
    wrapper.unmount()
    pollPending.resolve({
      run: {
        run_id: 'RUN_1',
        deterministic_status: 'FAIL',
        ai_status: 'COMPLETED',
        defect_count: 0,
        blocker_count: 0,
        created_at_ms: 1700000000000
      }
    })
    await flushPromises()
    expect(api.listQualityDefects).toHaveBeenCalledTimes(2)
  })

  it('文书写时限并发加载只采用最后一次请求的结果', async () => {
    const first = deferred()
    const second = deferred()
    api.listDocumentDeadlines.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = mountComponent(EncounterDeadlines, { props: { encounter: activeEncounter } })
    await flushPromises()
    expect(api.listDocumentDeadlines).toHaveBeenCalledTimes(1)

    const statusSelect = wrapper.findComponent({ name: 'ElSelect' })
    statusSelect.vm.$emit('update:modelValue', 'OVERDUE')
    statusSelect.vm.$emit('change', 'OVERDUE')
    await flushPromises()
    expect(api.listDocumentDeadlines).toHaveBeenCalledTimes(2)

    second.resolve({
      deadlines: [
        {
          doc_type: 'DAILY_PROGRESS_NOTE',
          template_id: 'TPL_NEW',
          template_version: 1,
          due_at_ms: 1700000000000,
          remaining_seconds: 120,
          status: 'PENDING'
        }
      ]
    })
    await flushPromises()
    first.resolve({
      deadlines: [
        {
          doc_type: 'ADMISSION_RECORD',
          template_id: 'TPL_OLD',
          template_version: 1,
          due_at_ms: 1700000000000,
          remaining_seconds: 60,
          status: 'OVERDUE'
        }
      ]
    })
    await flushPromises()

    expect(wrapper.text()).toContain('TPL_NEW')
    expect(wrapper.text()).not.toContain('TPL_OLD')
  }, 20000)
})
