import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElDatePicker, ElOption, ElSelect } from 'element-plus'

vi.mock('@/api/agentTasks', () => ({
  listAgentCapabilities: vi.fn(),
  listAgentTasks: vi.fn(),
  createAgentTask: vi.fn(),
  getAgentTask: vi.fn(),
  controlAgentTask: vi.fn()
}))

import * as api from '@/api/agentTasks'
import AssistantTaskCreateDialog from '@/views/case-assistant/components/AssistantTaskCreateDialog.vue'

const summaryCapability = {
  capability_id: 'doctor.inpatient_clinical.read',
  capability_version: 2,
  display_name: '医生住院临床资料只读',
  enabled: true,
  unavailable_reason: ''
}
const readCapability = {
  capability_id: 'doctor.treatment_context.read',
  capability_version: 1,
  display_name: '读取诊疗上下文',
  enabled: true,
  unavailable_reason: ''
}
const generateCapability = {
  capability_id: 'doctor.treatment_record.generate',
  capability_version: 1,
  display_name: '生成诊疗记录草稿',
  enabled: true,
  unavailable_reason: ''
}
const archiveCapability = {
  capability_id: 'doctor.inpatient.archive',
  capability_version: 1,
  display_name: '住院病案归档',
  enabled: true,
  unavailable_reason: ''
}

const baseTask = {
  task_id: 'TASK_WORKFLOW_1',
  task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
  state: 'CREATED',
  goal: '整理本次住院的诊疗记录',
  patient_id: 'P10001',
  encounter_no: 'ENC_1'
}

