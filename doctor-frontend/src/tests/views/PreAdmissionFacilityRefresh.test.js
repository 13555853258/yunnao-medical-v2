import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

const mockRoute = { path: '/case-assistant/admissions', fullPath: '/case-assistant/admissions', query: {} }
const mockRouter = { push: vi.fn(), replace: vi.fn() }
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => mockRouter,
  onBeforeRouteLeave: () => {}
}))

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/caseAssistant'
import { doctorProfileKey, doctorProfileTokenKey, doctorTokenKey } from '@/api/caseAssistantGateway'
import PreAdmissionView from '@/views/case-assistant/PreAdmissionView.vue'
import { useBedOperations } from '@/views/case-assistant/useBedOperations'

const dialogStub = {
  props: ['modelValue', 'title'],
  template: '<div v-if="modelValue" class="test-dialog"><div class="test-dialog-title">{{ title }}</div><slot /><slot name="footer" /></div>'
}
const selectStub = {
  props: ['modelValue', 'placeholder', 'disabled', 'loading'],
  emits: ['update:modelValue', 'change'],
  template: '<select class="test-select" :value="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.value); $emit(\'change\', $event.target.value)"><slot /></select>'
}
const optionStub = {
  props: ['value', 'label'],
  template: '<option :value="value">{{ label ?? value }}</option>'
}
const inputStub = {
  props: ['modelValue', 'placeholder', 'disabled'],
  emits: ['update:modelValue'],
  template: '<input class="test-input" :value="modelValue" :placeholder="placeholder" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />'
}
const buttonStub = {
  props: ['disabled', 'loading'],
  emits: ['click'],
  template: '<button type="button" :disabled="disabled" @click="$emit(\'click\', $event)"><slot /></button>'
}
const formStub = { template: '<form @submit.prevent=""><slot /></form>' }
const formItemStub = { template: '<div class="test-form-item"><slot /></div>' }

function mountWithStubs(component, props) {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(component, {
    props,
    global: {
      plugins: [pinia, ElementPlus],
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        ElDialog: dialogStub,
        ElSelect: selectStub,
        ElOption: optionStub,
        ElInput: inputStub,
        ElButton: buttonStub,
        ElForm: formStub,
        ElFormItem: formItemStub,
        CaPager: true
      }
    }
  })
}

