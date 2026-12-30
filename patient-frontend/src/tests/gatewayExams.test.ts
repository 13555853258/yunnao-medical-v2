import { mount, flushPromises } from '@vue/test-utils'
import { expect, vi, it, afterEach } from 'vitest'
import { requestGateway } from '@/utils/request'
import Reports from '@/pages/reports/list.vue'
import Detail from '@/pages/reports/detail.vue'

const hooks = vi.hoisted(() => ({
  hidden: () => {},
  show: () => {},
  query: {} as Record<string, string>,
}))
vi.mock('@/utils/patient-api-config', () => ({
  USE_UNIFIED_GATEWAY: true,
  PATIENT_TOKEN_KEY: 'patient',
}))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn() }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (cb: (args: object) => void) => cb({ examId: 'EXAM_1', encounterId: 'ENC_2', ...hooks.query }),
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
const row = { exam_id: 'EXAM_1', appointment_id: 'APPT_1', name: '检查甲', status: 'UNPAID', price_cents: 2500, created_at_ms: 1 }
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  fetch.mockReset()
  hooks.query = {}
})

it('aligns archived measurements and their full reference ranges in separate columns', async () => {
  hooks.query = { examId: '', id: 'RPT_DEMO_002' }
  fetch.mockResolvedValueOnce({
    id: 'RPT_DEMO_002', status: 'COMPLETED', item_name: '电解质检验',
    result: '血钾(K)：6.2 mmol/L，参考范围 3.5–5.3 mmol/L，偏高；血钠(Na)：140 mmol/L，参考范围 137–147 mmol/L，正常',
  })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()

  expect(fetch).toHaveBeenCalledWith({ url: '/v1/ai-triage/examinations/RPT_DEMO_002' })
  expect(page.get('.result-header').findAll('text').map(cell => cell.text())).toEqual(['指标', '结果', '参考范围'])
  const rows = page.findAll('.result-row')
  expect(rows).toHaveLength(2)
  expect(rows[0].get('.result-value').text()).toBe('6.2 mmol/L')
  expect(rows[0].get('.result-status.high').text()).toBe('偏高')
  expect(rows[0].get('.result-reference').text()).toBe('3.5–5.3 mmol/L')
  expect(rows[1].get('.result-status.normal').text()).toBe('正常')
  expect(rows[1].get('.result-reference').text()).toBe('137–147 mmol/L')
  expect(page.get('.interpret-button').text()).toBe('报告解读')
  page.unmount()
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

it('opens the unified billing order instead of paying the examination directly', async () => {
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch.mockResolvedValueOnce({ ...row, order_no: 'ORD_EXAM', billing_status: 'UNPAID' })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  expect(page.get('.billing-link').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_EXAM')
  expect(page.text()).toContain('前往统一账单缴费')
  expect(page.text()).not.toContain('模拟缴费')
  expect(fetch).not.toHaveBeenCalledWith(expect.objectContaining({ url: '/v1/ai-triage/exam-orders/EXAM_1/pay' }))
  page.unmount()
})

it('refreshes an unbound examination order until the billing order appears', async () => {
  vi.useFakeTimers()
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch
    .mockResolvedValueOnce({ ...row, order_no: null, billing_status: null })
    .mockResolvedValueOnce({ ...row, order_no: 'ORD_EXAM', billing_status: 'UNPAID' })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  expect(page.text()).toContain('缴费订单正在生成')
  expect(page.find('.billing-link').exists()).toBe(false)
  await vi.advanceTimersByTimeAsync(3000)
  await flushPromises()
  expect(page.get('.billing-link').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_EXAM')
  page.unmount()
})

it('keeps historical SIM receipts read-only', async () => {
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch.mockResolvedValueOnce({ ...row, status: 'PAID', receipt_no: 'SIM_LEGACY' })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  expect(page.text()).toContain('历史缴费凭据')
  expect(page.text()).toContain('历史缴费记录仅可查看')
  expect(page.find('.billing-link').exists()).toBe(false)
  expect(page.text()).not.toContain('前往统一账单缴费')
  page.unmount()
})

it('shows refunded examinations as cancelled without a payment entry', async () => {
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch.mockResolvedValueOnce({ ...row, status: 'CANCELLED', order_no: 'ORD_EXAM', billing_status: 'REFUNDED' })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  expect(page.text()).toContain('检查费已退款，检查申请已撤销')
  expect(page.find('.billing-link').exists()).toBe(false)
  page.unmount()
})

it('offers the unified bill for a pre-acceptance refund but removes it after acceptance', async () => {
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch
    .mockResolvedValueOnce({ ...row, status: 'PAID', order_no: 'ORD_EXAM', billing_status: 'PAID' })
    .mockResolvedValueOnce({ ...row, status: 'ACCEPTED', order_no: 'ORD_EXAM', billing_status: 'PAID' })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  expect(page.get('.billing-link').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_EXAM')
  expect(page.text()).toContain('退款后检查申请将撤销')
  hooks.show()
  await flushPromises()
  expect(page.find('.billing-link').exists()).toBe(false)
  expect(page.text()).toContain('检验科已受理')
  page.unmount()
})

it('polls paid examinations, updates the report and stops when hidden', async () => {
  vi.useFakeTimers()
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch
    .mockResolvedValueOnce({ ...row, status: 'PAID', order_no: 'ORD_EXAM', billing_status: 'PAID' })
    .mockResolvedValueOnce({ ...row, status: 'PUBLISHED', order_no: 'ORD_EXAM', billing_status: 'PAID', summary: '摘要', report_text: '检验结果全文' })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  await vi.advanceTimersByTimeAsync(10000)
  await flushPromises()
  expect(page.text()).toContain('检验结果全文')
  hooks.hidden()
  await vi.advanceTimersByTimeAsync(10000)
  expect(fetch).toHaveBeenCalledTimes(2)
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
  expect(uni.navigateTo).toHaveBeenCalledWith({ url: '/pages/exam-journey/index?mode=exam&appointmentId=APPT_1' })
  await vi.advanceTimersByTimeAsync(10000)
  await flushPromises()
  expect(page.text()).toContain('报告已发布')
  page.unmount()
})

it('keeps the examination call open until dismissed and does not repeat it on refresh', async () => {
  vi.useFakeTimers()
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  const toast = vi.mocked(uni.showToast)
  toast.mockClear()
  const paid = { ...row, status: 'PAID' }
  const call = { ...paid, called_at_ms: 1234 }
  fetch.mockResolvedValueOnce(paid).mockResolvedValueOnce(call).mockResolvedValueOnce(call)
    .mockResolvedValueOnce({ ...call, status: 'ACCEPTED', called_at_ms: 5678 })
  const page = mount(Detail, { global: { stubs } })
  await flushPromises()
  expect(page.find('.exam-call-dialog').exists()).toBe(false)

  await vi.advanceTimersByTimeAsync(10000)
  await flushPromises()
  expect(page.get('.exam-call-dialog').text()).toContain('可以检查了')
  expect(page.get('.exam-call-dialog').text()).toContain('检查甲')
  expect(page.text()).toContain('检验科已叫号')
  expect(page.text()).toContain('查看检查安排')
  expect(toast).not.toHaveBeenCalled()

  await vi.advanceTimersByTimeAsync(10000)
  await flushPromises()
  expect(page.find('.exam-call-dialog').exists()).toBe(true)
  await page.get('.exam-call-close').trigger('tap')
  expect(page.find('.exam-call-dialog').exists()).toBe(false)

  await vi.advanceTimersByTimeAsync(10000)
  await flushPromises()
  expect(page.find('.exam-call-dialog').exists()).toBe(false)
  expect(page.text()).toContain('检验科已受理')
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

it('opens the unified bill from an unpaid examination list row', async () => {
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch.mockResolvedValueOnce({ items: [{ ...row, order_no: 'ORD_EXAM', billing_status: 'UNPAID' }], total: 1 })
  const page = mount(Reports, { global: { stubs } })
  await flushPromises()
  expect(page.get('.report-card').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_EXAM')
  page.unmount()
})

it('shows the patient-confirmed completion on the exam detail without claiming a report exists', async () => {
  vi.mocked(uni.getStorageSync).mockReturnValue('patient')
  fetch.mockResolvedValue({...row,status:'PAID',journey_status:'COMPLETED',journey_completed_at_ms:2000})
  const page = mount(Detail, {global:{stubs}})
  await flushPromises()
  expect(page.text()).toContain('采样已完成')
  expect(page.text()).toContain('此状态不代表检查报告已生成')
  expect(page.text()).not.toContain('查看检查位置与排队')
  page.unmount()
})
