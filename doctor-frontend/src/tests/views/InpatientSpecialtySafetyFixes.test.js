import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/inpatient'
import ClinicalTransfusionSafetyPanel from '@/views/case-assistant/components/ClinicalTransfusionSafetyPanel.vue'
import { useSpecialtyRecords } from '@/views/case-assistant/useSpecialtyRecords'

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
  return mount(component, {
    props,
    global: { plugins: [ElementPlus] }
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

async function checkAllCheckboxes(dialog) {
  const boxes = dialog.findAll('.el-checkbox input[type="checkbox"]')
  for (const box of boxes) {
    await box.setValue(true)
  }
  await flushPromises()
}

function transfusion(overrides) {
  return {
    record_id: 'IREC_TRANS',
    resource_type: 'CLINICAL_REQUEST',
    business_no: 'TRANS_1',
    encounter_no: 'ENC_1',
    status: 'ISSUED',
    version: 4,
    priority: 'NORMAL',
    source_type: '',
    source_id: '',
    effective_at_ms: 1700000000000,
    updated_at_ms: 1700000000000,
    data_json: JSON.stringify({
      request_kind: 'TRANSFUSION',
      product_type: 'RBC',
      quantity: 2,
      blood_bag_no: 'BB-20261227-001'
    }),
    ...overrides
  }
}

function bloodCheck(overrides) {
  return {
    record_id: 'CHK_1',
    resource_type: 'BLOOD_PRODUCT_CHECK',
    business_no: 'BLOODCHK_1',
    encounter_no: 'ENC_1',
    status: 'PENDING',
    version: 1,
    priority: 'NORMAL',
    source_type: 'CLINICAL_REQUEST',
    source_id: 'IREC_TRANS',
    effective_at_ms: 1700000000000,
    updated_at_ms: 1700000000000,
    data_json: '{}',
    ...overrides
  }
}

function listRecord(index, kind = 'LAB') {
  return {
    record_id: `R_${index}`,
    resource_type: 'CLINICAL_REQUEST',
    business_no: `BIZ_${index}`,
    encounter_no: 'ENC_1',
    status: 'REQUESTED',
    version: 1,
    priority: 'NORMAL',
    source_type: '',
    source_id: '',
    effective_at_ms: 1700000000000,
    updated_at_ms: 1700000000000,
    data_json: JSON.stringify({ request_kind: kind })
  }
}

describe('输血核对绑定规则与专科列表完整分页', () => {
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
    api.listDoctorRecords.mockResolvedValue({ records: [] })
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('未发血或无血袋号的输血申请不可登记核对，也不能完成核对', async () => {
    const requested = transfusion({
      record_id: 'IREC_REQ',
      status: 'REQUESTED',
      data_json: JSON.stringify({ request_kind: 'TRANSFUSION', product_type: 'RBC', quantity: 1 })
    })
    const issuedWithoutBag = transfusion({
      record_id: 'IREC_ISSUED_NO_BAG',
      status: 'ISSUED',
      data_json: JSON.stringify({ request_kind: 'TRANSFUSION', product_type: 'RBC', quantity: 1, blood_bag_no: '  ' })
    })
    const pendingCheck = bloodCheck({
      record_id: 'CHK_PENDING_REQ',
      source_id: 'IREC_REQ',
      data_json: JSON.stringify({ note: '历史登记' })
    })
    api.listDoctorRecords.mockImplementation(async ({ resource_type }) => (
      resource_type === 'BLOOD_PRODUCT_CHECK' ? { records: [pendingCheck] } : { records: [] }
    ))

    const wrapper = mountComponent(ClinicalTransfusionSafetyPanel, {
      encounter,
      transfusions: [requested, issuedWithoutBag],
      disabled: false
    })
    await flushPromises()
    expect(wrapper.text()).toContain('当前暂无可登记核对的输血申请')
    const registerButton = findButton(wrapper, '登记输血核对')
    expect(registerButton.attributes('disabled')).toBeDefined()
    await registerButton.trigger('click')
    await flushPromises()
    expect(api.createDoctorRecord).not.toHaveBeenCalled()

    await findButton(wrapper, '完成核对').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '完成输血核对')
    expect(dialog.text()).toContain('绑定的输血申请尚未发血或缺少血袋编号，请先完成发血并取得血袋编号')
    const bagInput = findFormInput(dialog, '血袋编号（绑定发血记录，只读）')
    expect(bagInput.attributes('disabled')).toBeDefined()
    expect(bagInput.element.value).toBe('')
    await findButton(dialog, '确认完成核对').trigger('click')
    await flushPromises()
    expect(dialog.text()).toContain('请先完成发血并取得血袋编号')
    expect(api.transitionDoctorRecord).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('仅可登记 ISSUED 且带血袋号的输血申请', async () => {
    const requested = transfusion({ record_id: 'IREC_REQ', status: 'REQUESTED' })
    const issued = transfusion({ record_id: 'IREC_TRANS' })
    api.createDoctorRecord.mockResolvedValue({ record: bloodCheck({ record_id: 'CHK_NEW', status: 'PENDING' }) })

    const wrapper = mountComponent(ClinicalTransfusionSafetyPanel, {
      encounter,
      transfusions: [requested, issued],
      disabled: false
    })
    await flushPromises()
    const registerButton = findButton(wrapper, '登记输血核对')
    expect(registerButton.attributes('disabled')).toBeUndefined()
    await registerButton.trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '登记输血核对')
    await findButton(dialog, '登记核对单').trigger('click')
    await flushPromises()
    expect(api.createDoctorRecord).toHaveBeenCalledTimes(1)
    expect(api.createDoctorRecord.mock.calls[0][0]).toMatchObject({
      resource_type: 'BLOOD_PRODUCT_CHECK',
      encounter_no: 'ENC_1',
      source_type: 'CLINICAL_REQUEST',
      source_id: 'IREC_TRANS'
    })
    wrapper.unmount()
  })

  it('完成核对时血袋编号锁定为绑定输血申请的发血记录，提交与发血一致', async () => {
    const issued = transfusion({ record_id: 'IREC_TRANS', version: 4 })
    const pendingCheck = bloodCheck({
      record_id: 'CHK_1',
      source_id: 'IREC_TRANS',
      version: 2,
      data_json: JSON.stringify({ blood_bag_no: 'BB-STALE-MISMATCH' })
    })
    api.listDoctorRecords.mockImplementation(async ({ resource_type }) => (
      resource_type === 'BLOOD_PRODUCT_CHECK' ? { records: [pendingCheck] } : { records: [] }
    ))
    api.transitionDoctorRecord.mockResolvedValue({
      record: { ...pendingCheck, status: 'COMPLETED', version: 3 }
    })

    const wrapper = mountComponent(ClinicalTransfusionSafetyPanel, {
      encounter,
      transfusions: [issued],
      disabled: false
    })
    await flushPromises()
    await findButton(wrapper, '完成核对').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '完成输血核对')
    const bagInput = findFormInput(dialog, '血袋编号（绑定发血记录，只读）')
    expect(bagInput.attributes('disabled')).toBeDefined()
    expect(bagInput.element.value).toBe('BB-20261227-001')
    expect(dialog.text()).not.toContain('BB-STALE-MISMATCH')
    await checkAllCheckboxes(dialog)
    await findFormInput(dialog, '独立第二执行者医生 ID（必填）').setValue('DOC_002')
    await findFormInput(dialog, '核对原因（必填）').setValue('输血前双人核对完成')
    await findButton(dialog, '确认完成核对').trigger('click')
    await flushPromises()

    expect(api.transitionDoctorRecord).toHaveBeenCalledTimes(1)
    const [recordId, payload] = api.transitionDoctorRecord.mock.calls[0]
    expect(recordId).toBe('CHK_1')
    expect(payload).toMatchObject({
      action: 'COMPLETE',
      expected_version: 2,
      reason: '输血前双人核对完成',
      secondary_actor_id: 'DOC_002'
    })
    expect(JSON.parse(payload.data_json)).toEqual({
      blood_bag_no: 'BB-20261227-001',
      patient_confirmed: true,
      crossmatch_confirmed: true,
      blood_bag_confirmed: true,
      expiry_confirmed: true
    })
    wrapper.unmount()
  })

  it('专科列表超过 500 条时继续分页完整加载（6 页 × 100 条）', async () => {
    const all = Array.from({ length: 600 }, (_, index) => listRecord(index))
    api.listDoctorRecords.mockImplementation(async ({ offset = 0, limit = 100 }) => ({
      records: all.slice(offset, offset + limit)
    }))
    const { records, error, load } = useSpecialtyRecords({
      encounter,
      resourceType: 'CLINICAL_REQUEST',
      predicate: (item) => JSON.parse(item.data_json).request_kind === 'LAB'
    })
    await load()
    expect(error.value).toBe('')
    expect(records.value).toHaveLength(600)
    expect(records.value[0].record_id).toBe('R_0')
    expect(records.value[599].record_id).toBe('R_599')
    expect(api.listDoctorRecords.mock.calls.map(([params]) => params.offset)).toEqual([
      0, 100, 200, 300, 400, 500, 600
    ])
  })

  it('第 2 页为短页时仍继续探测下一页，加载第 3 页数据并保留 predicate 过滤', async () => {
    const pages = {
      0: Array.from({ length: 100 }, (_, index) => listRecord(index)),
      100: Array.from({ length: 5 }, (_, index) => listRecord(100 + index)),
      200: [
        ...Array.from({ length: 10 }, (_, index) => listRecord(105 + index)),
        ...Array.from({ length: 5 }, (_, index) => listRecord(900 + index, 'CONSULT'))
      ]
    }
    api.listDoctorRecords.mockImplementation(async ({ offset = 0 }) => ({
      records: pages[offset] || []
    }))
    const { records, error, load } = useSpecialtyRecords({
      encounter,
      resourceType: 'CLINICAL_REQUEST',
      predicate: (item) => JSON.parse(item.data_json).request_kind === 'LAB'
    })
    await load()
    expect(error.value).toBe('')
    expect(records.value).toHaveLength(115)
    expect(records.value.some((item) => JSON.parse(item.data_json).request_kind === 'CONSULT')).toBe(false)
    expect(records.value[114].record_id).toBe('R_114')
    expect(api.listDoctorRecords.mock.calls.map(([params]) => params.offset)).toEqual([0, 100, 200, 300])
  })

  it.each([2, 100])('后端重复返回相同页（%s 条）时在探测一次后停止，不会死循环', async (pageLength) => {
    const repeated = Array.from({ length: pageLength }, (_, index) => listRecord(index))
    api.listDoctorRecords.mockResolvedValue({ records: repeated })
    const { records, load } = useSpecialtyRecords({
      encounter,
      resourceType: 'CLINICAL_REQUEST'
    })
    await load()
    expect(records.value).toHaveLength(pageLength)
    expect(api.listDoctorRecords).toHaveBeenCalledTimes(2)
  })

  it('并发加载只采用最后一次请求结果', async () => {
    let resolveFirst
    const firstPending = new Promise((resolve) => {
      resolveFirst = resolve
    })
    api.listDoctorRecords
      .mockImplementationOnce(() => firstPending)
      .mockResolvedValueOnce({ records: [] })
    const { records, loading, load } = useSpecialtyRecords({
      encounter,
      resourceType: 'CLINICAL_REQUEST'
    })
    const first = load()
    const second = load()
    await second
    expect(records.value).toEqual([])
    expect(loading.value).toBe(false)
    resolveFirst({ records: [listRecord(1)] })
    await first
    expect(records.value).toEqual([])
  })
})
