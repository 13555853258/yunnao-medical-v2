import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElDatePicker, ElOption } from 'element-plus'

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/inpatient'
import { doctorProfileKey, doctorProfileTokenKey, doctorTokenKey } from '@/api/caseAssistantGateway'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import ClinicalVerbalOrderPanel from '@/views/case-assistant/components/ClinicalVerbalOrderPanel.vue'
import ClinicalMedReconPanel from '@/views/case-assistant/components/ClinicalMedReconPanel.vue'
import ClinicalOrderSetPanel from '@/views/case-assistant/components/ClinicalOrderSetPanel.vue'
import ClinicalCpoePanel from '@/views/case-assistant/components/ClinicalCpoePanel.vue'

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
  useCaseAssistantStore().restoreDoctor()
  return mount(component, {
    props,
    global: { plugins: [pinia, ElementPlus] }
  })
}

function findFormItem(root, label) {
  const item = root.findAll('.el-form-item').find((formItem) => {
    const labelEl = formItem.find('.el-form-item__label')
    return labelEl.exists() && labelEl.text().trim() === label
  })
  if (!item) throw new Error(`找不到表单项：${label}`)
  return item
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

function record(overrides) {
  return {
    record_id: 'IREC_1',
    resource_type: 'MEDICATION_ORDER',
    business_no: 'BIZ_1',
    encounter_no: 'ENC_1',
    status: 'PENDING_CONFIRMATION',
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

describe('便捷医嘱：口头医嘱、用药重整与医嘱套餐', () => {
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
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-token')
    sessionStorage.setItem(
      doctorProfileKey,
      JSON.stringify({ doctor_id: 'DOC_001', name: '张文远', department: '呼吸内科' })
    )
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('口头/代录医嘱：仅展示 verbal_order 记录，可录入并确认', async () => {
    const verbal = record({
      record_id: 'IREC_V',
      business_no: 'VERBAL_1',
      status: 'PENDING_CONFIRMATION',
      version: 1,
      priority: 'URGENT',
      data_json: JSON.stringify({
        verbal_order: true,
        drug_name: '肾上腺素注射液',
        dose: '1 mg',
        route: 'IV',
        frequency: 'st',
        boxes: 1,
        ordered_by_doctor_id: 'DOC_001',
        recorded_by_actor_id: 'DOC_002',
        verbal_order_reason: '抢救期间口头下达',
        confirmation_due_at_ms: Date.now() + 3600000,
        confirmed_by_doctor_id: ''
      })
    })
    const normal = record({
      record_id: 'IREC_NORMAL',
      business_no: 'MED_1',
      status: 'SUBMITTED',
      data_json: JSON.stringify({ drug_name: '二甲双胍缓释片', dose: '0.5 g', route: 'PO', frequency: 'qd', boxes: 1 })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [verbal, normal] })
    api.createDoctorVerbalOrder.mockResolvedValue({ order: record({ record_id: 'IREC_V_NEW' }) })
    api.confirmDoctorVerbalOrder.mockResolvedValue({ order: { ...verbal, status: 'SUBMITTED', version: 2 } })

    const wrapper = mountComponent(ClinicalVerbalOrderPanel, { encounter })
    await flushPromises()
    expect(api.listDoctorRecords).toHaveBeenCalledWith({
      resource_type: 'MEDICATION_ORDER',
      limit: 100,
      offset: 0,
      encounter_no: 'ENC_1'
    })
    expect(wrapper.text()).toContain('肾上腺素注射液')
    expect(wrapper.text()).not.toContain('二甲双胍缓释片')
    expect(wrapper.text()).toContain('尚未由下达医生确认')

    await findButton(wrapper, '录入代录 / 口头医嘱').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '录入代录 / 口头医嘱')
    await findFormInput(createDialog, '下达医生工号（必填，仅该医生可确认）').setValue('DOC_002')
    await setDatePicker(wrapper, new Date(Date.now() + 3600000))
    await findFormInput(createDialog, '口头/代录原因（必填）').setValue('夜间抢救口头下达')
    await findFormInput(createDialog, '药品名称（必填，需在药房目录中）').setValue('阿莫西林胶囊')
    await findFormInput(createDialog, '单次剂量（必填，含正数）').setValue('0.5 g')
    await findFormInput(createDialog, '频次（必填）').setValue('tid')
    await findButton(createDialog, '提交待确认医嘱').trigger('click')
    await flushPromises()
    expect(api.createDoctorVerbalOrder).toHaveBeenCalledTimes(1)
    const createPayload = api.createDoctorVerbalOrder.mock.calls[0][0]
    expect(createPayload).toMatchObject({
      encounter_no: 'ENC_1',
      ordered_doctor_id: 'DOC_002',
      urgency: 'NORMAL',
      reason: '夜间抢救口头下达'
    })
    expect(createPayload.confirmation_due_at_ms).toBeGreaterThan(Date.now())
    expect(JSON.parse(createPayload.data_json)).toEqual({
      drug_name: '阿莫西林胶囊',
      dose: '0.5 g',
      route: 'PO',
      frequency: 'tid',
      boxes: 1
    })

    await findButton(wrapper, '确认口头医嘱').trigger('click')
    await flushPromises()
    const confirmDialog = findDialog(wrapper, '确认口头 / 代录医嘱')
    await findFormInput(confirmDialog, '确认原因（必填）').setValue('已与下达医生核对无误')
    await findButton(confirmDialog, '确认医嘱').trigger('click')
    await flushPromises()
    expect(api.confirmDoctorVerbalOrder).toHaveBeenCalledWith('IREC_V', {
      expected_version: 1,
      reason: '已与下达医生核对无误'
    })
    wrapper.unmount()
  })

  it('用药重整：创建草稿条目并按版本确认', async () => {
    let created = false
    const draft = record({
      record_id: 'IREC_MR',
      resource_type: 'MEDICATION_RECONCILIATION',
      business_no: 'MREC_1',
      status: 'DRAFT',
      version: 1,
      data_json: JSON.stringify({
        reason: '入院用药重整',
        created_by: 'DOC_001',
        items: [{ drug_name: '阿司匹林肠溶片', source: '院外', decision: 'CONTINUE', continue: true, notes: '长期服用' }]
      })
    })
    api.listDoctorRecords.mockImplementation(async () => ({ records: created ? [draft] : [] }))
    api.createDoctorMedicationReconciliation.mockImplementation(async () => {
      created = true
      return { reconciliation: draft }
    })
    api.confirmDoctorMedicationReconciliation.mockResolvedValue({
      reconciliation: { ...draft, status: 'CONFIRMED', version: 2 }
    })

    const wrapper = mountComponent(ClinicalMedReconPanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('暂无用药重整记录')

    await findButton(wrapper, '创建用药重整').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '创建用药重整')
    await findFormInput(createDialog, '重整原因（必填）').setValue('入院用药重整')
    await findFormInput(createDialog, '药品名称（必填）').setValue('阿司匹林肠溶片')
    await findFormInput(createDialog, '来源（必填，如院外/门诊/既往住院）').setValue('院外')
    await findFormInput(createDialog, '备注（可选）').setValue('长期服用')
    await findButton(createDialog, '保存用药重整草稿').trigger('click')
    await flushPromises()
    expect(api.createDoctorMedicationReconciliation).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      items_json: JSON.stringify([
        { drug_name: '阿司匹林肠溶片', source: '院外', decision: 'CONTINUE', continue: true, notes: '长期服用' }
      ]),
      reason: '入院用药重整'
    })
    expect(wrapper.text()).toContain('阿司匹林肠溶片（院外）→ 继续使用')

    await findButton(wrapper, '确认用药重整').trigger('click')
    await flushPromises()
    const confirmDialog = findDialog(wrapper, '确认用药重整')
    await findFormInput(confirmDialog, '确认原因（必填）').setValue('已与患者核对全部长期用药')
    await findButton(confirmDialog, '确认重整').trigger('click')
    await flushPromises()
    expect(api.confirmDoctorMedicationReconciliation).toHaveBeenCalledWith('IREC_MR', {
      expected_version: 1,
      reason: '已与患者核对全部长期用药'
    })
    wrapper.unmount()
  })

  it('医嘱套餐：发布模板并展开到当前住院周期', async () => {
    let appliedFlag = false
    const template = record({
      record_id: 'IREC_TPL',
      resource_type: 'ORDER_SET',
      business_no: 'OSET_1',
      encounter_no: '',
      status: 'PUBLISHED',
      version: 1,
      source_type: 'CONFIG',
      source_id: 'order_set_template',
      data_json: JSON.stringify({
        template_only: true,
        name: '社区获得性肺炎套餐',
        items: [{ resource_type: 'ORDER', priority: 'NORMAL', order_data: { order_kind: 'LONG_TERM', content: '监测体温 q4h', summary: '监测体温 q4h' } }]
      })
    })
    const appliedParent = record({
      record_id: 'IREC_OS_APP',
      resource_type: 'ORDER_SET',
      business_no: 'OSAPP_1',
      status: 'SUBMITTED',
      version: 1,
      source_type: 'ORDER_SET_TEMPLATE',
      source_id: 'IREC_TPL',
      data_json: template.data_json
    })
    const appliedChild = record({
      record_id: 'IREC_OS_CHILD',
      resource_type: 'ORDER',
      business_no: 'OSITEM_1_1',
      status: 'SUBMITTED',
      version: 1,
      source_type: 'ORDER_SET',
      source_id: 'IREC_OS_APP',
      data_json: '{"content":"监测体温 q4h"}'
    })
    api.listDoctorRecords.mockImplementation(async () => ({ records: appliedFlag ? [appliedParent] : [] }))
    api.createDoctorOrderSetTemplate.mockResolvedValue({ template })
    api.applyDoctorOrderSet.mockImplementation(async () => {
      appliedFlag = true
      return { records: [appliedParent, appliedChild] }
    })

    const wrapper = mountComponent(ClinicalOrderSetPanel, { encounter })
    await flushPromises()
    expect(api.listDoctorRecords).toHaveBeenCalledWith({
      resource_type: 'ORDER_SET',
      limit: 100,
      offset: 0,
      encounter_no: 'ENC_1'
    })
    expect(wrapper.text()).toContain('本会话尚未创建模板')
    expect(wrapper.text()).toContain('暂无已展开的医嘱套餐')

    await findButton(wrapper, '创建医嘱套餐模板').trigger('click')
    await flushPromises()
    const templateDialog = findDialog(wrapper, '创建医嘱套餐模板')
    const itemTypeOptions = wrapper
      .findAllComponents(ElOption)
      .map((option) => option.props('value'))
      .filter((value) => ['ORDER', 'MEDICATION_ORDER', 'CLINICAL_REQUEST'].includes(value))
    expect(itemTypeOptions).toEqual(['ORDER', 'MEDICATION_ORDER'])
    expect(itemTypeOptions).not.toContain('CLINICAL_REQUEST')
    await findFormInput(templateDialog, '套餐名称（必填）').setValue('社区获得性肺炎套餐')
    await findFormInput(templateDialog, '医嘱内容（必填）').setValue('监测体温 q4h')
    await findButton(templateDialog, '发布套餐模板').trigger('click')
    await flushPromises()
    expect(api.createDoctorOrderSetTemplate).toHaveBeenCalledWith({
      name: '社区获得性肺炎套餐',
      items_json: JSON.stringify([
        {
          resource_type: 'ORDER',
          priority: 'NORMAL',
          order_data: { order_kind: 'LONG_TERM', content: '监测体温 q4h', summary: '监测体温 q4h' }
        }
      ])
    })
    expect(wrapper.text()).toContain('IREC_TPL')

    await findButton(wrapper, '用于本次展开').trigger('click')
    await flushPromises()
    const applyDialog = findDialog(wrapper, '展开医嘱套餐')
    expect(applyDialog.text()).toContain('社区获得性肺炎套餐')
    await findButton(applyDialog, '确认展开').trigger('click')
    await flushPromises()
    expect(api.applyDoctorOrderSet).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      template_record_id: 'IREC_TPL'
    })
    expect(wrapper.text()).toContain('最近一次展开返回 2 条记录')
    expect(wrapper.find('.ca-hint').text()).toContain('最近一次展开返回 2 条记录')
    expect(wrapper.text()).toContain('社区获得性肺炎套餐')
    expect(wrapper.text()).toContain('本次住院已展开的套餐（1）')
    wrapper.unmount()
  })

  it('含临床申请的旧套餐模板在列表显示警示，展开被阻止且不调用 applyDoctorOrderSet', async () => {
    const oldTemplate = record({
      record_id: 'IREC_OLD_TPL',
      resource_type: 'ORDER_SET',
      business_no: 'OSET_OLD',
      encounter_no: '',
      status: 'PUBLISHED',
      version: 1,
      source_type: 'CONFIG',
      source_id: 'order_set_template',
      data_json: JSON.stringify({
        template_only: true,
        name: '旧检查套餐',
        items: [
          {
            resource_type: ' clinical_request ',
            priority: 'NORMAL',
            order_data: { request_kind: 'LAB', items: ['血常规'], summary: '血常规检查' }
          }
        ]
      })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [] })
    // 模拟旧版本已发布在本会话中的模板（新建弹窗本身已禁止构造 CLINICAL_REQUEST 条目）
    api.createDoctorOrderSetTemplate.mockResolvedValue({ template: oldTemplate })

    const wrapper = mountComponent(ClinicalOrderSetPanel, { encounter })
    await flushPromises()
    await findButton(wrapper, '创建医嘱套餐模板').trigger('click')
    await flushPromises()
    const templateDialog = findDialog(wrapper, '创建医嘱套餐模板')
    await findFormInput(templateDialog, '套餐名称（必填）').setValue('旧检查套餐')
    await findFormInput(templateDialog, '医嘱内容（必填）').setValue('监测体温 q4h')
    await findButton(templateDialog, '发布套餐模板').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('IREC_OLD_TPL')
    expect(wrapper.text()).toContain('含临床申请条目，禁止展开')

    await findButton(wrapper, '用于本次展开').trigger('click')
    await flushPromises()
    const applyDialog = findDialog(wrapper, '展开医嘱套餐')
    expect(applyDialog.text()).toContain('临床申请条目')
    expect(applyDialog.text()).not.toContain('CLINICAL_REQUEST')
    await findButton(applyDialog, '确认展开').trigger('click')
    await flushPromises()
    expect(api.applyDoctorOrderSet).not.toHaveBeenCalled()
    expect(applyDialog.text()).toContain('该模板包含临床申请条目')
    wrapper.unmount()
  })

  it('口头医嘱仅下达医生本人可见确认按钮，非本人显示提示，缺失下达医生字段时兼容展示', async () => {
    const mine = record({
      record_id: 'IREC_V_MINE',
      business_no: 'VERBAL_MINE',
      status: 'PENDING_CONFIRMATION',
      data_json: JSON.stringify({
        verbal_order: true,
        drug_name: '阿莫西林胶囊',
        ordered_by_doctor_id: 'DOC_001'
      })
    })
    const other = record({
      record_id: 'IREC_V_OTHER',
      business_no: 'VERBAL_OTHER',
      status: 'PENDING_CONFIRMATION',
      data_json: JSON.stringify({
        verbal_order: true,
        drug_name: '头孢呋辛酯片',
        ordered_by_doctor_id: 'DOC_002'
      })
    })
    const legacy = record({
      record_id: 'IREC_V_LEGACY',
      business_no: 'VERBAL_LEGACY',
      status: 'PENDING_CONFIRMATION',
      data_json: JSON.stringify({ verbal_order: true, drug_name: '左氧氟沙星片' })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [mine, other, legacy] })

    const wrapper = mountComponent(ClinicalVerbalOrderPanel, { encounter })
    await flushPromises()
    const rows = wrapper.findAll('.el-table__row')
    expect(rows).toHaveLength(3)
    expect(rows[0].text()).toContain('确认口头医嘱')
    expect(rows[1].text()).toContain('仅下达医生本人可确认')
    expect(rows[1].text()).not.toContain('确认口头医嘱')
    expect(rows[2].text()).toContain('确认口头医嘱')
    expect(wrapper.findAll('button').filter((button) => button.text().trim() === '确认口头医嘱')).toHaveLength(2)
    wrapper.unmount()

    sessionStorage.setItem(doctorTokenKey, 'doctor-b-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-b-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_002', name: '李医生' }))
    api.listDoctorRecords.mockResolvedValue({ records: [mine] })
    const otherDoctorWrapper = mountComponent(ClinicalVerbalOrderPanel, { encounter })
    await flushPromises()
    expect(otherDoctorWrapper.text()).toContain('仅下达医生本人可确认')
    expect(findButton(otherDoctorWrapper, '确认口头医嘱')).toBeFalsy()
    otherDoctorWrapper.unmount()
  })

  it('便捷医嘱容器显示三个子页签', async () => {
    api.listDoctorRecords.mockResolvedValue({ records: [] })
    const wrapper = mountComponent(ClinicalCpoePanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('口头医嘱 / 代录')
    expect(wrapper.text()).toContain('用药重整')
    expect(wrapper.text()).toContain('医嘱套餐')
    expect(wrapper.text()).toContain('暂无口头/代录医嘱')
    wrapper.unmount()
  })
})
