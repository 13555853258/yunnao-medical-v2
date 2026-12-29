import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

vi.mock('@/api/outpatient-exams', async (importOriginal) => ({
  ...(await importOriginal()),
  catalog: vi.fn()
}))

import * as inpatientApi from '@/api/inpatient'
import * as caseApi from '@/api/caseAssistant'
import { catalog } from '@/api/outpatient-exams'
import { useClinicalRecords } from '@/views/case-assistant/useClinicalRecords'
import EncounterClinical from '@/views/case-assistant/components/EncounterClinical.vue'
import EncounterDischargeDialog from '@/views/case-assistant/components/EncounterDischargeDialog.vue'
import InpatientNotificationsBell from '@/views/case-assistant/components/InpatientNotificationsBell.vue'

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
  Object.values(inpatientApi).forEach((fn) => fn?.mockReset?.())
  Object.values(caseApi).forEach((fn) => fn?.mockReset?.())
  catalog.mockReset()
  inpatientApi.listDoctorRecords.mockResolvedValue({ records: [] })
  inpatientApi.listDoctorClinicalResults.mockResolvedValue({ results: [] })
  inpatientApi.listDoctorCareDevices.mockResolvedValue({ devices: [] })
  inpatientApi.listDoctorNotifications.mockResolvedValue({ notifications: [] })
  caseApi.listDocuments.mockResolvedValue({ documents: [] })
  caseApi.listQualityDefects.mockResolvedValue({ defects: [] })
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('住院临床工作台增强（P0 / P1）', () => {
  it('临床页提供“检查检验结果”和“更多临床流程”入口，结果面板可加载报告', async () => {
    inpatientApi.listDoctorClinicalResults.mockResolvedValue({
      results: [
        {
          result_id: 'RES_1',
          result_no: 'LAB_1',
          result_kind: 'LAB',
          report_version: 1,
          status: 'PUBLISHED',
          summary: '血常规：白细胞 6.5×10^9/L',
          published_at_ms: 1700000000000
        }
      ]
    })
    const wrapper = mountComponent(EncounterClinical, { encounter })
    await flushPromises()

    const tabLabels = () => wrapper.findAll('.el-tabs__item').map((item) => item.text())
    expect(tabLabels()).toEqual(
      expect.arrayContaining(['临床记录与医嘱', '观察与生命体征', '检查检验结果', '更多临床流程'])
    )

    const resultsTab = wrapper.findAll('.el-tabs__item').find((item) => item.text() === '检查检验结果')
    await resultsTab.trigger('click')
    await flushPromises()
    expect(inpatientApi.listDoctorClinicalResults).toHaveBeenCalledWith(
      expect.objectContaining({ encounter_no: 'ENC_1' })
    )
    expect(wrapper.text()).toContain('血常规：白细胞 6.5×10^9/L')

    const moreTab = wrapper.findAll('.el-tabs__item').find((item) => item.text() === '更多临床流程')
    await moreTab.trigger('click')
    await flushPromises()
    expect(tabLabels()).toEqual(
      expect.arrayContaining([
        '专科流程与便捷医嘱',
        '风险量表评估',
        '出入量与早期预警',
        '约束与管路',
        '护理计划与宣教',
        '护理等级 / 主治医生交接 / 终末'
      ])
    )
    wrapper.unmount()
  }, 30000)

  it('住院检查申请接入检查目录，写入 exam_item_id 与 exam_name；检验申请写入 exam_name', async () => {
    catalog.mockResolvedValue({
      items: [{ code: 'EXAM_CT_CHEST', name: '胸部 CT 平扫', price_cents: 28000 }]
    })
    inpatientApi.createDoctorRecord.mockResolvedValue({
      record: { record_id: 'IREC_REQ', resource_type: 'CLINICAL_REQUEST', status: 'REQUESTED', version: 1 }
    })

    const flow = useClinicalRecords({ encounter })
    flow.openCreate('CLINICAL_REQUEST')
    flow.createForm.request_kind = 'IMAGING'
    await flushPromises()
    expect(catalog).toHaveBeenCalledTimes(1)
    expect(flow.examCatalog.value.map((item) => item.code)).toEqual(['EXAM_CT_CHEST'])

    flow.createForm.exam_item_id = 'EXAM_CT_CHEST'
    flow.onExamItemChange('EXAM_CT_CHEST')
    expect(flow.createForm.exam_name).toBe('胸部 CT 平扫')
    flow.createForm.summary = '发热待查，申请胸部 CT 平扫'
    await flow.submitCreate()

    const imagingPayload = JSON.parse(inpatientApi.createDoctorRecord.mock.calls[0][0].data_json)
    expect(imagingPayload).toMatchObject({
      request_kind: 'IMAGING',
      exam_item_id: 'EXAM_CT_CHEST',
      exam_name: '胸部 CT 平扫',
      summary: '发热待查，申请胸部 CT 平扫'
    })

    flow.openCreate('CLINICAL_REQUEST')
    flow.createForm.request_kind = 'LAB'
    flow.createForm.items = '血常规, C反应蛋白'
    flow.createForm.summary = '发热待查'
    await flow.submitCreate()
    const labPayload = JSON.parse(inpatientApi.createDoctorRecord.mock.calls[1][0].data_json)
    expect(labPayload).toMatchObject({
      request_kind: 'LAB',
      exam_name: '血常规、C反应蛋白'
    })
    expect(labPayload).not.toHaveProperty('exam_item_id')
  })

  it('检查目录不可用时显示提示，仍可手工填写检查名称继续提交', async () => {
    catalog.mockRejectedValue(new Error('检查目录服务不可用'))
    inpatientApi.createDoctorRecord.mockResolvedValue({
      record: { record_id: 'IREC_REQ2', resource_type: 'CLINICAL_REQUEST', status: 'REQUESTED', version: 1 }
    })
    const flow = useClinicalRecords({ encounter })
    flow.openCreate('CLINICAL_REQUEST')
    flow.createForm.request_kind = 'IMAGING'
    await flushPromises()
    expect(flow.examCatalogError.value).toContain('检查目录服务不可用')
    expect(flow.examCatalog.value).toEqual([])

    flow.createForm.exam_name = '床旁胸片'
    flow.createForm.summary = '术后复查床旁胸片'
    await flow.submitCreate()
    const payload = JSON.parse(inpatientApi.createDoctorRecord.mock.calls[0][0].data_json)
    expect(payload).toMatchObject({ request_kind: 'IMAGING', exam_name: '床旁胸片' })
    expect(payload).not.toHaveProperty('exam_item_id')
  })

  it('出院弹窗展示出院前检查清单，聚合文书、临床记录、质控缺陷与护理设备状态', async () => {
    inpatientApi.listDoctorRecords.mockImplementation(async (params = {}) => {
      if (params.resource_type === 'DISCHARGE_APPLICATION') return { records: [] }
      return {
        records: [
          { record_id: 'R1', resource_type: 'CLINICAL_REQUEST', status: 'REQUESTED' },
          { record_id: 'R2', resource_type: 'CRITICAL_VALUE', status: 'ACKNOWLEDGED' },
          { record_id: 'R3', resource_type: 'ORDER', status: 'COMPLETED' }
        ]
      }
    })
    caseApi.listDocuments.mockResolvedValue({
      documents: [
        { document_id: 'DOC_SUM', doc_type: 'DISCHARGE_SUMMARY', status: 'DRAFT' },
        { document_id: 'HOME_ENC', doc_type: 'HOMEPAGE', status: 'CONFIRMED' }
      ]
    })
    caseApi.listQualityDefects.mockResolvedValue({
      defects: [
        { defect_id: 'QD1', blocking: true, status: 'OPEN' },
        { defect_id: 'QD2', blocking: false, status: 'OPEN' }
      ]
    })
    inpatientApi.listDoctorCareDevices.mockResolvedValue({
      devices: [{ device_id: 'DEV1', status: 'ACTIVE' }]
    })

    const wrapper = mountComponent(EncounterDischargeDialog, { modelValue: true, encounter })
    await flushPromises()

    expect(caseApi.listDocuments).toHaveBeenCalledWith({ encounter_no: 'ENC_1', limit: 100, offset: 0 })
    expect(caseApi.listQualityDefects).toHaveBeenCalledWith({ encounter_no: 'ENC_1', limit: 100, offset: 0 })
    expect(inpatientApi.listDoctorCareDevices).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      status: 'ACTIVE',
      limit: 100,
      offset: 0
    })
    const text = wrapper.text()
    expect(text).toContain('出院前检查')
    expect(text).toContain('出院小结已签署')
    expect(text).toContain('尚未签署出院小结（DISCHARGE_SUMMARY）')
    expect(text).toContain('病案首页已确认')
    expect(text).toContain('病案首页已确认/签署')
    expect(text).toContain('存在 1 项未完成/待处理医嘱/申请/标本')
    expect(text).toContain('存在 1 项未完成/待处理危急值/安全事件')
    expect(text).toContain('存在 1 项未完成/待处理必须先改的检查问题')
    expect(text).toContain('存在 1 项活动护理设备，请在出院申请中勾选离院处置确认')
    expect(text).toContain('费用结算状态')
    expect(text).toContain('医生端不展示费用结算状态')
    wrapper.unmount()
  })

  it('在出院申请勾选护理设备离院处置确认后，活动设备检查项显示已确认', async () => {
    inpatientApi.listDoctorCareDevices.mockResolvedValue({
      devices: [{ device_id: 'DEV1', status: 'ACTIVE' }]
    })
    const wrapper = mountComponent(EncounterDischargeDialog, { modelValue: true, encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('请在出院申请中勾选离院处置确认')

    const checkbox = wrapper.find('input[type="checkbox"]')
    await checkbox.setValue(true)
    await flushPromises()
    expect(wrapper.text()).toContain('存在 1 项活动护理设备，已确认离院处置')
    wrapper.unmount()
  })

  it('医生通知铃铛展示未确认通知数量与列表，并调用通知接口', async () => {
    inpatientApi.listDoctorNotifications.mockResolvedValue({
      notifications: [
        {
          notification_id: 'N1',
          encounter_no: 'ENC_1',
          source_type: 'CRITICAL_VALUE',
          title: '危急值提醒：血钾 6.8 mmol/L',
          severity: 'CRITICAL',
          status: 'OPEN',
          version: 1,
          created_at_ms: 1700000000000
        }
      ]
    })
    const wrapper = mountComponent(InpatientNotificationsBell)
    await flushPromises()

    expect(inpatientApi.listDoctorNotifications).toHaveBeenCalledWith({
      ward_id: undefined,
      status: 'OPEN',
      limit: 20,
      offset: 0
    })
    expect(wrapper.text()).toContain('通知（1）')
    wrapper.unmount()
  })
})
