import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { reactive, ref } from 'vue'
import ElementPlus, { ElDatePicker, ElMessage, ElOption, ElSelect } from 'element-plus'

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/inpatient'
import {
  CONSULTATION_ACTIONS,
  GENERAL_CLINICAL_REQUEST_KINDS,
  INPATIENT_PRIORITY_OPTIONS,
  INPATIENT_RECORD_ACTIONS,
  PRIORITY_LABELS,
  REQUEST_ID_PATTERN,
  SURGERY_ACTIONS,
  TRANSFUSION_ACTIONS,
  observationCodeOptions,
  observationCodeSpec,
  recordActionOptions,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'
import { useClinicalRecords } from '@/views/case-assistant/useClinicalRecords'
import ClinicalRecordsPanel from '@/views/case-assistant/components/ClinicalRecordsPanel.vue'
import ClinicalRecordCreateDialog from '@/views/case-assistant/components/ClinicalRecordCreateDialog.vue'
import ClinicalOrderSetTemplateDialog from '@/views/case-assistant/components/ClinicalOrderSetTemplateDialog.vue'
import EncounterNursingTaskDialog from '@/views/case-assistant/components/EncounterNursingTaskDialog.vue'
import PreAdmissionCreateDialog from '@/views/case-assistant/components/PreAdmissionCreateDialog.vue'
import ClinicalConsultationPanel from '@/views/case-assistant/components/ClinicalConsultationPanel.vue'
import ClinicalSurgeryPanel from '@/views/case-assistant/components/ClinicalSurgeryPanel.vue'

const encounter = {
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  patient_id: 'P10001',
  department: '呼吸内科',
  ward_id: 'WARD_1',
  bed_id: 'BED_1',
  attending_doctor_id: 'DOC_001',
  nursing_level: '二级护理',
  condition_level: '稳定',
  status: 'IN_HOSPITAL',
  version: 3
}

function mountComponent(component, props = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(component, {
    props,
    global: { plugins: [pinia, ElementPlus] }
  })
}

function findButton(root, text) {
  return root.findAll('button').find((button) => button.text().trim() === text)
}

function findDialog(root, keyword) {
  const dialog = root.findAll('.el-dialog').find((item) => item.text().includes(keyword))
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
  const field = findFormItem(root, label).find('input, textarea')
  if (!field.exists()) throw new Error(`表单项没有输入控件：${label}`)
  return field
}

function optionValues(root) {
  return root.findAllComponents(ElOption).map((option) => option.props('value'))
}

function record(overrides) {
  return {
    record_id: 'IREC_1',
    resource_type: 'CLINICAL_REQUEST',
    business_no: 'BIZ_1',
    encounter_no: 'ENC_1',
    status: 'REQUESTED',
    version: 1,
    priority: 'NORMAL',
    source_type: '',
    source_id: '',
    effective_at_ms: 1700000000000,
    updated_at_ms: 1700000000000,
    data_json: '{}',
    ...overrides
  }
}

function clinicalRequest(kind, status) {
  return record({ status, data_json: JSON.stringify({ request_kind: kind }) })
}

describe('通用临床记录与专科流程边界修复', () => {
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
    Object.values(api).forEach((fn) => fn?.mockReset?.())
    ElMessage.success.mockClear()
    ElMessage.warning.mockClear()
    ElMessage.info.mockClear()
    setActivePinia(createPinia())
    api.listDoctorRecords.mockResolvedValue({ records: [] })
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('专科临床申请不返回通用动作，LAB/IMAGING 仅返回后端合法通用动作', () => {
    const specialistStatuses = [
      'REQUESTED', 'ACCEPTED', 'IN_PROGRESS', 'REPORTED', 'REVIEWED', 'REJECTED',
      'RETURNED', 'SCHEDULED', 'PREPARED', 'POSTPONED', 'COMPLETED', 'CROSSMATCHED',
      'ISSUED', 'TRANSFUSING', 'REACTION_REPORTED'
    ]
    for (const kind of ['CONSULT', 'SURGERY', 'TRANSFUSION']) {
      for (const status of specialistStatuses) {
        expect(recordActionOptions(clinicalRequest(kind, status))).toEqual([])
      }
    }

    const expected = {
      REQUESTED: ['ASSIGN', 'ACCEPT', 'REJECT', 'CANCEL', 'SCHEDULE'],
      ACCEPTED: ['START', 'RETURN', 'CANCEL'],
      IN_PROGRESS: ['REPORT', 'RETURN', 'CANCEL'],
      REPORTED: ['RETURN', 'SECOND_REVIEW', 'CLOSE'],
      REVIEWED: ['CLOSE'],
      REJECTED: ['RETURN'],
      RETURNED: ['RETURN'],
      SCHEDULED: ['PREPARE', 'POSTPONE', 'CANCEL'],
      PREPARED: ['START', 'POSTPONE', 'CANCEL'],
      POSTPONED: ['SCHEDULE', 'CANCEL'],
      COMPLETED: ['CLOSE']
    }
    for (const kind of ['LAB', 'IMAGING']) {
      for (const [status, actions] of Object.entries(expected)) {
        expect(recordActionOptions(clinicalRequest(kind, status))).toEqual(actions)
      }
      expect(recordActionOptions(clinicalRequest(kind, 'REQUESTED'))).not.toContain('CROSSMATCH')
      expect(recordActionOptions(clinicalRequest(kind, 'COMPLETED'))).not.toContain('TO_RECOVERY')
    }

    expect(INPATIENT_RECORD_ACTIONS.DISCHARGE_APPLICATION).toBeUndefined()
    expect(recordActionOptions(record({ resource_type: 'DISCHARGE_APPLICATION', status: 'REQUESTED' }))).toEqual([])
    expect(recordActionOptions(record({ resource_type: 'TRANSFER', status: 'REQUESTED' }))).toEqual(['ACCEPT', 'CANCEL'])
    expect(recordActionOptions(record({ resource_type: 'TRANSFER', status: 'ACCEPTED' }))).toEqual(['COMPLETE'])
  })

  it('通用新建临床记录仅允许 LAB/IMAGING，提交 SURGERY/TRANSFUSION 被阻止', async () => {
    expect(GENERAL_CLINICAL_REQUEST_KINDS.map((item) => item.value)).toEqual(['LAB', 'IMAGING'])
    const flow = useClinicalRecords({ encounter })
    for (const kind of ['SURGERY', 'TRANSFUSION']) {
      flow.openCreate('CLINICAL_REQUEST')
      flow.createForm.request_kind = kind
      flow.createForm.summary = '专科申请'
      const result = await flow.submitCreate()
      expect(result).toBeNull()
      expect(flow.createError.value).toContain('仅支持检验')
    }
    expect(api.createDoctorRecord).not.toHaveBeenCalled()

    api.createDoctorRecord.mockResolvedValue({ record: record({ record_id: 'IREC_IMG' }) })
    flow.openCreate('CLINICAL_REQUEST')
    expect(flow.createForm.request_kind).toBe('LAB')
    flow.createForm.request_kind = 'IMAGING'
    flow.createForm.summary = '胸部 CT 平扫'
    await flow.submitCreate()
    expect(api.createDoctorRecord).toHaveBeenCalledTimes(1)
    const payload = api.createDoctorRecord.mock.calls[0][0]
    expect(payload).toMatchObject({ resource_type: 'CLINICAL_REQUEST', priority: 'NORMAL' })
    expect(JSON.parse(payload.data_json)).toMatchObject({ request_kind: 'IMAGING', summary: '胸部 CT 平扫' })
  })

  it('临床记录创建失败后未改动表单重试复用同一业务编号与请求标识，改动表单、重开弹窗或成功后再建会重新生成', async () => {
    const flow = useClinicalRecords({ encounter })
    flow.openCreate('ORDER')
    flow.createForm.content = '低盐低脂饮食'
    api.createDoctorRecord
      .mockRejectedValueOnce(Object.assign(new Error('请求超时，请稍后重试'), { code: 50401 }))
      .mockRejectedValueOnce(Object.assign(new Error('请求超时，请稍后重试'), { code: 50401 }))
      .mockRejectedValueOnce(Object.assign(new Error('请求超时，请稍后重试'), { code: 50401 }))
      .mockResolvedValueOnce({ record: record({ record_id: 'IREC_IDEMP_1' }) })
      .mockResolvedValueOnce({ record: record({ record_id: 'IREC_IDEMP_2' }) })

    await flow.submitCreate()
    expect(api.createDoctorRecord).toHaveBeenCalledTimes(1)
    const first = api.createDoctorRecord.mock.calls[0][0]
    expect(first.business_no).toMatch(/^ORD_/)
    expect(first.requestId).toMatch(REQUEST_ID_PATTERN)
    expect(flow.createError.value).toContain('请求超时')
    expect(flow.createVisible.value).toBe(true)

    // 失败后未改动表单重试：复用同一 business_no 与 requestId
    await flow.submitCreate()
    expect(api.createDoctorRecord).toHaveBeenCalledTimes(2)
    const retry = api.createDoctorRecord.mock.calls[1][0]
    expect(retry.business_no).toBe(first.business_no)
    expect(retry.requestId).toBe(first.requestId)
    expect(retry.data_json).toBe(first.data_json)

    // 医生修改表单后：生成新的 business_no 与 requestId
    flow.createForm.content = '低盐低脂饮食，监测血压'
    await flow.submitCreate()
    expect(api.createDoctorRecord).toHaveBeenCalledTimes(3)
    const changed = api.createDoctorRecord.mock.calls[2][0]
    expect(changed.business_no).not.toBe(first.business_no)
    expect(changed.requestId).not.toBe(first.requestId)

    // 重新打开新建弹窗（内容相同）：重新生成标识
    flow.openCreate('ORDER')
    flow.createForm.content = '低盐低脂饮食，监测血压'
    await flow.submitCreate()
    expect(api.createDoctorRecord).toHaveBeenCalledTimes(4)
    const reopened = api.createDoctorRecord.mock.calls[3][0]
    expect(reopened.business_no).not.toBe(changed.business_no)
    expect(reopened.requestId).not.toBe(changed.requestId)
    expect(flow.createVisible.value).toBe(false)

    // 成功后再提交相同内容：重置后重新生成标识
    flow.openCreate('ORDER')
    flow.createForm.content = '低盐低脂饮食，监测血压'
    await flow.submitCreate()
    expect(api.createDoctorRecord).toHaveBeenCalledTimes(5)
    const afterSuccess = api.createDoctorRecord.mock.calls[4][0]
    expect(afterSuccess.business_no).not.toBe(reopened.business_no)
    expect(afterSuccess.requestId).not.toBe(reopened.requestId)
    expect(afterSuccess.requestId).toMatch(REQUEST_ID_PATTERN)
  })

  it('通用新建弹窗、护理任务、预入院与套餐模板的优先级仅含合法选项且选择可提交', async () => {
    expect(INPATIENT_PRIORITY_OPTIONS).toEqual(['NORMAL', 'URGENT', 'EMERGENT', 'RESCUE'])
    expect(INPATIENT_PRIORITY_OPTIONS).not.toContain('LOW')
    expect(INPATIENT_PRIORITY_OPTIONS).not.toContain('HIGH')
    for (const value of INPATIENT_PRIORITY_OPTIONS) {
      expect(PRIORITY_LABELS[value]).toBeTruthy()
    }

    const flow = useClinicalRecords({ encounter })
    const createDialog = mountComponent(ClinicalRecordCreateDialog, {
      modelValue: true,
      type: 'CLINICAL_REQUEST',
      form: flow.createForm,
      creating: false,
      error: ''
    })
    await flushPromises()
    const createOptions = optionValues(createDialog)
    expect(createOptions).toEqual(expect.arrayContaining(['NORMAL', 'URGENT', 'EMERGENT', 'RESCUE', 'LAB', 'IMAGING']))
    expect(createOptions).not.toContain('LOW')
    expect(createOptions).not.toContain('HIGH')
    expect(createOptions).not.toContain('SURGERY')
    expect(createOptions).not.toContain('TRANSFUSION')
    createDialog.unmount()

    api.listDoctorRecords.mockResolvedValue({ records: [] })
    const preForm = reactive({
      case_no: '',
      source: 'OUTPATIENT',
      ward_id: '',
      department: '',
      priority: 'NORMAL',
      bed_id: '',
      admission_reason: '',
      preliminary_diagnosis: '',
      expected_admitted_at: null,
      reservation_expires_at: null,
      attention: ''
    })
    const preDialog = mountComponent(PreAdmissionCreateDialog, {
      modelValue: true,
      form: preForm,
      wards: [],
      beds: [],
      patientGender: 'MALE',
      creating: false,
      error: ''
    })
    await flushPromises()
    const preOptions = optionValues(preDialog)
    expect(preOptions).toEqual(expect.arrayContaining(['NORMAL', 'URGENT', 'EMERGENT', 'RESCUE']))
    expect(preOptions).not.toContain('LOW')
    expect(preOptions).not.toContain('HIGH')
    preDialog.unmount()
  })

  it('新建 ORDER / INFORMED_CONSENT 选择 URGENT 等优先级时 payload.priority 不再丢失', async () => {
    api.createDoctorRecord.mockResolvedValue({ record: record({ record_id: 'IREC_NEW' }) })
    const flow = useClinicalRecords({ encounter })
    flow.openCreate('ORDER')
    expect(flow.createForm.priority).toBe('NORMAL')
    flow.createForm.priority = 'URGENT'
    flow.createForm.content = '低盐低脂饮食'
    await flow.submitCreate()
    expect(api.createDoctorRecord).toHaveBeenNthCalledWith(1, expect.objectContaining({
      resource_type: 'ORDER',
      priority: 'URGENT'
    }))

    flow.openCreate('INFORMED_CONSENT')
    expect(flow.createForm.priority).toBe('NORMAL')
    flow.createForm.priority = 'EMERGENT'
    flow.createForm.consent_type = 'EXAM'
    flow.createForm.title = '增强 CT 知情同意'
    flow.createForm.statement = '已告知检查风险'
    flow.createForm.risks = '对比剂过敏'
    flow.createForm.alternatives = '平扫 CT'
    flow.createForm.procedure_code = 'CT_ENHANCED'
    await flow.submitCreate()
    expect(api.createDoctorRecord).toHaveBeenNthCalledWith(2, expect.objectContaining({
      resource_type: 'INFORMED_CONSENT',
      priority: 'EMERGENT'
    }))
  })

  it('护理任务与医嘱套餐模板优先级下拉不含 LOW/HIGH，选择 URGENT 可提交', async () => {
    api.createDoctorNursingTask.mockResolvedValue({ task: { task_id: 'NTASK_1' } })
    const nursingDialog = mountComponent(EncounterNursingTaskDialog, {
      modelValue: true,
      encounter,
      disabled: false
    })
    await flushPromises()
    const nursingOptions = optionValues(nursingDialog)
    expect(nursingOptions).toEqual(expect.arrayContaining(['NORMAL', 'URGENT', 'EMERGENT', 'RESCUE']))
    expect(nursingOptions).not.toContain('LOW')
    expect(nursingOptions).not.toContain('HIGH')
    await findFormInput(nursingDialog, '护士站编号（必填）').setValue('NS_1')
    await findFormInput(nursingDialog, '任务标题（必填）').setValue('测量血压')
    const prioritySelect = findFormItem(nursingDialog, '优先级（必填）').findComponent(ElSelect)
    prioritySelect.vm.$emit('update:modelValue', 'URGENT')
    const pickers = nursingDialog.findAllComponents(ElDatePicker)
    const now = Date.now()
    pickers[0].vm.$emit('update:modelValue', new Date(now + 60000))
    pickers[1].vm.$emit('update:modelValue', new Date(now + 3600000))
    await flushPromises()
    await findButton(nursingDialog, '派发任务').trigger('click')
    await flushPromises()
    expect(api.createDoctorNursingTask).toHaveBeenCalledTimes(1)
    expect(api.createDoctorNursingTask.mock.calls[0][0]).toMatchObject({
      encounter_no: 'ENC_1',
      nurse_station_id: 'NS_1',
      title: '测量血压',
      priority: 'URGENT'
    })
    nursingDialog.unmount()

    api.createDoctorOrderSetTemplate.mockResolvedValue({ template: { record_id: 'IREC_TPL' } })
    const templateDialog = mountComponent(ClinicalOrderSetTemplateDialog, { modelValue: false })
    await templateDialog.setProps({ modelValue: true })
    await flushPromises()
    const templateOptions = optionValues(templateDialog)
    expect(templateOptions).toEqual(expect.arrayContaining(['NORMAL', 'URGENT', 'EMERGENT', 'RESCUE']))
    expect(templateOptions).not.toContain('LOW')
    expect(templateOptions).not.toContain('HIGH')
    await findFormInput(templateDialog, '套餐名称（必填）').setValue('肺炎套餐')
    await findFormInput(templateDialog, '医嘱内容（必填）').setValue('监测体温 q4h')
    const templatePriority = findFormItem(templateDialog, '优先级（必填）').findComponent(ElSelect)
    templatePriority.vm.$emit('update:modelValue', 'URGENT')
    await flushPromises()
    await findButton(templateDialog, '发布套餐模板').trigger('click')
    await flushPromises()
    expect(api.createDoctorOrderSetTemplate).toHaveBeenCalledTimes(1)
    const templatePayload = api.createDoctorOrderSetTemplate.mock.calls[0][0]
    const items = JSON.parse(templatePayload.items_json)
    expect(items[0]).toMatchObject({ resource_type: 'ORDER', priority: 'URGENT' })

    // 套餐条目类型仅支持 ORDER / MEDICATION_ORDER，不再提供 CLINICAL_REQUEST
    templateDialog.unmount()
    const templateDialog2 = mountComponent(ClinicalOrderSetTemplateDialog, { modelValue: false })
    await templateDialog2.setProps({ modelValue: true })
    await flushPromises()
    const typeFormItem = findFormItem(templateDialog2, '条目类型（必填）')
    const typeOptions = templateDialog2
      .findAllComponents(ElOption)
      .map((option) => option.props('value'))
      .filter((value) => ['ORDER', 'MEDICATION_ORDER', 'CLINICAL_REQUEST'].includes(value))
    expect(typeOptions).toEqual(['ORDER', 'MEDICATION_ORDER'])
    expect(typeOptions).not.toContain('CLINICAL_REQUEST')
    expect(templateDialog2.text()).toContain('暂不支持临床申请条目')
    await findFormInput(templateDialog2, '套餐名称（必填）').setValue('检查套餐')
    const typeSelect = typeFormItem.findComponent(ElSelect)
    // 防御性校验：即使旧数据或非法赋值强制设为 CLINICAL_REQUEST，也必须拒绝提交
    typeSelect.vm.$emit('update:modelValue', 'CLINICAL_REQUEST')
    await flushPromises()
    await findButton(templateDialog2, '发布套餐模板').trigger('click')
    await flushPromises()
    expect(api.createDoctorOrderSetTemplate).toHaveBeenCalledTimes(1)
    expect(templateDialog2.text()).toContain('暂不支持临床申请条目')
    templateDialog2.unmount()
  })

  it('会诊 REJECTED 可退回重新发起、REVIEWED 可关闭，输血 RETURNED 可退回', () => {
    expect(CONSULTATION_ACTIONS.REJECTED).toEqual(['RETURN'])
    expect(CONSULTATION_ACTIONS.REVIEWED).toEqual(['CLOSE'])
    expect(CONSULTATION_ACTIONS.RETURNED).toContain('RETURN')
    expect(TRANSFUSION_ACTIONS.RETURNED).toEqual(['RETURN'])
  })

  it('会诊面板显示 assigned_doctor_id，并可对 REJECTED / REVIEWED 记录执行 RETURN / CLOSE', async () => {
    const rejected = record({
      record_id: 'IREC_C_REJ',
      status: 'REJECTED',
      version: 3,
      data_json: JSON.stringify({
        request_kind: 'CONSULT',
        target_department: '心血管内科',
        assigned_doctor_id: 'DOC_2',
        purpose: '协助评估胸痛'
      })
    })
    const reviewed = record({
      record_id: 'IREC_C_REV',
      status: 'REVIEWED',
      version: 4,
      data_json: JSON.stringify({
        request_kind: 'CONSULT',
        target_department: '呼吸内科',
        assigned_doctor_id: 'DOC_3',
        purpose: '评估肺部阴影'
      })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [rejected, reviewed] })
    api.transitionDoctorConsultation.mockResolvedValue({ consultation: rejected })

    const wrapper = mountComponent(ClinicalConsultationPanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('受邀医生工号 DOC_2')
    expect(wrapper.text()).toContain('受邀医生工号 DOC_3')

    const transitionButtons = wrapper.findAll('button').filter((button) => button.text().trim() === '状态转换')
    expect(transitionButtons).toHaveLength(2)
    await transitionButtons[0].trigger('click')
    await flushPromises()
    const rejectDialog = findDialog(wrapper, '会诊状态转换')
    expect(rejectDialog.text()).toContain('退回（重新发起）')
    await findFormInput(rejectDialog, '操作原因（必填）').setValue('资料不足重新发起')
    await findButton(rejectDialog, '确认执行').trigger('click')
    await flushPromises()
    expect(api.transitionDoctorConsultation).toHaveBeenNthCalledWith(1, 'IREC_C_REJ', {
      action: 'RETURN',
      reason: '资料不足重新发起',
      expected_version: 3
    })

    const nextButtons = wrapper.findAll('button').filter((button) => button.text().trim() === '状态转换')
    await nextButtons[1].trigger('click')
    await flushPromises()
    const reviewDialog = findDialog(wrapper, '会诊状态转换')
    expect(reviewDialog.text()).toContain('关闭会诊')
    await findFormInput(reviewDialog, '操作原因（必填）').setValue('会诊意见已复核')
    await findButton(reviewDialog, '确认执行').trigger('click')
    await flushPromises()
    expect(api.transitionDoctorConsultation).toHaveBeenNthCalledWith(2, 'IREC_C_REV', {
      action: 'CLOSE',
      reason: '会诊意见已复核',
      expected_version: 4
    })
    wrapper.unmount()
  })

  it('手术 IN_PROGRESS 暴露后端已支持的 COMPLETE 动作，面板显示状态转换', async () => {
    expect(SURGERY_ACTIONS.IN_PROGRESS).toEqual(['COMPLETE'])
    const surgery = record({
      record_id: 'IREC_SURG_IP',
      status: 'IN_PROGRESS',
      version: 5,
      data_json: JSON.stringify({ request_kind: 'SURGERY', procedure_name: '腹腔镜阑尾切除术' })
    })
    api.listDoctorRecords.mockImplementation(async ({ resource_type }) => {
      if (resource_type === 'CLINICAL_REQUEST') return { records: [surgery] }
      return { records: [] }
    })
    const wrapper = mountComponent(ClinicalSurgeryPanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('腹腔镜阑尾切除术')
    expect(wrapper.text()).not.toContain('当前无可用操作')
    const next = findButton(wrapper, '状态转换')
    expect(next).toBeTruthy()
    await next.trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '手术状态转换')
    expect(dialog.text()).toContain('完成手术记录')
    wrapper.unmount()
  })

  it('出院申请 CONFIRM 仍要求独立第二执行者（防御保留）', () => {
    const flow = useClinicalRecords({ encounter })
    const app = record({ resource_type: 'DISCHARGE_APPLICATION', status: 'REQUESTED' })
    expect(flow.actionNeedsSecondary(app, 'CONFIRM')).toBe(true)
    expect(flow.actionNeedsSecondary(app, 'CANCEL')).toBe(false)
  })

  it('终末/关闭住院周期下临床记录转换按钮禁用，openTransition/submitTransition 均阻止请求（兼容对象与 getter）', async () => {
    const order = record({
      record_id: 'IREC_ORD',
      resource_type: 'ORDER',
      status: 'SUBMITTED',
      data_json: JSON.stringify({ content: '低盐饮食' })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [order] })
    api.transitionDoctorRecord.mockResolvedValue({ record: { ...order, status: 'EXECUTING', version: 2 } })

    // 兼容旧调用：直接传对象，变更同一对象字段时也能拦截
    const mutableEncounter = { ...encounter, status: 'IN_HOSPITAL' }
    const flow = useClinicalRecords({ encounter: mutableEncounter })
    await flow.loadRecords()
    flow.openTransition(flow.records.value[0])
    expect(flow.transitionVisible.value).toBe(true)
    flow.transitionForm.reason = '开始执行'
    mutableEncounter.status = 'DECEASED'
    await flow.submitTransition()
    expect(api.transitionDoctorRecord).not.toHaveBeenCalled()
    expect(flow.transitionError.value).toContain('住院记录已关闭')

    // 模拟父组件刷新：encounter 是 reactive ref 代理，父组件替换为新对象后仍读取最新值
    const encounterRef = ref({ ...encounter, status: 'IN_HOSPITAL' })
    const getterFlow = useClinicalRecords({ encounter: () => encounterRef.value })
    await getterFlow.loadRecords()
    getterFlow.openTransition(getterFlow.records.value[0])
    expect(getterFlow.transitionVisible.value).toBe(true)
    getterFlow.transitionForm.reason = '开始执行'
    encounterRef.value = { ...encounterRef.value, status: 'DECEASED' }
    await getterFlow.submitTransition()
    expect(api.transitionDoctorRecord).not.toHaveBeenCalled()
    expect(getterFlow.transitionError.value).toContain('住院记录已关闭')

    // 真实组件：父组件替换 encounter 对象（而不是原地修改）后，已打开弹窗也不能提交
    const panel = mountComponent(ClinicalRecordsPanel, { encounter: { ...encounter, status: 'IN_HOSPITAL' } })
    await flushPromises()
    await findButton(panel, '执行操作').trigger('click')
    await flushPromises()
    const transitionDialog = findDialog(panel, '处理临床记录')
    await findFormInput(transitionDialog, '操作原因（必填）').setValue('开始执行')
    await panel.setProps({ encounter: { ...encounter, status: 'DECEASED' } })
    await flushPromises()
    await findButton(transitionDialog, '确认执行').trigger('click')
    await flushPromises()
    expect(api.transitionDoctorRecord).not.toHaveBeenCalled()
    expect(transitionDialog.text()).toContain('住院记录已关闭')
    panel.unmount()

    const closedFlow = useClinicalRecords({ encounter: () => ({ ...encounter, status: 'TRANSFERRED' }) })
    await closedFlow.loadRecords()
    closedFlow.openTransition(closedFlow.records.value[0])
    expect(closedFlow.transitionVisible.value).toBe(false)
    expect(api.transitionDoctorRecord).not.toHaveBeenCalled()

    for (const status of ['DECEASED', 'TRANSFERRED']) {
      const wrapper = mountComponent(ClinicalRecordsPanel, { encounter: { ...encounter, status } })
      await flushPromises()
      expect(wrapper.text()).toContain('住院记录已关闭')
      const transitionButton = findButton(wrapper, '执行操作')
      expect(transitionButton).toBeTruthy()
      expect(transitionButton.attributes('disabled')).toBeDefined()
      expect(findButton(wrapper, '新建记录').attributes('disabled')).toBeDefined()
      await transitionButton.trigger('click')
      await flushPromises()
      expect(api.transitionDoctorRecord).not.toHaveBeenCalled()
      wrapper.unmount()
    }
  })

  it('观察指标建议不回退全量，只允许在相同分类内匹配建议项', () => {
    expect(observationCodeOptions('ASSESSMENT')).toEqual([])
    expect(observationCodeOptions('SCREEN')).toEqual([])
    expect(observationCodeOptions('VITAL_SIGNS').every((item) => item.category === 'VITAL_SIGNS')).toBe(true)
    expect(observationCodeSpec('ASSESSMENT', 'TEMPERATURE_C')).toBeNull()
    expect(observationCodeSpec('VITAL_SIGNS', 'HEART_RATE')).toMatchObject({ unit: '次/分', category: 'VITAL_SIGNS' })
  })

  it('缺失的后端安全/专科错误消息有中文映射', () => {
    expect(translateCaseAssistantMessage('safety check request binding is invalid')).toContain('安全核查绑定')
    expect(translateCaseAssistantMessage('safety check type does not match clinical request')).toContain('不一致')
    expect(translateCaseAssistantMessage('only assigned consultant can accept')).toContain('被指派的会诊医生')
    expect(translateCaseAssistantMessage('ward standard does not support this nursing level')).toContain('不支持该护理等级')
    expect(translateCaseAssistantMessage('surgery stage action does not match the clinical request')).toContain('不适用')
    expect(translateCaseAssistantMessage('transfusion action does not match the clinical request')).toContain('不适用')
    expect(translateCaseAssistantMessage('consent data must be a JSON object')).toBe('知情同意数据必须是 JSON 对象')
    expect(translateCaseAssistantMessage('medication safety block: allergy,duplicate'))
      .toBe('用药安全拦截：allergy,duplicate')
    expect(translateCaseAssistantMessage('attending change version conflict')).toContain('主治医生交接版本已变化')
    expect(translateCaseAssistantMessage('only target doctor can accept pending change')).toContain('目标医生本人')
    expect(translateCaseAssistantMessage('order-set items must contain 1-50 JSON objects')).toContain('1–50')
    expect(translateCaseAssistantMessage('order-set application request payload mismatch')).toContain('不一致')
    expect(translateCaseAssistantMessage('candidate already accepted')).toBe('导入候选已被接受')
    expect(translateCaseAssistantMessage('archived encounter cannot accept new results')).toContain('不能发布新的临床结果')
  })
})
