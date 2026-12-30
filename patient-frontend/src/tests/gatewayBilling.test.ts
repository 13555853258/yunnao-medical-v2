import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { amountCents, isExamOrder, listOrders, orderDetailUrl, orderStatusLabel } from '@/api/gateway-billing'
import { requestGateway } from '@/utils/request'
import BillingDetail from '@/pages/billing/detail.vue'
import BillingList from '@/pages/billing/orders.vue'
import Wallet from '@/pages/billing/wallet.vue'

const hooks = vi.hoisted(() => ({
  show: () => {},
  hide: () => {},
}))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: (query: object) => void) => load({ orderNo: 'ORD_1' }),
  onShow: (show: () => void) => { hooks.show = show; show() },
  onHide: (hide: () => void) => { hooks.hide = hide },
  onUnload: vi.fn(),
}))
vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'token' }))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn() }))

const gateway = vi.mocked(requestGateway)
const storage = new Map<string, unknown>()
const confirm = vi.fn()
const order = {
  order_no: 'ORD_1', session_id: 'ENC_1', source: 'OUTPATIENT', prescription_id: 'RX_1',
  total_amount_cents: 1800, current_balance_cents: 500, created_at_ms: 1798084800000,
  status: 'UNPAID', items: [{ drug_id: 9, boxes: 2, drug_name: '示例药品', unit_price_cents: 900 }],
}
const paid = { ...order, status: 'PAID', balance_paid_cents: 500, channel_paid_cents: 1300, pickup_code: 'PICK-123' }
const examOrder = {
  order_no: 'ORD_1', session_id: 'ENC_1', source: 'OUTPATIENT', prescription_id: '',
  order_type: 'EXAMINATION', exam_id: 'EXAM_1', exam_name: '胸部 CT', items: [],
  total_amount_cents: 26000, current_balance_cents: 1000, created_at_ms: 1798084800000,
  status: 'UNPAID', pickup_code: '',
}
const examPaid = { ...examOrder, status: 'PAID', paid_at_ms: 1798084900000 }
const examClinical = { exam_id: 'EXAM_1', appointment_id: 'APPT_1', name: '胸部 CT', status: 'PAID', price_cents: 26000, created_at_ms: 1 }
const account = { patient_id: 'P1', auto_deduct: false, balance_cents: 999, recent_ledgers: [] }
beforeEach(() => {
  vi.useFakeTimers()
  gateway.mockReset()
  storage.clear()
  storage.set('token', 'patient')
  vi.mocked(uni.getStorageSync).mockImplementation(key => storage.get(key))
  vi.mocked(uni.setStorageSync).mockImplementation((key, data) => { storage.set(key, data) })
  vi.mocked(uni.removeStorageSync).mockImplementation(key => { storage.delete(key) })
  confirm.mockReset().mockImplementation(({ success }) => success({ confirm: true }))
  uni.showModal = confirm
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('钱包和订单接口', () => {
  it('parses decimal input in integer cents and rejects invalid amounts', () => {
    expect(amountCents('1.01')).toBe(101)
    expect(amountCents('0.3')).toBe(30)
    for (const raw of ['', '0', '1e2', '-7.1', '0.006', '1.', '99999999999999999']) expect(amountCents(raw)).toBeNull()
  })
  it('filters by session and encodes the order number in the deep link', async () => {
    await listOrders(10, 20, 'ENC_1')
    expect(gateway).toHaveBeenCalledWith({ url: '/v1/billing/orders', data: { limit: 10, offset: 20, session_id: 'ENC_1' } })
    expect(orderDetailUrl('A&B')).toBe('/pages/billing/detail?orderNo=A%26B')
  })
  it('sends the category filter, treats an empty category as all and rejects unknown ones', async () => {
    gateway.mockResolvedValue({ orders: [], total: 0 })
    await listOrders(20, 0, '', 'pickup')
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/orders', data: { limit: 20, offset: 0, category: 'pickup' } })
    await listOrders(20, 0, '', '')
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/orders', data: { limit: 20, offset: 0 } })
    await expect(listOrders(20, 0, '', 'unknown' as never)).rejects.toThrow('invalid parameter')
  })
  it('recognizes examination orders and labels paid examination orders as paid', () => {
    expect(isExamOrder({ order_type: 'EXAMINATION' })).toBe(true)
    expect(isExamOrder({ order_type: 'MEDICATION' })).toBe(false)
    expect(isExamOrder({})).toBe(false)
    expect(orderStatusLabel('PAID', { order_type: 'EXAMINATION' })).toBe('已缴费')
    expect(orderStatusLabel('PAID')).toBe('待取药')
  })
  it('retains the same recharge ID after a lost response, even when reopened', async () => {
    gateway.mockResolvedValueOnce(account).mockRejectedValueOnce(new Error('请求超时'))
      .mockResolvedValueOnce(account).mockResolvedValueOnce({ ...account, balance_cents: 1100 })
    let page = mount(Wallet)
    await flushPromises()
    await page.get('.primary').trigger('tap')
    await page.get('input').setValue('1.01')
    await page.get('.transfer .primary').trigger('tap')
    await flushPromises()
    expect(page.text()).toContain('继续原申请')
    const original = gateway.mock.calls[1][0]
    expect(original).toEqual({ url: '/v1/billing/account/recharge', method: 'POST', requestId: expect.any(String), data: { amount_cents: 101, channel: 'mockpay' } })
    page.unmount()
    page = mount(Wallet)
    await flushPromises()
    await page.get('.transfer .primary').trigger('tap')
    await flushPromises()
    expect(gateway.mock.calls[3][0]).toEqual(original)
    expect(page.get('.amount').text()).toBe('¥11.00')
    expect(page.text()).not.toContain('继续原申请')
    page.unmount()
  })
  it('confirms account settings, blocks overdraw and withdraws the displayed balance', async () => {
    gateway.mockResolvedValueOnce(account).mockResolvedValueOnce({ ...account, auto_deduct: true })
      .mockResolvedValueOnce({ ...account, balance_cents: 0 })
    const page = mount(Wallet)
    await flushPromises()
    await page.get('.settings button').trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/account/settings', method: 'PUT', data: { auto_deduct: true } })
    await page.get('.actions button:last-child').trigger('tap')
    await page.get('input').setValue('10')
    expect(page.get('.transfer .primary').attributes('disabled')).toBeDefined()
    await page.get('.transfer .link').trigger('tap')
    await page.get('.transfer .primary').trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/v1/billing/account/withdraw', data: { amount_cents: 999 } }))
    page.unmount()
  })
})

describe('缴费取药', () => {
  it('loads more orders and drops results when the signed-in patient changes', async () => {
    gateway.mockResolvedValueOnce({ orders: [order], total: 2 }).mockResolvedValueOnce({ orders: [{ ...order, order_no: 'ORD_2' }], total: 2 })
    const page = mount(BillingList)
    await flushPromises()
    expect(page.get('.order').attributes('url')).toBe(orderDetailUrl('ORD_1'))
    await page.get('.more').trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenLastCalledWith(expect.objectContaining({ data: { limit: 20, offset: 1 } }))
    expect(page.findAll('.order')).toHaveLength(2)
    storage.delete('token')
    hooks.show()
    await flushPromises()
    expect(page.findAll('.order')).toHaveLength(0)
    page.unmount()
  })
  it('pays a balance shortfall and only allows pickup on a paid order', async () => {
    gateway.mockResolvedValueOnce(order).mockResolvedValueOnce(paid).mockResolvedValueOnce({ ...paid, status: 'PICKED_UP' })
    const page = mount(BillingDetail)
    await flushPromises()
    expect(page.text()).toContain('示例药品')
    await page.get('switch').trigger('change')
    expect(page.text()).toContain('¥13.00')
    await page.get('.primary').trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/orders/ORD_1/pay', method: 'POST', data: { channel: 'mockpay', use_balance: true } })
    expect(page.text()).toContain('PICK-123')
    await page.get('.pickup button').trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/orders/ORD_1/pickup', method: 'POST', data: { pickup_code: 'PICK-123' } })
    expect(page.text()).toContain('已取药')
    expect(page.text()).not.toContain('申请退款')
    expect(page.text()).not.toContain('PICK-123')
    page.unmount()
  })
  it('requires confirmation to cancel an unpaid order and locks a cancelled order', async () => {
    gateway.mockResolvedValueOnce(order).mockResolvedValueOnce({ ...order, status: 'CANCELLED' })
    const page = mount(BillingDetail)
    await flushPromises()
    confirm.mockImplementationOnce(({ success }) => success({ confirm: false }))
    await page.get('.cancel').trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenCalledTimes(1)
    await page.get('.cancel').trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/orders/ORD_1/cancel', method: 'POST' })
    expect(page.text()).toContain('已取消')
    expect(page.find('.cancel').exists()).toBe(false)
    expect(page.find('.primary').exists()).toBe(false)
    page.unmount()
  })

  it('generates a QR image locally and removes it after external pickup', async () => {
    gateway.mockResolvedValueOnce({ ...paid, pickup_code: 'PICK-A23BCD' })
      .mockResolvedValueOnce({ ...paid, status: 'PICKED_UP' })
    const page = mount(BillingDetail)
    await flushPromises()
    expect(page.get('.qr').attributes('src')).toMatch(/^data:image\/gif;base64,/)
    expect(page.text()).toContain('PICK-A23BCD')
    await vi.advanceTimersByTimeAsync(5000)
    expect(page.find('.qr').exists()).toBe(false)
    expect(page.text()).toContain('已取药')
    page.unmount()
  })

  it('confirms refunds and reconciles a lost response without repeating a write', async () => {
    gateway.mockResolvedValueOnce(paid).mockRejectedValueOnce(new Error('请求超时'))
      .mockResolvedValueOnce({ ...paid, status: 'REFUNDED' })
    const page = mount(BillingDetail)
    await flushPromises()
    await page.get('textarea').setValue('尚未取药')
    await page.get('.panel:last-child button').trigger('tap')
    await flushPromises()
    expect(gateway.mock.calls[1][0]).toEqual({ url: '/v1/billing/orders/ORD_1/refund', method: 'POST', data: { reason: '尚未取药' } })
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/orders/ORD_1' })
    expect(page.text()).toContain('已退款')
    expect(page.text()).not.toContain('PICK-123')
    page.unmount()
  })
  it('refreshes pending transactions only while visible', async () => {
    gateway.mockResolvedValueOnce({ ...paid, status: 'DISPENSE_PENDING' }).mockResolvedValueOnce(paid)
    const page = mount(BillingDetail)
    await flushPromises()
    expect(page.text()).toContain('重新申请配药')
    await vi.advanceTimersByTimeAsync(5000)
    expect(page.text()).toContain('PICK-123')
    hooks.hide()
    await vi.advanceTimersByTimeAsync(5000)
    expect(gateway).toHaveBeenCalledTimes(2)
    page.unmount()
  })
  it('does not submit after changing accounts during confirmation', async () => {
    gateway.mockResolvedValueOnce(order)
    confirm.mockImplementation(({ success }) => { storage.set('token', 'second-patient'); success({ confirm: true }) })
    const page = mount(BillingDetail)
    await flushPromises()
    await page.get('.primary').trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenCalledTimes(1)
    expect(page.text()).not.toContain('ORD_1')
    page.unmount()
  })
})

describe('门诊检查缴费', () => {
  it('asks the server for a category page and uses the returned total', async () => {
    gateway
      .mockResolvedValueOnce({ orders: [order], total: 1 })
      .mockResolvedValueOnce({ orders: [{ ...examOrder, order_no: 'ORD_E1' }], total: 7 })
    const page = mount(BillingList)
    await flushPromises()
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/orders', data: { limit: 20, offset: 0 } })
    const unpaid = page.findAll('.filter').find(item => item.text() === '待缴费')!
    await unpaid.trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/orders', data: { limit: 20, offset: 0, category: 'unpaid' } })
    expect(page.text()).toContain('共 7 笔订单')
    expect(page.findAll('.order')).toHaveLength(1)
    expect(page.text()).toContain('胸部 CT')
    expect(page.text()).toContain('门诊检查')
    page.unmount()
  })

  it('drops a stale page when filters switch quickly', async () => {
    let resolveUnpaid: (value: { orders: unknown[]; total: number }) => void = () => {}
    gateway
      .mockResolvedValueOnce({ orders: [order], total: 1 })
      .mockImplementationOnce(() => new Promise(resolve => { resolveUnpaid = resolve }))
      .mockResolvedValueOnce({ orders: [{ ...paid, order_no: 'ORD_R', status: 'REFUNDED' }], total: 1 })
    const page = mount(BillingList)
    await flushPromises()
    await page.findAll('.filter').find(item => item.text() === '待缴费')!.trigger('tap')
    await page.findAll('.filter').find(item => item.text() === '已退款')!.trigger('tap')
    await flushPromises()
    expect(page.text()).toContain('ORD_R')
    resolveUnpaid({ orders: [{ ...order, order_no: 'ORD_U' }], total: 1 })
    await flushPromises()
    expect(page.text()).toContain('ORD_R')
    expect(page.text()).not.toContain('ORD_U')
    page.unmount()
  })

  it('keeps examination orders out of the pickup filter even if the server returns one', async () => {
    gateway
      .mockResolvedValueOnce({ orders: [order], total: 1 })
      .mockResolvedValueOnce({ orders: [paid, { ...examPaid, order_no: 'ORD_E1' }], total: 2 })
    const page = mount(BillingList)
    await flushPromises()
    const pickup = page.findAll('.filter').find(item => item.text() === '待取药')!
    await pickup.trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenLastCalledWith({ url: '/v1/billing/orders', data: { limit: 20, offset: 0, category: 'pickup' } })
    expect(page.findAll('.order')).toHaveLength(1)
    expect(page.text()).toContain('示例药品')
    expect(page.text()).not.toContain('胸部 CT')
    page.unmount()
  })

  it('pays an examination order through billing and then offers examination navigation', async () => {
    gateway
      .mockResolvedValueOnce(examOrder).mockResolvedValueOnce({ ...examClinical, status: 'UNPAID' })
      .mockResolvedValueOnce(examPaid).mockResolvedValueOnce(examClinical)
    const page = mount(BillingDetail)
    await flushPromises()
    await page.get('.primary').trigger('tap')
    await flushPromises()
    expect(confirm.mock.calls.at(-1)?.[0]?.content).toContain('本次检查费')
    expect(gateway).toHaveBeenCalledWith({ url: '/v1/billing/orders/ORD_1/pay', method: 'POST', data: { channel: 'mockpay', use_balance: false } })
    expect(page.text()).toContain('查看检查导航')
    page.unmount()
  })

  it('shows the examination project without medication wording and opens examination navigation', async () => {
    Object.assign(uni, { navigateTo: vi.fn() })
    gateway.mockResolvedValueOnce(examPaid).mockResolvedValueOnce(examClinical)
    const page = mount(BillingDetail)
    await flushPromises()
    expect(page.text()).toContain('胸部 CT')
    expect(page.text()).toContain('已缴费')
    expect(page.text()).not.toContain('取药')
    expect(page.text()).not.toContain('处方')
    // Examination orders link to the examination instead of an unsigned outpatient record, exactly once.
    expect(page.text()).not.toContain('门诊病历')
    expect(page.findAll('.exam-link')).toHaveLength(1)
    expect(page.get('.exam-link').text()).toContain('查看检查详情')
    await page.get('.exam .primary').trigger('tap')
    expect(uni.navigateTo).toHaveBeenCalledWith({ url: '/pages/exam-journey/index?mode=exam&appointmentId=APPT_1' })
    page.unmount()
  })

  it('offers neither a refund nor navigation while the clinical order has not synced', async () => {
    gateway.mockResolvedValueOnce(examPaid).mockResolvedValueOnce({ ...examClinical, status: 'UNPAID' })
    const page = mount(BillingDetail)
    await flushPromises()
    expect(page.text()).toContain('缴费结果同步中')
    expect(page.find('textarea').exists()).toBe(false)
    expect(page.text()).not.toContain('申请退款')
    expect(page.text()).not.toContain('查看检查导航')
    expect(page.text()).not.toContain('门诊病历')
    page.unmount()
  })

  it('points completed examinations to the report without offering refund or navigation', async () => {
    gateway.mockResolvedValueOnce(examPaid).mockResolvedValueOnce({ ...examClinical, status: 'PUBLISHED' })
    const page = mount(BillingDetail)
    await flushPromises()
    expect(page.text()).toContain('检查已完成，可查看检查报告')
    expect(page.get('.exam-link').text()).toContain('查看检查报告')
    expect(page.find('textarea').exists()).toBe(false)
    expect(page.text()).not.toContain('查看检查导航')
    page.unmount()
  })

  it('refunds an unaccepted examination through billing and shows the examination was cancelled', async () => {
    gateway
      .mockResolvedValueOnce(examPaid).mockResolvedValueOnce(examClinical)
      .mockResolvedValueOnce({ ...examPaid, status: 'REFUNDED' })
      .mockResolvedValueOnce({ ...examClinical, status: 'CANCELLED' })
    const page = mount(BillingDetail)
    await flushPromises()
    await page.get('textarea').setValue('未受理')
    await page.get('.panel:last-child button').trigger('tap')
    await flushPromises()
    expect(gateway.mock.calls[2][0]).toEqual({ url: '/v1/billing/orders/ORD_1/refund', method: 'POST', data: { reason: '未受理' } })
    expect(page.text()).toContain('检查申请已撤销')
    expect(page.find('textarea').exists()).toBe(false)
    page.unmount()
  })

  it('blocks examination refunds once the clinic has accepted and explains a cancelled examination', async () => {
    gateway.mockResolvedValueOnce(examPaid).mockResolvedValueOnce({ ...examClinical, status: 'ACCEPTED' })
    let page = mount(BillingDetail)
    await flushPromises()
    expect(page.text()).toContain('检查已受理，不能申请退款')
    expect(page.find('textarea').exists()).toBe(false)
    page.unmount()

    gateway.mockResolvedValueOnce(examPaid).mockResolvedValueOnce({ ...examClinical, status: 'CANCELLED' })
    page = mount(BillingDetail)
    await flushPromises()
    expect(page.text()).toContain('检查申请已撤销')
    expect(page.find('textarea').exists()).toBe(false)
    page.unmount()
  })
})
