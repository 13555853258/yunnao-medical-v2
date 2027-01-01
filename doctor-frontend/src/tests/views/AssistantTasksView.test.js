import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElDatePicker, ElMessage, ElOption, ElSelect } from 'element-plus'

const mockRouterPush = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mockRouterPush })
}))

vi.mock('@/api/agentTasks', () => ({
  listAgentCapabilities: vi.fn(),
  listAgentTasks: vi.fn(),
  createAgentTask: vi.fn(),
  getAgentTask: vi.fn(),
  controlAgentTask: vi.fn()
}))

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

vi.mock('@/api/assistantChat', () => ({
  sendAssistantChat: vi.fn()
}))

import * as api from '@/api/agentTasks'
import * as caseApi from '@/api/caseAssistant'
import * as chatApi from '@/api/assistantChat'
import { doctorTokenKey } from '@/api/caseAssistantGateway'
import AssistantTasksView from '@/views/case-assistant/AssistantTasksView.vue'
import AssistantTaskCreateDialog from '@/views/case-assistant/components/AssistantTaskCreateDialog.vue'
import AssistantCapabilityFlow from '@/views/case-assistant/components/AssistantCapabilityFlow.vue'
import AssistantDocumentActionDialog from '@/views/case-assistant/components/AssistantDocumentActionDialog.vue'
import AssistantChatPanel from '@/views/case-assistant/components/AssistantChatPanel.vue'

const capabilities = [
  {
    capability_id: 'doctor.inpatient_clinical.read',
    capability_version: 2,
    display_name: '医生住院临床资料只读',
    description: '读取授权住院周期临床摘要',
    risk_level: 'L0',
    enabled: true,
    unavailable_reason: ''
  },
  {
    capability_id: 'doctor.document.unconfirmed_draft.save',
    capability_version: 1,
    display_name: '保存未确认文书草稿',
    description: '保存带来源证据的未确认草稿',
    risk_level: 'L1',
    enabled: false,
    unavailable_reason: 'GOVERNANCE_PENDING'
  }
]

const treatmentReadCapability = {
  capability_id: 'doctor.treatment_context.read',
  capability_version: 1,
  display_name: '读取诊疗上下文',
  description: '读取住院诊疗上下文',
  risk_level: 'L0',
  enabled: true,
  unavailable_reason: ''
}
const treatmentGenerateCapability = {
  capability_id: 'doctor.treatment_record.generate',
  capability_version: 1,
  display_name: '生成诊疗记录草稿',
  description: '基于已授权资料生成诊疗记录草稿',
  risk_level: 'L1',
  enabled: true,
  unavailable_reason: ''
}
const archiveCapability = {
  capability_id: 'doctor.inpatient.archive',
  capability_version: 1,
  display_name: '住院病案归档',
  description: '办理住院病案归档',
  risk_level: 'L1',
  enabled: true,
  unavailable_reason: ''
}
const workflowCapabilities = [
  capabilities[0],
  treatmentReadCapability,
  treatmentGenerateCapability,
  archiveCapability
]
const aiReadyStatus = {
  document_generation: { enabled: true, ready: true, reason: 'READY' },
  quality_ai: { enabled: true, ready: true, reason: 'READY' }
}

const baseTask = {
  task_id: 'TASK_1',
  task_kind: 'DOCTOR_INPATIENT_SUMMARY',
  state: 'CREATED',
  goal: '汇总患者住院临床资料',
  actor_id: 'DOC_001',
  actor_role: 'DOCTOR',
  patient_id: 'P10001',
  encounter_no: 'ENC_1',
  plan_hash: 'plan-hash-1',
  result_json: '',
  result_status: '',
  error_code: '',
  stop_requested: false,
  version: 1,
  steps_json: '[]',
  created_at_ms: 1700000000000,
  updated_at_ms: 1700000000000
}

