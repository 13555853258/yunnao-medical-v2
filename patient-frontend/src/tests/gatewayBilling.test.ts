import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { amountCents, listOrders, orderDetailUrl } from '@/api/gateway-billing'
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
