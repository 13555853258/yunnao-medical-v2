import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

const mockRoute = reactive({ path: '/case-assistant/admissions', fullPath: '/case-assistant/admissions', query: {} })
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
import { usePreAdmission } from '@/views/case-assistant/usePreAdmission'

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

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function mountPreAdmission(options = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const state = {}
  const wrapper = mount(
    {
      setup() {
        Object.assign(state, usePreAdmission(options))
        return () => null
      }
    },
    { global: { plugins: [pinia, ElementPlus] } }
  )
  return { state, wrapper }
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

  it('路由 query 变化后新建预入院使用最新病案号/患者号，不残留旧病案提示', async () => {
    mockRoute.query = { case_no: 'CASE_1', patient_id: 'P10001' }
    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    expect(wrapper.text()).toContain('正在为病案号 CASE_1（患者 P10001）办理入院')
    expect(wrapper.text()).toContain('查看病案详情')
    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    expect(wrapper.find('.test-dialog input[placeholder="例如 CASE_..."]').element.value).toBe('CASE_1')
    await findButton(wrapper, '取消').trigger('click')
    await flushPromises()
    expect(wrapper.find('.test-dialog').exists()).toBe(false)

    mockRoute.query = { case_no: 'CASE_2', patient_id: 'P10002' }
    await nextTick()
    await flushPromises()
    expect(wrapper.text()).toContain('正在为病案号 CASE_2（患者 P10002）办理入院')
    expect(wrapper.text()).not.toContain('CASE_1')
    expect(api.listPreAdmissions).toHaveBeenLastCalledWith(
      expect.objectContaining({ patient_id: 'P10002' })
    )
    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    expect(wrapper.find('.test-dialog input[placeholder="例如 CASE_..."]').element.value).toBe('CASE_2')
    await findButton(wrapper, '取消').trigger('click')
    await flushPromises()

    mockRoute.query = {}
    await nextTick()
    await flushPromises()
    expect(wrapper.text()).not.toContain('正在为病案号')
    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    expect(wrapper.find('.test-dialog input[placeholder="例如 CASE_..."]').element.value).toBe('')
    wrapper.unmount()
  }, 30000)

  it('新建预入院病区下拉仅展示启用病区，停用病区不出现且空态提示同步', async () => {
    api.listWards.mockResolvedValue({
      wards: [
        { ward_id: 'WARD_ON', name: '启用病区', department: '呼吸内科', enabled: true },
        { ward_id: 'WARD_OFF', name: '停用病区', department: '呼吸内科', enabled: false }
      ]
    })
    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    const dialog = wrapper.find('.test-dialog')
    const wardSelect = dialog.findAll('select').find((select) =>
      select.findAll('option').some((option) => ['WARD_ON', 'WARD_OFF'].includes(option.attributes('value')))
    )
    expect(wardSelect).toBeTruthy()
    const wardValues = wardSelect.findAll('option').map((option) => option.attributes('value'))
    expect(wardValues).toContain('WARD_ON')
    expect(wardValues).not.toContain('WARD_OFF')
    wrapper.unmount()

    api.listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_OFF_ONLY', name: '停用病区', department: '呼吸内科', enabled: false }]
    })
    const wrapper2 = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    await findButton(wrapper2, '新建预入院').trigger('click')
    await flushPromises()
    expect(wrapper2.text()).toContain('当前没有可用病区，请先在「病区与床位管理」中创建或启用病区。')
    expect(wrapper2.find('.test-dialog').text()).not.toContain('停用病区')
    wrapper2.unmount()
  }, 30000)

  it('创建预入院冲突失败后仍刷新设施并清空不可用的预选床位，同时保留冲突错误提示', async () => {
    mockRoute.query = { case_no: 'CASE_1', patient_id: 'P10001' }
    let bedOccupied = false
    api.listBeds.mockImplementation(async () => ({
      beds: [
        {
          bed_id: 'BED_1',
          ward_id: 'WARD_1',
          room_no: 'A',
          bed_no: '01',
          status: bedOccupied ? 'OCCUPIED' : 'AVAILABLE',
          allowed_gender: 'ANY',
          version: 1
        }
      ]
    }))
    api.createPreAdmission.mockImplementation(async () => {
      bedOccupied = true
      throw Object.assign(new Error('目标资源暂时不可用，请刷新后重试'), { code: 40901, rawMessage: 'bed reservation conflict' })
    })
    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    await wrapper.find('.test-dialog').findAll('select')[1].setValue('WARD_1')
    await flushPromises()
    const selects = wrapper.find('.test-dialog').findAll('select')
    await selects[3].setValue('BED_1')
    await flushPromises()
    expect(findBedOptions(wrapper)).toEqual(['BED_1'])
    const bedsBefore = api.listBeds.mock.calls.length

    await findButton(wrapper, '登记并预留床位').trigger('click')
    await flushPromises()

    expect(api.createPreAdmission).toHaveBeenCalledTimes(1)
    expect(api.createPreAdmission.mock.calls[0][0]).toMatchObject({ case_no: 'CASE_1', ward_id: 'WARD_1', bed_id: 'BED_1' })
    expect(api.listBeds.mock.calls.length).toBeGreaterThan(bedsBefore)
    expect(wrapper.text()).toContain('目标资源暂时不可用，请刷新后重试')
    expect(wrapper.text()).toContain('已刷新预入院列表')
    expect(wrapper.find('.test-dialog').findAll('select')[3].element.value).toBe('')
    expect(findBedOptions(wrapper)).toEqual([])
    wrapper.unmount()
  }, 30000)

  it('病区/床位乱序响应只采用最后一次设施刷新结果', async () => {
    const firstWards = deferred()
    const firstBeds = deferred()
    const secondWards = deferred()
    const secondBeds = deferred()
    api.listWards.mockReturnValueOnce(firstWards.promise).mockReturnValueOnce(secondWards.promise)
    api.listBeds.mockReturnValueOnce(firstBeds.promise).mockReturnValueOnce(secondBeds.promise)
    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    expect(api.listWards).toHaveBeenCalledTimes(1)
    await findButton(wrapper, '刷新').trigger('click')
    await flushPromises()
    expect(api.listWards).toHaveBeenCalledTimes(2)
    expect(api.listBeds).toHaveBeenCalledTimes(2)

    secondWards.resolve({
      wards: [{ ward_id: 'WARD_NEW', name: '新病区', department: '呼吸内科', enabled: true }]
    })
    secondBeds.resolve({
      beds: [{ bed_id: 'BED_NEW', ward_id: 'WARD_NEW', room_no: 'B', bed_no: '02', status: 'AVAILABLE', allowed_gender: 'ANY', version: 1 }]
    })
    await flushPromises()
    firstWards.resolve({
      wards: [{ ward_id: 'WARD_OLD', name: '旧病区', department: '呼吸内科', enabled: true }]
    })
    firstBeds.resolve({
      beds: [{ bed_id: 'BED_OLD', ward_id: 'WARD_OLD', room_no: 'A', bed_no: '01', status: 'AVAILABLE', allowed_gender: 'ANY', version: 1 }]
    })
    await flushPromises()

    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    const dialog = wrapper.find('.test-dialog')
    const wardSelect = dialog.findAll('select').find((select) =>
      select.findAll('option').some((option) => ['WARD_NEW', 'WARD_OLD'].includes(option.attributes('value')))
    )
    const wardValues = wardSelect.findAll('option').map((option) => option.attributes('value'))
    expect(wardValues).toContain('WARD_NEW')
    expect(wardValues).not.toContain('WARD_OLD')
    await wardSelect.setValue('WARD_NEW')
    await flushPromises()
    expect(findBedOptions(wrapper)).toEqual(['BED_NEW'])
    wrapper.unmount()
  }, 30000)

  it('病区与床位加载失败时显示错误与重试入口，不误报“当前没有可用病区”', async () => {
    api.listWards.mockRejectedValueOnce(new Error('网络不可用'))
    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    const alert = wrapper.find('.ca-error[role="alert"]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('病区与床位信息加载失败，请重试')
    expect(alert.text()).toContain('网络不可用')
    expect(wrapper.text()).toContain('重试')

    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    expect(wrapper.find('.test-dialog').text()).not.toContain('当前没有可用病区')
    await findButton(wrapper, '取消').trigger('click')
    await flushPromises()

    api.listWards.mockResolvedValueOnce({
      wards: [{ ward_id: 'WARD_OFF', name: '停用病区', department: '呼吸内科', enabled: false }]
    })
    api.listBeds.mockResolvedValueOnce({ beds: [] })
    await findButton(wrapper, '重试').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ca-error[role="alert"]').exists()).toBe(false)
    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    expect(wrapper.find('.test-dialog').text()).toContain(
      '当前没有可用病区，请先在「病区与床位管理」中创建或启用病区。'
    )
    wrapper.unmount()
  }, 30000)

  it('创建预入院成功后保留病案上下文、同步创建患者筛选并清除隐藏新记录的筛选', async () => {
    mockRoute.query = { case_no: 'CASE_1', patient_id: 'P10001' }
    api.listWards.mockResolvedValue({
      wards: [
        { ward_id: 'WARD_1', name: '一病区', department: '呼吸内科', enabled: true },
        { ward_id: 'WARD_2', name: '二病区', department: '呼吸内科', enabled: true }
      ]
    })
    api.listBeds.mockResolvedValue({
      beds: [
        {
          bed_id: 'BED_1',
          ward_id: 'WARD_1',
          room_no: 'A',
          bed_no: '01',
          status: 'AVAILABLE',
          allowed_gender: 'ANY',
          version: 1
        }
      ]
    })
    const createdRow = {
      pre_admission_no: 'PRE_NEW',
      case_no: 'CASE_2',
      patient_id: 'P10002',
      status: 'RESERVED',
      preferred_ward_id: 'WARD_1',
      reserved_bed_id: 'BED_1',
      department: '呼吸内科',
      admission_reason: '首次入院',
      version: 1
    }
    api.listPreAdmissions.mockImplementation(async (params = {}) => ({
      pre_admissions: params.patient_id === 'P10002' ? [createdRow] : []
    }))
    api.createPreAdmission.mockResolvedValue({ pre_admission: createdRow })

    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    const toolbarSelects = wrapper.findAll('.ca-toolbar select')
    const statusSelect = toolbarSelects.find((select) =>
      select.findAll('option').some((option) => option.attributes('value') === 'ADMITTED')
    )
    const wardSelect = toolbarSelects.find((select) =>
      select.findAll('option').some((option) => option.attributes('value') === 'WARD_2')
    )
    await statusSelect.setValue('ADMITTED')
    await wardSelect.setValue('WARD_2')
    await flushPromises()
    expect(api.listPreAdmissions).toHaveBeenLastCalledWith(
      expect.objectContaining({ patient_id: 'P10001', status: 'ADMITTED', ward_id: 'WARD_2' })
    )

    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    await wrapper.find('.test-dialog input[placeholder="例如 CASE_..."]').setValue('CASE_2')
    await flushPromises()
    await wrapper.find('.test-dialog').findAll('select')[1].setValue('WARD_1')
    await flushPromises()
    await wrapper.find('.test-dialog').findAll('select')[3].setValue('BED_1')
    await flushPromises()
    await findButton(wrapper, '登记并预留床位').trigger('click')
    await flushPromises()

    expect(api.createPreAdmission).toHaveBeenCalledWith(
      expect.objectContaining({ case_no: 'CASE_2', ward_id: 'WARD_1', bed_id: 'BED_1' })
    )
    expect(mockRouter.replace).toHaveBeenCalledWith({
      name: 'CaseAssistantAdmissions',
      query: { case_no: 'CASE_2', patient_id: 'P10002' }
    })
    expect(api.listPreAdmissions).toHaveBeenLastCalledWith(
      expect.objectContaining({
        patient_id: 'P10002',
        status: undefined,
        ward_id: undefined,
        offset: 0
      })
    )
    expect(wrapper.find('.test-dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('PRE_NEW')
    expect(wrapper.text()).toContain('CASE_2')
    wrapper.unmount()
  }, 30000)

  it('已入院行展示住院号与进入住院工作台入口，非可操作状态展示明确文案', async () => {
    mockRoute.query = {}
    api.listPreAdmissions.mockResolvedValue({
      pre_admissions: [
        {
          pre_admission_no: 'PRE_A',
          case_no: 'CASE_1',
          patient_id: 'P10001',
          status: 'ADMITTED',
          encounter_no: 'ENC_9',
          version: 1,
          admission_reason: '待入院'
        },
        {
          pre_admission_no: 'PRE_C',
          case_no: 'CASE_1',
          patient_id: 'P10001',
          status: 'CANCELLED',
          version: 1,
          admission_reason: '待入院'
        },
        {
          pre_admission_no: 'PRE_E',
          case_no: 'CASE_1',
          patient_id: 'P10001',
          status: 'EXPIRED',
          version: 1,
          admission_reason: '待入院'
        },
        {
          pre_admission_no: 'PRE_M',
          case_no: 'CASE_1',
          patient_id: 'P10001',
          status: 'ADMITTED',
          version: 1,
          admission_reason: '待入院'
        }
      ]
    })
    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    const text = wrapper.text()
    expect(text).toContain('住院号')
    expect(text).toContain('ENC_9')
    expect(text).toContain('进入住院工作台')
    expect(text).toContain('已入院（缺少住院号）')
    expect(text).toContain('已取消')
    expect(text).toContain('已过期')
    expect(text).not.toContain('不可操作')

    await findButton(wrapper, '进入住院工作台').trigger('click')
    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_9' },
      query: { from: 'admissions' }
    })
    wrapper.unmount()
  }, 30000)

  it('预留床位冲突后刷新设施，清空已不可用的预选床位并保留弹窗', async () => {
    mockRoute.query = {}
    let bedOccupied = false
    const row = {
      pre_admission_no: 'PRE_R1',
      case_no: 'CASE_1',
      patient_id: 'P10001',
      status: 'WAITING',
      version: 1,
      preferred_ward_id: 'WARD_1',
      admission_reason: '待入院'
    }
    api.listPreAdmissions.mockResolvedValue({ pre_admissions: [row] })
    api.listBeds.mockImplementation(async () => ({
      beds: [
        {
          bed_id: 'BED_1',
          ward_id: 'WARD_1',
          room_no: 'A',
          bed_no: '01',
          status: bedOccupied ? 'OCCUPIED' : 'AVAILABLE',
          allowed_gender: 'ANY',
          version: 1
        }
      ]
    }))
    api.reservePreAdmissionBed.mockImplementation(async () => {
      bedOccupied = true
      throw Object.assign(new Error('预入院信息已变化，请刷新后重新确认'), { code: 40901 })
    })

    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()
    await findButton(wrapper, '预留床位').trigger('click')
    await flushPromises()
    const dialog = wrapper.find('.test-dialog')
    const bedSelect = dialog.findAll('select').find((select) =>
      select.findAll('option').some((option) => option.attributes('value') === 'BED_1')
    )
    expect(bedSelect).toBeTruthy()
    await bedSelect.setValue('BED_1')
    await flushPromises()
    await findButton(wrapper, '确认预留').trigger('click')
    await flushPromises()

    expect(api.reservePreAdmissionBed).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.test-dialog').exists()).toBe(true)
    expect(wrapper.find('.test-dialog').find('select').element.value).toBe('')
    expect(wrapper.find('.test-dialog').text()).toContain('目标病区当前没有符合患者性别的空闲床位')
    expect(wrapper.find('.test-dialog').text()).toContain('已刷新预入院列表并按最新版本回填')
    wrapper.unmount()
  }, 30000)
})

