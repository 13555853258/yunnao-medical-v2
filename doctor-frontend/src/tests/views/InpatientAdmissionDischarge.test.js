import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, reactive, ref } from 'vue'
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
import PreAdmissionActionDialogs from '@/views/case-assistant/components/PreAdmissionActionDialogs.vue'
import EncounterWorkspace from '@/views/case-assistant/EncounterWorkspace.vue'
import { useEncounterActions } from '@/views/case-assistant/useEncounterActions'
import { usePreAdmission } from '@/views/case-assistant/usePreAdmission'
import {
  NURSING_LEVEL_CODES,
  NURSING_LEVEL_LABELS,
  REQUEST_ID_PATTERN,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'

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
    expect(wrapper.text()).toContain('护理设备离院处置确认（只读）')
    expect(wrapper.text()).toContain('未确认')
    expect(wrapper.text()).toContain('请先取消本次申请，再重新创建出院申请并勾选')
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    const confirmButton = findButton(wrapper, '双人确认出院')

    await confirmButton.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('请填写第二执行者医生工号')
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
    expect(JSON.parse(inpatientApi.transitionDoctorRecord.mock.calls[0][1].data_json)).toEqual({
      device_disposition_confirmed: false
    })
    expect(wrapper.emitted('discharged')).toBeTruthy()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
  })

  it('创建申请时勾选护理设备离院处置确认会持久化，确认环节只读展示且不可二次修改', async () => {
    const request = {
      record_id: 'IREC_DA_CONFIRMED',
      resource_type: 'DISCHARGE_APPLICATION',
      business_no: 'DISCH_DEVICE',
      status: 'REQUESTED',
      version: 1,
      data_json: JSON.stringify({ reason: '患者病情稳定', device_disposition_confirmed: true }),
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
    expect(wrapper.text()).toContain('存在活动约束/管路时需在创建申请时勾选确认')
    const createCheckbox = wrapper.find('input[type="checkbox"]')
    expect(createCheckbox.exists()).toBe(true)
    await createCheckbox.setValue(true)
    await wrapper.find('input[placeholder="例如 患者病情稳定，拟出院"]').setValue('患者病情稳定，拟出院')
    await findButton(wrapper, '创建出院申请').trigger('click')
    await flushPromises()

    const createPayload = inpatientApi.createDoctorRecord.mock.calls[0][0]
    expect(JSON.parse(createPayload.data_json)).toMatchObject({
      reason: '患者病情稳定，拟出院',
      device_disposition_confirmed: true
    })

    expect(wrapper.text()).toContain('护理设备离院处置确认（只读）')
    expect(wrapper.text()).toContain('已确认')
    expect(wrapper.text()).toContain('确认环节只读取创建申请时保存的状态')
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)

    await wrapper.find('input[placeholder="例如 DOC_002"]').setValue('DOC_002')
    await wrapper.find('input[placeholder="例如 患者病情稳定，准予出院"]').setValue('准予出院')
    await findButton(wrapper, '双人确认出院').trigger('click')
    await flushPromises()
    expect(inpatientApi.transitionDoctorRecord).toHaveBeenCalledTimes(1)
    const confirmPayload = inpatientApi.transitionDoctorRecord.mock.calls[0][1]
    expect(confirmPayload).toMatchObject({
      action: 'CONFIRM',
      expected_version: 1,
      reason: '准予出院',
      secondary_actor_id: 'DOC_002'
    })
    expect(JSON.parse(confirmPayload.data_json)).toEqual({ device_disposition_confirmed: true })
  })

  it('创建出院申请失败后未改动表单重试复用同一业务编号与请求标识，改动表单或成功后再提交会重新生成', async () => {
    inpatientApi.createDoctorRecord
      .mockRejectedValueOnce(Object.assign(new Error('请求超时，请稍后重试'), { code: 50401 }))
      .mockRejectedValueOnce(Object.assign(new Error('请求超时，请稍后重试'), { code: 50401 }))
      .mockRejectedValueOnce(Object.assign(new Error('请求超时，请稍后重试'), { code: 50401 }))
      .mockResolvedValueOnce({
        record: {
          record_id: 'IREC_DA_RETRY',
          resource_type: 'DISCHARGE_APPLICATION',
          business_no: 'DISCH_RETRY',
          status: 'REQUESTED',
          version: 1
        }
      })
      .mockResolvedValueOnce({
        record: {
          record_id: 'IREC_DA_RETRY_2',
          resource_type: 'DISCHARGE_APPLICATION',
          business_no: 'DISCH_RETRY_2',
          status: 'REQUESTED',
          version: 1
        }
      })

    const wrapper = mountDialog()
    await flushPromises()
    const reasonInput = wrapper.find('input[placeholder="例如 患者病情稳定，拟出院"]')
    await reasonInput.setValue('病情稳定，准予出院')
    await findButton(wrapper, '创建出院申请').trigger('click')
    await flushPromises()
    expect(inpatientApi.createDoctorRecord).toHaveBeenCalledTimes(1)
    const first = inpatientApi.createDoctorRecord.mock.calls[0][0]
    expect(first.business_no).toMatch(/^DISCH_/)
    expect(first.requestId).toMatch(REQUEST_ID_PATTERN)

    await findButton(wrapper, '创建出院申请').trigger('click')
    await flushPromises()
    expect(inpatientApi.createDoctorRecord).toHaveBeenCalledTimes(2)
    const retry = inpatientApi.createDoctorRecord.mock.calls[1][0]
    expect(retry.business_no).toBe(first.business_no)
    expect(retry.requestId).toBe(first.requestId)

    await reasonInput.setValue('病情变化，暂缓出院')
    await findButton(wrapper, '创建出院申请').trigger('click')
    await flushPromises()
    expect(inpatientApi.createDoctorRecord).toHaveBeenCalledTimes(3)
    const changed = inpatientApi.createDoctorRecord.mock.calls[2][0]
    expect(changed.business_no).not.toBe(first.business_no)
    expect(changed.requestId).not.toBe(first.requestId)

    await findButton(wrapper, '创建出院申请').trigger('click')
    await flushPromises()
    expect(inpatientApi.createDoctorRecord).toHaveBeenCalledTimes(4)
    const succeeded = inpatientApi.createDoctorRecord.mock.calls[3][0]
    expect(succeeded.business_no).toBe(changed.business_no)
    expect(succeeded.requestId).toBe(changed.requestId)

    await findButton(wrapper, '创建出院申请').trigger('click')
    await flushPromises()
    expect(inpatientApi.createDoctorRecord).toHaveBeenCalledTimes(5)
    const afterSuccess = inpatientApi.createDoctorRecord.mock.calls[4][0]
    expect(afterSuccess.business_no).not.toBe(succeeded.business_no)
    expect(afterSuccess.requestId).not.toBe(succeeded.requestId)
    wrapper.unmount()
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
    let stage = 'v1'
    inpatientApi.listDoctorRecords.mockImplementation(async (params = {}) => {
      if (params?.resource_type !== 'DISCHARGE_APPLICATION') return { records: [] }
      if (stage === 'v1') return { records: [requestedV1] }
      if (stage === 'v2') return { records: [requestedV2] }
      return { records: [{ ...requestedV2, status: 'CANCELLED', version: 3 }] }
    })
    inpatientApi.transitionDoctorRecord
      .mockImplementationOnce(async () => {
        stage = 'v2'
        throw Object.assign(new Error('出院申请版本已变化，请刷新后重新确认'), { code: 40901 })
      })
      .mockImplementationOnce(async () => {
        stage = 'cancelled'
        return { record: { ...requestedV2, status: 'CANCELLED', version: 3 } }
      })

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

  it('取消出院申请 40901 后原申请消失，错误提示仍显示在弹窗顶部', async () => {
    const requested = {
      record_id: 'IREC_DA_GONE',
      resource_type: 'DISCHARGE_APPLICATION',
      business_no: 'DISCH_GONE',
      status: 'REQUESTED',
      version: 1,
      data_json: '{"reason":"拟出院"}',
      updated_at_ms: 1700000000000
    }
    let stage = 'active'
    inpatientApi.listDoctorRecords.mockImplementation(async (params = {}) => {
      if (params?.resource_type !== 'DISCHARGE_APPLICATION') return { records: [] }
      return { records: stage === 'active' ? [requested] : [] }
    })
    inpatientApi.transitionDoctorRecord.mockImplementationOnce(async () => {
      stage = 'gone'
      throw Object.assign(new Error('出院申请版本已变化'), { code: 40901 })
    })

    const wrapper = mountDialog()
    await flushPromises()
    await wrapper.find('input[placeholder="取消原因，例如 患者要求继续治疗"]').setValue('患者要求继续住院')
    await findButton(wrapper, '取消出院申请').trigger('click')
    await flushPromises()

    expect(inpatientApi.transitionDoctorRecord).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('新建出院申请')
    expect(wrapper.text()).not.toContain('取消本次出院申请')
    expect(wrapper.text()).toContain('出院申请版本已变化；已刷新最新出院申请，你的输入已保留，请核对后重新操作。')
    wrapper.unmount()
  })

  it('确认出院 40901 后原申请消失，错误提示仍显示在弹窗顶部', async () => {
    const requested = {
      record_id: 'IREC_DA_CONFIRM_GONE',
      resource_type: 'DISCHARGE_APPLICATION',
      business_no: 'DISCH_CONFIRM_GONE',
      status: 'REQUESTED',
      version: 1,
      data_json: '{"reason":"拟出院","device_disposition_confirmed":true}',
      updated_at_ms: 1700000000000
    }
    let stage = 'active'
    inpatientApi.listDoctorRecords.mockImplementation(async (params = {}) => {
      if (params?.resource_type !== 'DISCHARGE_APPLICATION') return { records: [] }
      return { records: stage === 'active' ? [requested] : [] }
    })
    inpatientApi.transitionDoctorRecord.mockImplementationOnce(async () => {
      stage = 'gone'
      throw Object.assign(new Error('出院申请或住院周期版本已变化'), { code: 40901 })
    })

    const wrapper = mountDialog()
    await flushPromises()
    await wrapper.find('input[placeholder="例如 DOC_002"]').setValue('DOC_002')
    await wrapper.find('input[placeholder="例如 患者病情稳定，准予出院"]').setValue('准予出院')
    await findButton(wrapper, '双人确认出院').trigger('click')
    await flushPromises()

    expect(inpatientApi.transitionDoctorRecord).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('新建出院申请')
    expect(wrapper.text()).not.toContain('确认正式出院（需独立第二执行者）')
    expect(wrapper.text()).toContain('出院申请或住院记录版本已变化；已刷新最新出院申请，你的输入已保留，请核对后重新操作。')
    wrapper.unmount()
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
    expect(
      translateCaseAssistantMessage('ward has no effective service standard')
    ).toContain('病区尚未发布生效的住院服务标准')
    expect(translateCaseAssistantMessage('actual disposition required')).toContain('actual disposition required')
  })
})

