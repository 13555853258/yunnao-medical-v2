import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElDatePicker } from 'element-plus'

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

import * as api from '@/api/agentTasks'
import { doctorTokenKey } from '@/api/caseAssistantGateway'
import AssistantTasksView from '@/views/case-assistant/AssistantTasksView.vue'
import AssistantTaskCreateDialog from '@/views/case-assistant/components/AssistantTaskCreateDialog.vue'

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

function findFormInput(root, label) {
  const item = root.findAll('.el-form-item').find((formItem) => {
    const labelEl = formItem.find('.el-form-item__label')
    return labelEl.exists() && labelEl.text().trim() === label
  })
  if (!item) throw new Error(`找不到表单项：${label}`)
  return item.find('input, textarea')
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
    api.listAgentCapabilities.mockResolvedValue({ capabilities })
    api.listAgentTasks.mockResolvedValue({ tasks: [] })
  })

  it('仅展示汇总住院资料行动卡片，不再展示正式初稿引导卡片，技术能力目录默认折叠且主区域不含技术字段', async () => {
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    expect(wrapper.find('h1').text()).toBe('AI 病历助手')
    expect(wrapper.text()).toContain('AI 可以帮你汇总住院资料，并在这里查看处理进度。')
    expect(wrapper.text()).toContain('汇总结果仅供你核对参考，不会写入或修改正式病历')
    expect(wrapper.text()).toContain('AI 能帮你做什么')
    expect(wrapper.text()).not.toContain('可用能力')
    expect(wrapper.text()).not.toContain('创建智能体任务')
    expect(wrapper.text()).not.toContain('业务内能力')
    expect(wrapper.text()).not.toContain('暂不开放独立创建')
    expect(wrapper.text()).toContain('暂无 AI 处理记录')

    const cards = wrapper.findAll('button.action-card')
    expect(cards).toHaveLength(1)
    expect(cards[0].text()).toContain('汇总住院资料')
    expect(cards[0].text()).toContain('把住院期间的病历、医嘱、检查结果汇总成一页，方便快速了解病情')
    expect(cards[0].text()).toContain('只查看，不会修改病历')
    expect(cards[0].attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).not.toContain('只生成未确认初稿，不会自动写入正式病历')

    expect(wrapper.find('.action-guide-card').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('需要生成正式文书初稿')
    expect(wrapper.text()).not.toContain('前往该患者病历文书')
    expect(cards.some((card) => card.text().includes('需要生成正式文书初稿'))).toBe(false)

    // 主区域（不含折叠技术信息）不暴露 capability_id、风险等级、治理字段等平台术语。
    const primary = primaryTextWithoutDetails(wrapper)
    expect(primary).not.toContain('doctor.inpatient_clinical.read')
    expect(primary).not.toContain('doctor.document.unconfirmed_draft.save')
    expect(primary).not.toContain('L0')
    expect(primary).not.toContain('L1')
    expect(primary).not.toContain('风险等级')
    expect(primary).not.toContain('风险：')
    expect(primary).not.toContain('能力编号')
    expect(primary).not.toContain('治理')
    expect(primary).not.toContain('版本 v')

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

  it('功能暂不可用时行动卡片置灰并显示中文原因，原始治理字段仅保留在技术信息', async () => {
    api.listAgentCapabilities.mockResolvedValue({
      capabilities: [{ ...capabilities[0], enabled: false, unavailable_reason: 'GOVERNANCE_PENDING' }]
    })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()

    const cards = wrapper.findAll('button.action-card')
    expect(cards).toHaveLength(1)
    for (const card of cards) {
      expect(card.attributes('disabled')).toBeDefined()
      expect(card.text()).toContain('暂不可用')
      expect(card.text()).toContain('管理员尚未开放')
      expect(card.text()).not.toContain('GOVERNANCE_PENDING')
      expect(card.text()).not.toContain('doctor.inpatient_clinical.read')
    }
    const primary = primaryTextWithoutDetails(wrapper)
    expect(primary).not.toContain('GOVERNANCE_PENDING')
    const techText = wrapper.find('details.cap-tech-details').text()
    expect(techText).toContain('GOVERNANCE_PENDING')
    expect(techText).toContain('doctor.inpatient_clinical.read')
    expect(techText).toContain('enabled=false')

    await cards[0].trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.el-dialog').some((dialog) => dialog.text().includes('用 AI 助手新建处理'))).toBe(false)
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
})
