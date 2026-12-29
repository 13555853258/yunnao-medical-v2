import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElDatePicker } from 'element-plus'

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

function findDialog(root, keyword) {
  const dialog = root.findAll('.el-dialog').find((item) => item.text().includes(keyword))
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

describe('病历助手智能体任务页面', () => {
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
    api.listAgentCapabilities.mockResolvedValue({ capabilities })
    api.listAgentTasks.mockResolvedValue({ tasks: [] })
  })

  it('展示能力目录，并以能力 enabled 状态创建任务、查看候选结果', async () => {
    const created = { ...baseTask, task_id: 'TASK_NEW' }
    const completed = {
      ...created,
      state: 'COMPLETED',
      version: 2,
      result_status: 'CANDIDATE',
      result_json: '{"summary":"候选住院摘要","sources":["encounter"]}',
      steps_json: '[{"capability_id":"doctor.inpatient_clinical.read","status":"COMPLETED"}]'
    }
    api.createAgentTask.mockResolvedValue({ task: created })
    api.getAgentTask.mockResolvedValue({ task: completed })

    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    expect(api.listAgentCapabilities).toHaveBeenCalledTimes(1)
    expect(api.listAgentTasks).toHaveBeenCalledWith({ state: undefined, limit: 20, offset: 0 })
    expect(wrapper.text()).toContain('医生住院临床资料只读')
    expect(wrapper.text()).toContain('版本 v2')
    expect(wrapper.text()).toContain('风险：只读（不写入）')
    expect(wrapper.text()).toContain('风险：低风险')
    expect(wrapper.text()).toContain('暂不可用：待治理审批')
    expect(wrapper.text()).toContain('能力编号：doctor.inpatient_clinical.read')
    expect(wrapper.text()).toContain('可创建任务')
    expect(wrapper.text()).toContain('业务内能力/暂不开放独立创建')
    expect(wrapper.text()).toContain('暂无智能体任务')
    expect(wrapper.text()).not.toContain('GOVERNANCE_PENDING')
    expect(wrapper.text()).not.toContain('enabled=true')
    expect(wrapper.text()).not.toContain('L0')
    expect(wrapper.text()).not.toContain('L1')

    await findButton(wrapper, '创建智能体任务').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '创建一次性病历助手智能体任务')
    expect(createDialog.text()).toContain('已选能力：医生住院临床资料只读')
    expect(createDialog.text()).toContain('风险：只读（不写入）')
    expect(createDialog.text()).not.toContain('doctor.inpatient_clinical.read')
    expect(createDialog.text()).not.toContain('enabled=true')
    expect(createDialog.text()).not.toContain('Schema')
    expect(createDialog.find('textarea[placeholder="留空即可（系统使用默认参数）"]').exists()).toBe(true)
    expect(createDialog.text()).toContain('患者编号（必填）')
    expect(createDialog.text()).toContain('住院号（必填）')
    expect(createDialog.text()).not.toContain('保存带明确来源的未确认草稿')
    expect(createDialog.text()).not.toContain('保存带来源的未确认草稿')
    expect(createDialog.text()).not.toContain('患者 ID')
    expect(createDialog.text()).not.toContain('住院周期号')
    await findFormInput(createDialog, '患者编号（必填）').setValue('P10001')
    await findFormInput(createDialog, '住院号（必填）').setValue('ENC_1')
    await findFormInput(createDialog, '任务目标（必填，最多 2000 字）').setValue('汇总患者住院临床资料')
    const jsonInput = findFormInput(createDialog, '补充参数（选填，高级）')
    expect(createDialog.text()).toContain('通常无需填写，留空使用系统默认参数；仅高级用户按模板填写。')
    expect(createDialog.text()).toContain('任务过期时间（选填，默认 15 分钟）')
    await jsonInput.setValue('{\n  "limit": 20\n}')
    await findButton(createDialog, '创建任务').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    const payload = api.createAgentTask.mock.calls[0][0]
    expect(payload).toMatchObject({
      task_kind: 'DOCTOR_INPATIENT_SUMMARY',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '汇总患者住院临床资料',
      input_json: '{"limit":20}'
    })
    expect(payload.requestId).toBeTruthy()

    const detailDialog = findDialog(wrapper, '智能体任务详情')
    const detailPrimary = primaryTextWithoutDetails(detailDialog)
    expect(detailPrimary).toContain('住院临床资料汇总')
    expect(detailPrimary).toContain('已完成')
    expect(detailPrimary).toContain('候选结果（待确认）')
    expect(detailPrimary).toContain('医生')
    expect(detailPrimary).toContain('操作人编号：DOC_001')
    expect(detailPrimary).toContain('结果摘要')
    expect(detailPrimary).toContain('候选住院摘要')
    expect(detailPrimary).not.toContain('CANDIDATE')
    expect(detailPrimary).not.toContain('DOCTOR')
    expect(detailPrimary).not.toContain('DOCTOR_INPATIENT_SUMMARY')
    expect(detailPrimary).not.toContain('plan-hash-1')
    expect(detailPrimary).not.toContain('TASK_NEW')
    const detailLink = detailDialog.findAll('a').find((link) => link.text().trim() === 'ENC_1')
    expect(detailLink).toBeTruthy()
    expect(routeOf(detailLink)).toEqual({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_1' },
      query: { tab: 'clinical', from: 'agent-tasks' }
    })

    const techDetails = detailDialog.find('details.ca-tech-details')
    expect(techDetails.exists()).toBe(true)
    expect(techDetails.attributes('open')).toBeUndefined()
    expect(techDetails.find('summary').text()).toBe('技术信息（仅供核对）')
    const techText = techDetails.text()
    for (const expected of ['TASK_NEW', 'plan-hash-1', 'CANDIDATE', 'doctor.inpatient_clinical.read', '候选住院摘要']) {
      expect(techText).toContain(expected)
    }
    expect(detailDialog.text()).toContain('TASK_NEW')
    expect(detailDialog.text()).toContain('候选住院摘要')
    expect(detailDialog.text()).toContain('doctor.inpatient_clinical.read')
    wrapper.unmount()
  })

  it('查看运行中任务详情可停止任务并更新状态', async () => {
    const running = { ...baseTask, state: 'RUNNING', version: 3 }
    const waiting = { ...baseTask, state: 'WAITING_HUMAN', version: 4, result_json: '{"decision_required":true}' }
    api.listAgentTasks.mockResolvedValue({ tasks: [running] })
    api.getAgentTask.mockResolvedValue({ task: waiting })
    api.controlAgentTask.mockResolvedValue({
      task: { ...waiting, state: 'CANCELLED', version: 5, stop_requested: true }
    })

    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('TASK_1')
    expect(wrapper.text()).toContain('执行中')
    const table = wrapper.find('.el-table')
    const tableText = table.text()
    expect(tableText).toContain('住院临床资料汇总')
    expect(tableText).toContain('患者编号：P10001')
    expect(tableText).toContain('住院号：')
    expect(tableText).not.toContain('DOCTOR_INPATIENT_SUMMARY')
    expect(tableText).not.toContain('DOCTOR')
    expect(tableText).not.toContain('plan-hash-1')
    const tableLink = table.findAll('a').find((link) => link.text().trim() === 'ENC_1')
    expect(tableLink).toBeTruthy()
    expect(routeOf(tableLink)).toEqual({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_1' },
      query: { tab: 'clinical', from: 'agent-tasks' }
    })

    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    expect(api.getAgentTask).toHaveBeenCalledWith('TASK_1')
    const detailDialog = findDialog(wrapper, '智能体任务详情')
    expect(detailDialog.text()).toContain('等待真人确认')
    const detailPrimary = primaryTextWithoutDetails(detailDialog)
    expect(detailPrimary).toContain('任务正在等待独立审核或医生确认')
    expect(detailPrimary).not.toContain('前端不能绕过')
    expect(detailPrimary).not.toContain('哈希')
    expect(detailPrimary).not.toContain('WAITING_HUMAN')
    expect(detailPrimary).not.toContain('DOCTOR')
    expect(detailPrimary).not.toContain('HUMAN_TAKEOVER')
    expect(detailPrimary).not.toContain('TASK_1')

    await findButton(detailDialog, '停止任务').trigger('click')
    await flushPromises()
    const controlDialog = findDialog(wrapper, '停止智能体任务')
    await controlDialog.find('textarea').setValue('医生决定改用手工流程')
    await findButton(controlDialog, '确认停止').trigger('click')
    await flushPromises()

    expect(api.controlAgentTask).toHaveBeenCalledWith('TASK_1', {
      action: 'STOP',
      reason: '医生决定改用手工流程'
    })
    expect(detailDialog.text()).toContain('已取消')
    expect(detailDialog.findAll('button').some((button) => button.text().trim() === '停止任务')).toBe(false)
    expect(api.listAgentTasks.mock.calls.length).toBeGreaterThanOrEqual(2)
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
    await findFormInput(wrapper, '任务目标（必填，最多 2000 字）').setValue('汇总患者住院临床资料')
    datePicker.vm.$emit('update:modelValue', new Date(Date.now() - 60_000))
    await flushPromises()
    await findButton(wrapper, '创建任务').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('任务过期时间必须晚于当前时间')
    expect(wrapper.text()).not.toContain('登录已过期')
    expect(sessionStorage.getItem(doctorTokenKey)).toBe('doctor-token')
    wrapper.unmount()
    sessionStorage.clear()
  })

  it('能力未启用时创建按钮禁用且不调用接口', async () => {
    const wrapper = mount(AssistantTaskCreateDialog, {
      props: { modelValue: true, capabilities: [] },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('能力不可用')
    expect(wrapper.text()).toContain('能力目录中未找到对应能力')
    expect(wrapper.text()).not.toContain('doctor.inpatient_clinical.read')
    expect(wrapper.text()).not.toContain('前端不会')
    const create = findButton(wrapper, '创建任务')
    expect(create.attributes('disabled')).toBeDefined()
    await create.trigger('click')
    await flushPromises()
    expect(api.createAgentTask).not.toHaveBeenCalled()
  })

  it('任务详情将错误说明与接管提示转换为中文，原始错误码仅保留在技术信息中', async () => {
    const waiting = {
      ...baseTask,
      task_id: 'TASK_L3',
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      state: 'WAITING_HUMAN',
      result_status: 'CANDIDATE',
      error_code: 'L3_REVIEW_APPROVED_AWAITING_HUMAN_CONFIRMATION',
      actor_role: 'DOCTOR',
      result_json: '{"summary":"待确认草稿"}'
    }
    api.listAgentTasks.mockResolvedValue({ tasks: [waiting] })
    api.getAgentTask.mockResolvedValue({ task: waiting })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    const detailDialog = findDialog(wrapper, '智能体任务详情')
    const primary = primaryTextWithoutDetails(detailDialog)
    expect(primary).toContain('错误说明')
    expect(primary).toContain('高风险任务已审核，等待医生确认')
    expect(primary).toContain('医生')
    expect(primary).toContain('候选结果（待确认）')
    expect(primary).toContain('待确认草稿')
    expect(primary).not.toContain('L3_REVIEW_APPROVED_AWAITING_HUMAN_CONFIRMATION')
    expect(primary).not.toContain('WAITING_HUMAN')
    expect(primary).not.toContain('CANDIDATE')
    expect(primary).not.toContain('DOCTOR')
    const techText = detailDialog.find('details.ca-tech-details').text()
    expect(techText).toContain('L3_REVIEW_APPROVED_AWAITING_HUMAN_CONFIRMATION')
    expect(techText).toContain('WAITING_HUMAN')
    expect(techText).toContain('CANDIDATE')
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

    expect(wrapper.text()).toContain('当前患者上下文')
    expect(wrapper.text()).toContain('患者编号 P10001')
    expect(wrapper.text()).toContain('住院号 ENC_1')
    const backLink = wrapper.findAll('a').find((link) => link.text().trim() === '← 返回住院管理')
    expect(backLink).toBeTruthy()
    expect(routeOf(backLink)).toEqual({ name: 'InpatientHome' })

    await findButton(wrapper, '创建智能体任务').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '创建一次性病历助手智能体任务')
    const patientInput = findFormInput(createDialog, '患者编号（必填）')
    const encounterInput = findFormInput(createDialog, '住院号（必填）')
    expect(patientInput.element.value).toBe('P10001')
    expect(encounterInput.element.value).toBe('ENC_1')

    await patientInput.setValue('P20002')
    await encounterInput.setValue('ENC_2')
    await findFormInput(createDialog, '任务目标（必填，最多 2000 字）').setValue('汇总患者住院临床资料')
    await findButton(createDialog, '创建任务').trigger('click')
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

  it('创建弹窗直接以打开状态挂载时也按 initial props 预填患者编号与住院号', async () => {
    const wrapper = mount(AssistantTaskCreateDialog, {
      props: {
        modelValue: true,
        capabilities,
        initialPatientId: 'P30003',
        initialEncounterNo: 'ENC_3'
      },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(findFormInput(wrapper, '患者编号（必填）').element.value).toBe('P30003')
    expect(findFormInput(wrapper, '住院号（必填）').element.value).toBe('ENC_3')
    wrapper.unmount()
  })

  it('创建弹窗不再提供 DOCTOR_DOCUMENT_DRAFT_SAVE，能力校验仍覆盖已保留任务类型', async () => {
    const wrapper = mount(AssistantTaskCreateDialog, {
      props: { modelValue: true, capabilities: [{ ...capabilities[1], enabled: true, unavailable_reason: '' }] },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).not.toContain('保存带明确来源的未确认草稿')
    expect(wrapper.text()).toContain('能力不可用')
    // 只启用业务内保存草稿能力时，当前仅保留的两种任务都不可用，创建按钮禁用。
    expect(findButton(wrapper, '创建任务').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('任务详情展示 result_json.citations 来源列表的 type/id/field', async () => {
    const completed = {
      ...baseTask,
      task_id: 'TASK_CITE',
      state: 'COMPLETED',
      result_status: 'CANDIDATE',
      result_json: JSON.stringify({
        summary: '带引用的候选摘要',
        citations: [
          { type: 'encounter', id: 'ENC_1', field: 'chief_complaint', quote: '发热 2 天' },
          { type: 'document', id: 'DOC_1', field: 'present_illness' }
        ]
      })
    }
    api.listAgentTasks.mockResolvedValue({ tasks: [completed] })
    api.getAgentTask.mockResolvedValue({ task: completed })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()

    const detailDialog = findDialog(wrapper, '智能体任务详情')
    const primary = primaryTextWithoutDetails(detailDialog)
    expect(primary).toContain('引用来源（2）')
    expect(primary).toContain('类型：encounter')
    expect(primary).toContain('编号：ENC_1')
    expect(primary).toContain('字段：chief_complaint')
    expect(primary).toContain('发热 2 天')
    expect(primary).toContain('类型：document')
    expect(primary).toContain('编号：DOC_1')
    expect(primary).toContain('字段：present_illness')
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
    expect(wrapper.find('.el-table').text()).toContain('执行中')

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
    expect(tableText).toContain('版本 v5')
    expect(tableText).not.toContain('执行中')
    expect(tableText).not.toContain('版本 v3')

    // 旧列表响应迟到返回 v3/RUNNING，不得覆盖详情返回的 v5/COMPLETED。
    resolveStaleList({ tasks: [running] })
    await flushPromises()
    tableText = wrapper.find('.el-table').text()
    expect(tableText).toContain('已完成')
    expect(tableText).toContain('版本 v5')
    expect(tableText).not.toContain('执行中')
    expect(tableText).not.toContain('版本 v3')
    wrapper.unmount()
  })

  it('控制操作更新后的新状态不会被后续旧版本列表响应回退', async () => {
    const running = { ...baseTask, task_id: 'TASK_CTRL_RACE', state: 'RUNNING', version: 3 }
    const waiting = { ...running, state: 'WAITING_HUMAN', version: 4 }
    const cancelled = { ...running, state: 'CANCELLED', version: 5, stop_requested: true }
    api.listAgentTasks
      .mockResolvedValueOnce({ tasks: [running] })
      // 控制后的列表请求仍返回旧版本 v3，验证按 version 合并并保留本地覆盖。
      .mockResolvedValue({ tasks: [running] })
    api.getAgentTask.mockResolvedValue({ task: waiting })
    api.controlAgentTask.mockResolvedValue({ task: cancelled })
    const wrapper = mount(AssistantTasksView, {
      global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } }
    })
    await flushPromises()
    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    const detailDialog = findDialog(wrapper, '智能体任务详情')
    await findButton(detailDialog, '停止任务').trigger('click')
    await flushPromises()
    const controlDialog = findDialog(wrapper, '停止智能体任务')
    await controlDialog.find('textarea').setValue('医生决定改用手工流程')
    await findButton(controlDialog, '确认停止').trigger('click')
    await flushPromises()

    expect(api.controlAgentTask).toHaveBeenCalledWith('TASK_CTRL_RACE', {
      action: 'STOP',
      reason: '医生决定改用手工流程'
    })
    let tableText = wrapper.find('.el-table').text()
    expect(tableText).toContain('已取消')
    expect(tableText).toContain('版本 v5')
    expect(tableText).not.toContain('执行中')
    expect(tableText).not.toContain('版本 v3')
    expect(detailDialog.text()).toContain('已取消')

    // 再次刷新拿到旧版本列表响应，本地较新的 recentTasks 覆盖仍应保留。
    await findButton(wrapper, '刷新任务').trigger('click')
    await flushPromises()
    tableText = wrapper.find('.el-table').text()
    expect(tableText).toContain('已取消')
    expect(tableText).toContain('版本 v5')
    expect(tableText).not.toContain('执行中')
    expect(tableText).not.toContain('版本 v3')
    wrapper.unmount()
  })
})
