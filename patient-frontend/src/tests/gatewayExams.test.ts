import { mount, flushPromises } from '@vue/test-utils'
import { expect, vi, it, afterEach } from 'vitest'
import { requestGateway } from '@/utils/request'
import Reports from '@/pages/reports/list.vue'
import Detail from '@/pages/reports/detail.vue'

const hooks = vi.hoisted(() => ({ hidden: () => {}, show: () => {} }))
vi.mock('@/utils/patient-api-config', () => ({
  USE_UNIFIED_GATEWAY: true,
  PATIENT_TOKEN_KEY: 'patient',
}))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn() }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (cb: (args: object) => void) => cb({ examId: 'EXAM_1', encounterId: 'ENC_2' }),
  onShow: (cb: () => void) => {
    hooks.show = cb
    cb()
  },
  onHide: (cb: () => void) => {
    hooks.hidden = cb
  },
  onUnload: vi.fn(),
}))
const stubs = { 'scroll-view': { template: '<div><slot /></div>' } }
const fetch = vi.mocked(requestGateway)
const row = { exam_id: 'EXAM_1', name: '检查甲', status: 'UNPAID', price_cents: 2500, created_at_ms: 1 }
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  fetch.mockReset()
})

it('filters reports to the booking encounter and opens a real exam instead of a snapshot', async () => {
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch.mockResolvedValueOnce({ items: [row], total: 1 })
  const page = mount(Reports, { global: { stubs } })
  await flushPromises()
  expect(fetch).toHaveBeenCalledWith({
    url: '/v1/ai-triage/exam-orders',
    data: { limit: 20, offset: 0, encounter_id: 'ENC_2' },
  })
  expect(page.get('.report-card').attributes('url')).toBe('/pages/reports/detail?examId=EXAM_1')
  expect(page.text()).toContain('待缴费')
  page.unmount()
})

it('pays the selected exam, polls for release and stops when hidden', async () => {
  vi.useFakeTimers()
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  uni.showModal = vi.fn((options?: UniApp.ShowModalOptions) => {
    options?.success?.({ confirm: true, cancel: false })
  })
  fetch
    .mockResolvedValueOnce(row)
    .mockResolvedValueOnce({ ...row, status: 'PAID', receipt_no: 'receipt-11' })
    .mockResolvedValueOnce({ ...row, status: 'PUBLISHED', summary: '摘要', report_text: '检验结果全文' })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  await page.get('.interpret-button').trigger('tap')
  await flushPromises()
  expect(fetch).toHaveBeenLastCalledWith({ url: '/v1/ai-triage/exam-orders/EXAM_1/pay', method: 'POST' })
  expect(page.text()).toContain('receipt-11')
  await vi.advanceTimersByTimeAsync(10000)
  expect(page.text()).toContain('检验结果全文')
  expect(page.find('.interpret-button').exists()).toBe(false)
  hooks.hidden()
  await vi.advanceTimersByTimeAsync(10000)
  expect(fetch).toHaveBeenCalledTimes(3)
  page.unmount()
})

it('shows the performed state, keeps polling and opens examination navigation', async () => {
  vi.useFakeTimers()
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  Object.assign(uni, { navigateTo: vi.fn() })
  fetch
    .mockResolvedValueOnce({ ...row, status: 'PERFORMED', called_at_ms: 10, performed_at_ms: 20 })
    .mockResolvedValueOnce({ ...row, status: 'PUBLISHED', summary: '报告摘要' })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  expect(page.text()).toContain('已采样待出报告')
  expect(page.text()).toContain('采样完成')
  await page.get('.journey-button').trigger('tap')
  expect(uni.navigateTo).toHaveBeenCalledWith({ url: '/pages/exam-journey/index?mode=exam' })
  await vi.advanceTimersByTimeAsync(10000)
  await flushPromises()
  expect(page.text()).toContain('报告已发布')
  page.unmount()
})

it('announces a laboratory call on the paid examination detail', async () => {
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  const toast = vi.mocked(uni.showToast)
  toast.mockClear()
  fetch.mockResolvedValueOnce({ ...row, status: 'PAID', called_at_ms: 1234 })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: '检验科已叫号，请前往检查室' }))
  expect(page.text()).toContain('检验科已叫号')
  expect(page.text()).toContain('查看检查位置与排队')
  page.unmount()
})

it('renders performed status in the examination list', async () => {
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch.mockResolvedValueOnce({ items: [{ ...row, status: 'PERFORMED' }], total: 1 })
  const page = mount(Reports, { global: { stubs } })
  await flushPromises()
  expect(page.text()).toContain('已采样待出报告')
  page.unmount()
})
