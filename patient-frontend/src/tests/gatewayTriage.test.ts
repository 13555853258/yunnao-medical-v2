import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  canCheckIn, confirmGatewayTriage, listGatewayBookings, sendGatewayTriageMessage, updateGatewayBooking,
} from '@/api/gateway-triage'
import BookingConfirm from '@/pages/booking/confirm.vue'
import TriagePage from '@/pages/triage/index.vue'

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
  onHide: vi.fn(),
}))

const requestMock = vi.mocked(uni.request)
const uploadMock = vi.mocked(uni.uploadFile)
let recordingStarted: () => void
let recordingStopped: (audio: { tempFilePath: string; duration: number }) => void
let recordingFailed: () => void
const recorder = {
  onStart: (callback: () => void) => { recordingStarted = callback },
  onStop: (callback: typeof recordingStopped) => { recordingStopped = callback },
  onError: (callback: () => void) => { recordingFailed = callback },
  start: vi.fn(() => recordingStarted()),
  stop: vi.fn(() => recordingStopped({ tempFilePath: 'wxfile://demo.mp3', duration: 1800 })),
}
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
  uploadMock.mockReset()
  Object.assign(uni, { getRecorderManager: () => recorder, pageScrollTo: vi.fn() })
  vi.mocked(uni.getStorageSync).mockReturnValue('patient-token')
})

afterEach(() => vi.useRealTimers())

