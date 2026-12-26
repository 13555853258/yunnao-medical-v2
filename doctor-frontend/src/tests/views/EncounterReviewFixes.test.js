import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/caseAssistant'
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
  status: 'DISCHARGED',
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
  blocking: false,
  severity: 'MAJOR',
  source: 'AI',
  status: 'NEEDS_DOCTOR_DECISION',
  message: 'AI 缺陷描述'
}

const careSource = {
  source_id: 'SRC_1',
  name: '病区模拟护士站',
  source_type: 'SIM_NURSE',
  task_categories: ['生命体征测量'],
  enabled: true,
  demo: true,
  ward_id: 'WARD_001'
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
  api.listCareSources.mockResolvedValue({ sources: [] })
  api.listCareTasks.mockResolvedValue({ tasks: [] })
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
  })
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
  })

  it('缺陷整改提交挂起时证据与原因输入禁用，提交按钮保持加载状态', async () => {
    const pending = deferred()
    api.submitDefectRemediation.mockReturnValue(pending.promise)

    const wrapper = mountComponent(QualityDefectList, { props: { defects: [defectDet] } })
    await findButton(wrapper, '提交整改证据').trigger('click')
    await flushPromises()

    const dialog = findBodyDialogByButton('提交证据')
    const evidenceInput = findDomFormInput(dialog, '整改证据（必填，最多 2000 字）')
    const reasonInput = findDomFormInput(dialog, '原因（必填）')
    setDomInput(evidenceInput, '已补充整改证据')
    setDomInput(reasonInput, '已核对')
    await flushPromises()
    findDomButton(dialog, '提交证据').click()
    await flushPromises()

    expect(api.submitDefectRemediation).toHaveBeenCalledWith('DEF_DET', {
      evidence: '已补充整改证据',
      reason: '已核对'
    })
    expect(evidenceInput.disabled).toBe(true)
    expect(evidenceInput.hasAttribute('disabled')).toBe(true)
    expect(reasonInput.disabled).toBe(true)
    expect(reasonInput.hasAttribute('disabled')).toBe(true)
    expect(findDomButton(dialog, '提交证据').classList.contains('is-loading')).toBe(true)

    pending.resolve({})
    await flushPromises()
    expect(wrapper.emitted('updated')).toBeTruthy()
  })

  it('护理任务派发与归档提交挂起时弹窗输入禁用', async () => {
    api.listCareSources.mockResolvedValue({ sources: [careSource] })
    const taskPending = deferred()
    api.createCareTask.mockReturnValue(taskPending.promise)

    const nursing = mountComponent(EncounterNursing, { props: { encounter: inHospitalEncounter } })
    await flushPromises()
    await findButton(nursing, '新建护理任务').trigger('click')
    await flushPromises()

    const taskDialog = nursing.find('.el-dialog')
    const taskNameInput = findFormInput(taskDialog, '护理任务名称（必填）')
    const requirementsInput = findFormInput(taskDialog, '护理要求（可选，最多 2000 字）')
    await taskNameInput.setValue('测量血压')
    await taskDialog.findAll('button').find((button) => button.text().trim() === '派发任务').trigger('click')
    await flushPromises()

    expect(api.createCareTask).toHaveBeenCalledTimes(1)
    expect(taskNameInput.attributes('disabled')).toBeDefined()
    expect(requirementsInput.attributes('disabled')).toBeDefined()
    expect(taskDialog.findAll('button').find((button) => button.text().trim() === '派发任务').classes()).toContain('is-loading')
    taskPending.resolve({ task: careTask })
    await flushPromises()

    const archivePending = deferred()
    api.createArchive.mockReturnValue(archivePending.promise)
    const archive = mountComponent(EncounterArchive, { props: { encounter: activeEncounter } })
    await flushPromises()
    await findButton(archive, '执行受控归档').trigger('click')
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
  })
})

