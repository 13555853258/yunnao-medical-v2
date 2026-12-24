import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  canCheckIn, confirmGatewayTriage, listGatewayBookings, sendGatewayTriageMessage, updateGatewayBooking,
} from '@/api/gateway-triage'
import BookingConfirm from '@/pages/booking/confirm.vue'
import Triage from '@/pages/triage/index.vue'

vi.mock('@/utils/patient-api-config', () => ({
  USE_UNIFIED_GATEWAY: true,
  PATIENT_TOKEN_KEY: 'yunnao_unified_patient_token',
  LEGACY_FEATURE_UNAVAILABLE: '该功能的接口尚未接入联合网关。',
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isLoggedIn: () => true }) }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: (query: Record<string, string>) => Promise<void>) => {
    void load({
      doctorId: 'DOC_TEST',
      registrationDate: '2026-12-19',
      timeSlot: '上午',
      slotId: 'SLOT_SELECTED',
    })
  },
  onShow: vi.fn(),
}))

const requestMock = vi.mocked(uni.request)
const slot = {
  slot_id: 'SLOT_SELECTED', doctor_id: 'DOC_TEST', doctor_name: '林医生', department: '内科',
  date: '2026-12-19', time_slot: 'AM', capacity: 8, remaining: 3,
}
const appointment = {
  appointment_id: 'APPT_BOOKED', patient_id: 'P_DEMO', slot_id: slot.slot_id,
  doctor_id: slot.doctor_id, doctor_name: slot.doctor_name, department: slot.department,
  date: slot.date, time_slot: slot.time_slot, status: 'BOOKED', checked_in_at_ms: null,
}
const triageSessionId = 'SES_TRIAGE_03e6683f-6e6b-4232-bc64-48f4ee1bd141'

function respond(data: object, statusCode = 200, code = 0) {
  requestMock.mockImplementationOnce(options => {
    options.success?.({ statusCode, data: { code, msg: '网关响应', request_id: 'req', data }, header: {}, cookies: [] })
    return {} as UniApp.RequestTask
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  requestMock.mockReset()
  vi.mocked(uni.getStorageSync).mockReturnValue('patient-token')
})

afterEach(() => vi.useRealTimers())

describe('联合网关导诊和挂号', () => {
  it('同日同时段的多条号源中使用患者选中的真实编号，重试复用请求 ID', async () => {
    respond({ doctors: [{ doctor_id: slot.doctor_id, name: slot.doctor_name, department: slot.department }] })
    respond({ slots: [{ ...slot, slot_id: 'SLOT_OTHER', remaining: 7 }, slot] })
    respond({}, 503, 50301)
    respond(appointment)

    const wrapper = mount(BookingConfirm, { global: { stubs: { 'scroll-view': true } } })
    await flushPromises()
    expect(wrapper.text()).toContain('剩余 3 个')

    await wrapper.get('.submit-button').trigger('tap')
    await flushPromises()
    await wrapper.get('.submit-button').trigger('tap')
    await flushPromises()

    const calls = requestMock.mock.calls
      .map(([options]) => options)
      .filter(options => options.url.endsWith('/appointments'))
    const key = calls[0].header?.['X-Request-ID']
    expect(key).toMatch(/^[0-9a-f-]{36}$/i)
    expect(calls.map(call => [call.data, call.header?.['X-Request-ID']])).toEqual([
      [{ slot_id: 'SLOT_SELECTED' }, key],
      [{ slot_id: 'SLOT_SELECTED' }, key],
    ])
    expect(uni.redirectTo).toHaveBeenCalledWith({ url: '/pages/registrations/detail?id=APPT_BOOKED' })
    wrapper.unmount()
  })

  it('导诊续问沿用会话编号，直到确认预约才提交号源编号', async () => {
    const reply = { session_id: triageSessionId, state: 'SELECT_SLOT', department: '内科', slots: [slot], booking: null }
    respond(reply)
    respond(reply)
    respond({ ...reply, state: 'BOOKED', slots: [], booking: appointment })

    const first = await sendGatewayTriageMessage('演示主诉')
    const next = await sendGatewayTriageMessage('演示追问', first.sessionId)
    const confirmed = await confirmGatewayTriage(next.sessionId, String(next.slots[0].slotId))

    expect(requestMock.mock.calls.map(([request]) => request.data)).toEqual([
      { text: '演示主诉' },
      { text: '演示追问', session_id: triageSessionId },
      { session_id: triageSessionId, slot_id: 'SLOT_SELECTED' },
    ])
    expect(confirmed.booking).toMatchObject({ id: 'APPT_BOOKED', timeSlot: '上午' })
  })

  it('患者选号后可在确认前核对接诊医生将收到的首条主诉', async () => {
    respond({ session_id: triageSessionId, text: '还有其他症状吗？', state: 'ASKING', slots: [], booking: null })
    respond({ session_id: triageSessionId, text: '以下为可选时段', state: 'SELECT_SLOT', department: '内科', slots: [slot], booking: null })
    const wrapper = mount(Triage)
    for (const message of ['  测试主诉  ', '补充回答']) {
      await wrapper.get('textarea').setValue(message)
      await wrapper.get('.composer button').trigger('tap')
      await flushPromises()
    }
    expect(wrapper.find('.complaint').exists()).toBe(false)
    await wrapper.get('.slot').trigger('tap')
    expect(wrapper.get('.complaint .message').text()).toBe('测试主诉')
    expect(requestMock).toHaveBeenCalledTimes(2)
    await wrapper.get('.secondary').trigger('tap')
    expect(wrapper.text()).not.toContain('测试主诉')
    wrapper.unmount()
  })

  it('当天待就诊预约可以报到，报到后保留服务端状态', async () => {
    vi.useFakeTimers()
    const now = new Date('2026-12-18T16:01:00.000Z')
    vi.setSystemTime(now)
    respond({ appointments: [appointment] })
    respond({ ...appointment, checked_in_at_ms: now.getTime() })

    const [record] = await listGatewayBookings(20, 0, '待就诊')
    expect(requestMock.mock.calls[0][0].data).toEqual({ limit: 20, offset: 0, status: 'BOOKED' })
    expect(canCheckIn(record)).toBe(true)
    expect(canCheckIn({ ...record, registrationDate: '2026-12-20' })).toBe(false)
    const checkedIn = await updateGatewayBooking(String(record.id), 'check-in')
    expect(checkedIn).toMatchObject({ status: '待就诊', checkedInAtMs: now.getTime() })
    expect(canCheckIn(checkedIn)).toBe(false)
  })
})