function findButton(wrapper, text) {
  const button = wrapper.findAll('button').find((item) => item.text().trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
}

function findBedOptions(wrapper) {
  const dialog = wrapper.find('.test-dialog')
  const select = dialog
    .findAll('select')
    .find((item) => item.findAll('option').some((option) => String(option.attributes('value') || '').startsWith('BED_')))
  return select ? select.findAll('option').map((option) => option.attributes('value')) : []
}

describe('预入院取消与床位清洁完成后刷新床位', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => {
      if (typeof fn?.mockReset === 'function') fn.mockReset()
    })
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-token')
    sessionStorage.setItem(
      doctorProfileKey,
      JSON.stringify({ doctor_id: 'DOC_001', name: '张文远', department: '呼吸内科' })
    )
    mockRoute.query = {}
    mockRouter.push.mockReset()
    mockRouter.replace.mockReset()

    api.listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_1', name: '一病区', department: '呼吸内科', enabled: true }]
    })
    api.listBedWaitlist.mockResolvedValue({ entries: [] })
    api.listBedCleaningTasks.mockResolvedValue({ tasks: [] })
    api.listBedOccupancyHistory.mockResolvedValue({ occupancies: [] })
    api.listPreAdmissions.mockResolvedValue({ pre_admissions: [] })
    api.getCase.mockResolvedValue({
      inpatient_case: {
        case_no: 'CASE_1',
        patient_id: 'P10001',
        version: 1,
        profile: { patient_id: 'P10001', gender: 'MALE' }
      }
    })
    api.normalizeLegacyCaseGender.mockImplementation(async (data) => {
      const current = data?.inpatient_case || data || null
      return { changed: false, inpatient_case: current }
    })
  })

  it('取消预入院成功后刷新预入院列表与床位设施，新释放床位出现在可选空闲床位中', async () => {
    let bedReleased = false
    api.listPreAdmissions
      .mockResolvedValueOnce({
        pre_admissions: [
          {
            pre_admission_no: 'PRE_CANCEL',
            case_no: 'CASE_1',
            patient_id: 'P10001',
            status: 'WAITING',
            version: 1,
            preferred_ward_id: 'WARD_1',
            admission_reason: '待入院'
          }
        ]
      })
      .mockResolvedValue({
        pre_admissions: [
          {
            pre_admission_no: 'PRE_CANCEL',
            case_no: 'CASE_1',
            patient_id: 'P10001',
            status: 'CANCELLED',
            version: 2,
            preferred_ward_id: 'WARD_1',
            admission_reason: '待入院'
          }
        ]
      })
    api.listBeds.mockImplementation(async () => ({
      beds: [
        {
          bed_id: 'BED_RELEASED',
          ward_id: 'WARD_1',
          room_no: 'A',
          bed_no: '01',
          status: bedReleased ? 'AVAILABLE' : 'RESERVED',
          allowed_gender: 'ANY',
          version: 1
        }
      ]
    }))
    api.cancelPreAdmission.mockImplementation(async () => {
      bedReleased = true
      return { pre_admission: { pre_admission_no: 'PRE_CANCEL', status: 'CANCELLED', version: 2 } }
    })

    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    expect(api.listBeds.mock.calls.length).toBeGreaterThanOrEqual(1)
    expect(api.listWards.mock.calls.length).toBeGreaterThanOrEqual(1)
    const bedsBefore = api.listBeds.mock.calls.length
    const wardsBefore = api.listWards.mock.calls.length

    await findButton(wrapper, '取消').trigger('click')
    await flushPromises()
    await wrapper.find('input[placeholder="例如 患者暂缓入院"]').setValue('患者暂缓入院')
    await findButton(wrapper, '确认取消').trigger('click')
    await flushPromises()

    expect(api.cancelPreAdmission).toHaveBeenCalledWith('PRE_CANCEL', {
      expected_version: 1,
      reason: '患者暂缓入院'
    })
    expect(api.listBeds.mock.calls.length).toBeGreaterThan(bedsBefore)
    expect(api.listWards.mock.calls.length).toBeGreaterThan(wardsBefore)

    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    const selects = wrapper.find('.test-dialog').findAll('select')
    await selects[1].setValue('WARD_1')
    await flushPromises()
    expect(findBedOptions(wrapper)).toEqual(['BED_RELEASED'])
    wrapper.unmount()
  }, 30000)

  it('完成床位清洁成功后刷新床位设施，新可用床位出现在可选空闲床位中', async () => {
    let bedAvailable = false
    api.listBeds.mockImplementation(async () => ({
      beds: [
        {
          bed_id: 'BED_CLEANED',
          ward_id: 'WARD_1',
          room_no: 'B',
          bed_no: '02',
          status: bedAvailable ? 'AVAILABLE' : 'CLEANING',
          allowed_gender: 'ANY',
          version: 1
        }
      ]
    }))
    api.listBedCleaningTasks.mockResolvedValue({
      tasks: [
        {
          task_id: 'CLEAN_1',
          ward_id: 'WARD_1',
          bed_id: 'BED_CLEANED',
          status: 'PENDING',
          version: 1,
          priority: 'NORMAL',
          reason: '出院后清洁',
          requested_at_ms: 1700000000000,
          due_at_ms: 1700003600000
        }
      ]
    })
    api.completeBedCleaningTask.mockImplementation(async () => {
      bedAvailable = true
      return { task: { task_id: 'CLEAN_1', status: 'COMPLETED', version: 2 } }
    })

    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    const bedsBefore = api.listBeds.mock.calls.length
    const wardsBefore = api.listWards.mock.calls.length

    await findButton(wrapper, '完成清洁').trigger('click')
    await flushPromises()
    await findButton(wrapper, '确认完成').trigger('click')
    await flushPromises()

    expect(api.completeBedCleaningTask).toHaveBeenCalledWith('CLEAN_1', {
      expected_version: 1,
      reason: '床位清洁完成，恢复可用'
    })
    expect(api.listBeds.mock.calls.length).toBeGreaterThan(bedsBefore)
    expect(api.listWards.mock.calls.length).toBeGreaterThan(wardsBefore)

    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    const selects = wrapper.find('.test-dialog').findAll('select')
    await selects[1].setValue('WARD_1')
    await flushPromises()
    expect(findBedOptions(wrapper)).toEqual(['BED_CLEANED'])
    wrapper.unmount()
  }, 30000)

  it('完成床位清洁 40901 冲突后回填最新任务版本，再次提交使用新版本', async () => {
    const initialTask = {
      task_id: 'CLEAN_2',
      ward_id: 'WARD_1',
      bed_id: 'BED_2',
      status: 'PENDING',
      version: 1
    }
    const state = {}
    const wrapper = mount({
      setup() {
        Object.assign(state, useBedOperations())
        return () => null
      }
    })
    api.listBedCleaningTasks.mockResolvedValue({
      tasks: [{ ...initialTask, version: 2, status: 'IN_PROGRESS' }]
    })
    api.completeBedCleaningTask
      .mockRejectedValueOnce(Object.assign(new Error('床位清洁任务已被更新，请刷新后重试'), { code: 40901 }))
      .mockResolvedValueOnce({ task: { ...initialTask, status: 'COMPLETED', version: 3 } })

    state.openComplete(initialTask)
    state.completeForm.reason = '床位清洁完成，恢复可用'
    expect(await state.submitComplete()).toBeNull()
    expect(state.completeVisible.value).toBe(true)
    expect(state.completeTarget.value.version).toBe(2)
    expect(state.completeError.value).toContain('最新版本')

    await state.submitComplete()
    expect(api.completeBedCleaningTask).toHaveBeenCalledTimes(2)
    expect(api.completeBedCleaningTask.mock.calls[1][1]).toMatchObject({
      expected_version: 2,
      reason: '床位清洁完成，恢复可用'
    })
    wrapper.unmount()
  })
})
