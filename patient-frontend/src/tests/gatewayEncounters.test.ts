import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requestGateway } from '@/utils/request'
import FollowUp from '@/pages/ai/followup.vue'
import AppointmentDetail from '@/pages/registrations/detail.vue'
import RecordsList from '@/pages/medical-records/list.vue'
import RecordDetail from '@/pages/medical-records/detail.vue'

const page = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  hide: () => {},
  show: () => {},
}))

vi.mock('@/utils/patient-api-config', () => ({
  USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'patient',
}))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn(), showError: vi.fn() }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: (query: Record<string, string>) => void) => load(page.query),
  onShow: (show: () => void) => { page.show = show; show() },
  onHide: (hide: () => void) => { page.hide = hide },
  onUnload: vi.fn(),
}))

const gateway = vi.mocked(requestGateway)
const stubs = { 'scroll-view': { template: '<div><slot /></div>' } }
const appointment = {
  appointment_id: 'APPT_2', department: '内科', doctor_name: '林医生',
  date: '2026-12-19', time_slot: 'AM', checked_in_at_ms: 1000,
}
const record = {
  id: 'ENC_2', appointment_id: 'APPT_2', doctor_name: '林医生', demo: false,
  created_at_ms: Date.UTC(2026, 11, 19, 1, 35), chief_complaint: '示例主诉',
  diagnosis: '签署诊断', treatment: '本次医嘱',
}

beforeEach(() => {
  page.query = { id: appointment.appointment_id }
  gateway.mockReset()
  vi.mocked(uni.getStorageSync).mockReturnValue('first-token')
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('门诊接诊进度与已签病历', () => {
  it('报到后自动跟踪状态，隐藏时停止，签署后使用就诊编号打开病历', async () => {
    vi.useFakeTimers()
    gateway.mockResolvedValueOnce({ ...appointment, status: 'BOOKED', encounter_id: null })
      .mockResolvedValueOnce({ appointment_id: 'APPT_2', queue_no: 'A001', current_no: null, ahead_count: 0, estimated_minutes: 0, queue_status: 'WAITING', called_at_ms: null, location_id: null, location_name: null })
      .mockResolvedValueOnce({ ...appointment, status: 'IN_PROGRESS', encounter_id: 'ENC_2' })
      .mockResolvedValueOnce({ ...appointment, status: 'COMPLETED', encounter_id: 'ENC_2' })
    const wrapper = mount(AppointmentDetail)
    await flushPromises()
    expect(wrapper.text()).toContain('候诊中')
    expect(wrapper.text()).not.toContain('取消预约')
    await vi.advanceTimersByTimeAsync(5000)
    expect(wrapper.text()).toContain('就诊中')
    expect(wrapper.find('navigator[url*="medical-records"]').exists()).toBe(false)
    page.hide()
    await vi.advanceTimersByTimeAsync(10000)
    expect(gateway).toHaveBeenCalledTimes(3)
    page.show()
    await flushPromises()
    expect(wrapper.text()).toContain('已就诊')
    expect(wrapper.get('.finish-button').attributes('url')).toBe('/pages/medical-records/detail?id=ENC_2&type=outpatient')
    await vi.advanceTimersByTimeAsync(10000)
    expect(gateway).toHaveBeenCalledTimes(4)
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/ai-triage/appointments/APPT_2' })
    wrapper.unmount()
  })

  it('历史挂号没有签署病历时，不跳到其他病历或演示数据', async () => {
    vi.useFakeTimers()
    gateway.mockResolvedValueOnce({ ...appointment, status: 'COMPLETED', encounter_id: null })
    const wrapper = mount(AppointmentDetail)
    await flushPromises()
    expect(wrapper.text()).toContain('暂无门诊病历')
    expect(wrapper.find('navigator[url*="medical-records"]').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(10000)
    expect(gateway).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('病历列表中标出演示样例，已签病历指向与挂号详情相同的页面', async () => {
    gateway.mockResolvedValueOnce({ items: [record, { id: 'DEMO_1', demo: true, diagnosis: '样例' }], total: 2 })
    const wrapper = mount(RecordsList, { global: { stubs } })
    await flushPromises()
    const [signed, sample] = wrapper.findAll('.record-card')
    expect(signed.text()).toContain('APPT_2')
    expect(signed.text()).toContain('已签署')
    expect(signed.attributes('url')).toBe('/pages/medical-records/detail?id=ENC_2&type=outpatient')
    expect(sample.text()).toContain('演示病历')
    expect(sample.text()).not.toContain('预约编号')
    wrapper.unmount()
  })

  it('已签病历中的随访时间和随访计划中的来源都对应同一次就诊', async () => {
    page.query = { id: record.id, type: 'outpatient' }
    gateway.mockResolvedValueOnce({ ...record, follow_up_due_at_ms: Date.UTC(2026, 11, 25, 17, 35) })
    const detail = mount(RecordDetail, { global: { stubs } })
    await flushPromises()
    expect(detail.get('navigator[url="/pages/ai/followup"]').text()).toContain('2026-12-26')
    detail.unmount()
    gateway.mockResolvedValueOnce({ items: [{ id: record.id, encounter_id: record.id, disease: '诊断', plan_type: '门诊随访', total_times: 1, completed_times: 1 }] })
      .mockResolvedValueOnce({ items: [] })
    const followUp = mount(FollowUp, { global: { stubs } })
    await flushPromises()
    expect(followUp.get('.source-visit').attributes('url')).toBe('/pages/medical-records/detail?id=ENC_2&type=outpatient')
    expect(followUp.text()).toContain('完成进度 100%')
    followUp.unmount()
  })

  it('按门诊就诊编号读取本次医嘱和北京时间的签署时间', async () => {
    page.query = { id: record.id, type: 'outpatient' }
    gateway.mockResolvedValueOnce(record)
    const wrapper = mount(RecordDetail, { global: { stubs } })
    await flushPromises()
    expect(gateway).toHaveBeenCalledWith({ url: '/v1/ai-triage/outpatient-records/ENC_2' })
    expect(wrapper.text()).toContain('本次医嘱')
    expect(wrapper.text()).toContain('APPT_2')
    expect(wrapper.text()).toContain('签署时间')
    expect(wrapper.text()).toContain('2026-12-19 09:35')
    wrapper.unmount()
  })
})