describe('预入院提交与冲突恢复细节', () => {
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

  it('预留床位时校验预留过期时间必须晚于当前时间', async () => {
    const { state, wrapper } = mountPreAdmission()
    state.openReserve({
      pre_admission_no: 'PRE_1',
      case_no: 'CASE_1',
      preferred_ward_id: 'WARD_1',
      status: 'WAITING',
      version: 1
    })
    state.reserveForm.bed_id = 'BED_1'
    state.reserveForm.reason = '预留床位'
    state.reserveForm.expires_at = new Date(Date.now() - 60_000)
    expect(await state.submitReserve()).toBeNull()
    expect(state.reserveError.value).toBe('预留过期时间必须晚于当前时间')
    expect(api.reservePreAdmissionBed).not.toHaveBeenCalled()

    state.reserveForm.expires_at = new Date(Date.now() + 3600_000)
    api.reservePreAdmissionBed.mockResolvedValue({
      pre_admission: { pre_admission_no: 'PRE_1', status: 'RESERVED', version: 2 }
    })
    expect(await state.submitReserve()).toMatchObject({ status: 'RESERVED' })
    expect(api.reservePreAdmissionBed).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('创建预入院成功后回到第一页并按创建患者重新查询', async () => {
    const { state, wrapper } = mountPreAdmission({ initialPatientId: 'P10001' })
    state.page.value = 2
    await flushPromises()
    api.listPreAdmissions.mockClear()
    api.createPreAdmission.mockResolvedValue({
      pre_admission: {
        pre_admission_no: 'PRE_2',
        case_no: 'CASE_2',
        patient_id: 'P10002',
        status: 'WAITING',
        version: 1,
        preferred_ward_id: 'WARD_1'
      }
    })
    state.openCreate()
    state.createForm.case_no = 'CASE_2'
    state.createForm.ward_id = 'WARD_1'
    state.createForm.department = '呼吸内科'
    state.createForm.admission_reason = '待入院'
    state.createForm.bed_id = ''
    await state.submitCreate()
    expect(state.page.value).toBe(1)
    expect(state.patientFilter.value).toBe('P10002')
    expect(api.listPreAdmissions).toHaveBeenCalledTimes(1)
    expect(api.listPreAdmissions).toHaveBeenCalledWith(
      expect.objectContaining({ patient_id: 'P10002', offset: 0 })
    )
    wrapper.unmount()
  })

  it('病案性别同步 40901 冲突时刷新病案并提示核对，不当作预入院冲突刷新预入院列表', async () => {
    const conflict = () => Object.assign(new Error('病案版本已变化，请刷新后重新确认'), { code: 40901 })

    // 创建预入院
    api.normalizeLegacyCaseGender.mockRejectedValueOnce(conflict())
    const createCase = mountPreAdmission({ initialCaseNo: 'CASE_1' })
    createCase.state.openCreate()
    await createCase.state.onWardChange('WARD_1', [
      { ward_id: 'WARD_1', name: '一病区', department: '呼吸内科' }
    ])
    createCase.state.createForm.bed_id = 'BED_1'
    const createCallsBefore = api.getCase.mock.calls.length
    expect(await createCase.state.submitCreate()).toBeNull()
    expect(api.createPreAdmission).not.toHaveBeenCalled()
    expect(createCase.state.createError.value).toBe('病案信息已更新，请核对后重试')
    expect(createCase.state.createError.value).not.toContain('已刷新预入院列表')
    expect(api.listPreAdmissions).not.toHaveBeenCalled()
    expect(api.getCase.mock.calls.length).toBeGreaterThan(createCallsBefore)
    createCase.wrapper.unmount()

    // 预留床位
    api.normalizeLegacyCaseGender.mockRejectedValueOnce(conflict())
    const reserveCase = mountPreAdmission()
    reserveCase.state.openReserve({
      pre_admission_no: 'PRE_1',
      case_no: 'CASE_1',
      preferred_ward_id: 'WARD_1',
      status: 'WAITING',
      version: 1
    })
    reserveCase.state.reserveForm.bed_id = 'BED_1'
    reserveCase.state.reserveForm.reason = '有空床'
    expect(await reserveCase.state.submitReserve()).toBeNull()
    expect(api.reservePreAdmissionBed).not.toHaveBeenCalled()
    expect(reserveCase.state.reserveError.value).toBe('病案信息已更新，请核对后重试')
    expect(reserveCase.state.reserveVisible.value).toBe(true)
    expect(api.listPreAdmissions).not.toHaveBeenCalled()
    reserveCase.wrapper.unmount()

    // 确认入院
    api.normalizeLegacyCaseGender.mockRejectedValueOnce(conflict())
    const admitCase = mountPreAdmission()
    admitCase.state.openAdmit({
      pre_admission_no: 'PRE_2',
      case_no: 'CASE_1',
      preferred_ward_id: 'WARD_1',
      status: 'RESERVED',
      reserved_bed_id: 'BED_1',
      preferred_bed_id: 'BED_1',
      preliminary_diagnosis: '发热待查',
      version: 2
    })
    admitCase.state.admitForm.attending_doctor_id = 'DOC_001'
    expect(await admitCase.state.submitAdmit()).toBeNull()
    expect(api.admitPreAdmission).not.toHaveBeenCalled()
    expect(admitCase.state.admitError.value).toBe('病案信息已更新，请核对后重试')
    expect(admitCase.state.admitVisible.value).toBe(true)
    expect(api.listPreAdmissions).not.toHaveBeenCalled()
    admitCase.wrapper.unmount()
  })

  it('冲突后刷新预入院列表失败时保留弹窗与现有列表，并提示加载失败而不是记录不存在', async () => {
    const { state, wrapper } = mountPreAdmission()
    const row = {
      pre_admission_no: 'PRE_1',
      case_no: 'CASE_1',
      preferred_ward_id: 'WARD_1',
      status: 'WAITING',
      version: 1
    }
    state.preAdmissions.value = [row]
    state.openReserve(row)
    state.reserveForm.bed_id = 'BED_1'
    state.reserveForm.reason = '有空床'
    api.reservePreAdmissionBed.mockRejectedValueOnce(
      Object.assign(new Error('预入院信息已变化，请刷新后重新确认'), { code: 40901 })
    )
    api.listPreAdmissions.mockRejectedValueOnce(new Error('网络异常'))
    expect(await state.submitReserve()).toBeNull()
    expect(state.reserveVisible.value).toBe(true)
    expect(state.preAdmissions.value).toHaveLength(1)
    expect(state.reserveError.value).toContain('刷新预入院列表失败')
    expect(state.reserveError.value).toContain('网络异常')
    expect(state.reserveError.value).not.toContain('已不在当前列表')
    wrapper.unmount()
  })
})