function findButton(root, text) {
  const button = root.findAll('button').find((item) => item.text().trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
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

function mountDialog(props = {}) {
  return mount(AssistantTaskCreateDialog, {
    props: {
      modelValue: true,
      capabilities: [readCapability, generateCapability, archiveCapability],
      ...props
    },
    global: { plugins: [ElementPlus] }
  })
}

function optionByValue(wrapper, ruleId) {
  return wrapper.findAllComponents(ElOption).find((option) => option.props('value') === ruleId)
}

async function selectRule(wrapper, ruleId) {
  const select = findFormItem(wrapper, '要做什么（必填）').findComponent(ElSelect)
  select.vm.$emit('update:modelValue', ruleId)
  await flushPromises()
}

describe('AssistantTaskCreateDialog 诊疗记录整理工作流', () => {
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
    api.createAgentTask.mockResolvedValue({ task: { ...baseTask } })
  })

  it('默认与未知 initialTaskKind 回退为汇总住院资料模式，并保持原有摘要 payload 契约', async () => {
    const defaultWrapper = mountDialog({
      capabilities: [summaryCapability]
    })
    await flushPromises()
    expect(defaultWrapper.text()).toContain('汇总住院资料（只读）')
    expect(defaultWrapper.text()).toContain('只查看住院资料并汇总，不会修改病历。')
    expect(defaultWrapper.text()).not.toContain('诊疗记录整理')
    expect(defaultWrapper.findAllComponents(ElSelect)).toHaveLength(0)
    expect(findFormInput(defaultWrapper, '补充要求（选填，最多 2000 字）').element.value)
      .toBe('汇总本次住院的临床资料，供医生快速了解病情')
    const advanced = defaultWrapper.find('details.ca-advanced-settings')
    expect(advanced.attributes('open')).toBeUndefined()
    expect(advanced.text()).toContain('补充参数（选填）')
    expect(advanced.text()).toContain('有效期（选填，默认 15 分钟）')
    defaultWrapper.unmount()

    const fallbackWrapper = mountDialog({
      capabilities: [summaryCapability],
      initialTaskKind: 'DOCTOR_DOCUMENT_DRAFT',
      initialPatientId: 'P30003',
      initialEncounterNo: 'ENC_3'
    })
    await flushPromises()
    expect(fallbackWrapper.text()).toContain('汇总住院资料（只读）')
    expect(fallbackWrapper.text()).toContain('只查看住院资料并汇总，不会修改病历。')
    expect(fallbackWrapper.text()).not.toContain('诊疗记录整理')
    expect(findFormInput(fallbackWrapper, '患者编号（必填）').element.value).toBe('P30003')
    expect(findFormInput(fallbackWrapper, '住院号（必填）').element.value).toBe('ENC_3')

    const created = { ...baseTask, task_id: 'TASK_SUMMARY_1', task_kind: 'DOCTOR_INPATIENT_SUMMARY' }
    api.createAgentTask.mockResolvedValue({ task: created })
    await findFormInput(fallbackWrapper, '补充要求（选填，最多 2000 字）').setValue('')
    await findButton(fallbackWrapper, '开始处理').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    const payload = api.createAgentTask.mock.calls[0][0]
    expect(payload).toMatchObject({
      task_kind: 'DOCTOR_INPATIENT_SUMMARY',
      patient_id: 'P30003',
      encounter_no: 'ENC_3',
      goal: '汇总本次住院的临床资料，供医生快速了解病情',
      input_json: '{"limit":20}'
    })
    expect(payload.requestId).toBeTruthy()
    expect(payload.expires_at_ms).toBeUndefined()
    fallbackWrapper.unmount()
  })

  it('工作流模式展示诊疗记录整理与 5 个行动选项，归档能力缺失时归档类选项禁用并注明原因', async () => {
    const wrapper = mountDialog({
      capabilities: [readCapability, generateCapability],
      initialTaskKind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW'
    })
    await flushPromises()

    expect(wrapper.text()).toContain('诊疗记录整理')
    expect(wrapper.text()).toContain('草稿不会自动变成正式记录，提交和签署仍由你完成')
    expect(wrapper.text()).not.toContain('汇总住院资料（只读）')
    expect(wrapper.text()).not.toContain('doctor.')

    const options = wrapper.findAllComponents(ElOption)
    expect(options.map((option) => option.props('value'))).toEqual([
      'INPATIENT_PROGRESS_V1',
      'INPATIENT_PROGRESS_ARCHIVE_V1',
      'DISCHARGE_SUMMARY_V1',
      'DISCHARGE_SUMMARY_ARCHIVE_V1',
      'ARCHIVE_SIGNED_RECORD_V1'
    ])
    expect(options.map((option) => option.props('value')).length).toBe(5)

    const select = findFormItem(wrapper, '要做什么（必填）').findComponent(ElSelect)
    expect(select.props('modelValue')).toBe('INPATIENT_PROGRESS_V1')
    expect(findFormInput(wrapper, '补充要求（选填，最多 2000 字）').element.value)
      .toBe('整理本次住院的诊疗记录')

    const advanced = wrapper.find('details.ca-advanced-settings')
    expect(advanced.exists()).toBe(true)
    expect(advanced.attributes('open')).toBeUndefined()
    expect(advanced.find('summary').text()).toBe('高级设置（一般无需填写）')
    expect(advanced.text()).toContain('有效期（选填，默认 15 分钟）')
    expect(advanced.text()).not.toContain('补充参数（选填）')

    const progress = optionByValue(wrapper, 'INPATIENT_PROGRESS_V1')
    expect(progress.props('disabled')).toBe(false)
    expect(progress.props('label')).toBe('生成日常病程记录草稿')
    const discharge = optionByValue(wrapper, 'DISCHARGE_SUMMARY_V1')
    expect(discharge.props('disabled')).toBe(false)
    expect(discharge.props('label')).toBe('生成出院小结草稿')

    for (const ruleId of ['INPATIENT_PROGRESS_ARCHIVE_V1', 'DISCHARGE_SUMMARY_ARCHIVE_V1', 'ARCHIVE_SIGNED_RECORD_V1']) {
      const option = optionByValue(wrapper, ruleId)
      expect(option.props('disabled')).toBe(true)
      expect(option.props('label')).toContain('管理员尚未开放')
    }
    expect(optionByValue(wrapper, 'INPATIENT_PROGRESS_ARCHIVE_V1').props('label'))
      .toContain('生成日常病程记录草稿，并尝试归档')
    expect(optionByValue(wrapper, 'DISCHARGE_SUMMARY_ARCHIVE_V1').props('label'))
      .toContain('生成出院小结草稿，并尝试归档')
    expect(optionByValue(wrapper, 'ARCHIVE_SIGNED_RECORD_V1').props('label'))
      .toContain('检查并办理归档（不生成新文书）')

    // 默认选中生成类可用选项，未被禁用。
    expect(findButton(wrapper, '开始处理').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('归档能力停用时使用中文原因标注不可用选项，并禁用当前所选归档事项的提交', async () => {
    const wrapper = mountDialog({
      capabilities: [
        readCapability,
        generateCapability,
        { ...archiveCapability, enabled: false, unavailable_reason: 'CAPABILITY_DISABLED' }
      ],
      initialTaskKind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      initialWorkflowRule: 'INPATIENT_PROGRESS_ARCHIVE_V1',
      initialPatientId: 'P10001',
      initialEncounterNo: 'ENC_1'
    })
    await flushPromises()

    expect(findFormItem(wrapper, '要做什么（必填）').findComponent(ElSelect).props('modelValue'))
      .toBe('INPATIENT_PROGRESS_ARCHIVE_V1')
    const archiveOption = optionByValue(wrapper, 'INPATIENT_PROGRESS_ARCHIVE_V1')
    expect(archiveOption.props('disabled')).toBe(true)
    expect(archiveOption.props('label')).toContain('功能已停用')
    expect(wrapper.text()).toContain('当前所选事项暂不可用：功能已停用')
    expect(wrapper.text()).not.toContain('CAPABILITY_DISABLED')
    expect(wrapper.text()).not.toContain('doctor.inpatient.archive')
    const submit = findButton(wrapper, '开始处理')
    expect(submit.attributes('disabled')).toBeDefined()
    await submit.trigger('click')
    await flushPromises()
    expect(api.createAgentTask).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('所有能力均不可用时展示整体不可用说明，非法 initialWorkflowRule 回退到默认生成病程选项', async () => {
    const wrapper = mountDialog({
      capabilities: [],
      initialTaskKind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      initialWorkflowRule: 'NOT_A_REAL_RULE'
    })
    await flushPromises()

    expect(findFormItem(wrapper, '要做什么（必填）').findComponent(ElSelect).props('modelValue'))
      .toBe('INPATIENT_PROGRESS_V1')
    expect(wrapper.text()).toContain('暂不可用：管理员尚未开放')
    expect(wrapper.text()).toContain('当前所选事项暂不可用：管理员尚未开放')
    expect(wrapper.text()).not.toContain('doctor.')
    expect(findButton(wrapper, '开始处理').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('提交生成类工作流时按后端契约构造 payload，并透传患者编号/住院号/自定义要求', async () => {
    const created = { ...baseTask, task_id: 'TASK_WORKFLOW_NEW' }
    api.createAgentTask.mockResolvedValue({ task: created })
    const wrapper = mountDialog({
      initialTaskKind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      initialPatientId: 'P10001',
      initialEncounterNo: 'ENC_1'
    })
    await flushPromises()

    expect(findFormInput(wrapper, '患者编号（必填）').element.value).toBe('P10001')
    expect(findFormInput(wrapper, '住院号（必填）').element.value).toBe('ENC_1')
    await findFormInput(wrapper, '补充要求（选填，最多 2000 字）').setValue('请重点整理今日病程')
    await findButton(wrapper, '开始处理').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    const payload = api.createAgentTask.mock.calls[0][0]
    expect(payload).toMatchObject({
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '请重点整理今日病程'
    })
    expect(payload.requestId).toBeTruthy()
    expect(payload.expires_at_ms).toBeUndefined()
    expect(JSON.parse(payload.input_json)).toEqual({
      rule_id: 'INPATIENT_PROGRESS_V1',
      mode: 'GENERATE_ONLY',
      doc_type: 'DAILY_PROGRESS_NOTE'
    })

    expect(wrapper.emitted('created')).toHaveLength(1)
    expect(wrapper.emitted('created')[0][0]).toEqual(created)
    expect(wrapper.emitted('update:modelValue')).toContainEqual([false])
    wrapper.unmount()
  })

  it('initialWorkflowRule 预选 ARCHIVE_SIGNED_RECORD_V1 时仅需读取与归档能力，提交 input_json 不含 doc_type', async () => {
    const wrapper = mountDialog({
      capabilities: [readCapability, archiveCapability],
      initialTaskKind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      initialWorkflowRule: 'ARCHIVE_SIGNED_RECORD_V1',
      initialPatientId: 'P10001',
      initialEncounterNo: 'ENC_1'
    })
    await flushPromises()

    expect(findFormItem(wrapper, '要做什么（必填）').findComponent(ElSelect).props('modelValue'))
      .toBe('ARCHIVE_SIGNED_RECORD_V1')
    const archiveOnly = optionByValue(wrapper, 'ARCHIVE_SIGNED_RECORD_V1')
    expect(archiveOnly.props('disabled')).toBe(false)
    expect(archiveOnly.props('label')).toBe('检查并办理归档（不生成新文书）')
    for (const ruleId of [
      'INPATIENT_PROGRESS_V1',
      'INPATIENT_PROGRESS_ARCHIVE_V1',
      'DISCHARGE_SUMMARY_V1',
      'DISCHARGE_SUMMARY_ARCHIVE_V1'
    ]) {
      const option = optionByValue(wrapper, ruleId)
      expect(option.props('disabled')).toBe(true)
      expect(option.props('label')).toContain('管理员尚未开放')
    }

    await findButton(wrapper, '开始处理').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    const payload = api.createAgentTask.mock.calls[0][0]
    expect(payload).toMatchObject({
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '整理本次住院的诊疗记录'
    })
    const input = JSON.parse(payload.input_json)
    expect(input).toEqual({
      rule_id: 'ARCHIVE_SIGNED_RECORD_V1',
      mode: 'ARCHIVE_ONLY'
    })
    expect(input.doc_type).toBeUndefined()
    expect(Object.prototype.hasOwnProperty.call(input, 'doc_type')).toBe(false)
    wrapper.unmount()
  })

  it('全部能力可用（取最高能力版本）时选择归档选项可提交，并携带 GENERATE_AND_ARCHIVE 配置', async () => {
    const wrapper = mountDialog({
      capabilities: [
        readCapability,
        generateCapability,
        { ...archiveCapability, capability_version: 1, enabled: false, unavailable_reason: 'CAPABILITY_DISABLED' },
        { ...archiveCapability, capability_version: 2, enabled: true, unavailable_reason: '' }
      ],
      initialTaskKind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      initialPatientId: 'P10001',
      initialEncounterNo: 'ENC_1'
    })
    await flushPromises()

    for (const option of wrapper.findAllComponents(ElOption)) {
      expect(option.props('disabled')).toBe(false)
      expect(option.props('label')).not.toContain('暂不可用')
    }
    expect(wrapper.text()).not.toContain('当前所选事项暂不可用')

    await selectRule(wrapper, 'DISCHARGE_SUMMARY_ARCHIVE_V1')
    expect(wrapper.text()).not.toContain('当前所选事项暂不可用')
    await findButton(wrapper, '开始处理').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    const payload = api.createAgentTask.mock.calls[0][0]
    expect(payload.task_kind).toBe('DOCTOR_TREATMENT_RECORD_WORKFLOW')
    expect(JSON.parse(payload.input_json)).toEqual({
      rule_id: 'DISCHARGE_SUMMARY_ARCHIVE_V1',
      mode: 'GENERATE_AND_ARCHIVE',
      doc_type: 'DISCHARGE_SUMMARY'
    })
    wrapper.unmount()
  })

  it('校验必填患者编号/住院号与过去有效期，并在补充要求清空后使用默认工作流要求', async () => {
    const wrapper = mountDialog({
      initialTaskKind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW'
    })
    await flushPromises()

    await findButton(wrapper, '开始处理').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ca-dialog-error[role="alert"]').text()).toContain('请填写患者编号')
    expect(api.createAgentTask).not.toHaveBeenCalled()

    await findFormInput(wrapper, '患者编号（必填）').setValue('P10001')
    await findButton(wrapper, '开始处理').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ca-dialog-error[role="alert"]').text()).toContain('请填写住院号')
    expect(api.createAgentTask).not.toHaveBeenCalled()

    await findFormInput(wrapper, '住院号（必填）').setValue('ENC_1')
    const datePicker = wrapper.findComponent(ElDatePicker)
    expect(datePicker.exists()).toBe(true)
    datePicker.vm.$emit('update:modelValue', new Date(Date.now() - 60_000))
    await flushPromises()
    await findButton(wrapper, '开始处理').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ca-dialog-error[role="alert"]').text()).toContain('有效期必须晚于当前时间')
    expect(api.createAgentTask).not.toHaveBeenCalled()

    // 清除过期时间并清空补充要求后，提交仍使用默认工作流要求。
    datePicker.vm.$emit('update:modelValue', null)
    await findFormInput(wrapper, '补充要求（选填，最多 2000 字）').setValue('   ')
    await flushPromises()
    await findButton(wrapper, '开始处理').trigger('click')
    await flushPromises()

    expect(api.createAgentTask).toHaveBeenCalledTimes(1)
    const payload = api.createAgentTask.mock.calls[0][0]
    expect(payload.goal).toBe('整理本次住院的诊疗记录')
    expect(JSON.parse(payload.input_json)).toEqual({
      rule_id: 'INPATIENT_PROGRESS_V1',
      mode: 'GENERATE_ONLY',
      doc_type: 'DAILY_PROGRESS_NOTE'
    })
    wrapper.unmount()
  })
})
