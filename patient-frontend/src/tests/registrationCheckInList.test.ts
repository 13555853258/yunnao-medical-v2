import { createPinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { listGatewayBookings, type BookingRecord } from '@/api/gateway-triage'
import RegistrationList from '@/pages/registrations/list.vue'

const hooks = vi.hoisted(() => ({
  load: (_query: { checkIn?: string }) => {},
  show: () => {},
}))

vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (fn: typeof hooks.load) => { hooks.load = fn },
  onShow: (fn: typeof hooks.show) => { hooks.show = fn },
  onUnload: vi.fn(),
}))
vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'patient-token' }))
vi.mock('@/api/gateway-triage', async original => ({
  ...await original<typeof import('@/api/gateway-triage')>(),
  hospitalDate: () => '2026-12-19',
  canCheckIn: (record: BookingRecord) => record.registrationDate === '2026-12-19' && record.checkedInAtMs == null,
  listGatewayBookings: vi.fn(),
}))

it('separates today’s pending check-ins from actual arrivals across all pages', async () => {
  const title = vi.fn()
  const navigate = vi.fn()
  Object.assign(uni, { setNavigationBarTitle: title, navigateTo: navigate })
  vi.mocked(uni.getStorageSync).mockReturnValue('patient-session')
  const pending: BookingRecord = {
    id: 'today', registrationDate: '2026-12-19', timeSlot: '上午', status: '待就诊',
    doctorName: '今日医生', departmentName: '呼吸内科', patientName: '', checkedInAtMs: null,
  }
  const old: BookingRecord = {
    ...pending, id: 'old', doctorName: '已就诊医生', registrationDate: '2026-12-17', status: '已就诊',
    checkedInAtMs: Date.parse('2026-12-17T08:10:00+08:00'),
  }
  const current: BookingRecord = {
    ...pending, id: 'arrived', doctorName: '接诊医生', status: '就诊中',
    checkedInAtMs: Date.parse('2026-12-19T09:15:00+08:00'),
  }
  const earlierUnattended = Array.from({ length: 98 }, (_, index) => ({
    ...pending, id: 'unused-' + index, registrationDate: '2026-12-16',
  }))
  vi.mocked(listGatewayBookings)
    .mockResolvedValueOnce([pending, old, ...earlierUnattended])
    .mockResolvedValueOnce([current, { ...pending, id: 'cancelled', status: '已取消' }])
  const wrapper = mount(RegistrationList, { global: { plugins: [createPinia()] } })
  try {
    hooks.load({ checkIn: '1' })
    hooks.show()
    await flushPromises()
    expect(title).toHaveBeenCalledWith({ title: '就诊报到' })
    expect(listGatewayBookings).toHaveBeenNthCalledWith(1, 100, 0)
    expect(listGatewayBookings).toHaveBeenNthCalledWith(2, 100, 100)
    expect(wrapper.find('.tabs').exists()).toBe(false)
    const [today, history] = wrapper.findAll('.record-group')
    expect(today.text()).toContain('今日待报到')
    expect(today.findAll('.card')).toHaveLength(1)
    expect(today.text()).toContain('去报到')
    await today.get('.card').trigger('tap')
    expect(navigate).toHaveBeenCalledWith({ url: '/pages/registrations/detail?id=today' })
    expect(history.text()).toContain('已报到记录')
    expect(history.findAll('.check-in-time').map(time => time.text())).toEqual([
      '报到时间 2026-12-19 09:15', '报到时间 2026-12-17 08:10',
    ])
  } finally {
    wrapper.unmount()
  }
})
