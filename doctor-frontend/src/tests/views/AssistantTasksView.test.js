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

    const wrapper = mount(AssistantTasksView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(api.listAgentCapabilities).toHaveBeenCalledTimes(1)
    expect(api.listAgentTasks).toHaveBeenCalledWith({ state: undefined, limit: 20, offset: 0 })
    expect(wrapper.text()).toContain('医生住院临床资料只读')
    expect(wrapper.text()).toContain('医生住院临床资料只读')
    expect(wrapper.text()).toContain('不可用原因：GOVERNANCE_PENDING')
    expect(wrapper.text()).toContain('暂无智能体任务')

    await findButton(wrapper, '创建智能体任务').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '创建一次性病历助手智能体任务')
    expect(createDialog.text()).toContain('能力 doctor.inpatient_clinical.read 已启用')
    await findFormInput(createDialog, '患者 ID（除保存草稿外必填）').setValue('P10001')
    await findFormInput(createDialog, '住院周期号（必填）').setValue('ENC_1')
    await findFormInput(createDialog, '任务目标（必填，最多 2000 字）').setValue('汇总患者住院临床资料')
    const jsonInput = findFormInput(createDialog, '输入参数 JSON 对象（可选，由能力 Schema 校验）')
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
    expect(detailDialog.text()).toContain('TASK_NEW')
    expect(detailDialog.text()).toContain('已完成')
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

    const wrapper = mount(AssistantTasksView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(wrapper.text()).toContain('TASK_1')
    expect(wrapper.text()).toContain('执行中')

    await findButton(wrapper, '查看详情').trigger('click')
    await flushPromises()
    expect(api.getAgentTask).toHaveBeenCalledWith('TASK_1')
    const detailDialog = findDialog(wrapper, '智能体任务详情')
    expect(detailDialog.text()).toContain('等待真人确认')
    expect(detailDialog.text()).toContain('前端不能绕过')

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

    await findFormInput(wrapper, '患者 ID（除保存草稿外必填）').setValue('P10001')
    await findFormInput(wrapper, '住院周期号（必填）').setValue('ENC_1')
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
    expect(wrapper.text()).toContain('能力目录中未找到 doctor.inpatient_clinical.read')
    const create = findButton(wrapper, '创建任务')
    expect(create.attributes('disabled')).toBeDefined()
    await create.trigger('click')
    await flushPromises()
    expect(api.createAgentTask).not.toHaveBeenCalled()
  })
})