describe('M4 归档后写入口禁用与只读保护', () => {
  it('归档后缺陷列表只读，不展示整改/裁决按钮', () => {
    const wrapper = mountComponent(QualityDefectList, {
      props: { defects: [defectDet, defectAi], archived: true }
    })

    expect(wrapper.text()).toContain('确定性缺陷描述')
    expect(wrapper.text()).toContain('AI 缺陷描述')
    expect(wrapper.text()).toContain('病案已归档，缺陷只读')
    expect(findButton(wrapper, '提交整改证据')).toBeFalsy()
    expect(findButton(wrapper, '医生裁决')).toBeFalsy()
    expect(api.submitDefectRemediation).not.toHaveBeenCalled()
    expect(api.adjudicateDefect).not.toHaveBeenCalled()
  })

  it('归档状态在弹窗打开后到达时，整改与裁决提交方法内部阻止请求', async () => {
    const remediation = mountComponent(QualityDefectList, { props: { defects: [defectAi] } })
    await findButton(remediation, '提交整改证据').trigger('click')
    await flushPromises()
    const remediationDialog = findBodyDialogByButton('提交证据')
    setDomInput(findDomFormInput(remediationDialog, '整改证据（必填，最多 2000 字）'), '整改证据')
    setDomInput(findDomFormInput(remediationDialog, '原因（必填）'), '原因')
    await remediation.setProps({ archived: true })
    await flushPromises()
    findDomButton(remediationDialog, '提交证据').click()
    await flushPromises()
    expect(api.submitDefectRemediation).not.toHaveBeenCalled()

    const adjudication = mountComponent(QualityDefectList, { props: { defects: [defectAi] } })
    await findButton(adjudication, '医生裁决').trigger('click')
    await flushPromises()
    const adjudicationDialog = findBodyDialogByButton('提交裁决')
    setDomInput(findDomFormInput(adjudicationDialog, '裁决理由（必填，最多 1000 字）'), '裁决理由')
    await adjudication.setProps({ archived: true })
    await flushPromises()
    findDomButton(adjudicationDialog, '提交裁决').click()
    await flushPromises()
    expect(api.adjudicateDefect).not.toHaveBeenCalled()
  })

  it('归档后住院级质控只读，禁用发起质控并隐藏缺陷整改/裁决入口', async () => {
    api.listQualityDefects.mockResolvedValue({ defects: [defectDet, defectAi] })
    const wrapper = mountComponent(EncounterQuality, { props: { encounter: archivedEncounter } })
    await flushPromises()

    expect(findButton(wrapper, '发起住院级质控').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('历史缺陷只读')
    expect(wrapper.text()).toContain('AI 缺陷描述')
    expect(findButton(wrapper, '提交整改证据')).toBeFalsy()
    expect(findButton(wrapper, '医生裁决')).toBeFalsy()
  })

  it('归档后护理来源与任务只读：禁用新建、编辑/启停与确认完成，点击不调用写接口', async () => {
    api.listCareSources.mockResolvedValue({ sources: [careSource] })
    api.listCareTasks.mockResolvedValue({ tasks: [careTask] })
    const wrapper = mountComponent(EncounterNursing, { props: { encounter: archivedEncounter } })
    await flushPromises()

    expect(wrapper.text()).toContain('住院病案已归档，护理执行来源与护理任务只读')
    expect(wrapper.text()).toContain('病区模拟护士站')
    expect(wrapper.text()).toContain('测量体温')

    const newTaskButton = findButton(wrapper, '新建护理任务')
    const newSourceButton = findButton(wrapper, '新建护理执行来源')
    const editSourceButton = findButton(wrapper, '编辑 / 启停')
    const confirmButton = findButton(wrapper, '确认完成')
    for (const button of [newTaskButton, newSourceButton, editSourceButton, confirmButton]) {
      expect(button).toBeTruthy()
      expect(button.attributes('disabled')).toBeDefined()
    }

    await newTaskButton.trigger('click')
    await newSourceButton.trigger('click')
    await editSourceButton.trigger('click')
    await confirmButton.trigger('click')
    await flushPromises()
    expect(api.createCareTask).not.toHaveBeenCalled()
    expect(api.createCareSource).not.toHaveBeenCalled()
    expect(api.updateCareSource).not.toHaveBeenCalled()
    expect(api.confirmCareTask).not.toHaveBeenCalled()
  })

  it('护理弹窗打开后遇到归档，提交来源创建/编辑与确认任务的方法内部阻止请求', async () => {
    api.listCareSources.mockResolvedValue({ sources: [careSource] })
    api.listCareTasks.mockResolvedValue({ tasks: [careTask] })
    const creator = mountComponent(EncounterNursing, { props: { encounter: inHospitalEncounter } })
    await flushPromises()

    await findButton(creator, '新建护理执行来源').trigger('click')
    await flushPromises()
    const sourceDialog = creator.find('.el-dialog')
    await findFormInput(sourceDialog, '来源名称（必填）').setValue('新来源')
    await findFormInput(sourceDialog, '任务类别（必填，每行或逗号分隔）').setValue('生命体征测量')
    await creator.setProps({ encounter: archivedEncounter })
    await sourceDialog.findAll('button').find((button) => button.text().trim() === '创建来源').trigger('click')
    await flushPromises()
    expect(api.createCareSource).not.toHaveBeenCalled()

    const editor = mountComponent(EncounterNursing, { props: { encounter: inHospitalEncounter } })
    await flushPromises()
    await findButton(editor, '编辑 / 启停').trigger('click')
    await flushPromises()
    const editDialog = editor.findAll('.el-dialog').find((dialog) => dialog.text().includes('保存修改'))
    expect(editDialog).toBeTruthy()
    await findFormInput(editDialog, '修改原因（必填）').setValue('暂停来源')
    await editor.setProps({ encounter: archivedEncounter })
    await editDialog.findAll('button').find((button) => button.text().trim() === '保存修改').trigger('click')
    await flushPromises()
    expect(api.updateCareSource).not.toHaveBeenCalled()

    const confirmButton = findButton(editor, '确认完成')
    expect(confirmButton.attributes('disabled')).toBeDefined()
    await confirmButton.trigger('click')
    await flushPromises()
    expect(api.confirmCareTask).not.toHaveBeenCalled()
  })
})

describe('低风险稳定性修复', () => {
  it('归档加载失败时清除旧归档状态且隐藏执行归档入口，重新加载后可恢复', async () => {
    api.getArchive.mockResolvedValueOnce({ archive: archiveData })
    const wrapper = mountComponent(EncounterArchive, { props: { encounter: activeEncounter } })
    await flushPromises()
    expect(wrapper.text()).toContain('住院归档')

    api.getArchive.mockRejectedValueOnce(new Error('归档加载失败'))
    await findButton(wrapper, '刷新归档信息').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('归档加载失败')
    expect(wrapper.text()).not.toContain('住院归档')
    expect(wrapper.text()).not.toContain('该住院周期尚未归档')
    expect(findButton(wrapper, '执行受控归档')).toBeFalsy()

    api.getArchive.mockResolvedValueOnce({ archive: null })
    await findButton(wrapper, '重新加载').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('该住院周期尚未归档')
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
      await findButton(wrapper, '发起住院级质控').trigger('click')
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
  })
})