describe('预入院护理等级枚举与住院信息编辑', () => {
  const dialogStub = {
    props: ['modelValue', 'title'],
    template: '<div v-if="modelValue" class="test-dialog"><slot /><slot name="footer" /></div>'
  }
  const selectStub = {
    props: ['modelValue', 'placeholder', 'disabled', 'loading'],
    emits: ['update:modelValue', 'change'],
    template: '<select :value="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.value)"><slot /></select>'
  }
  const optionStub = {
    props: ['value', 'label'],
    template: '<option :value="value">{{ label ?? value }}</option>'
  }
  const inputStub = {
    props: ['modelValue', 'placeholder', 'disabled', 'type'],
    emits: ['update:modelValue'],
    template: '<input :value="modelValue" :placeholder="placeholder" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />'
  }
  const datePickerStub = {
    props: ['modelValue', 'placeholder', 'disabled', 'type'],
    emits: ['update:modelValue'],
    template: '<input type="text" :placeholder="placeholder" />'
  }
  const buttonStub = {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button type="button" :disabled="disabled" @click="$emit(\'click\', $event)"><slot /></button>'
  }
  const formStub = { template: '<form @submit.prevent=""><slot /></form>' }
  const formItemStub = { template: '<div class="test-form-item"><slot /></div>' }

  it('确认入院护理级别下拉 value 为枚举码、label 为中文，默认提交 LEVEL_2', async () => {
    const admitForm = reactive({
      attending_doctor_id: 'DOC_001',
      responsible_nursing_resource: '',
      nursing_level: 'LEVEL_2',
      condition_level: '稳定',
      chief_complaint: '咳嗽',
      admission_diagnosis: '肺炎',
      effective_admitted_at: null,
      reason: '正式入院'
    })
    const wrapper = mount(PreAdmissionActionDialogs, {
      props: {
        reserveForm: reactive({ bed_id: '', expires_at: null, reason: '预留床位' }),
        admitForm,
        cancelForm: reactive({ reason: '' }),
        admitVisible: true,
        admitTarget: {
          pre_admission_no: 'PRE_1',
          preferred_ward_id: 'WARD_1',
          reserved_bed_id: 'BED_1',
          version: 2
        },
        wards: [{ ward_id: 'WARD_1', name: '一病区' }]
      },
      global: {
        stubs: {
          ElDialog: dialogStub,
          ElSelect: selectStub,
          ElOption: optionStub,
          ElInput: inputStub,
          ElDatePicker: datePickerStub,
          ElButton: buttonStub,
          ElForm: formStub,
          ElFormItem: formItemStub
        }
      }
    })
    const selects = wrapper.findAll('select')
    const nursingSelect = selects.find((select) =>
      select.findAll('option').some((option) => NURSING_LEVEL_CODES.includes(option.attributes('value')))
    )
    expect(nursingSelect).toBeTruthy()
    const options = nursingSelect.findAll('option').map((option) => ({
      value: option.attributes('value'),
      label: option.text()
    }))
    expect(options).toEqual(
      NURSING_LEVEL_CODES.map((code) => ({ value: code, label: NURSING_LEVEL_LABELS[code] }))
    )
    expect(options.every((option) => NURSING_LEVEL_CODES.includes(option.value))).toBe(true)
    expect(admitForm.nursing_level).toBe('LEVEL_2')
    wrapper.unmount()
  })

  it('编辑住院信息回传当前 nursing_level 防清空，其他字段正常更新且响应保留 LEVEL_2', async () => {
    caseApi.updateEncounter.mockReset()
    const baseEncounter = {
      encounter_no: 'ENC_EDIT',
      case_no: 'CASE_1',
      ward_id: 'WARD_1',
      status: 'IN_HOSPITAL',
      version: 3,
      nursing_level: 'LEVEL_2',
      condition_level: '稳定',
      chief_complaint: '发热',
      admission_diagnosis: '肺炎',
      responsible_nursing_resource: ''
    }
    caseApi.updateEncounter.mockResolvedValue({
      encounter: { ...baseEncounter, version: 4, admission_diagnosis: '更新后诊断', nursing_level: 'LEVEL_2' }
    })
    const encounterRef = ref(baseEncounter)
    const state = {}
    const wrapper = mount({
      setup() {
        Object.assign(
          state,
          useEncounterActions({
            encounter: encounterRef,
            isArchived: computed(() => encounterRef.value?.status === 'ARCHIVED'),
            isClosed: computed(() => ['DISCHARGED', 'ARCHIVED'].includes(encounterRef.value?.status)),
            loadEncounter: vi.fn(),
            loadFacility: vi.fn()
          })
        )
        return () => null
      }
    })
    state.openEditDialog()
    expect(state.editVisible.value).toBe(true)
    expect('nursing_level' in state.editForm).toBe(false)
    state.editForm.condition_level = '稳定'
    state.editForm.chief_complaint = '发热 2 天'
    state.editForm.admission_diagnosis = '更新后诊断'
    state.editForm.reason = '更新诊断'
    await state.submitEdit()

    expect(caseApi.updateEncounter).toHaveBeenCalledTimes(1)
    const [encounterNo, payload] = caseApi.updateEncounter.mock.calls[0]
    expect(encounterNo).toBe('ENC_EDIT')
    expect(payload).toMatchObject({
      expected_version: 3,
      nursing_level: 'LEVEL_2',
      condition_level: '稳定',
      chief_complaint: '发热 2 天',
      admission_diagnosis: '更新后诊断',
      reason: '更新诊断'
    })
    expect(payload.nursing_level).toBe('LEVEL_2')
    expect(state.editVisible.value).toBe(false)
    expect(encounterRef.value.nursing_level).toBe('LEVEL_2')
    wrapper.unmount()
  })

  it('编辑住院信息时 encounter 缺失 nursing_level 仍回传空字符串防清空', async () => {
    caseApi.updateEncounter.mockReset()
    const baseEncounter = {
      encounter_no: 'ENC_EDIT_NULL',
      case_no: 'CASE_1',
      ward_id: 'WARD_1',
      status: 'IN_HOSPITAL',
      version: 5,
      condition_level: '稳定',
      chief_complaint: '发热',
      admission_diagnosis: '肺炎'
    }
    caseApi.updateEncounter.mockResolvedValue({
      encounter: { ...baseEncounter, version: 6 }
    })
    const encounterRef = ref(baseEncounter)
    const state = {}
    const wrapper = mount({
      setup() {
        Object.assign(
          state,
          useEncounterActions({
            encounter: encounterRef,
            isArchived: computed(() => encounterRef.value?.status === 'ARCHIVED'),
            isClosed: computed(() => ['DISCHARGED', 'ARCHIVED'].includes(encounterRef.value?.status)),
            loadEncounter: vi.fn(),
            loadFacility: vi.fn()
          })
        )
        return () => null
      }
    })
    state.openEditDialog()
    state.editForm.condition_level = '稳定'
    state.editForm.chief_complaint = '发热 2 天'
    state.editForm.admission_diagnosis = '肺炎'
    state.editForm.reason = '补充主诉'
    await state.submitEdit()

    expect(caseApi.updateEncounter).toHaveBeenCalledTimes(1)
    const [, payload] = caseApi.updateEncounter.mock.calls[0]
    expect(Object.prototype.hasOwnProperty.call(payload, 'nursing_level')).toBe(true)
    expect(payload.nursing_level).toBe('')
    wrapper.unmount()
  })

  it('住院信息编辑弹窗打开后住院记录变为已出院，提交编辑与转床均在方法内部拦截并提示', async () => {
    ElMessage.warning.mockClear()
    caseApi.updateEncounter.mockReset()
    caseApi.transferEncounterBed.mockReset()
    caseApi.listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_1', name: '一病区', department: '呼吸内科', enabled: true }]
    })
    caseApi.listBeds.mockResolvedValue({
      beds: [{ bed_id: 'BED_1', ward_id: 'WARD_1', allowed_gender: 'ANY' }]
    })
    caseApi.getCase.mockResolvedValue({
      inpatient_case: { case_no: 'CASE_1', profile: { gender: 'MALE' } }
    })
    const baseEncounter = {
      encounter_no: 'ENC_CLOSED_GUARD',
      case_no: 'CASE_1',
      ward_id: 'WARD_1',
      status: 'IN_HOSPITAL',
      version: 3,
      nursing_level: 'LEVEL_2',
      condition_level: '稳定',
      chief_complaint: '发热',
      admission_diagnosis: '肺炎',
      responsible_nursing_resource: ''
    }
    const encounterRef = ref(baseEncounter)
    const state = {}
    const wrapper = mount({
      setup() {
        Object.assign(
          state,
          useEncounterActions({
            encounter: encounterRef,
            isArchived: computed(() => encounterRef.value?.status === 'ARCHIVED'),
            isClosed: computed(() => ['DISCHARGED', 'ARCHIVED'].includes(encounterRef.value?.status)),
            loadEncounter: vi.fn(),
            loadFacility: vi.fn()
          })
        )
        return () => null
      }
    })

    state.openEditDialog()
    expect(state.editVisible.value).toBe(true)
    state.editForm.condition_level = '稳定'
    state.editForm.chief_complaint = '发热 2 天'
    state.editForm.admission_diagnosis = '肺炎'
    state.editForm.reason = '更新主诉'
    encounterRef.value = { ...baseEncounter, status: 'DISCHARGED' }
    await state.submitEdit()
    expect(caseApi.updateEncounter).not.toHaveBeenCalled()
    expect(ElMessage.warning).toHaveBeenCalledWith('已出院或已归档的住院记录不能修改')

    encounterRef.value = { ...baseEncounter, status: 'IN_HOSPITAL' }
    await state.openTransferDialog()
    expect(state.transferVisible.value).toBe(true)
    state.transferForm.bed_id = 'BED_1'
    state.transferForm.reason = '调整床位'
    encounterRef.value = { ...baseEncounter, status: 'DISCHARGED' }
    await state.submitTransfer()
    expect(caseApi.transferEncounterBed).not.toHaveBeenCalled()
    expect(ElMessage.warning).toHaveBeenCalledWith('已出院或已归档的住院记录不能转床')
    wrapper.unmount()
  })

  it('编辑住院信息界面仅只读展示护理级别，不存在护理级别输入或选择控件', async () => {
    caseApi.updateEncounter.mockReset()
    const baseEncounter = {
      encounter_no: 'ENC_EDIT_UI',
      case_no: 'CASE_1',
      ward_id: 'WARD_1',
      status: 'IN_HOSPITAL',
      version: 3,
      nursing_level: 'LEVEL_2',
      condition_level: '稳定',
      chief_complaint: '发热',
      admission_diagnosis: '肺炎',
      responsible_nursing_resource: ''
    }
    await setupDoctorSession()
    caseApi.getEncounter.mockResolvedValue({ encounter: baseEncounter })
    caseApi.listWards.mockResolvedValue({ wards: [] })
    caseApi.listBeds.mockResolvedValue({ beds: [] })
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(EncounterWorkspace, {
      props: { encounterNo: 'ENC_EDIT_UI' },
      global: {
        plugins: [pinia, ElementPlus],
        stubs: {
          RouterLink: { template: '<a><slot /></a>' },
          EncounterDocuments: true,
          EncounterClinical: true,
          EncounterDeadlines: true,
          EncounterQuality: true,
          EncounterHomepage: true,
          EncounterNursing: true,
          EncounterArchive: true,
          EncounterTimeline: true,
          EncounterDischargeDialog: true
        }
      }
    })
    await flushPromises()
    await findButton(wrapper, '编辑住院信息').trigger('click')
    await flushPromises()
    const nursingItem = wrapper.findAll('.el-form-item').find((item) => {
      const label = item.find('.el-form-item__label')
      return label.exists() && label.text().trim() === '护理级别（只读）'
    })
    expect(nursingItem).toBeTruthy()
    expect(nursingItem.find('input, select, textarea').exists()).toBe(false)
    expect(nursingItem.text()).toContain(NURSING_LEVEL_LABELS.LEVEL_2)
    expect(wrapper.text()).toContain('护理级别在办理入院时确定，当前页面只读')
    wrapper.unmount()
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
    expect(caseApi.normalizeLegacyCaseGender).not.toHaveBeenCalled()
    expect(caseApi.createPreAdmission).toHaveBeenCalledWith(expect.objectContaining({
      case_no: 'CASE_1',
      source: 'DIRECT',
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
    expect(state.admitForm.nursing_level).toBe('LEVEL_2')
    state.admitForm.chief_complaint = '咳嗽 3 天'
    state.admitForm.admission_diagnosis = '社区获得性肺炎'
    const encounterResult = await state.submitAdmit()
    expect(encounterResult).toEqual({ encounter_no: 'ENC_NEW' })
    expect(caseApi.admitPreAdmission).toHaveBeenCalledWith('PRE_1', expect.objectContaining({
      attending_doctor_id: 'DOC_001',
      nursing_level: 'LEVEL_2',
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

  it('预留床位冲突刷新后回填最新版本，再次提交使用新版本', async () => {
    const waiting = {
      pre_admission_no: 'PRE_CONFLICT',
      case_no: 'CASE_1',
      preferred_ward_id: 'WARD_1',
      status: 'WAITING',
      version: 1
    }
    const { state } = mountComposable()
    state.openReserve(waiting)
    state.reserveForm.bed_id = 'BED_1'
    state.reserveForm.reason = '有空床'
    caseApi.reservePreAdmissionBed
      .mockRejectedValueOnce(Object.assign(new Error('预入院信息已变化，请刷新后重新确认'), { code: 40901 }))
      .mockResolvedValueOnce({ pre_admission: { ...waiting, status: 'RESERVED', version: 5 } })
    caseApi.listPreAdmissions.mockResolvedValue({
      pre_admissions: [{ ...waiting, version: 4, updated_at_ms: 1700000005000 }]
    })

    expect(await state.submitReserve()).toBeNull()
    expect(state.reserveVisible.value).toBe(true)
    expect(state.reserveTarget.value.version).toBe(4)
    expect(state.reserveError.value).toContain('最新版本')

    await state.submitReserve()
    expect(caseApi.reservePreAdmissionBed).toHaveBeenCalledTimes(2)
    expect(caseApi.reservePreAdmissionBed.mock.calls[1][1]).toMatchObject({
      bed_id: 'BED_1',
      expected_version: 4,
      reason: '有空床'
    })
  })

  it('确认入院 40902 冲突刷新后回填最新版本，再次提交使用新版本', async () => {
    const reserved = {
      pre_admission_no: 'PRE_ADMIT_CONFLICT',
      case_no: 'CASE_1',
      preferred_ward_id: 'WARD_1',
      status: 'RESERVED',
      version: 2,
      reserved_bed_id: 'BED_1'
    }
    const { state } = mountComposable()
    state.openAdmit(reserved)
    state.admitForm.chief_complaint = '咳嗽 3 天'
    state.admitForm.admission_diagnosis = '社区获得性肺炎'
    caseApi.admitPreAdmission
      .mockRejectedValueOnce(Object.assign(new Error('目标资源暂时不可用，请刷新后重试'), { code: 40902 }))
      .mockResolvedValueOnce({
        encounter: { encounter_no: 'ENC_NEW' },
        pre_admission: { ...reserved, status: 'ADMITTED', version: 6 }
      })
    caseApi.listPreAdmissions.mockResolvedValue({
      pre_admissions: [{ ...reserved, version: 5 }]
    })

    expect(await state.submitAdmit()).toBeNull()
    expect(state.admitVisible.value).toBe(true)
    expect(state.admitTarget.value.version).toBe(5)
    expect(state.admitError.value).toContain('最新版本')

    await state.submitAdmit()
    expect(caseApi.admitPreAdmission).toHaveBeenCalledTimes(2)
    expect(caseApi.admitPreAdmission.mock.calls[1][1]).toMatchObject({
      nursing_level: 'LEVEL_2',
      expected_version: 5
    })
  })

  it('取消预入院冲突刷新后回填最新版本，再次提交使用新版本', async () => {
    const waiting = {
      pre_admission_no: 'PRE_CANCEL_CONFLICT',
      case_no: 'CASE_1',
      status: 'WAITING',
      version: 1
    }
    const { state } = mountComposable()
    state.openCancel(waiting)
    state.cancelForm.reason = '患者暂缓入院'
    caseApi.cancelPreAdmission
      .mockRejectedValueOnce(Object.assign(new Error('预入院信息已变化，请刷新后重新确认'), { code: 40901 }))
      .mockResolvedValueOnce({ pre_admission: { ...waiting, status: 'CANCELLED', version: 7 } })
    caseApi.listPreAdmissions.mockResolvedValue({
      pre_admissions: [{ ...waiting, version: 6 }]
    })

    expect(await state.submitCancel()).toBeNull()
    expect(state.cancelVisible.value).toBe(true)
    expect(state.cancelTarget.value.version).toBe(6)
    expect(state.cancelError.value).toContain('最新版本')

    await state.submitCancel()
    expect(caseApi.cancelPreAdmission).toHaveBeenCalledTimes(2)
    expect(caseApi.cancelPreAdmission.mock.calls[1][1]).toMatchObject({
      expected_version: 6,
      reason: '患者暂缓入院'
    })
  })

  it('创建预入院 40902 非重复冲突不追加“已存在有效预入院”，仅重复预入院场景给出该提示', async () => {
    const { state } = mountComposable({ initialCaseNo: 'CASE_1' })
    state.openCreate()
    state.createForm.ward_id = 'WARD_1'
    state.createForm.department = '呼吸内科'
    state.createForm.admission_reason = '胸闷待查'
    caseApi.createPreAdmission.mockRejectedValueOnce(
      Object.assign(new Error('目标资源暂时不可用，请刷新后重试'), {
        code: 40902,
        rawMessage: 'bed reservation temporarily unavailable'
      })
    )
    expect(await state.submitCreate()).toBeNull()
    expect(state.createError.value).toContain('已刷新预入院列表')
    expect(state.createError.value).not.toContain('有效预入院')

    caseApi.createPreAdmission.mockRejectedValueOnce(
      Object.assign(new Error('该患者已存在有效的预入院记录，请先在预入院列表处理'), {
        code: 40901,
        rawMessage: 'patient already has an active pre-admission'
      })
    )
    expect(await state.submitCreate()).toBeNull()
    expect(state.createError.value).toContain('已存在该患者的有效预入院')
  })
})

describe('转床床位加载竞态', () => {
  beforeEach(async () => {
    await setupDoctorSession()
    Object.values(caseApi).forEach((fn) => fn?.mockReset?.())
  })

  it('旧病区床位响应晚到时不覆盖最新结果，loading 仅由最新请求关闭', async () => {
    const first = {}
    const second = {}
    const firstPromise = new Promise((resolve) => { first.resolve = resolve })
    const secondPromise = new Promise((resolve) => { second.resolve = resolve })
    caseApi.listBeds.mockReturnValueOnce(firstPromise).mockReturnValueOnce(secondPromise)
    const encounterRef = ref({ ...encounter, status: 'IN_HOSPITAL' })
    const state = {}
    const wrapper = mount({
      setup() {
        Object.assign(
          state,
          useEncounterActions({
            encounter: encounterRef,
            isArchived: computed(() => encounterRef.value?.status === 'ARCHIVED'),
            isClosed: computed(() => ['DISCHARGED', 'ARCHIVED'].includes(encounterRef.value?.status)),
            loadEncounter: vi.fn(),
            loadFacility: vi.fn()
          })
        )
        return () => null
      }
    })
    state.transferForm.ward_id = 'WARD_A'
    const firstCall = state.loadTransferBeds()
    expect(state.transferBedsLoading.value).toBe(true)
    state.transferForm.ward_id = 'WARD_B'
    const secondCall = state.loadTransferBeds()
    expect(caseApi.listBeds).toHaveBeenCalledTimes(2)

    first.resolve({ beds: [{ bed_id: 'BED_A', ward_id: 'WARD_A', allowed_gender: 'ANY' }] })
    await firstCall
    expect(state.transferBedsLoading.value).toBe(true)
    expect(state.transferBeds.value).toEqual([])

    second.resolve({ beds: [{ bed_id: 'BED_B', ward_id: 'WARD_B', allowed_gender: 'ANY' }] })
    await secondCall
    expect(state.transferBedsLoading.value).toBe(false)
    expect(state.transferBeds.value.map((bed) => bed.bed_id)).toEqual(['BED_B'])
    expect(state.transferForm.bed_id).toBe('')
    wrapper.unmount()
  })
})