function findButton(root, text) {
  const button = root.findAll('button').find((item) => item.text().trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
}

function findActionCard(root, keyword) {
  const card = root.findAll('button.action-card').find((item) => item.text().includes(keyword))
  if (!card) throw new Error(`找不到行动卡片：${keyword}`)
  return card
}

function findDialog(root, keyword) {
  const dialogs = root.findAll('.el-dialog')
  const exact = dialogs.find((item) => {
    const title = item.find('.el-dialog__title')
    return title.exists() && title.text().trim() === keyword
  })
  const dialog = exact || dialogs.find((item) => item.text().includes(keyword))
  if (!dialog) throw new Error(`找不到弹窗：${keyword}`)
  return dialog
}

function findFormItem(root, label) {
  const item = root.findAll('.el-form-item').find((formItem) => {
    const labelEl = formItem.find('.el-form-item__label')
    return labelEl.exists() && labelEl.text().trim() === label
  })
  if (!item) throw new Error(`找不到表单项：${label}`)
  return item
}

function findFormInput(root, label) {
  return findFormItem(root, label).find('input, textarea')
}

function groupByKey(root, key) {
  const group = root.find(`[data-group="${key}"]`)
  if (!group.exists()) throw new Error(`找不到能力分组：${key}`)
  return group
}

const RouterLinkStub = {
  name: 'RouterLink',
  props: { to: { type: [String, Object], default: '' } },
  template: `<a :data-to="typeof to === 'string' ? to : JSON.stringify(to)"><slot /></a>`
}

function routeOf(link) {
  return JSON.parse(link.attributes('data-to'))
}

function primaryTextWithoutDetails(root) {
  const clone = root.element.cloneNode(true)
  clone.querySelectorAll('details').forEach((el) => el.remove())
  return clone.textContent || ''
}

describe('AI 病历助手页面', () => {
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
    vi.clearAllMocks()
    mockRouterPush.mockReset()
    chatApi.sendAssistantChat.mockReset()
    api.listAgentCapabilities.mockResolvedValue({ capabilities })
    api.listAgentTasks.mockResolvedValue({ tasks: [] })
    caseApi.getAssistantAiStatus.mockResolvedValue(aiReadyStatus)
    caseApi.listDocuments.mockResolvedValue({ documents: [] })
    caseApi.listQualityDefects.mockResolvedValue({ defects: [] })
  })

  it('按功能分组展示紧凑能力入口与 AI 模型状态，技术能力目录默认折叠且主区域不含技术字段', async () => {
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    expect(wrapper.find('h1').text()).toBe('AI 病历助手')
    expect(wrapper.text()).toContain('汇总病情、整理和检查病历文书都可以交给 AI 助手。AI 生成的是草稿或建议，需要你核对；提交和签署由你本人完成。')
    expect(wrapper.find('h3').text()).toBe('点击使用 AI 能力')
    expect(wrapper.text()).toContain('点一下卡片就能开始；AI 给出的内容需要你核对。')
    // 旧版能力区标题与说明文案不再出现（拼接校验，避免仓库中残留旧文案字面量）。
    expect(wrapper.text()).not.toContain('AI 能帮你' + '做什么')
    expect(wrapper.text()).not.toContain('AI 只会在' + '你授权的范围内工作')
    expect(wrapper.text()).not.toContain('汇总结果' + '需要你核对')
    expect(wrapper.text()).not.toContain('可用能力')
    expect(wrapper.text()).not.toContain('创建智能体任务')
    expect(wrapper.text()).not.toContain('业务内能力')
    expect(wrapper.text()).not.toContain('暂不开放独立创建')
    expect(wrapper.text()).toContain('暂无 AI 处理记录')

    const status = wrapper.find('.cap-ai-status')
    expect(status.exists()).toBe(true)
    expect(status.text()).toContain('AI 写稿模型：')
    expect(status.text()).toContain('AI 检查模型：')
    expect(status.text()).toContain('已就绪')

    const groups = wrapper.findAll('.cap-group')
    expect(groups).toHaveLength(3)
    expect(groups.map((group) => group.attributes('data-group'))).toEqual(['insight', 'documents', 'archive'])
    expect(groups.map((group) => group.find('.cap-group-title').text())).toEqual(['了解病情', '病历文书', '归档'])
    expect(groups.map((group) => group.find('.cap-group-hint').text())).toEqual([
      '先看清住院情况；只看资料或生成草稿，不会自动改动病历',
      '按需要写草稿、查问题或修改已签文书；签署和提交始终由你本人完成',
      '归档前检查是否齐全，满足条件才会办理'
    ])
    for (const group of groups) {
      expect(group.find('.action-grid').exists()).toBe(true)
    }
    expect(groupByKey(wrapper, 'insight').findAll('.action-grid button.action-card')).toHaveLength(2)
    expect(groupByKey(wrapper, 'documents').findAll('.action-grid button.action-card')).toHaveLength(3)
    expect(groupByKey(wrapper, 'archive').findAll('.action-grid button.action-card')).toHaveLength(1)
    for (const legacySelector of ['.cap-stage', '.cap-rail', '.cap-step', '.cap-connector', '.cap-human-node', '[data-stage]']) {
      expect(wrapper.find(legacySelector).exists()).toBe(false)
    }
    for (const stepWord of ['先了解', '第 1 步', '第 2 步', '第 3 步', '第 4 步', '由你完成']) {
      expect(wrapper.text()).not.toContain(stepWord)
    }

    // 当前能力目录只开放了汇总只读能力：6 张卡片中 4 张可用（整理诊疗记录 / 归档置灰）。
    const cards = wrapper.findAll('button.action-card')
    expect(cards).toHaveLength(6)
    const summaryCard = findActionCard(wrapper, '汇总住院资料')
    expect(summaryCard.text()).toContain('把住院期间的病历、医嘱、检查结果整理成一页，方便你快速了解病情')
    expect(summaryCard.text()).toContain('只查看，不会修改病历')
    expect(summaryCard.attributes('disabled')).toBeUndefined()
    for (const keyword of ['整理诊疗记录', '检查并办理归档']) {
      const card = findActionCard(wrapper, keyword)
      expect(card.attributes('disabled')).toBeDefined()
      expect(card.text()).toContain('暂不可用：管理员尚未开放')
    }
    for (const keyword of ['AI 写文书初稿', 'AI 检查文书', 'AI 修订已签署文书']) {
      expect(findActionCard(wrapper, keyword).attributes('disabled')).toBeUndefined()
    }
    const generateCard = findActionCard(wrapper, 'AI 写文书初稿')
    expect(generateCard.text()).toContain('选一种文书类型并填写要点，AI 会写一份带依据的初稿；默认新建一份，不改动已有文书')
    expect(generateCard.text()).toContain('新建草稿，需你核对')
    expect(wrapper.text()).not.toContain('只生成未确认初稿，不会自动写入正式病历')
    expect(wrapper.text()).not.toContain('AI 按模板和住院资料写一份初稿并保存为新版本')

    expect(wrapper.find('.action-guide-card').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('需要生成正式文书初稿')
    expect(wrapper.text()).not.toContain('前往该患者病历文书')
    expect(cards.some((card) => card.text().includes('需要生成正式文书初稿'))).toBe(false)

    // 主区域（不含折叠技术信息）不暴露 capability_id、风险等级、治理字段等平台术语与步骤叙事。
    const primary = primaryTextWithoutDetails(wrapper)
    for (const forbidden of [
      'doctor.inpatient_clinical.read',
      'doctor.document.unconfirmed_draft.save',
      'doctor.treatment_context.read',
      'doctor.treatment_record.generate',
      'doctor.inpatient.archive',
      'L0',
      'L1',
      '风险等级',
      '风险：',
      '能力编号',
      '治理',
      '版本 v',
      '先了解',
      '第 1 步',
      '第 2 步',
      '第 3 步',
      '第 4 步',
      '由你完成'
    ]) {
      expect(primary).not.toContain(forbidden)
    }

    const tech = wrapper.find('details.cap-tech-details')
    expect(tech.exists()).toBe(true)
    expect(tech.attributes('open')).toBeUndefined()
    expect(tech.find('summary').text()).toBe('技术信息（能力目录，仅供核对）')
    const techText = tech.text()
    expect(techText).toContain('doctor.inpatient_clinical.read')
    expect(techText).toContain('doctor.document.unconfirmed_draft.save')
    expect(techText).toContain('L0')
    expect(techText).toContain('L1')
    expect(techText).toContain('enabled=true')
    expect(techText).toContain('enabled=false')
    expect(techText).toContain('GOVERNANCE_PENDING')
    expect(techText).toContain('版本：v2')
    wrapper.unmount()
  })

  it('点击「汇总住院资料」打开创建弹窗并预选对应任务，默认要求与默认参数随 payload 提交', async () => {
    const created = { ...baseTask, task_id: 'TASK_NEW' }
    api.createAgentTask.mockResolvedValue({ task: created })
    api.getAgentTask.mockResolvedValue({ task: created })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    await findActionCard(wrapper, '汇总住院资料').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '用 AI 助手新建处理')
    expect(createDialog.text()).toContain('只查看住院资料并汇总，不会修改病历。')
    expect(createDialog.text()).not.toContain('已选能力')
    expect(createDialog.text()).not.toContain('风险：')
    expect(createDialog.text()).not.toContain('doctor.inpatient_clinical.read')
    expect(createDialog.text()).toContain('处理事项（必填）')
    expect(createDialog.text()).toContain('汇总住院资料（只读）')
    expect(createDialog.text()).toContain('患者编号（必填）')
    expect(createDialog.text()).toContain('住院号（必填）')

    const goalInput = findFormInput(createDialog, '补充要求（选填，最多 2000 字）')
    expect(goalInput.element.value).toBe('汇总本次住院的临床资料，供医生快速了解病情')

    const advanced = createDialog.find('details.ca-advanced-settings')
    expect(advanced.exists()).toBe(true)
    expect(advanced.attributes('open')).toBeUndefined()
    expect(advanced.find('summary').text()).toBe('高级设置（一般无需填写）')
    expect(advanced.text()).toContain('补充参数（选填）')
    expect(advanced.text()).toContain('有效期（选填，默认 15 分钟）')
    expect(advanced.text()).not.toContain('留空即可')

    await findFormInput(createDialog, '患者编号（必填）').setValue('P10001')
    await findFormInput(createDialog, '住院号（必填）').setValue('ENC_1')
    await findButton(createDialog, '开始处理').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    const payload = api.createAgentTask.mock.calls[0][0]
    expect(payload).toMatchObject({
      task_kind: 'DOCTOR_INPATIENT_SUMMARY',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '汇总本次住院的临床资料，供医生快速了解病情',
      input_json: '{"limit":20}'
    })
    expect(payload.requestId).toBeTruthy()
    expect(payload.expires_at_ms).toBeUndefined()

    const detailDialog = findDialog(wrapper, 'AI 处理详情')
    expect(primaryTextWithoutDetails(detailDialog)).toContain('汇总住院资料')
    wrapper.unmount()
  })

  it('从患者页进入时返回入口回到该患者页并保留来源页签，无来源时返回住院管理', async () => {
    const fromRecords = mount(AssistantTasksView, {
      props: {
        initialEncounterNo: 'ENC_1',
        initialPatientId: 'P10001',
        initialFrom: 'encounter',
        initialFromTab: 'records'
      },
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    const recordsBack = fromRecords.findAll('a').find((link) => link.text().trim() === '← 返回患者页')
    expect(recordsBack).toBeTruthy()
    expect(routeOf(recordsBack)).toEqual({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_1' },
      query: { tab: 'records' }
    })
    fromRecords.unmount()

    const fromDefault = mount(AssistantTasksView, {
      props: {
        initialEncounterNo: 'ENC_1',
        initialPatientId: 'P10001',
        initialFrom: 'encounter'
      },
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    const documentsBack = fromDefault.findAll('a').find((link) => link.text().trim() === '← 返回患者页')
    expect(documentsBack).toBeTruthy()
    expect(routeOf(documentsBack)).toEqual({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_1' },
      query: { tab: 'documents' }
    })
    fromDefault.unmount()

    const fromHome = mount(AssistantTasksView, {
      props: { initialEncounterNo: 'ENC_1', initialPatientId: 'P10001' },
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    const homeBack = fromHome.findAll('a').find((link) => link.text().trim() === '← 返回住院管理')
    expect(homeBack).toBeTruthy()
    expect(routeOf(homeBack)).toEqual({ name: 'InpatientHome' })
    fromHome.unmount()
  })

  it('清空补充要求后仍以默认要求提交汇总任务', async () => {
    const created = { ...baseTask, task_id: 'TASK_DEFAULT_GOAL' }
    api.createAgentTask.mockResolvedValue({ task: created })
    api.getAgentTask.mockResolvedValue({ task: created })
    const wrapper = mount(AssistantTasksView, {
      props: { initialEncounterNo: 'ENC_1', initialPatientId: 'P10001' },
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    await findActionCard(wrapper, '汇总住院资料').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '用 AI 助手新建处理')
    const goalInput = findFormInput(createDialog, '补充要求（选填，最多 2000 字）')
    expect(goalInput.element.value).toBe('汇总本次住院的临床资料，供医生快速了解病情')

    // 清空补充要求，提交时仍应带默认 goal。
    await goalInput.setValue('')
    await findButton(createDialog, '开始处理').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    expect(api.createAgentTask.mock.calls[0][0]).toMatchObject({
      task_kind: 'DOCTOR_INPATIENT_SUMMARY',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '汇总本次住院的临床资料，供医生快速了解病情',
      input_json: '{"limit":20}'
    })
    wrapper.unmount()
  })

  it('展示任务列表与 AI 处理详情，引用来源中文化且原始字段只保留在折叠技术信息', async () => {
    const completed = {
      ...baseTask,
      task_id: 'TASK_CITE',
      state: 'COMPLETED',
      version: 2,
      result_status: 'CANDIDATE',
      result_json: JSON.stringify({
        summary: '住院资料摘要',
        citations: [
          { type: 'encounter', id: 'EVID_1', field: 'chief_complaint', quote: '发热 2 天' },
          { type: 'document', id: 'DOC_9', field: 'present_illness' },
          { type: 'encounter', id: 'EVID_2', field: 'encounter' },
          { type: 'encounter', id: 'EVID_3', field: 'current_version' }
        ]
      }),
      steps_json: '[{"capability_id":"doctor.inpatient_clinical.read","status":"COMPLETED"}]'
    }
    api.listAgentTasks.mockResolvedValue({ tasks: [completed] })
    api.getAgentTask.mockResolvedValue({ task: completed })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    const tableHeader = wrapper.find('.el-table__header-wrapper').text()
    expect(tableHeader).toContain('处理事项')
    expect(tableHeader).toContain('你的要求')
    expect(tableHeader).not.toContain('要处理的事 / 你的要求')
    expect(tableHeader).toContain('处理状态')
    expect(tableHeader).toContain('患者 / 住院号')
    expect(tableHeader).toContain('操作')
    const tableText = wrapper.find('.el-table').text()
    expect(tableText).toContain('汇总住院资料')
    expect(tableText).toContain('汇总患者住院临床资料')
    expect(tableText).toContain('已完成')
    expect(tableText).toContain('初稿待你确认')
    expect(tableText).toContain('患者编号：P10001')
    expect(tableText).not.toContain('TASK_CITE')
    expect(tableText).not.toContain('版本 v')
    expect(tableText).not.toContain('DOCTOR_INPATIENT_SUMMARY')

    const tableLink = wrapper.find('.el-table').findAll('a').find((link) => link.text().trim() === 'ENC_1')
    expect(tableLink).toBeTruthy()
    expect(routeOf(tableLink)).toEqual({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_1' },
      query: { tab: 'records', from: 'agent-tasks' }
    })

    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    const detailDialog = findDialog(wrapper, 'AI 处理详情')
    const primary = primaryTextWithoutDetails(detailDialog)
    expect(primary).toContain('处理事项')
    expect(primary).toContain('你的要求')
    expect(primary).toContain('汇总患者住院临床资料')
    expect(primary).not.toContain('要处理的事')
    expect(primary).toContain('处理进度')
    expect(primary).toContain('结果')
    expect(primary).toContain('发起人')
    expect(primary).toContain('发起人编号')
    expect(primary).toContain('DOC_001')
    expect(primary).toContain('发起时间')
    expect(primary).toContain('更新时间')
    expect(primary).toContain('汇总住院资料')
    expect(primary).toContain('已完成')
    expect(primary).toContain('初稿待你确认')
    expect(primary).toContain('结果摘要')
    expect(primary).toContain('住院资料摘要')
    expect(primary).toContain('内容依据（4）')
    expect(primary).toContain('类型：住院资料')
    expect(primary).toContain('字段：主诉')
    expect(primary).toContain('类型：住院资料 · 字段：住院信息')
    expect(primary).toContain('字段：当前版本')
    expect(primary).toContain('发热 2 天')
    expect(primary).toContain('类型：病历文书')
    expect(primary).toContain('字段：现病史')
    expect(primary).not.toContain('其他内容')
    expect(primary).not.toContain('EVID_1')
    expect(primary).not.toContain('DOC_9')
    expect(primary).not.toContain('EVID_2')
    expect(primary).not.toContain('EVID_3')
    expect(primary).not.toContain('encounter')
    expect(primary).not.toContain('document')
    expect(primary).not.toContain('chief_complaint')
    expect(primary).not.toContain('present_illness')
    expect(primary).not.toContain('current_version')
    expect(primary).not.toContain('TASK_CITE')
    expect(primary).not.toContain('CANDIDATE')
    expect(primary).not.toContain('DOCTOR')
    expect(primary).not.toContain('plan-hash-1')

    const techDetails = detailDialog.find('details.ca-tech-details')
    expect(techDetails.exists()).toBe(true)
    expect(techDetails.attributes('open')).toBeUndefined()
    expect(techDetails.find('summary').text()).toBe('技术信息（仅供核对）')
    const techText = techDetails.text()
    for (const expected of [
      'TASK_CITE',
      'DOCTOR_INPATIENT_SUMMARY',
      'CANDIDATE',
      'plan-hash-1',
      'v2',
      '类型 encounter',
      '编号 EVID_1',
      '字段 chief_complaint',
      '类型 document',
      '编号 DOC_9',
      '字段 present_illness',
      '类型 encounter',
      '编号 EVID_2',
      '字段 encounter',
      '编号 EVID_3',
      '字段 current_version',
      '住院资料摘要'
    ]) {
      expect(techText).toContain(expected)
    }
    wrapper.unmount()
  })

  it('运行中的任务可停止处理并更新状态，不被旧列表响应回退', async () => {
    const running = { ...baseTask, task_id: 'TASK_CTRL_RACE', state: 'RUNNING', version: 3 }
    const waiting = { ...running, state: 'WAITING_HUMAN', version: 4 }
    const cancelled = { ...running, state: 'CANCELLED', version: 5, stop_requested: true }
    api.listAgentTasks
      .mockResolvedValueOnce({ tasks: [running] })
      .mockResolvedValue({ tasks: [running] })
    api.getAgentTask.mockResolvedValue({ task: waiting })
    api.controlAgentTask.mockResolvedValue({ task: cancelled })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    expect(wrapper.find('.el-table').text()).toContain('AI 正在处理')

    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    const detailDialog = findDialog(wrapper, 'AI 处理详情')
    expect(detailDialog.text()).toContain('等待医生确认')
    expect(findButton(detailDialog, '转为我手动处理')).toBeTruthy()

    await findButton(detailDialog, '停止处理').trigger('click')
    await flushPromises()
    const controlDialog = findDialog(wrapper, '停止处理')
    await controlDialog.find('textarea').setValue('医生决定改用人工流程')
    await findButton(controlDialog, '确认停止').trigger('click')
    await flushPromises()

    expect(api.controlAgentTask).toHaveBeenCalledWith('TASK_CTRL_RACE', {
      action: 'STOP',
      reason: '医生决定改用人工流程'
    })
    expect(detailDialog.text()).toContain('已取消')
    expect(detailDialog.findAll('button').some((button) => button.text().trim() === '停止处理')).toBe(false)
    const tableText = wrapper.find('.el-table').text()
    expect(tableText).toContain('已取消')
    expect(tableText).not.toContain('AI 正在处理')
    expect(api.listAgentTasks.mock.calls.length).toBeGreaterThanOrEqual(2)

    // 再次刷新拿到旧列表时，也不回退为旧状态。
    await findButton(wrapper, '刷新任务').trigger('click')
    await flushPromises()
    expect(wrapper.find('.el-table').text()).toContain('已取消')
    expect(wrapper.find('.el-table').text()).not.toContain('AI 正在处理')
    wrapper.unmount()
  })

  it('历史 DOCTOR_DOCUMENT_DRAFT 任务展示试写文字标签与不保存提示，可查看要求与结果', async () => {
    const historicalTask = {
      ...baseTask,
      task_id: 'TASK_HIST',
      task_kind: 'DOCTOR_DOCUMENT_DRAFT',
      state: 'COMPLETED',
      version: 2,
      result_status: 'CANDIDATE',
      goal: '根据已授权资料生成病历初稿，供医生审核',
      result_json: '{"summary":"历史参考文字"}'
    }
    api.listAgentTasks.mockResolvedValue({ tasks: [historicalTask] })
    api.getAgentTask.mockResolvedValue({ task: historicalTask })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    const tableText = wrapper.find('.el-table').text()
    expect(tableText).toContain('试写文字（不保存）')
    expect(wrapper.find('.task-kind').text()).toBe('试写文字（不保存）')
    expect(tableText).toContain('根据已授权资料生成病历初稿，供医生审核')

    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    const detailDialog = findDialog(wrapper, 'AI 处理详情')
    const primary = primaryTextWithoutDetails(detailDialog)
    expect(primary).toContain('处理事项')
    expect(primary).toContain('试写文字（不保存）')
    expect(primary).toContain('你的要求')
    expect(primary).toContain('根据已授权资料生成病历初稿，供医生审核')
    expect(primary).toContain('这是历史“试写文字”任务，仅生成参考文字，没有保存到任何正式文书；如需正式文书初稿请到「病历文书」使用「AI 生成文书初稿」。')
    expect(primary).toContain('历史参考文字')
    expect(detailDialog.find('details.ca-tech-details').text()).toContain('DOCTOR_DOCUMENT_DRAFT')
    wrapper.unmount()
  })

  it('详情更新后的新状态不会被较早发出的列表响应回退', async () => {
    const running = { ...baseTask, task_id: 'TASK_RACE', state: 'RUNNING', version: 3 }
    const completed = {
      ...running,
      state: 'COMPLETED',
      version: 5,
      result_status: 'CANDIDATE',
      result_json: '{"summary":"已完成摘要"}'
    }
    let resolveStaleList
    api.listAgentTasks
      .mockResolvedValueOnce({ tasks: [running] })
      .mockReturnValueOnce(new Promise((resolve) => { resolveStaleList = resolve }))
    api.getAgentTask.mockResolvedValue({ task: completed })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    expect(wrapper.find('.el-table').text()).toContain('AI 正在处理')

    // 发起列表刷新但让请求保持挂起，模拟较早发出的列表请求。
    await findButton(wrapper, '刷新任务').trigger('click')
    await flushPromises()
    expect(api.listAgentTasks).toHaveBeenCalledTimes(2)
    expect(typeof resolveStaleList).toBe('function')

    // 详情返回更高版本与已完成状态，本地任务状态更新并作废在途列表请求。
    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    expect(api.getAgentTask).toHaveBeenCalledWith('TASK_RACE')
    let tableText = wrapper.find('.el-table').text()
    expect(tableText).toContain('已完成')
    expect(tableText).toContain('初稿待你确认')
    expect(tableText).not.toContain('AI 正在处理')

    // 旧列表响应迟到返回旧版本/处理中，不得覆盖详情返回的已完成状态。
    resolveStaleList({ tasks: [running] })
    await flushPromises()
    tableText = wrapper.find('.el-table').text()
    expect(tableText).toContain('已完成')
    expect(tableText).toContain('初稿待你确认')
    expect(tableText).not.toContain('AI 正在处理')
    wrapper.unmount()
  })

  it('过期时间选择过去时间时在弹窗内报错且不调用创建接口、不清除登录令牌', async () => {
    sessionStorage.clear()
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    const wrapper = mount(AssistantTaskCreateDialog, {
      props: { modelValue: true, capabilities },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.find('details.ca-advanced-settings').attributes('open')).toBeUndefined()
    const datePicker = wrapper.findComponent(ElDatePicker)
    expect(datePicker.exists()).toBe(true)
    const disabledDate = datePicker.props('disabledDate')
    expect(typeof disabledDate).toBe('function')
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const today = new Date()
    today.setHours(0, 1, 0, 0)
    expect(disabledDate(yesterday)).toBe(true)
    expect(disabledDate(today)).toBe(false)

    await findFormInput(wrapper, '患者编号（必填）').setValue('P10001')
    await findFormInput(wrapper, '住院号（必填）').setValue('ENC_1')
    datePicker.vm.$emit('update:modelValue', new Date(Date.now() - 60_000))
    await flushPromises()
    await findButton(wrapper, '开始处理').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('有效期必须晚于当前时间')
    expect(wrapper.text()).not.toContain('登录已过期')
    expect(sessionStorage.getItem(doctorTokenKey)).toBe('doctor-token')
    wrapper.unmount()
    sessionStorage.clear()
  })

  it('功能暂不可用或 AI 模型未就绪时对应卡片置灰并显示中文原因，原始治理字段仅保留在技术信息', async () => {
    api.listAgentCapabilities.mockResolvedValue({
      capabilities: [
        { ...capabilities[0], enabled: false, unavailable_reason: 'GOVERNANCE_PENDING' },
        { ...treatmentReadCapability, enabled: false, unavailable_reason: 'GOVERNANCE_PENDING' },
        treatmentGenerateCapability,
        { ...archiveCapability, enabled: false, unavailable_reason: 'CAPABILITY_DISABLED' }
      ]
    })
    caseApi.getAssistantAiStatus.mockResolvedValue({
      document_generation: { ready: false, reason: 'MODEL_CONFIG_INCOMPLETE' },
      quality_ai: { ready: false, reason: 'MODEL_ENABLED_FALSE' }
    })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    const cards = wrapper.findAll('button.action-card')
    expect(cards).toHaveLength(6)
    for (const keyword of ['汇总住院资料', '整理诊疗记录', '检查并办理归档']) {
      const card = findActionCard(wrapper, keyword)
      expect(card.attributes('disabled')).toBeDefined()
      expect(card.text()).toContain('暂不可用：管理员尚未开放')
    }
    for (const keyword of ['AI 写文书初稿', 'AI 修订已签署文书']) {
      const card = findActionCard(wrapper, keyword)
      expect(card.attributes('disabled')).toBeDefined()
      expect(card.text()).toContain('暂不可用：配置不完整')
    }
    const qualityCard = findActionCard(wrapper, 'AI 检查文书')
    expect(qualityCard.attributes('disabled')).toBeUndefined()
    expect(qualityCard.text()).toContain('AI 检查模型未就绪，本次只能做基础规则检查')
    for (const card of cards) {
      expect(card.text()).not.toContain('GOVERNANCE_PENDING')
      expect(card.text()).not.toContain('CAPABILITY_DISABLED')
      expect(card.text()).not.toContain('MODEL_CONFIG_INCOMPLETE')
      expect(card.text()).not.toContain('doctor.')
    }
    const status = wrapper.find('.cap-ai-status').text()
    expect(status).toContain('配置不完整')
    expect(status).toContain('未配置或未启用')

    const primary = primaryTextWithoutDetails(wrapper)
    expect(primary).not.toContain('GOVERNANCE_PENDING')
    expect(primary).not.toContain('CAPABILITY_DISABLED')
    expect(primary).not.toContain('MODEL_CONFIG_INCOMPLETE')
    expect(primary).not.toContain('MODEL_ENABLED_FALSE')
    const techText = wrapper.find('details.cap-tech-details').text()
    expect(techText).toContain('GOVERNANCE_PENDING')
    expect(techText).toContain('doctor.inpatient_clinical.read')
    expect(techText).toContain('enabled=false')
    expect(techText).toContain('CAPABILITY_DISABLED')

    const warningSpy = vi.spyOn(ElMessage, 'warning').mockImplementation(() => {})
    try {
      await cards[0].trigger('click')
      await flushPromises()
      expect(wrapper.findAll('.el-dialog').some((dialog) => dialog.text().includes('用 AI 助手新建处理'))).toBe(false)
      // 直接触发流程事件时，禁用卡片也不打开弹窗并提示中文原因。
      wrapper.findComponent(AssistantCapabilityFlow).vm.$emit('use', 'summary')
      await flushPromises()
      expect(warningSpy).toHaveBeenCalledWith('暂不可用：管理员尚未开放')
      expect(wrapper.findAll('.el-dialog').some((dialog) => dialog.text().includes('用 AI 助手新建处理'))).toBe(false)
    } finally {
      warningSpy.mockRestore()
    }
    wrapper.unmount()
  })

  it('开放诊疗记录相关能力后整理诊疗记录与归档可点，并按事项预选创建弹窗', async () => {
    api.listAgentCapabilities.mockResolvedValue({ capabilities: workflowCapabilities })
    const created = {
      ...baseTask,
      task_id: 'TASK_WF_NEW',
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW'
    }
    api.createAgentTask.mockResolvedValue({ task: created })
    api.getAgentTask.mockResolvedValue({ task: created })

    const treatmentWrapper = mount(AssistantTasksView, {
      props: { initialEncounterNo: 'ENC_1', initialPatientId: 'P10001' },
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    for (const keyword of ['汇总住院资料', '整理诊疗记录', 'AI 写文书初稿', 'AI 检查文书', 'AI 修订已签署文书', '检查并办理归档']) {
      expect(findActionCard(treatmentWrapper, keyword).attributes('disabled')).toBeUndefined()
    }
    await findActionCard(treatmentWrapper, '整理诊疗记录').trigger('click')
    await flushPromises()
    const treatmentDialog = findDialog(treatmentWrapper, '用 AI 助手新建处理')
    expect(treatmentDialog.text()).toContain('诊疗记录整理')
    expect(treatmentDialog.text()).toContain('要做什么（必填）')
    expect(treatmentDialog.text()).not.toContain('汇总住院资料（只读）')
    expect(treatmentDialog.text()).not.toContain('doctor.')
    const treatmentSelect = findFormItem(treatmentDialog, '要做什么（必填）').findComponent(ElSelect)
    expect(treatmentSelect.props('modelValue')).toBe('INPATIENT_PROGRESS_V1')
    expect(findFormInput(treatmentDialog, '患者编号（必填）').element.value).toBe('P10001')
    expect(findFormInput(treatmentDialog, '住院号（必填）').element.value).toBe('ENC_1')
    treatmentWrapper.unmount()

    const archiveWrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    await findActionCard(archiveWrapper, '检查并办理归档').trigger('click')
    await flushPromises()
    const archiveDialog = findDialog(archiveWrapper, '用 AI 助手新建处理')
    expect(archiveDialog.text()).toContain('诊疗记录整理')
    expect(archiveDialog.text()).toContain('要做什么（必填）')
    expect(archiveDialog.text()).not.toContain('doctor.')
    const archiveSelect = findFormItem(archiveDialog, '要做什么（必填）').findComponent(ElSelect)
    expect(archiveSelect.props('modelValue')).toBe('ARCHIVE_SIGNED_RECORD_V1')
    const selectedOption = archiveWrapper.findAllComponents(ElOption)
      .find((option) => option.props('value') === 'ARCHIVE_SIGNED_RECORD_V1')
    expect(selectedOption.props('label')).toBe('检查并办理归档（不生成新文书）')
    await findFormInput(archiveDialog, '患者编号（必填）').setValue('P10001')
    await findFormInput(archiveDialog, '住院号（必填）').setValue('ENC_1')
    await findButton(archiveDialog, '开始处理').trigger('click')
    await flushPromises()
    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    const payload = api.createAgentTask.mock.calls[0][0]
    expect(payload).toMatchObject({
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '整理本次住院的诊疗记录'
    })
    expect(JSON.parse(payload.input_json)).toEqual({
      rule_id: 'ARCHIVE_SIGNED_RECORD_V1',
      mode: 'ARCHIVE_ONLY'
    })
    archiveWrapper.unmount()
  })

  it('AI 写稿模型未就绪时写稿与修订卡片禁用，AI 检查模型未就绪时检查卡片仍可点并给出提示', async () => {
    api.listAgentCapabilities.mockResolvedValue({ capabilities: workflowCapabilities })
    caseApi.getAssistantAiStatus.mockResolvedValue({
      document_generation: { ready: false, reason: 'MODEL_ENABLED_FALSE' },
      quality_ai: { ready: false, reason: 'MODEL_CONFIG_INCOMPLETE' }
    })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    const status = wrapper.find('.cap-ai-status').text()
    expect(status).toContain('AI 写稿模型：')
    expect(status).toContain('未配置或未启用')
    expect(status).toContain('AI 检查模型：')
    expect(status).toContain('配置不完整')
    for (const keyword of ['AI 写文书初稿', 'AI 修订已签署文书']) {
      const card = findActionCard(wrapper, keyword)
      expect(card.attributes('disabled')).toBeDefined()
      expect(card.text()).toContain('暂不可用：未配置或未启用')
    }
    const qualityCard = findActionCard(wrapper, 'AI 检查文书')
    expect(qualityCard.attributes('disabled')).toBeUndefined()
    expect(qualityCard.text()).toContain('AI 检查模型未就绪，本次只能做基础规则检查')
    await qualityCard.trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, 'AI 检查文书')
    expect(dialog.exists()).toBe(true)
    wrapper.unmount()
  })

  it('AI 状态接口失败或返回空时静默降级：不显示状态标签且所有能力入口保持可用', async () => {
    api.listAgentCapabilities.mockResolvedValue({ capabilities: workflowCapabilities })
    caseApi.getAssistantAiStatus.mockRejectedValueOnce(new Error('ai status unavailable'))
    const failed = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    expect(failed.find('.cap-ai-status').exists()).toBe(false)
    for (const keyword of ['汇总住院资料', 'AI 写文书初稿', '整理诊疗记录', 'AI 检查文书', 'AI 修订已签署文书', '检查并办理归档']) {
      expect(findActionCard(failed, keyword).attributes('disabled')).toBeUndefined()
    }
    const primary = primaryTextWithoutDetails(failed)
    expect(primary).not.toContain('ai status unavailable')
    expect(primary).not.toContain('READY')
    expect(primary).not.toContain('MODEL_')
    failed.unmount()

    caseApi.getAssistantAiStatus.mockResolvedValueOnce(null)
    const empty = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    expect(empty.find('.cap-ai-status').exists()).toBe(false)
    expect(findActionCard(empty, 'AI 写文书初稿').attributes('disabled')).toBeUndefined()
    expect(findActionCard(empty, 'AI 修订已签署文书').attributes('disabled')).toBeUndefined()
    expect(findActionCard(empty, 'AI 检查文书').attributes('disabled')).toBeUndefined()
    empty.unmount()
  })

  it('点击 AI 写文书初稿、AI 检查文书、AI 修订已签署文书分别打开对应弹窗，打开文书时跳转文书页', async () => {
    for (const [keyword, title, fieldLabel] of [
      ['AI 写文书初稿', 'AI 写文书初稿', '文书类型（必填）'],
      ['AI 检查文书', 'AI 检查文书', '选择文书（必填）'],
      ['AI 修订已签署文书', 'AI 修订已签署文书', '选择已签署文书（必填）']
    ]) {
      const wrapper = mount(AssistantTasksView, {
        global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
      })
      await flushPromises()
      await findActionCard(wrapper, keyword).trigger('click')
      await flushPromises()
      const dialog = findDialog(wrapper, title)
      expect(dialog.text()).toContain(fieldLabel)
      const actionDialog = wrapper.findComponent(AssistantDocumentActionDialog)
      expect(actionDialog.props('modelValue')).toBe(true)
      actionDialog.vm.$emit('openDocument', { encounterNo: 'ENC_1', documentId: 'DOC_9' })
      await flushPromises()
      expect(mockRouterPush).toHaveBeenCalledWith({
        name: 'CaseAssistantDocument',
        params: { encounterNo: 'ENC_1', documentId: 'DOC_9' }
      })
      mockRouterPush.mockReset()
      wrapper.unmount()
    }
  })

  it('诊疗记录整理任务详情展示中文处理结果：草稿、基础检查、归档受阻提示，并可打开草稿', async () => {
    const workflowTask = {
      ...baseTask,
      task_id: 'TASK_WF_DETAIL',
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      state: 'WAITING_HUMAN',
      version: 5,
      result_status: 'DRAFT_GENERATED_REQUIRES_HUMAN_REVIEW',
      error_code: 'ARCHIVE_GATE_BLOCKED',
      encounter_no: 'ENC_88',
      result_json: JSON.stringify({
        output: JSON.stringify({
          workflow_status: 'HUMAN_ACTION_REQUIRED',
          tool_results: {
            'doctor.treatment_record.generate': {
              document: {
                document_id: 'DOC_88',
                doc_type: 'DAILY_PROGRESS_NOTE',
                title: '今日病程',
                current_version: 2,
                status: 'DRAFT'
              },
              quality_run: { run_id: 'QC_88', deterministic_status: 'FAIL', blocker_count: 2, defect_count: 3 }
            },
            'doctor.inpatient.archive': { archive_blocked: true, reason: 'unsigned discharge summary' }
          }
        }),
        draft: true
      }),
      steps_json: '[]'
    }
    api.listAgentTasks.mockResolvedValue({ tasks: [workflowTask] })
    api.getAgentTask.mockResolvedValue({ task: workflowTask })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    expect(wrapper.find('.el-table').text()).toContain('诊疗记录整理')

    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    const detailDialog = findDialog(wrapper, 'AI 处理详情')
    const primary = primaryTextWithoutDetails(detailDialog)
    expect(primary).toContain('结果摘要')
    expect(primary).toContain('归档要求还没满足，已停下来等你处理')
    expect(primary).toContain('生成的草稿')
    expect(primary).toContain('日常病程记录 · 今日病程')
    expect(primary).toContain('草稿')
    expect(primary).toContain('第 2 版')
    expect(primary).toContain('基础检查未通过')
    expect(primary).toContain('待改问题 2 项')
    expect(primary).toContain('共发现 3 项问题')
    for (const forbidden of [
      'doctor.treatment_record.generate',
      'doctor.inpatient.archive',
      'workflow_status',
      'HUMAN_ACTION_REQUIRED',
      'unsigned discharge summary',
      'DOC_88',
      'ARCHIVE_GATE_BLOCKED',
      'tool_results'
    ]) {
      expect(primary).not.toContain(forbidden)
    }
    const techText = detailDialog.find('details.ca-tech-details').text()
    expect(techText).toContain('doctor.treatment_record.generate')
    expect(techText).toContain('DOC_88')
    expect(techText).toContain('ARCHIVE_GATE_BLOCKED')

    await findButton(detailDialog, '打开这份草稿').trigger('click')
    await flushPromises()
    expect(mockRouterPush).toHaveBeenCalledWith({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_88', documentId: 'DOC_88' }
    })
    wrapper.unmount()
  })

  it('诊疗记录整理已完成的任务详情展示基础检查通过与已完成归档', async () => {
    const completed = {
      ...baseTask,
      task_id: 'TASK_WF_DONE',
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      state: 'COMPLETED',
      result_status: 'TOOL_WORKFLOW_COMPLETED',
      encounter_no: 'ENC_99',
      result_json: JSON.stringify({
        output: JSON.stringify({
          workflow_status: 'COMPLETED',
          tool_results: {
            'doctor.treatment_record.generate': {
              document: {
                document_id: 'DOC_99',
                doc_type: 'DISCHARGE_SUMMARY',
                current_version: 1,
                status: 'GENERATED'
              },
              quality_run: { run_id: 'QC_99', blocker_count: 0 }
            },
            'doctor.inpatient.archive': {
              archive: { archive_id: 'ARC_99', snapshot_version: 1, status: 'ARCHIVED' }
            }
          }
        })
      }),
      steps_json: '[]'
    }
    api.listAgentTasks.mockResolvedValue({ tasks: [completed] })
    api.getAgentTask.mockResolvedValue({ task: completed })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    const detailDialog = findDialog(wrapper, 'AI 处理详情')
    const primary = primaryTextWithoutDetails(detailDialog)
    expect(primary).toContain('出院小结')
    expect(primary).toContain('AI 初稿（待你核对）')
    expect(primary).toContain('第 1 版')
    expect(primary).toContain('基础检查通过')
    expect(primary).toContain('待改问题 0 项')
    expect(primary).toContain('已完成归档')
    expect(primary).not.toContain('归档要求还没满足')
    expect(primary).not.toContain('doctor.')
    wrapper.unmount()
  })

  it('能力目录缺少记录时创建弹窗禁用提交并显示人话原因', async () => {
    const wrapper = mount(AssistantTaskCreateDialog, {
      props: { modelValue: true, capabilities: [] },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('暂不可用：管理员尚未开放')
    expect(wrapper.text()).not.toContain('doctor.inpatient_clinical.read')
    expect(wrapper.text()).not.toContain('能力不可用')
    const submit = findButton(wrapper, '开始处理')
    expect(submit.attributes('disabled')).toBeDefined()
    await submit.trigger('click')
    await flushPromises()
    expect(api.createAgentTask).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('任务详情将错误说明与等待确认提示转换为中文，原始错误码仅保留在技术信息', async () => {
    const waiting = {
      ...baseTask,
      task_id: 'TASK_L3',
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      state: 'WAITING_HUMAN',
      version: 4,
      result_status: 'CANDIDATE',
      error_code: 'L3_REVIEW_APPROVED_AWAITING_HUMAN_CONFIRMATION',
      actor_role: 'DOCTOR',
      result_json: '{"summary":"待确认内容"}'
    }
    api.listAgentTasks.mockResolvedValue({ tasks: [waiting] })
    api.getAgentTask.mockResolvedValue({ task: waiting })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    const detailDialog = findDialog(wrapper, 'AI 处理详情')
    const primary = primaryTextWithoutDetails(detailDialog)
    expect(primary).toContain('未完成原因')
    expect(primary).toContain('高风险操作已审核，等待你确认')
    expect(primary).toContain('诊疗记录整理')
    expect(primary).toContain('等待医生确认')
    expect(primary).toContain('初稿待你确认')
    expect(primary).toContain('待确认内容')
    expect(primary).not.toContain('L3_REVIEW_APPROVED_AWAITING_HUMAN_CONFIRMATION')
    expect(primary).not.toContain('WAITING_HUMAN')
    expect(primary).not.toContain('CANDIDATE')
    expect(primary).not.toContain('DOCTOR')
    const techText = detailDialog.find('details.ca-tech-details').text()
    expect(techText).toContain('L3_REVIEW_APPROVED_AWAITING_HUMAN_CONFIRMATION')
    expect(techText).toContain('WAITING_HUMAN')
    expect(techText).toContain('CANDIDATE')
    expect(techText).toContain('DOCTOR_TREATMENT_RECORD_WORKFLOW')
    wrapper.unmount()
  })

  it('带患者上下文进入时展示返回入口与提示，创建弹窗预填且可编辑后按新值提交', async () => {
    const created = { ...baseTask, task_id: 'TASK_PREFILL', patient_id: 'P20002', encounter_no: 'ENC_2' }
    api.createAgentTask.mockResolvedValue({ task: created })
    api.getAgentTask.mockResolvedValue({ task: created })
    const wrapper = mount(AssistantTasksView, {
      props: { initialEncounterNo: 'ENC_1', initialPatientId: 'P10001' },
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('当前患者')
    expect(wrapper.text()).toContain('患者编号 P10001')
    expect(wrapper.text()).toContain('住院号 ENC_1')
    expect(wrapper.text()).toContain('新建处理时会自动填好')
    const backLink = wrapper.findAll('a').find((link) => link.text().trim() === '← 返回住院管理')
    expect(backLink).toBeTruthy()
    expect(routeOf(backLink)).toEqual({ name: 'InpatientHome' })

    await findActionCard(wrapper, '汇总住院资料').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '用 AI 助手新建处理')
    const patientInput = findFormInput(createDialog, '患者编号（必填）')
    const encounterInput = findFormInput(createDialog, '住院号（必填）')
    expect(patientInput.element.value).toBe('P10001')
    expect(encounterInput.element.value).toBe('ENC_1')

    await patientInput.setValue('P20002')
    await encounterInput.setValue('ENC_2')
    await findFormInput(createDialog, '补充要求（选填，最多 2000 字）').setValue('汇总患者住院临床资料')
    await findButton(createDialog, '开始处理').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    expect(api.createAgentTask.mock.calls[0][0]).toMatchObject({
      task_kind: 'DOCTOR_INPATIENT_SUMMARY',
      patient_id: 'P20002',
      encounter_no: 'ENC_2',
      goal: '汇总患者住院临床资料'
    })
    wrapper.unmount()
  })

  it('创建弹窗直接以打开状态挂载时按 initial props 预填患者编号与住院号，并回退为固定汇总事项', async () => {
    const wrapper = mount(AssistantTaskCreateDialog, {
      props: {
        modelValue: true,
        capabilities,
        initialPatientId: 'P30003',
        initialEncounterNo: 'ENC_3',
        initialTaskKind: 'DOCTOR_DOCUMENT_DRAFT'
      },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(findFormInput(wrapper, '患者编号（必填）').element.value).toBe('P30003')
    expect(findFormInput(wrapper, '住院号（必填）').element.value).toBe('ENC_3')
    expect(wrapper.text()).toContain('处理事项（必填）')
    expect(wrapper.text()).toContain('汇总住院资料（只读）')
    expect(wrapper.text()).toContain('只查看住院资料并汇总，不会修改病历。')
    expect(wrapper.text()).not.toContain('生成病历初稿')
    expect(findFormInput(wrapper, '补充要求（选填，最多 2000 字）').element.value)
      .toBe('汇总本次住院的临床资料，供医生快速了解病情')
    wrapper.unmount()
  })

  it('创建弹窗不再提供 DOCTOR_DOCUMENT_DRAFT_SAVE，能力校验仍覆盖已保留任务类型', async () => {
    const wrapper = mount(AssistantTaskCreateDialog, {
      props: { modelValue: true, capabilities: [{ ...capabilities[1], enabled: true, unavailable_reason: '' }] },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).not.toContain('保存带明确来源的未确认草稿')
    expect(wrapper.text()).not.toContain('保存带来源的未确认草稿')
    expect(wrapper.text()).toContain('暂不可用：管理员尚未开放')
    expect(findButton(wrapper, '开始处理').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('对话提案允许后创建任务，留在主界面并在卡片展示处理中，不自动弹详情；点击查看处理详情才打开详情', async () => {
    const created = {
      ...baseTask,
      task_id: 'TASK_CHAT_INT',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '汇总本次住院的临床资料，供医生快速了解病情'
    }
    api.createAgentTask.mockResolvedValue({ task: created })
    api.getAgentTask.mockResolvedValue({ task: created })
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '好的，我可以调用「汇总住院资料」帮你整理这个患者的住院资料，请先确认下面的参数后再继续。',
      proposals: [
        {
          proposal_id: 'PROP_1',
          action_key: 'summary',
          task_kind: 'DOCTOR_INPATIENT_SUMMARY',
          display_name: '汇总住院资料',
          summary: '只查看本次住院资料并生成摘要，不会修改病历',
          goal: '汇总本次住院的临床资料，供医生快速了解病情',
          input_json: '{"limit":20}',
          params_json: JSON.stringify({
            encounter_no: 'ENC_1',
            patient_id: 'P10001',
            goal: '汇总本次住院的临床资料，供医生快速了解病情'
          })
        }
      ]
    })
    const wrapper = mount(AssistantTasksView, {
      props: { initialEncounterNo: 'ENC_1', initialPatientId: 'P10001' },
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    // 页面加载时不自动请求对话接口；对话卡片位于能力区之前，标题用 h2，不改变 h3 与 6 张行动卡片。
    expect(chatApi.sendAssistantChat).not.toHaveBeenCalled()
    expect(wrapper.findComponent(AssistantChatPanel).exists()).toBe(true)
    expect(wrapper.find('h2').text()).toBe('和 AI 助手说说你想做什么')
    expect(wrapper.find('h3').text()).toBe('点击使用 AI 能力')
    expect(wrapper.findAll('button.action-card')).toHaveLength(6)
    const panel = wrapper.find('.assistant-chat-card')
    const contextInputs = panel.findAll('input')
    expect(contextInputs[0].element.value).toBe('P10001')
    expect(contextInputs[1].element.value).toBe('ENC_1')

    await panel.find('textarea').setValue('帮我汇总这个患者的住院资料')
    await findButton(panel, '发送').trigger('click')
    await flushPromises()
    expect(chatApi.sendAssistantChat).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      patient_id: 'P10001',
      message: '帮我汇总这个患者的住院资料',
      history: []
    })
    const proposalCard = panel.find('.chat-proposal')
    expect(proposalCard.exists()).toBe(true)
    expect(proposalCard.text()).toContain('汇总住院资料')
    await findButton(proposalCard, '允许').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    expect(api.createAgentTask.mock.calls[0][0]).toMatchObject({
      task_kind: 'DOCTOR_INPATIENT_SUMMARY',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '汇总本次住院的临床资料，供医生快速了解病情',
      input_json: '{"limit":20}'
    })
    expect(api.createAgentTask.mock.calls[0][0].requestId).toBeTruthy()

    // 不自动打开“AI 处理详情”弹窗：医生留在主界面看到调用结果提示与“查看处理详情”按钮。
    expect(wrapper.find('.det-head').exists()).toBe(false)
    expect(api.getAgentTask).not.toHaveBeenCalled()
    const tableText = wrapper.find('.el-table').text()
    expect(tableText).toContain('汇总住院资料')
    expect(tableText).toContain('ENC_1')
    expect(proposalCard.text()).toContain('已允许')
    expect(proposalCard.text()).toContain('处理中，完成后会在这里直接显示结果…')
    expect(proposalCard.findAll('button').some((button) => button.text().trim() === '查看处理详情')).toBe(true)
    expect(primaryTextWithoutDetails(wrapper)).not.toContain('DOCTOR_INPATIENT_SUMMARY')

    // 只有医生主动点击“查看处理详情”（open-task）才调用 openDetail 打开详情弹窗。
    await findButton(proposalCard, '查看处理详情').trigger('click')
    await flushPromises()
    expect(api.getAgentTask).toHaveBeenCalledWith('TASK_CHAT_INT')
    const detailDialog = findDialog(wrapper, 'AI 处理详情')
    expect(detailDialog.text()).toContain('汇总住院资料')
    expect(detailDialog.text()).toContain('汇总本次住院的临床资料，供医生快速了解病情')
    wrapper.unmount()
  })

  it('对话助手与能力区采用左右两栏工作台布局，任务列表保持下方通栏且原有页面约束不变', async () => {
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    const workbench = wrapper.find('.assistant-workbench')
    expect(workbench.exists()).toBe(true)
    const chatColumn = workbench.find('.assistant-workbench-chat')
    const capabilityColumn = workbench.find('.assistant-workbench-capabilities')
    expect(chatColumn.exists()).toBe(true)
    expect(capabilityColumn.exists()).toBe(true)
    expect(chatColumn.findComponent(AssistantChatPanel).exists()).toBe(true)
    expect(chatColumn.find('.assistant-chat-card').exists()).toBe(true)
    expect(capabilityColumn.find('.cap-groups').exists()).toBe(true)
    expect(capabilityColumn.findAll('button.action-card')).toHaveLength(6)
    // 对话卡片与能力区在工作台内并排，任务列表在工作台之外的下方。
    expect(workbench.findAll('.ca-card')).toHaveLength(2)
    expect(workbench.find('.el-table').exists()).toBe(false)
    expect(wrapper.find('.el-table').exists()).toBe(true)
    expect(wrapper.findAll('.ca-card').length).toBeGreaterThanOrEqual(3)

    // 原有页面约束保持：标题层级、6 张行动卡片、技术信息默认折叠、主区域无技术词。
    expect(wrapper.find('h1').text()).toBe('AI 病历助手')
    expect(wrapper.find('h3').text()).toBe('点击使用 AI 能力')
    expect(wrapper.findAll('button.action-card')).toHaveLength(6)
    const tech = wrapper.find('details.cap-tech-details')
    expect(tech.exists()).toBe(true)
    expect(tech.attributes('open')).toBeUndefined()
    const primary = primaryTextWithoutDetails(wrapper)
    for (const forbidden of ['doctor.', 'L0', 'L1', '风险等级', '能力编号', '治理', '版本 v', '可用能力']) {
      expect(primary).not.toContain(forbidden)
    }
    wrapper.unmount()
  })

  it('对话中的文书检查提案允许后可直接打开文书，页面主区域不出现技术词', async () => {
    caseApi.createQualityRun.mockResolvedValueOnce({
      run: {
        run_id: 'RUN_CHAT_1',
        document_id: 'DOC_9',
        deterministic_status: 'PASS',
        ai_status: 'READY',
        blocker_count: 0,
        defect_count: 1
      }
    })
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '好的，我可以调用「AI 检查文书」帮你检查这份日常病程记录，请先确认下面的参数后再继续。',
      proposals: [
        {
          proposal_id: 'PROP_2',
          action_key: 'quality',
          task_kind: '',
          display_name: 'AI 检查文书',
          summary: '先查必填项和格式，再由 AI 查前后矛盾、时间逻辑等问题',
          goal: '',
          input_json: '',
          params_json: JSON.stringify({
            encounter_no: 'ENC_1',
            patient_id: 'P10001',
            document_id: 'DOC_9',
            doc_type: 'DAILY_PROGRESS_NOTE',
            title: '今日查房'
          })
        }
      ]
    })
    const wrapper = mount(AssistantTasksView, {
      props: { initialEncounterNo: 'ENC_1', initialPatientId: 'P10001' },
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    const panel = wrapper.find('.assistant-chat-card')
    await panel.find('textarea').setValue('帮我检查一下日常病程记录')
    await findButton(panel, '发送').trigger('click')
    await flushPromises()
    const proposalCard = panel.find('.chat-proposal')
    await findButton(proposalCard, '允许').trigger('click')
    await flushPromises()

    expect(caseApi.createQualityRun).toHaveBeenCalledWith({ encounter_no: 'ENC_1', document_id: 'DOC_9' })
    expect(proposalCard.text()).toContain('必须先改 0 项 · 问题 1 项')
    await findButton(proposalCard, '打开这份文书处理问题').trigger('click')
    await flushPromises()
    expect(mockRouterPush).toHaveBeenCalledWith({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_1', documentId: 'DOC_9' }
    })

    const primary = primaryTextWithoutDetails(wrapper)
    for (const forbidden of [
      'doctor.',
      'L0',
      'L1',
      '风险等级',
      '能力编号',
      '治理',
      '版本 v',
      '先了解',
      '第 1 步',
      '由你完成',
      '可用能力'
    ]) {
      expect(primary).not.toContain(forbidden)
    }
    expect(primary).not.toContain('DOC_9')
    expect(wrapper.findAll('button.action-card')).toHaveLength(6)
    wrapper.unmount()
  })
})
