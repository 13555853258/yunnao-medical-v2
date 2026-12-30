import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import AppointmentDetail from '@/pages/registrations/detail.vue'
import { getGatewayBooking } from '@/api/gateway-triage'
import { getAppointmentQueue } from '@/api/patient-visit-guidance'

const page = vi.hoisted(() => ({
  query: { id: 'APPT_DETAIL_1' },
  show: () => {},
  hide: () => {},
}))

vi.mock('@/utils/patient-api-config', () => ({
  USE_UNIFIED_GATEWAY: true,
  PATIENT_TOKEN_KEY: 'patient-token',
}))

vi.mock('@/api/patient-visit-guidance', async () => {
  const actual = await vi.importActual<typeof import('@/api/patient-visit-guidance')>('@/api/patient-visit-guidance')
  return { ...actual, getAppointmentQueue: vi.fn() }
})

vi.mock('@/api/gateway-triage', () => ({
  bookingStatus: (record: { status: string; checkedInAtMs?: number | null }) => record.checkedInAtMs != null ? '已报到，候诊中' : record.status,
  canCheckIn: vi.fn(() => false),
  newBookingRequestId: () => 'check-in-test',
  getGatewayBooking: vi.fn(),
  updateGatewayBooking: vi.fn(),
}))
vi.mock('@/api/gateway-exams', () => ({ examListUrl: (id: string) => `/pages/reports/list?encounterId=${id}` }))
vi.mock('@/api/gateway-visit-records', () => ({ recordDetailUrl: (id: string) => `/pages/medical-records/detail?id=${id}&type=outpatient` }))
vi.mock('@/api/patient', () => ({ cancelRegistration: vi.fn(), getRegistrationDetail: vi.fn() }))
vi.mock('@/utils/request', () => ({ showError: vi.fn() }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: (query: Record<string, string>) => void) => load(page.query),
  onShow: (show: () => void) => { page.show = show; show() },
  onHide: (hide: () => void) => { page.hide = hide },
  onUnload: vi.fn(),
}))

const storage = new Map<string, unknown>()
const booking = {
  id: 'APPT_DETAIL_1', patientName: '', departmentName: '呼吸内科', doctorName: '林医生',
  registrationDate: '2026-12-24', timeSlot: '上午' as const, status: '待就诊' as const, checkedInAtMs: 1000,
  encounterId: 'ENC_DETAIL_1',
}
const queue = {
  appointment_id: 'APPT_DETAIL_1', queue_no: 'A021', current_no: 'A020', ahead_count: 1,
  estimated_minutes: 4, queue_status: 'CALLED' as const, called_at_ms: 1700000000000,
  location_id: 'DOC_001', location_name: '呼吸内科诊室',
}

beforeEach(() => {
  vi.useFakeTimers()
  storage.clear()
  storage.set('patient-token', 'token-one')
  vi.mocked(uni.getStorageSync).mockImplementation(key => storage.get(key))
  vi.mocked(uni.setStorageSync).mockImplementation((key, value) => { storage.set(key, value) })
  vi.mocked(uni.removeStorageSync).mockImplementation(key => { storage.delete(key) })
  vi.mocked(uni.showToast).mockReset()
  vi.mocked(getGatewayBooking).mockReset().mockResolvedValue(booking)
  vi.mocked(getAppointmentQueue).mockReset().mockResolvedValue(queue)
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('挂号详情叫号', () => {
  it('已报到后展示叫号卡片，轮询更新且同一次叫号不重复提醒', async () => {
    const wrapper = mount(AppointmentDetail, { global: { stubs: { PrevisitForm: true } } })
    await flushPromises()
    expect(wrapper.text()).toContain('已叫号')
    expect(getAppointmentQueue).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(wrapper.text()).toContain('已叫号')
    expect(wrapper.text()).toContain('A021')
    expect(wrapper.text()).toContain('A020')
    expect(wrapper.text()).toContain('约 4 分钟')
    expect(wrapper.find('navigator[url="/pages/exam-journey/index?mode=normal&target=DOC_001&appointmentId=APPT_DETAIL_1"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('可以就诊')

    await vi.advanceTimersByTimeAsync(10000)
    await flushPromises()
    expect(getAppointmentQueue).toHaveBeenCalledTimes(4)
    expect(wrapper.text()).toContain('可以就诊')
    wrapper.unmount()
  })

  it('页面隐藏时清空叫号并停止轮询', async () => {
    const wrapper = mount(AppointmentDetail, { global: { stubs: { PrevisitForm: true } } })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(wrapper.text()).toContain('A021')

    page.hide()
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).not.toContain('A021')
    const bookingCalls = vi.mocked(getGatewayBooking).mock.calls.length
    await vi.advanceTimersByTimeAsync(15000)
    expect(getGatewayBooking).toHaveBeenCalledTimes(bookingCalls)
    wrapper.unmount()
  })

  it('账号切换后丢弃旧患者叫号再读取新账号挂号', async () => {
    const wrapper = mount(AppointmentDetail, { global: { stubs: { PrevisitForm: true } } })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(wrapper.text()).toContain('A021')

    storage.set('patient-token', 'token-two')
    vi.mocked(getGatewayBooking).mockResolvedValueOnce({
      ...booking, departmentName: '消化内科', doctorName: '周医生', encounterId: 'ENC_DETAIL_2',
    })
    vi.mocked(getAppointmentQueue).mockResolvedValueOnce({
      ...queue, queue_no: 'B010', current_no: 'B009', location_id: 'DOC_004', location_name: '消化内科诊室',
    })
    page.show()
    await flushPromises()

    expect(wrapper.text()).toContain('消化内科')
    expect(wrapper.text()).toContain('B010')
    expect(wrapper.text()).not.toContain('A021')
    wrapper.unmount()
  })
})
