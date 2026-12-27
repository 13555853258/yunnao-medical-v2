import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage } from 'element-plus'

const mockRoute = { path: '/case-assistant/admissions', fullPath: '/case-assistant/admissions', query: {} }
const mockRouter = { push: vi.fn(), replace: vi.fn() }
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => mockRouter
}))

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  mocked.normalizeLegacyCaseGender = vi.fn(async (caseData, reason = '规范化患者性别编码以校验床位') => {
    const current = caseData?.inpatient_case || caseData || null
    if (!current?.case_no) return { changed: false, inpatient_case: current }
    return {
      changed: true,
      inpatient_case: {
        ...current,
        version: current.version + 1,
        profile: { ...current.profile, gender: 'MALE' }
      },
      reason
    }
  })
  return mocked
})

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as caseApi from '@/api/caseAssistant'
import * as inpatientApi from '@/api/inpatient'
import { doctorProfileKey, doctorProfileTokenKey, doctorTokenKey } from '@/api/caseAssistantGateway'
import EncounterDischargeDialog from '@/views/case-assistant/components/EncounterDischargeDialog.vue'
import { usePreAdmission } from '@/views/case-assistant/usePreAdmission'
import { translateCaseAssistantMessage } from '@/utils/caseAssistant'

const encounter = {
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  patient_id: 'P10001',
  status: 'IN_HOSPITAL',
  version: 3
}

const caseData = {
  case_no: 'CASE_1',
  patient_id: 'P10001',
  version: 2,
  profile: { patient_id: 'P10001', gender: '男', display_name: '张明' }
}

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

async function setupDoctorSession() {
  sessionStorage.clear()
  sessionStorage.setItem(doctorTokenKey, 'doctor-token')
  sessionStorage.setItem(doctorProfileTokenKey, 'doctor-token')
  sessionStorage.setItem(
    doctorProfileKey,
    JSON.stringify({ doctor_id: 'DOC_001', name: '张文远', department: '呼吸内科' })
  )
  setActivePinia(createPinia())
  const { useCaseAssistantStore } = await import('@/stores/caseAssistant')
  useCaseAssistantStore().restoreDoctor()
}

