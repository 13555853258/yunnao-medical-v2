import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElDatePicker, ElSelect } from 'element-plus'

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/inpatient'
import ClinicalSurgeryPanel from '@/views/case-assistant/components/ClinicalSurgeryPanel.vue'
import ClinicalSurgerySafetyPanel from '@/views/case-assistant/components/ClinicalSurgerySafetyPanel.vue'
import ClinicalTransfusionPanel from '@/views/case-assistant/components/ClinicalTransfusionPanel.vue'
import ClinicalRescuePanel from '@/views/case-assistant/components/ClinicalRescuePanel.vue'

const encounter = {
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  patient_id: 'P10001',
  department: '普外科',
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

function findFormInput(root, label) {
  const item = root.findAll('.el-form-item').find((formItem) => {
    const labelEl = formItem.find('.el-form-item__label')
    return labelEl.exists() && labelEl.text().trim() === label
  })
  if (!item) throw new Error(`找不到表单项：${label}`)
  const field = item.find('input, textarea')
  if (!field.exists()) throw new Error(`表单项没有输入控件：${label}`)
  return field
}

async function setDatePicker(wrapper, date) {
  const pickers = wrapper.findAllComponents(ElDatePicker)
  if (pickers.length === 0) throw new Error('找不到日期时间选择器')
  pickers[pickers.length - 1].vm.$emit('update:modelValue', date)
  await flushPromises()
}

async function checkAllCheckboxes(dialog) {
  const boxes = dialog.findAll('.el-checkbox input[type="checkbox"]')
  for (const box of boxes) {
    await box.setValue(true)
  }
  await flushPromises()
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

describe('住院专科流程：手术、输血与抢救', () => {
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
    sessionStorage.clear()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('手术申请：创建、安全核查完成与开始手术双人签名', async () => {
    const surgery = record({
      record_id: 'IREC_SURG',
      business_no: 'SURG_1',
      status: 'PREPARED',
      version: 4,
      priority: 'URGENT',
      data_json: JSON.stringify({
        request_kind: 'SURGERY',
        procedure_name: '腹腔镜阑尾切除术',
        site: '右下腹',
        side: 'RIGHT',
        lead_surgeon_id: 'DOC_001',
        assistant_ids: ['DOC_002'],
        anesthesia_method: '全身麻醉',
        urgency: 'URGENT',
        planned_at_ms: Date.now() + 3600000
      })
    })
    const consult = record({
      record_id: 'IREC_CONSULT',
      business_no: 'CONS_1',
      data_json: JSON.stringify({ request_kind: 'CONSULT', target_department: '心内科' })
    })
    const consent = record({
      record_id: 'CONSENT_1',
      resource_type: 'INFORMED_CONSENT',
      status: 'CONFIRMED',
      data_json: JSON.stringify({ consent_type: 'SURGERY', procedure_code: 'APPENDECTOMY', title: '阑尾切除知情同意' })
    })
    const check = record({
      record_id: 'CHK_1',
      resource_type: 'SURGERY_SAFETY_CHECK',
      status: 'PENDING',
      source_type: 'CLINICAL_REQUEST',
      source_id: 'IREC_SURG',
      data_json: '{}'
    })
    api.listDoctorRecords.mockImplementation(async ({ resource_type }) => {
      if (resource_type === 'CLINICAL_REQUEST') return { records: [surgery, consult] }
      if (resource_type === 'SURGERY_SAFETY_CHECK') return { records: [check] }
      if (resource_type === 'INFORMED_CONSENT') return { records: [consent] }
      return { records: [] }
    })
    api.createDoctorSurgery.mockResolvedValue({ surgery: record({ record_id: 'IREC_NEW_SURG' }) })

    const wrapper = mountComponent(ClinicalSurgeryPanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('腹腔镜阑尾切除术')
    expect(wrapper.text()).not.toContain('心内科')
    expect(wrapper.text()).toContain('已确认手术知情同意 1 份')

    await findButton(wrapper, '创建手术申请').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '创建手术申请')
    await findFormInput(createDialog, '手术名称（必填）').setValue('腹腔镜胆囊切除术')
    await findFormInput(createDialog, '手术部位（必填）').setValue('右上腹')
    await findFormInput(createDialog, '主刀医生 ID（必填）').setValue('DOC_001')
    await findFormInput(createDialog, '助手医生 ID（可选，逗号或换行分隔）').setValue('DOC_002, DOC_003')
    await findFormInput(createDialog, '麻醉方式（必填）').setValue('全身麻醉')
    await findFormInput(createDialog, '手术指征 / 原因（必填）').setValue('胆囊结石伴慢性胆囊炎')
    await findButton(createDialog, '提交手术申请').trigger('click')
    await flushPromises()
    expect(api.createDoctorSurgery).toHaveBeenCalledTimes(1)
    expect(api.createDoctorSurgery.mock.calls[0][0]).toEqual({
      encounter_no: 'ENC_1',
      procedure_name: '腹腔镜胆囊切除术',
      site: '右上腹',
      side: 'RIGHT',
      lead_surgeon_id: 'DOC_001',
      assistant_ids: ['DOC_002', 'DOC_003'],
      anesthesia_method: '全身麻醉',
      urgency: 'NORMAL',
      preparation_json: '{}',
      reason: '胆囊结石伴慢性胆囊炎'
    })

    await findButton(wrapper, '状态转换').trigger('click')
    await flushPromises()
    const transitionDialog = findDialog(wrapper, '手术状态转换')
    expect(transitionDialog.text()).toContain('开始手术')
    await findFormInput(transitionDialog, '独立第二执行者医生 ID（必填）').setValue('DOC_002')
    await findFormInput(transitionDialog, '操作原因（必填）').setValue('三方核查完成，开始手术')
    await findButton(transitionDialog, '确认执行').trigger('click')
    await flushPromises()
    expect(api.transitionDoctorSurgery).toHaveBeenCalledWith('IREC_SURG', {
      action: 'START',
      reason: '三方核查完成，开始手术',
      expected_version: 4,
      secondary_actor_id: 'DOC_002'
    })

    await findButton(wrapper, '完成核查').trigger('click')
    await flushPromises()
    const checkDialog = findDialog(wrapper, '完成手术安全核查')
    expect(checkDialog.text()).toContain('CONSENT_1')
    await checkAllCheckboxes(checkDialog)
    await findFormInput(checkDialog, '独立第二执行者医生 ID（必填）').setValue('DOC_002')
    await findFormInput(checkDialog, '核查原因（必填）').setValue('术前三方核查完成')
    await findButton(checkDialog, '确认完成核查').trigger('click')
    await flushPromises()
    expect(api.transitionDoctorRecord).toHaveBeenCalledWith('CHK_1', {
      action: 'COMPLETE',
      expected_version: 1,
      reason: '术前三方核查完成',
      secondary_actor_id: 'DOC_002',
      data_json: JSON.stringify({
        identity_confirmed: true,
        site_confirmed: true,
        procedure_confirmed: true,
        anesthesia_confirmed: true,
        consent_record_id: 'CONSENT_1'
      })
    })
    wrapper.unmount()
  })

  it('所有手术均为 CANCELLED/CLOSED 时禁用登记安全核查按钮且不打开空弹窗', async () => {
    const cancelled = record({
      record_id: 'IREC_SURG_CANCEL',
      status: 'CANCELLED',
      data_json: JSON.stringify({ request_kind: 'SURGERY', procedure_name: '已取消手术' })
    })
    const closed = record({
      record_id: 'IREC_SURG_CLOSED',
      status: 'CLOSED',
      data_json: JSON.stringify({ request_kind: 'SURGERY', procedure_name: '已关闭手术' })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [] })
    const wrapper = mountComponent(ClinicalSurgerySafetyPanel, {
      encounter,
      surgeries: [cancelled, closed],
      disabled: false
    })
    await flushPromises()
    const createButton = findButton(wrapper, '登记安全核查')
    expect(createButton).toBeTruthy()
    expect(createButton.attributes('disabled')).toBeDefined()
    await createButton.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.el-dialog').some((dialog) => dialog.text().includes('登记手术安全核查'))).toBe(false)
    wrapper.unmount()
  })

  it('手术安全核查无已确认知情同意时提示阻断', async () => {
    const surgery = record({ record_id: 'IREC_SURG', status: 'PREPARED', data_json: '{"request_kind":"SURGERY","procedure_name":"手术"}' })
    const check = record({
      record_id: 'CHK_1',
      resource_type: 'SURGERY_SAFETY_CHECK',
      status: 'PENDING',
      source_id: 'IREC_SURG',
      data_json: '{}'
    })
    api.listDoctorRecords.mockImplementation(async ({ resource_type }) => {
      if (resource_type === 'SURGERY_SAFETY_CHECK') return { records: [check] }
      return { records: [] }
    })
    const wrapper = mountComponent(ClinicalSurgerySafetyPanel, {
      encounter,
      surgeries: [surgery],
      disabled: false
    })
    await flushPromises()
    await findButton(wrapper, '完成核查').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '完成手术安全核查')
    expect(dialog.text()).toContain('尚无已确认的手术知情同意')
    await checkAllCheckboxes(dialog)
    await findFormInput(dialog, '独立第二执行者医生 ID（必填）').setValue('DOC_002')
    await findFormInput(dialog, '核查原因（必填）').setValue('核查完成')
    await findButton(dialog, '确认完成核查').trigger('click')
    await flushPromises()
    expect(dialog.text()).toContain('请选择已确认的手术知情同意记录')
    expect(api.transitionDoctorRecord).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('手术安全核查存在多份已确认知情同意时不默认选中，必须显式核对选择', async () => {
    const surgery = record({
      record_id: 'IREC_SURG_MULTI',
      status: 'PREPARED',
      data_json: JSON.stringify({
        request_kind: 'SURGERY',
        procedure_name: '腹腔镜阑尾切除术',
        procedure_code: 'APPENDECTOMY'
      })
    })
    const consentA = record({
      record_id: 'CONSENT_A',
      resource_type: 'INFORMED_CONSENT',
      status: 'CONFIRMED',
      data_json: JSON.stringify({
        consent_type: 'SURGERY',
        procedure_code: 'APPENDECTOMY',
        title: '阑尾切除知情同意'
      })
    })
    const consentB = record({
      record_id: 'CONSENT_B',
      resource_type: 'INFORMED_CONSENT',
      status: 'CONFIRMED',
      data_json: JSON.stringify({
        consent_type: 'SURGERY',
        procedure_code: 'CHOLECYSTECTOMY',
        title: '胆囊切除知情同意'
      })
    })
    const check = record({
      record_id: 'CHK_MULTI',
      resource_type: 'SURGERY_SAFETY_CHECK',
      status: 'PENDING',
      source_type: 'CLINICAL_REQUEST',
      source_id: 'IREC_SURG_MULTI',
      data_json: '{}'
    })
    api.listDoctorRecords.mockImplementation(async ({ resource_type }) => {
      if (resource_type === 'SURGERY_SAFETY_CHECK') return { records: [check] }
      if (resource_type === 'INFORMED_CONSENT') return { records: [consentA, consentB] }
      return { records: [] }
    })
    api.transitionDoctorRecord.mockResolvedValue({ record: { ...check, status: 'COMPLETED', version: 2 } })

    const wrapper = mountComponent(ClinicalSurgerySafetyPanel, {
      encounter,
      surgeries: [surgery],
      disabled: false
    })
    await flushPromises()
    expect(wrapper.text()).toContain('已确认手术知情同意 2 份')
    await findButton(wrapper, '完成核查').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '完成手术安全核查')
    expect(dialog.text()).toContain('多份已确认手术知情同意')
    const consentOptionLabels = wrapper
      .findAllComponents({ name: 'ElOption' })
      .map((option) => String(option.props('label') || ''))
    expect(consentOptionLabels.some((label) => label.includes('CONSENT_A') && label.includes('APPENDECTOMY'))).toBe(true)
    expect(consentOptionLabels.some((label) => label.includes('CONSENT_B') && label.includes('CHOLECYSTECTOMY'))).toBe(true)
    const consentSelect = dialog.findComponent(ElSelect)
    expect(consentSelect.props('modelValue')).toBe('')

    await checkAllCheckboxes(dialog)
    await findFormInput(dialog, '独立第二执行者医生 ID（必填）').setValue('DOC_002')
    await findFormInput(dialog, '核查原因（必填）').setValue('术前核对术式')
    await findButton(dialog, '确认完成核查').trigger('click')
    await flushPromises()
    expect(dialog.text()).toContain('请选择已确认的手术知情同意记录')
    expect(api.transitionDoctorRecord).not.toHaveBeenCalled()

    consentSelect.vm.$emit('update:modelValue', 'CONSENT_B')
    await flushPromises()
    await findButton(dialog, '确认完成核查').trigger('click')
    await flushPromises()
    expect(api.transitionDoctorRecord).toHaveBeenCalledTimes(1)
    const payload = api.transitionDoctorRecord.mock.calls[0][1]
    expect(JSON.parse(payload.data_json).consent_record_id).toBe('CONSENT_B')
    wrapper.unmount()
  })

  it('输血申请：创建、发血并记录输注过程观察', async () => {
    const transfusion = record({
      record_id: 'IREC_TRANS',
      status: 'CROSSMATCHED',
      version: 3,
      priority: 'URGENT',
      data_json: JSON.stringify({
        request_kind: 'TRANSFUSION',
        blood_type: 'A+',
        product_type: 'RBC',
        quantity: 2,
        crossmatch_required: true,
        urgency: 'URGENT',
        indication: '急性失血性贫血',
        expected_due_at_ms: Date.now() + 3600000,
        crossmatch_result: '主侧相容'
      })
    })
    api.listDoctorRecords.mockImplementation(async ({ resource_type }) => {
      if (resource_type === 'CLINICAL_REQUEST') return { records: [transfusion] }
      return { records: [] }
    })
    api.createDoctorTransfusion.mockResolvedValue({ transfusion: record({ record_id: 'IREC_TRANS_NEW' }) })
    api.transitionDoctorTransfusion.mockResolvedValue({ transfusion: { ...transfusion, status: 'ISSUED', version: 4 } })

    const wrapper = mountComponent(ClinicalTransfusionPanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('悬浮红细胞')
    expect(wrapper.text()).toContain('主侧相容')

    await findButton(wrapper, '创建输血申请').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '创建输血申请')
    await findFormInput(createDialog, '患者血型（必填）').setValue('B+')
    await setDatePicker(wrapper, new Date(Date.now() + 7200000))
    await findFormInput(createDialog, '输血指征（必填）').setValue('术中失血过多')
    await findButton(createDialog, '提交输血申请').trigger('click')
    await flushPromises()
    expect(api.createDoctorTransfusion).toHaveBeenCalledTimes(1)
    const createPayload = api.createDoctorTransfusion.mock.calls[0][0]
    expect(createPayload).toMatchObject({
      encounter_no: 'ENC_1',
      blood_type: 'B+',
      product_type: 'RBC',
      quantity: 1,
      crossmatch_required: true,
      urgency: 'NORMAL',
      indication: '术中失血过多'
    })
    expect(createPayload.expected_due_at_ms).toBeGreaterThan(Date.now())

    await findButton(wrapper, '状态转换').trigger('click')
    await flushPromises()
    const transitionDialog = findDialog(wrapper, '输血状态转换')
    expect(transitionDialog.text()).toContain('发血')
    await findFormInput(transitionDialog, '血袋编号（必填）').setValue('BB-20261227-001')
    await setDatePicker(wrapper, new Date(Date.now() + 86400000))
    await findFormInput(transitionDialog, '操作原因（必填）').setValue('血库完成发血')
    await findButton(transitionDialog, '确认执行').trigger('click')
    await flushPromises()
    expect(api.transitionDoctorTransfusion).toHaveBeenCalledTimes(1)
    const [transId, transPayload] = api.transitionDoctorTransfusion.mock.calls[0]
    expect(transId).toBe('IREC_TRANS')
    expect(transPayload).toMatchObject({
      action: 'ISSUE',
      reason: '血库完成发血',
      expected_version: 3,
      blood_bag_no: 'BB-20261227-001',
      quantity: 2
    })
    expect(JSON.parse(transPayload.data_json)).toHaveProperty('product_expiry')

    const transfusing = {
      ...transfusion,
      status: 'TRANSFUSING',
      version: 5,
      data_json: JSON.stringify({
        ...JSON.parse(transfusion.data_json),
        blood_bag_no: 'BB-20261227-001',
        issued_quantity: 2,
        process_entries: []
      })
    }
    api.listDoctorRecords.mockImplementation(async ({ resource_type }) => (
      resource_type === 'CLINICAL_REQUEST' ? { records: [transfusing] } : { records: [] }
    ))
    await findButton(wrapper, '刷新').trigger('click')
    await flushPromises()
    await findButton(wrapper, '记录输注过程').trigger('click')
    await flushPromises()
    const processDialog = findDialog(wrapper, '记录输血过程观察')
    await findFormInput(processDialog, '观察内容（必填）').setValue('滴注顺畅，无寒战发热')
    await findButton(processDialog, '保存过程记录').trigger('click')
    await flushPromises()
    expect(api.appendDoctorTransfusionProcess).toHaveBeenCalledWith('IREC_TRANS', {
      observed_at_ms: expect.any(Number),
      infusion_rate_ml_min: 60,
      remaining_volume_ml: 400,
      vital_signs_json: '{"hr":80,"bp":"120/80","spo2":98}',
      content: '滴注顺畅，无寒战发热',
      expected_version: 5
    })
    wrapper.unmount()
  })

  it('抢救记录：启动、补录经过并结束复核', async () => {
    const rescue = record({
      record_id: 'IREC_RESCUE',
      resource_type: 'RESCUE',
      business_no: 'RESCUE_1',
      status: 'IN_PROGRESS',
      version: 2,
      priority: 'RESCUE',
      data_json: JSON.stringify({
        reason: '突发心跳呼吸骤停',
        team_ids: ['DOC_001', 'DOC_002'],
        started_at_ms: Date.now() - 60000,
        entries: []
      })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [rescue] })
    api.createDoctorRescue.mockResolvedValue({ rescue: record({ record_id: 'IREC_RESCUE_NEW', resource_type: 'RESCUE' }) })
    api.appendDoctorRescueEntry.mockResolvedValue({ rescue: { ...rescue, version: 3 } })
    api.completeDoctorRescue.mockResolvedValue({ rescue: { ...rescue, status: 'COMPLETED', version: 4 } })

    const wrapper = mountComponent(ClinicalRescuePanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('突发心跳呼吸骤停')
    expect(wrapper.text()).toContain('DOC_001、DOC_002')

    await findButton(wrapper, '启动抢救').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '启动抢救')
    await findFormInput(createDialog, '参与抢救团队医生 ID（必填，逗号或换行分隔）').setValue('DOC_001, DOC_002')
    await findFormInput(createDialog, '抢救原因（必填）').setValue('突发意识丧失')
    await findFormInput(createDialog, '初始评估与抢救措施（必填）').setValue('立即胸外按压并开放气道')
    await findButton(createDialog, '确认启动抢救').trigger('click')
    await flushPromises()
    expect(api.createDoctorRescue).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      reason: '突发意识丧失',
      team_ids: ['DOC_001', 'DOC_002'],
      started_at_ms: expect.any(Number),
      initial_json: JSON.stringify({ note: '立即胸外按压并开放气道' })
    })

    await findButton(wrapper, '补录经过').trigger('click')
    await flushPromises()
    const entryDialog = findDialog(wrapper, '补录抢救经过')
    await findFormInput(entryDialog, '参与抢救医生 ID（必填，逗号或换行分隔）').setValue('DOC_002')
    await findFormInput(entryDialog, '抢救经过内容（必填）').setValue('静脉推注肾上腺素 1 mg，继续胸外按压')
    await findButton(entryDialog, '保存抢救经过').trigger('click')
    await flushPromises()
    expect(api.appendDoctorRescueEntry).toHaveBeenCalledWith('IREC_RESCUE', {
      occurred_at_ms: expect.any(Number),
      participant_ids: ['DOC_002'],
      content_json: JSON.stringify({ note: '静脉推注肾上腺素 1 mg，继续胸外按压' }),
      expected_version: 2
    })

    await findButton(wrapper, '结束抢救').trigger('click')
    await flushPromises()
    const completeDialog = findDialog(wrapper, '结束抢救并复核')
    await findFormInput(completeDialog, '抢救转归（必填）').setValue('ROSC')
    await findFormInput(completeDialog, '参与复核医生 ID（必填，至少 1 名，逗号或换行分隔）').setValue('DOC_002')
    await findFormInput(completeDialog, '抢救总结（必填）').setValue('恢复自主循环，转 ICU 继续治疗')
    await findButton(completeDialog, '确认结束并复核').trigger('click')
    await flushPromises()
    expect(api.completeDoctorRescue).toHaveBeenCalledWith('IREC_RESCUE', {
      ended_at_ms: expect.any(Number),
      outcome: 'ROSC',
      reviewer_ids: ['DOC_002'],
      summary: '恢复自主循环，转 ICU 继续治疗',
      expected_version: 2
    })
    wrapper.unmount()
  })
})
