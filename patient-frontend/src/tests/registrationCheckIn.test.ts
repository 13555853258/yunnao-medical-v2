import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import Detail from '@/pages/registrations/detail.vue'
import { getGatewayBooking, updateGatewayBooking, type BookingRecord } from '@/api/gateway-triage'
import { getAppointmentQueue } from '@/api/patient-visit-guidance'
import { showError } from '@/utils/request'

const page = vi.hoisted(() => ({ show: () => {}, hide: () => {} }))
vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'patient' }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (fn: (query: { id: string }) => void) => fn({ id: 'APPT_1' }),
  onShow: (fn: () => void) => { page.show = fn }, onHide: (fn: () => void) => { page.hide = fn }, onUnload: vi.fn(),
}))
vi.mock('@/api/gateway-triage', async original => ({ ...await original<typeof import('@/api/gateway-triage')>(), getGatewayBooking: vi.fn(), updateGatewayBooking: vi.fn() }))
vi.mock('@/api/patient-visit-guidance', async original => ({ ...await original<typeof import('@/api/patient-visit-guidance')>(), getAppointmentQueue: vi.fn() }))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn(), showError: vi.fn() }))
const booking: BookingRecord = { id: 'APPT_1', departmentName: '内科', doctorName: '林医生', patientName: '', registrationDate: '2026-12-25', timeSlot: '上午', rawTimeSlot: 'AM', status: '待就诊', checkedInAtMs: null }
const arrived = { ...booking, checkedInAtMs: 1234 }
const modal = vi.fn()
let token = 'first-patient'
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-25T01:00:00Z'))
  token = 'first-patient'
  vi.mocked(uni.getStorageSync).mockImplementation(() => token)
  Object.assign(uni, { showModal: modal, navigateTo: vi.fn() })
  modal.mockReset().mockImplementation(options => options.success({ confirm: true }))
  vi.mocked(getGatewayBooking).mockReset().mockResolvedValue(booking)
  vi.mocked(updateGatewayBooking).mockReset().mockResolvedValue(arrived)
  vi.mocked(getAppointmentQueue).mockReset().mockResolvedValue({ appointment_id: 'APPT_1', queue_status: 'WAITING', queue_no: 'A001', current_no: null, ahead_count: 0, estimated_minutes: 3, called_at_ms: null, location_id: 'clinic', location_name: '内科候诊区' })
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })
async function open() {
  const wrapper = mount(Detail, { global: { stubs: { PrevisitForm: true } } })
  page.show(); await flushPromises(); return wrapper
}
const checkIn = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('button').find(button => button.text() === '就诊报到')!
describe('门诊到院确认和提交恢复', () => {
  it.each(['2026-12-26', '2026-12-27'])('周末有效预约 %s 在窗口内允许正常报到', async date => {
    vi.setSystemTime(new Date(`${date}T09:00:00+08:00`))
    vi.mocked(getGatewayBooking).mockResolvedValue({ ...booking, registrationDate: date })
    vi.mocked(updateGatewayBooking).mockResolvedValue({ ...arrived, registrationDate: date })
    const wrapper = await open()
    expect(wrapper.text()).not.toMatch(/周六|周日|周末|周一至周五/)
    expect(checkIn(wrapper).attributes('disabled')).toBeUndefined()
    await checkIn(wrapper).trigger('tap'); await flushPromises()
    expect(updateGatewayBooking).toHaveBeenCalledExactlyOnceWith('APPT_1', 'check-in', expect.any(String))
    expect(wrapper.text()).toContain('A001')
    expect(uni.showToast).toHaveBeenCalledWith({ title: '报到成功' })
    wrapper.unmount()
  })
  it('浏览预约不触发提交，取消确认不提交，连续点击只打开一次确认', async () => {
    modal.mockImplementation(() => {})
    const wrapper = await open()
    expect(updateGatewayBooking).not.toHaveBeenCalled()
    await checkIn(wrapper).trigger('tap'); await checkIn(wrapper).trigger('tap')
    expect(modal).toHaveBeenCalledOnce()
    modal.mock.calls[0][0].success({ confirm: false }); await flushPromises()
    expect(updateGatewayBooking).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('报到成功后询问是否导航，确认后进入候诊区域且不再显示报到按钮', async () => {
    const wrapper = await open()
    await checkIn(wrapper).trigger('tap'); await flushPromises()
    expect(modal.mock.calls[0][0].content).toContain('您本人已到达医院')
    expect(modal.mock.calls[1][0]).toMatchObject({ title: '报到成功', content: '是否需要导航前往内科候诊区？', confirmText: '跳转导航', cancelText: '暂不需要' })
    expect(updateGatewayBooking).toHaveBeenCalledExactlyOnceWith('APPT_1', 'check-in', expect.any(String))
    expect(wrapper.text()).toContain('A001')
    expect(wrapper.find('navigator[url*="mode=normal&target=clinic"]').exists()).toBe(true)
    expect(uni.navigateTo).toHaveBeenCalledWith({ url: '/pages/exam-journey/index?mode=normal&target=clinic' })
    expect(checkIn(wrapper)).toBeUndefined()
    expect(uni.showToast).toHaveBeenCalledWith({ title: '报到成功' })
    wrapper.unmount()
  })
  it('取消导航时留在候诊详情', async () => {
    modal.mockReset()
      .mockImplementationOnce(options => options.success({ confirm: true }))
      .mockImplementationOnce(options => options.success({ confirm: false }))
    const wrapper = await open()
    await checkIn(wrapper).trigger('tap'); await flushPromises()
    expect(modal).toHaveBeenCalledTimes(2)
    expect(uni.navigateTo).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('候诊中')
    wrapper.unmount()
  })
  it('does not navigate until the waiting-area location is available', async () => {
    vi.mocked(getAppointmentQueue).mockResolvedValueOnce({
      appointment_id: 'APPT_1', queue_status: 'WAITING', queue_no: 'A001', current_no: null,
      ahead_count: 0, estimated_minutes: 3, called_at_ms: null, location_id: null, location_name: null,
    })
    const wrapper = await open()
    await checkIn(wrapper).trigger('tap'); await flushPromises()
    expect(uni.navigateTo).not.toHaveBeenCalled()
    expect(modal).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('地点信息暂不可用')
    wrapper.unmount()
  })
  it('提交结果未知先查，确认已成功后恢复候诊', async () => {
    vi.mocked(updateGatewayBooking).mockRejectedValueOnce(new Error('超时'))
    vi.mocked(getGatewayBooking).mockResolvedValueOnce(booking).mockResolvedValueOnce(booking).mockResolvedValue(arrived)
    const wrapper = await open()
    await checkIn(wrapper).trigger('tap'); await flushPromises()
    expect(getGatewayBooking).toHaveBeenCalledTimes(3)
    expect(wrapper.text()).toContain('候诊中')
    expect(showError).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('后端拒绝或查询仍未报到时不显示成功，重试复用请求编号', async () => {
    vi.mocked(updateGatewayBooking).mockRejectedValue(new Error('后端拒绝提前报到'))
    const wrapper = await open()
    await checkIn(wrapper).trigger('tap'); await flushPromises()
    const requestId = vi.mocked(updateGatewayBooking).mock.calls[0][2]
    expect(showError).toHaveBeenCalledWith(expect.objectContaining({ message: '后端拒绝提前报到' }))
    expect(wrapper.text()).not.toContain('候诊中')
    expect(uni.showToast).not.toHaveBeenCalledWith({ title: '报到成功' })
    await checkIn(wrapper).trigger('tap'); await flushPromises()
    expect(vi.mocked(updateGatewayBooking).mock.calls[1][2]).toBe(requestId)
    wrapper.unmount()
  })
  it('确认期间切换账号不再提交原预约', async () => {
    modal.mockImplementation(() => {})
    const wrapper = await open()
    await checkIn(wrapper).trigger('tap')
    token = 'second-patient'
    modal.mock.calls[0][0].success({ confirm: true }); await flushPromises()
    expect(updateGatewayBooking).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('确认期间跨过窗口结束重新校验，不向后端提交', async () => {
    modal.mockImplementation(() => {})
    const wrapper = await open()
    await checkIn(wrapper).trigger('tap')
    vi.setSystemTime(new Date('2026-12-25T04:00:00Z'))
    modal.mock.calls[0][0].success({ confirm: true }); await flushPromises()
    expect(updateGatewayBooking).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('已过上午报到窗口') }))
    wrapper.unmount()
  })
  it('已报到患者在闭院后继续读取候诊状态', async () => {
    vi.setSystemTime(new Date('2026-12-25T09:00:00Z'))
    vi.mocked(getGatewayBooking).mockResolvedValue(arrived)
    const wrapper = await open()
    expect(wrapper.text()).toContain('A001')
    expect(checkIn(wrapper)).toBeUndefined()
    expect(updateGatewayBooking).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