describe('正式出院（出院申请 + 双人确认）', () => {
  beforeAll(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
  })

  beforeEach(async () => {
    await setupDoctorSession()
    Object.values(inpatientApi).forEach((fn) => fn?.mockReset?.())
    ElMessage.success.mockClear()
    ElMessage.error.mockClear()
    inpatientApi.listDoctorRecords.mockResolvedValue({ records: [] })
  })

  function mountDialog() {
    return mount(EncounterDischargeDialog, {
      props: { modelValue: true, encounter },
      global: { plugins: [ElementPlus] }
    })
  }

  it('无申请时创建出院申请，校验独立第二执行者后双人确认出院', async () => {
    const request = {
      record_id: 'IREC_DA_1',
      resource_type: 'DISCHARGE_APPLICATION',
      business_no: 'DISCH_1',
      status: 'REQUESTED',
      version: 1,
      data_json: '{"reason":"患者病情稳定"}',
      updated_at_ms: 1700000000000
    }
    let created = false
    inpatientApi.listDoctorRecords.mockImplementation(async () => ({
      records: created ? [request] : []
    }))
    inpatientApi.createDoctorRecord.mockImplementation(async () => {
      created = true
      return { record: request }
    })
    inpatientApi.transitionDoctorRecord.mockResolvedValue({
      record: { ...request, status: 'CONFIRMED', version: 2 }
    })

    const wrapper = mountDialog()
    await flushPromises()
    expect(wrapper.text()).toContain('新建出院申请')
    expect(wrapper.text()).toContain('尚未创建出院申请')

    await wrapper.find('input[placeholder="例如 患者病情稳定，拟出院"]').setValue('病情稳定，准予出院')
    await findButton(wrapper, '创建出院申请').trigger('click')
    await flushPromises()

    expect(inpatientApi.createDoctorRecord).toHaveBeenCalledTimes(1)
    const createPayload = inpatientApi.createDoctorRecord.mock.calls[0][0]
    expect(createPayload).toMatchObject({
      resource_type: 'DISCHARGE_APPLICATION',
      encounter_no: 'ENC_1',
      priority: 'NORMAL'
    })
    expect(createPayload.business_no).toMatch(/^DISCH_/)
    expect(JSON.parse(createPayload.data_json)).toMatchObject({
      reason: '病情稳定，准予出院',
      device_disposition_confirmed: false
    })

    await flushPromises()
    expect(wrapper.text()).toContain('确认正式出院（需独立第二执行者）')
    const confirmButton = findButton(wrapper, '双人确认出院')

    await confirmButton.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('请填写独立第二执行者医生 ID')
    expect(inpatientApi.transitionDoctorRecord).not.toHaveBeenCalled()

    await wrapper.find('input[placeholder="例如 DOC_002"]').setValue('DOC_001')
    await wrapper.find('input[placeholder="例如 患者病情稳定，准予出院"]').setValue('患者病情稳定，准予出院')
    await confirmButton.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('第二执行者不能是当前登录医生')
    expect(inpatientApi.transitionDoctorRecord).not.toHaveBeenCalled()

    await wrapper.find('input[placeholder="例如 DOC_002"]').setValue('DOC_002')
    await confirmButton.trigger('click')
    await flushPromises()

    expect(inpatientApi.transitionDoctorRecord).toHaveBeenCalledTimes(1)
    expect(inpatientApi.transitionDoctorRecord).toHaveBeenCalledWith('IREC_DA_1', {
      action: 'CONFIRM',
      expected_version: 1,
      reason: '患者病情稳定，准予出院',
      secondary_actor_id: 'DOC_002',
      effective_at_ms: 0,
      data_json: JSON.stringify({ device_disposition_confirmed: false })
    })
    expect(wrapper.emitted('discharged')).toBeTruthy()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
  })

  it('取消出院申请遇 40901 时刷新最新版本、保留输入并提示重新确认', async () => {
    const requestedV1 = {
      record_id: 'IREC_DA_2',
      resource_type: 'DISCHARGE_APPLICATION',
      business_no: 'DISCH_2',
      status: 'REQUESTED',
      version: 1,
      data_json: '{"reason":"拟出院"}',
      updated_at_ms: 1700000000000
    }
    const requestedV2 = { ...requestedV1, version: 2 }
    inpatientApi.listDoctorRecords
      .mockResolvedValueOnce({ records: [requestedV1] })
      .mockResolvedValueOnce({ records: [requestedV2] })
      .mockResolvedValue({ records: [{ ...requestedV2, status: 'CANCELLED', version: 3 }] })
    inpatientApi.transitionDoctorRecord
      .mockRejectedValueOnce(Object.assign(new Error('出院申请版本已变化，请刷新后重新确认'), { code: 40901 }))
      .mockResolvedValueOnce({ record: { ...requestedV2, status: 'CANCELLED', version: 3 } })

    const wrapper = mountDialog()
    await flushPromises()
    expect(wrapper.text()).toContain('取消本次出院申请')

    const cancelInput = wrapper.find('input[placeholder="取消原因，例如 患者要求继续治疗"]')
    await cancelInput.setValue('患者要求继续住院')
    await findButton(wrapper, '取消出院申请').trigger('click')
    await flushPromises()

    expect(inpatientApi.transitionDoctorRecord).toHaveBeenCalledWith('IREC_DA_2', {
      action: 'CANCEL',
      expected_version: 1,
      reason: '患者要求继续住院'
    })
    expect(wrapper.text()).toContain('已刷新最新出院申请')
    expect(cancelInput.element.value).toBe('患者要求继续住院')
    expect(wrapper.emitted('refresh-encounter')).toBeTruthy()

    await findButton(wrapper, '取消出院申请').trigger('click')
    await flushPromises()
    expect(inpatientApi.transitionDoctorRecord.mock.calls[1][1]).toMatchObject({
      action: 'CANCEL',
      expected_version: 2,
      reason: '患者要求继续住院'
    })
  })

  it('终末/归档状态只能查看历史，不能新建或确认出院', async () => {
    inpatientApi.listDoctorRecords.mockResolvedValue({
      records: [{ record_id: 'IREC_OLD', status: 'CONFIRMED', version: 2, resource_type: 'DISCHARGE_APPLICATION' }]
    })
    const wrapper = mount(EncounterDischargeDialog, {
      props: { modelValue: true, encounter: { ...encounter, status: 'DECEASED' } },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('仅可查看历史记录')
    expect(wrapper.text()).not.toContain('新建出院申请')
  })

  it('新流程的后端门禁错误有中文映射', () => {
    expect(
      translateCaseAssistantMessage('formal discharge requires a discharge application and all safety, document and settlement gates')
    ).toContain('出院申请')
    expect(
      translateCaseAssistantMessage('active care devices require an explicit discharge disposition')
    ).toContain('离院处置')
    expect(translateCaseAssistantMessage('actual disposition required')).toContain('actual disposition required')
  })
})

describe('预入院 composable', () => {
  beforeEach(async () => {
    await setupDoctorSession()
    Object.values(caseApi).forEach((fn) => fn?.mockReset?.())
    caseApi.normalizeLegacyCaseGender.mockImplementation(async (current) => ({
      changed: true,
      inpatient_case: {
        ...current,
        version: current.version + 1,
        profile: { ...current.profile, gender: 'MALE' }
      }
    }))
    caseApi.getCase.mockResolvedValue({ inpatient_case: caseData })
    caseApi.listPreAdmissions.mockResolvedValue({ pre_admissions: [] })
    caseApi.createPreAdmission.mockResolvedValue({
      pre_admission: { pre_admission_no: 'PRE_1', status: 'WAITING', version: 1, case_no: 'CASE_1' }
    })
    caseApi.reservePreAdmissionBed.mockResolvedValue({
      pre_admission: { pre_admission_no: 'PRE_1', status: 'RESERVED', version: 2, case_no: 'CASE_1' }
    })
    caseApi.admitPreAdmission.mockResolvedValue({
      encounter: { encounter_no: 'ENC_NEW' },
      pre_admission: { pre_admission_no: 'PRE_1', status: 'ADMITTED', version: 3 }
    })
    caseApi.cancelPreAdmission.mockResolvedValue({
      pre_admission: { pre_admission_no: 'PRE_1', status: 'CANCELLED', version: 3 }
    })
  })

  function mountComposable(options = {}) {
    const state = {}
    const wrapper = mount({
      setup() {
        Object.assign(state, usePreAdmission(options))
        return () => null
      }
    })
    return { state, wrapper }
  }

  afterEach(() => {
    mockRouter.push.mockReset()
  })

  it('不选床位只登记预入院并进入等待队列，不要求同步性别或确认入院', async () => {
    const onAdmitted = vi.fn()
    const { state } = mountComposable({ initialCaseNo: 'CASE_1', onAdmitted })
    state.openCreate()
    await state.onWardChange('WARD_1', [{ ward_id: 'WARD_1', name: '一病区', department: '呼吸内科' }])
    expect(state.createForm.department).toBe('呼吸内科')
    state.createForm.admission_reason = '胸闷待查'

    const item = await state.submitCreate()
    expect(item.status).toBe('WAITING')
    expect(caseApi.getCase).not.toHaveBeenCalled()
    expect(caseApi.createPreAdmission).toHaveBeenCalledWith(expect.objectContaining({
      case_no: 'CASE_1',
      source: 'OUTPATIENT',
      ward_id: 'WARD_1',
      department: '呼吸内科',
      admission_reason: '胸闷待查',
      priority: 'NORMAL',
      bed_id: undefined,
      expected_admitted_at_ms: 0
    }))
    expect(onAdmitted).not.toHaveBeenCalled()
  })

  it('指定床位时先规范化中文性别再创建预入院，随后预留/确认入院并传递最新版本', async () => {
    const onAdmitted = vi.fn()
    const { state } = mountComposable({ initialCaseNo: 'CASE_1', onAdmitted })
    state.openCreate()
    await state.onWardChange('WARD_1', [{ ward_id: 'WARD_1', name: '一病区', department: '呼吸内科' }])
    state.createForm.bed_id = 'BED_1'
    state.createForm.admission_reason = '肺炎'
    await state.submitCreate()

    expect(caseApi.getCase).toHaveBeenCalledWith('CASE_1')
    expect(caseApi.normalizeLegacyCaseGender).toHaveBeenCalled()
    expect(caseApi.createPreAdmission.mock.calls[0][0]).toMatchObject({ bed_id: 'BED_1' })
    expect(caseApi.normalizeLegacyCaseGender.mock.invocationCallOrder[0]).toBeLessThan(
      caseApi.createPreAdmission.mock.invocationCallOrder[0]
    )

    const waiting = { pre_admission_no: 'PRE_1', case_no: 'CASE_1', preferred_ward_id: 'WARD_1', status: 'WAITING', version: 1 }
    state.openReserve(waiting)
    state.reserveForm.bed_id = 'BED_2'
    state.reserveForm.expires_at = new Date(Date.now() + 3600_000)
    state.reserveForm.reason = '有空床'
    await state.submitReserve()
    expect(caseApi.reservePreAdmissionBed).toHaveBeenCalledWith('PRE_1', {
      bed_id: 'BED_2',
      expires_at_ms: expect.any(Number),
      expected_version: 1,
      reason: '有空床'
    })

    const reserved = { ...waiting, status: 'RESERVED', version: 2, reserved_bed_id: 'BED_2' }
    state.openAdmit(reserved)
    state.admitForm.chief_complaint = '咳嗽 3 天'
    state.admitForm.admission_diagnosis = '社区获得性肺炎'
    const encounterResult = await state.submitAdmit()
    expect(encounterResult).toEqual({ encounter_no: 'ENC_NEW' })
    expect(caseApi.admitPreAdmission).toHaveBeenCalledWith('PRE_1', expect.objectContaining({
      attending_doctor_id: 'DOC_001',
      nursing_level: '二级护理',
      condition_level: '稳定',
      chief_complaint: '咳嗽 3 天',
      admission_diagnosis: '社区获得性肺炎',
      reason: '正式入院',
      expected_version: 2
    }))
    expect(onAdmitted).toHaveBeenCalledWith({ encounter_no: 'ENC_NEW' })
  })

  it('等待中预入院可取消并释放床位；未预留床位时不能确认入院', async () => {
    const { state } = mountComposable({ initialCaseNo: 'CASE_1' })
    const waiting = { pre_admission_no: 'PRE_2', case_no: 'CASE_1', status: 'WAITING', version: 1 }
    state.openAdmit(waiting)
    expect(await state.submitAdmit()).toBeNull()
    expect(state.admitError.value).toContain('仅已预留床位的预入院')

    state.openCancel(waiting)
    state.cancelForm.reason = '患者暂缓入院'
    const cancelled = await state.submitCancel()
    expect(cancelled.status).toBe('CANCELLED')
    expect(caseApi.cancelPreAdmission).toHaveBeenCalledWith('PRE_2', {
      expected_version: 1,
      reason: '患者暂缓入院'
    })
  })
})