describe('联合网关导诊和挂号', () => {
  it('同日同时段的多条号源中使用患者选中的真实编号，重试复用请求 ID', async () => {
    respond({ doctors: [{ doctor_id: slot.doctor_id, name: slot.doctor_name, department: slot.department }] })
    respond({ slots: [{ ...slot, slot_id: 'SLOT_OTHER', remaining: 7, registration_fee_cents: 6200 },
      { ...slot, registration_fee_cents: 3655 }] })
    respond({}, 503, 50301)
    respond(appointment)

    const wrapper = mount(BookingConfirm, { global: { stubs: { 'scroll-view': true } } })
    await flushPromises()
    expect(wrapper.text()).toContain('剩余 3 个')
    expect(wrapper.get('.fee-value').text()).toBe('￥36.55')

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
    await new Promise(resolve => setTimeout(resolve, 1250))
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
    expect(requestMock.mock.calls[2][0].timeout).toBe(55_000)
    expect(confirmed.booking).toMatchObject({ id: 'APPT_BOOKED', timeSlot: '上午' })
  })

  it('发送时立即显示消息和思考提示，失败后恢复原文，重试不重复显示', async () => {
    requestMock.mockImplementationOnce(() => ({} as UniApp.RequestTask))
    const page = mount(TriagePage)
    const input = page.get('textarea')
    const send = page.get('.composer .primary')
    expect(page.find('.new-triage').exists()).toBe(false)
    await input.setValue('  今天还有号吗  ')
    await send.trigger('tap')
    expect(page.get('.bubble.patient .message').text()).toBe('今天还有号吗')
    expect(page.get('.thinking').text()).toContain('正在思考')
    expect(page.get('.intro-wrap').classes()).toContain('collapsed')
    expect(page.get('.new-triage').attributes('disabled')).toBeDefined()
    expect((input.element as HTMLTextAreaElement).value).toBe('')
    expect(uni.pageScrollTo).toHaveBeenCalledTimes(1)

    requestMock.mock.calls[0][0].fail?.({ errMsg: 'request:fail timeout' })
    await flushPromises()
    expect(page.find('.thinking').exists()).toBe(false)
    expect(page.find('.bubble.patient').exists()).toBe(false)
    expect((input.element as HTMLTextAreaElement).value).toBe('  今天还有号吗  ')

    respond({ session_id: triageSessionId, text: '请确认日期', state: 'ASKING', slots: [], booking: null })
    await send.trigger('tap')
    await flushPromises()
    expect(page.findAll('.bubble.patient')).toHaveLength(1)
    expect(page.find('.thinking').exists()).toBe(false)
    expect(page.findAll('.rich-message').at(-1)?.attributes('nodes')).toContain('请确认日期')
    expect(input.attributes('placeholder')).toContain('回答上面的问题')
    page.unmount()
  })

  it('患者选号后可在确认前核对接诊医生将收到的首条主诉', async () => {
    respond({ session_id: triageSessionId, text: '还有其他症状吗？', state: 'ASKING', slots: [], booking: null })
    respond({ session_id: triageSessionId, text: '以下为可选时段', state: 'SELECT_SLOT', department: '内科', slots: [slot], booking: null })
    const wrapper = mount(TriagePage)
    for (const message of ['  测试主诉  ', '补充回答']) {
      await wrapper.get('textarea').setValue(message)
      await wrapper.get('.composer .primary').trigger('tap')
      await flushPromises()
    }
    expect(wrapper.get('textarea').attributes('placeholder')).toContain('其他就诊日期')
    expect(wrapper.find('.complaint').exists()).toBe(false)
    await wrapper.get('.slot').trigger('tap')
    expect(wrapper.get('.complaint .message').text()).toBe('测试主诉')
    expect(requestMock).toHaveBeenCalledTimes(2)
    await wrapper.get('.new-triage').trigger('tap')
    expect(wrapper.find('.new-triage').exists()).toBe(false)
    expect(wrapper.get('.intro-wrap').classes()).not.toContain('collapsed')
    expect(wrapper.get('textarea').attributes('placeholder')).toContain('咳嗽三天')
    expect(wrapper.text()).not.toContain('测试主诉')
    wrapper.unmount()
  })

  it('导诊号源与确认页展示网关金额，并区分零元和未提供金额', async () => {
    respond({
      session_id: triageSessionId, state: 'SELECT_SLOT', department: '内科', booking: null,
      slots: [{ ...slot, registration_fee_cents: 0 }, { ...slot, slot_id: 'SLOT_UNPRICED' }],
    })

    const page = mount(TriagePage)
    await page.get('.composer textarea').setValue('咳嗽三天')
    await page.get('.composer .primary').trigger('tap')
    await flushPromises()

    const [free, unpriced] = page.findAll('.slot')
    expect(free.text()).toContain('挂号费 ￥0.00')
    expect(unpriced.text()).not.toContain('挂号费')
    await free.trigger('tap')
    await page.get('.options .primary').trigger('tap')
    expect(page.get('.confirmation-fee').text()).toBe('挂号费 ￥0.00')
    page.unmount()
  })

  it('确认请求超时后结束加载状态并保留安全重试入口', async () => {
    const reply = { session_id: triageSessionId, state: 'SELECT_SLOT', department: '内科', slots: [slot], booking: null }
    respond(reply)
    requestMock.mockImplementationOnce(options => {
      options.fail?.({ errMsg: 'request:fail timeout' })
      return {} as UniApp.RequestTask
    })
    const page = mount(TriagePage)
    await page.get('.composer textarea').setValue('咳嗽三天')
    await page.get('.composer .primary').trigger('tap')
    await flushPromises()
    await page.get('.slot').trigger('tap')
    await page.get('.options .primary').trigger('tap')
    expect(page.text()).toContain('请核对预约信息')
    expect(page.get('.confirmation-fee').text()).toBe('挂号费 暂未提供')
    await page.get('.confirmation-panel .primary').trigger('tap')
    await flushPromises()

    expect(requestMock.mock.calls[1][0].timeout).toBe(55_000)
    expect(page.text()).toContain('确认挂号请求超时')
    expect(page.text()).toContain('重试确认')
    expect(page.text()).not.toContain('导诊助手正在处理')
    page.unmount()
  })

  it('页面内核对预约信息后才发送确认请求', async () => {
    const reply = { session_id: triageSessionId, state: 'SELECT_SLOT', department: '内科', slots: [slot], booking: null }
    respond(reply)

    const page = mount(TriagePage)
    await page.get('.composer textarea').setValue('咳嗽三天')
    await page.get('.composer .primary').trigger('tap')
    await flushPromises()
    await page.get('.slot').trigger('tap')
    await page.get('.options .primary').trigger('tap')
    await flushPromises()

    expect(page.text()).toContain('请核对预约信息')
    expect(page.text()).not.toContain('导诊助手正在处理')
    expect(requestMock).toHaveBeenCalledTimes(1)
    page.unmount()
  })

  it('当天待就诊预约可以报到，报到后保留服务端状态', async () => {
    vi.useFakeTimers()
    const now = new Date('2026-12-18T00:01:00.000Z')
    vi.setSystemTime(now)
    respond({ appointments: [{ ...appointment, date: '2026-12-18' }] })
    respond({ ...appointment, date: '2026-12-18', checked_in_at_ms: now.getTime() })

    const [record] = await listGatewayBookings(20, 0, '待就诊')
    expect(requestMock.mock.calls[0][0].data).toEqual({ limit: 20, offset: 0, status: 'BOOKED' })
    expect(canCheckIn(record)).toBe(true)
    expect(canCheckIn({ ...record, registrationDate: '2026-12-20' })).toBe(false)
    const checkedIn = await updateGatewayBooking(String(record.id), 'check-in')
    expect(checkedIn).toMatchObject({ status: '待就诊', checkedInAtMs: now.getTime() })
    expect(canCheckIn(checkedIn)).toBe(false)
  })

  it('按住录音松手转写，核对文字后手动发送', async () => {
    uploadMock.mockImplementationOnce(options => {
      options.success?.({ statusCode: 200, data: JSON.stringify({ code: 0, data: { text: '今天开始发热' } }) })
      return {} as UniApp.UploadTask
    })
    respond({
      session_id: triageSessionId, recommendation_id: 'REC_TEST', state: 'SELECT_SLOT',
      text: '建议到内科就诊。', department: '内科', slots: [], booking: null,
    })

    const page = mount(TriagePage)
    await page.get('.composer textarea').setValue('咳嗽三天')
    await page.get('.composer .secondary').trigger('tap')
    await page.get('.voice-hold').trigger('touchstart')
    expect(uploadMock).not.toHaveBeenCalled()
    await page.get('.voice-hold').trigger('touchend')
    await flushPromises()

    expect(uploadMock).toHaveBeenCalledWith(expect.objectContaining({
      url: expect.stringMatching(/\/v1\/ai-triage\/transcriptions$/),
      filePath: 'wxfile://demo.mp3',
      name: 'file',
      header: { Accept: 'application/json', Authorization: 'Bearer patient-token' },
    }))
    expect(page.get<HTMLTextAreaElement>('.composer textarea').element.value).toBe('咳嗽三天\n今天开始发热')
    expect(requestMock).not.toHaveBeenCalled()

    await page.get('.composer .primary').trigger('tap')
    await flushPromises()
    expect(requestMock.mock.calls[0][0].data).toEqual({ text: '咳嗽三天\n今天开始发热' })
    expect(page.find('.triage-feedback').exists()).toBe(false)
    page.unmount()
  })

  it('小程序语音输入时固定底部输入区，切换回文字后恢复', async () => {
    const page = mount(TriagePage)
    const root = page.get('.page')
    expect(root.classes()).not.toContain('voice-mode')
    await page.get('.composer .secondary').trigger('tap')
    expect(root.classes()).toContain('voice-mode')
    expect(page.find('.voice-hold').exists()).toBe(true)
    await page.get('.composer .secondary').trigger('tap')
    expect(root.classes()).not.toContain('voice-mode')
    expect(page.find('.composer textarea').exists()).toBe(true)
    page.unmount()
  })

  it('取消录音或没有麦克风权限时保留已写的文字', async () => {
    const page = mount(TriagePage)
    await page.get('.composer textarea').setValue('已有主诉')
    await page.get('.composer .secondary').trigger('tap')
    await page.get('.voice-hold').trigger('touchstart')
    await page.get('.voice-hold').trigger('touchcancel')
    await flushPromises()
    expect(uploadMock).not.toHaveBeenCalled()

    recorder.start.mockImplementationOnce(() => recordingFailed())
    await page.get('.voice-hold').trigger('touchstart')
    await flushPromises()
    expect(page.text()).toContain('请检查麦克风权限')
    await page.get('.composer .secondary').trigger('tap')

    expect(page.get<HTMLTextAreaElement>('.composer textarea').element.value).toBe('已有主诉')
    expect(uploadMock).not.toHaveBeenCalled()
    expect(requestMock).not.toHaveBeenCalled()
    page.unmount()
  })
})
