import { createPinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { requestGateway } from '@/utils/request'
import type { BillingOrder } from '@/api/gateway-billing'
import { isPrescriptionOrder, prescriptionDetailUrl, prescriptionSource } from '@/api/gateway-prescriptions'
import PrescriptionList from '@/pages/prescriptions/list.vue'
import PrescriptionDetail from '@/pages/prescriptions/detail.vue'
import RecordDetail from '@/pages/medical-records/detail.vue'
import Consult from '@/pages/consult/index.vue'

const page = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  show: () => {},
}))
vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'patient' }))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn(), showError: vi.fn() }))
vi.mock('@/api/gateway-inpatient', () => ({
  getInpatientPortal: vi.fn().mockResolvedValue({ portal: { pre_admissions: [] } }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isLoggedIn: () => true }) }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: (query: Record<string, string>) => void) => load(page.query),
  onShow: (show: () => void) => { page.show = show; show() },
  onHide: vi.fn(), onUnload: vi.fn(),
}))

const api = vi.mocked(requestGateway)
const stubs = { 'scroll-view': { template: '<div><slot /></div>' } }
const prescription = {
  prescription_id: 'RX_1', total_amount_cents: 1234,
  items: [{ drug_id: 5, drug_name: '测试药品', boxes: 2, spec: '示例规格', unit_price_cents: 617,
    dosage: '测试用量', frequency: '测试频次', duration: '测试疗程' }],
}
const order = {
  ...prescription, order_no: 'ORD_1', source: 'OUTPATIENT', session_id: 'ENC_1',
  status: 'UNPAID', created_at_ms: 1798070400000,
}
const examOrder: BillingOrder = {
  order_no: 'ORD_EXAM', order_type: 'EXAMINATION', exam_id: 'EXAM_1', exam_name: '胸部CT',
  source: 'OUTPATIENT', session_id: 'ENC_1', prescription_id: '', items: [],
  status: 'UNPAID', created_at_ms: 1798070400000, paid_at_ms: 0, total_amount_cents: 32000,
  balance_paid_cents: 0, channel_paid_cents: 0, current_balance_cents: 0,
  channel: '', channel_trade_no: '', pickup_code: '',
}
const inpatientOrder: BillingOrder = {
  ...examOrder, order_no: 'ORD_INPATIENT', order_type: 'INPATIENT', source: 'INPATIENT',
  exam_id: '', exam_name: '', status: 'PAID', total_amount_cents: 1200,
  balance_paid_cents: 1200, channel_paid_cents: 0, paid_at_ms: 1798070400000,
}
const registrationOrder: BillingOrder = {
  ...examOrder, order_no: 'ORD_REGISTRATION', order_type: 'REGISTRATION', prescription_id: '',
  total_amount_cents: 3500, items: [],
}
const visit = { id: 'ENC_1', appointment_id: 'APPT_1', demo: false, created_at_ms: 1798070400000 }

beforeEach(() => {
  api.mockReset()
  page.query = {}
  vi.mocked(uni.getStorageSync).mockReturnValue('token')
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

it('lists live prescriptions first with separate archive links and no sample checkout', async () => {
  api.mockResolvedValueOnce({ total: 2, orders: [order, { ...order, order_no: 'ORD_2', source: 'ONLINE', order_type: 'MEDICATION' }] })
    .mockResolvedValueOnce({ total: 1, items: [
      { id: 'DEMO_1', demo: true, status: 'DISPENSED', drugs: [], created_at_ms: 1798070400000 },
    ] })
  const wrapper = mount(PrescriptionList, { global: { stubs, plugins: [createPinia()] } })
  await flushPromises()
  expect(api).toHaveBeenCalledWith({ url: '/v1/billing/orders', data: { limit: 20, offset: 0 } })
  expect(wrapper.text()).toContain('门诊处方')
  expect(wrapper.text()).toContain('在线问诊处方')
  expect(wrapper.get('.prescription-card').attributes('url')).toBe('/pages/prescriptions/detail?orderNo=ORD_1')
  await wrapper.get('.tabs button:last-child').trigger('tap')
  await flushPromises()
  expect(wrapper.get('.tabs button:last-child').text()).toBe('历史处方')
  expect(wrapper.get('.prescription-card .prescription-meta').text()).toMatch(/^医生\s+\d{4}-\d{2}-\d{2}$/)
  expect(wrapper.get('.prescription-card .status').text()).toBe('已发药')
  expect(wrapper.get('.prescription-card').attributes('url')).toBe('/pages/prescriptions/detail?id=DEMO_1')
  expect(wrapper.text()).not.toContain('测试药品')
  wrapper.unmount()
})

it('keeps examination and registration fees out of prescriptions and advances by the raw billing offset', async () => {
  api.mockResolvedValueOnce({
    total: 21,
    orders: Array.from({ length: 19 }, (_, index) => ({ ...examOrder, order_no: 'ORD_EXAM_' + index }))
      .concat(registrationOrder),
  }).mockResolvedValueOnce({ total: 21, orders: [order] })
  const wrapper = mount(PrescriptionList, { global: { stubs, plugins: [createPinia()] } })
  await flushPromises()
  expect(api).toHaveBeenNthCalledWith(1, { url: '/v1/billing/orders', data: { limit: 20, offset: 0 } })
  expect(wrapper.findAll('.prescription-card')).toHaveLength(0)
  await wrapper.get('.load-more').trigger('tap')
  await flushPromises()
  expect(api).toHaveBeenNthCalledWith(2, { url: '/v1/billing/orders', data: { limit: 20, offset: 20 } })
  expect(wrapper.findAll('.prescription-card')).toHaveLength(1)
  expect(wrapper.text()).toContain('共 1 张处方')
  expect(wrapper.text()).not.toContain('胸部CT')
  expect(wrapper.text()).not.toContain('¥35.00')
  wrapper.unmount()
})

it('labels an examination order separately from a prescription', () => {
  expect(prescriptionDetailUrl(examOrder)).toBe('/pages/billing/detail?orderNo=ORD_EXAM')
  expect(prescriptionSource(examOrder)).toBe('检查费订单')
})

it('keeps inpatient settlement orders out of prescriptions and links them to the billing order', async () => {
  api.mockResolvedValueOnce({ total: 2, orders: [order, inpatientOrder] })
  const wrapper = mount(PrescriptionList, { global: { stubs, plugins: [createPinia()] } })
  await flushPromises()
  expect(wrapper.findAll('.prescription-card')).toHaveLength(1)
  expect(wrapper.text()).toContain('门诊处方')
  expect(wrapper.text()).not.toContain('住院费用结算')
  expect(wrapper.text()).not.toContain('待取药')
  expect(prescriptionDetailUrl(inpatientOrder)).toBe('/pages/billing/detail?orderNo=ORD_INPATIENT')
  expect(prescriptionSource(inpatientOrder)).toBe('住院费用结算')
  wrapper.unmount()
})

it('shows an inpatient settlement order as billing instead of a prescription or pickup order', async () => {
  page.query = { orderNo: 'ORD_INPATIENT' }
  api.mockResolvedValueOnce(inpatientOrder)
  const wrapper = mount(PrescriptionDetail, { global: { stubs } })
  await flushPromises()
  expect(wrapper.text()).toContain('此订单为住院费用结算，不属于处方')
  expect(wrapper.text()).not.toContain('处方明细')
  expect(wrapper.text()).not.toContain('查看取药码')
  expect(wrapper.get('navigator').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_INPATIENT')
  wrapper.unmount()
})

it('recognizes medication orders and excludes registration and inpatient orders', () => {
  expect(isPrescriptionOrder({ ...order, order_type: 'MEDICATION' })).toBe(true)
  expect(isPrescriptionOrder(examOrder)).toBe(false)
  expect(isPrescriptionOrder(registrationOrder)).toBe(false)
  expect(isPrescriptionOrder({ ...order, order_type: 'INPATIENT' })).toBe(false)
  expect(isPrescriptionOrder({ ...order, order_type: undefined })).toBe(true)
  expect(isPrescriptionOrder({ ...order, order_type: undefined, prescription_id: '' })).toBe(false)
})

it('uses the billing order for dose, amount, and the latest status after returning from payment', async () => {
  page.query = { orderNo: 'ORD_1' }
  api.mockResolvedValueOnce(order).mockResolvedValueOnce({ ...order, status: 'PAID' })
  const wrapper = mount(PrescriptionDetail, { global: { stubs } })
  await flushPromises()
  expect(wrapper.text()).toContain('测试用量，测试频次，测试疗程')
  expect(wrapper.text()).toContain('¥12.34')
  expect(wrapper.get('.primary').text()).toBe('前往缴费')
  expect(wrapper.get('.primary').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_1')
  expect(wrapper.findAll('navigator')[1].attributes('url')).toBe('/pages/medical-records/detail?id=ENC_1&type=outpatient')
  page.show()
  await flushPromises()
  expect(wrapper.get('.primary').text()).toBe('查看取药码')
  wrapper.unmount()
})

it('shows an examination fee as a billing order instead of a prescription or pickup order', async () => {
  page.query = { orderNo: 'ORD_EXAM' }
  api.mockResolvedValueOnce(examOrder)
  const wrapper = mount(PrescriptionDetail, { global: { stubs } })
  await flushPromises()
  expect(wrapper.text()).toContain('此订单为检查费，不属于处方')
  expect(wrapper.text()).not.toContain('处方明细')
  expect(wrapper.text()).not.toContain('用药说明单')
  expect(wrapper.text()).not.toContain('查看取药码')
  expect(wrapper.get('navigator').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_EXAM')
  wrapper.unmount()
})

it('rejects a registration order whose billing response omits its order type', async () => {
  page.query = { orderNo: 'ORD_REGISTRATION' }
  api.mockResolvedValueOnce({ ...registrationOrder, order_type: undefined })
  const wrapper = mount(PrescriptionDetail, { global: { stubs } })
  await flushPromises()
  expect(wrapper.text()).toContain('此订单为门诊挂号费，不属于处方。')
  expect(wrapper.text()).not.toContain('药费合计')
  expect(wrapper.text()).not.toContain('查看取药码')
  wrapper.unmount()
})

it('polls only the signed encounter while an order is pending, then links the settled order', async () => {
  vi.useFakeTimers()
  page.query = { id: 'ENC_1', type: 'outpatient' }
  api.mockResolvedValueOnce({ ...visit, prescription: { ...prescription, status: 'PENDING' } })
    .mockResolvedValueOnce({ ...visit, prescription: { ...prescription, status: 'ORDERED', order_no: 'ORD_1' } })
  const wrapper = mount(RecordDetail, { global: { stubs } })
  await flushPromises()
  expect(wrapper.text()).toContain('药费订单正在生成')
  expect(wrapper.find('.order-link').exists()).toBe(false)
  await vi.advanceTimersByTimeAsync(3500)
  expect(api).toHaveBeenLastCalledWith({ url: '/v1/ai-triage/outpatient-records/ENC_1' })
  expect(wrapper.get('.order-link').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_1')
  await vi.advanceTimersByTimeAsync(15000)
  expect(api).toHaveBeenCalledTimes(2)
  wrapper.unmount()
})

it('shows a failed settlement reason without an actionable order', async () => {
  page.query = { id: 'ENC_1', type: 'outpatient' }
  api.mockResolvedValueOnce({ ...visit, prescription: { ...prescription, status: 'FAILED', error_message: '库存不足' } })
  const wrapper = mount(RecordDetail, { global: { stubs } })
  await flushPromises()
  expect(wrapper.text()).toContain('库存不足')
  expect(wrapper.find('.order-link').exists()).toBe(false)
  wrapper.unmount()
})

it('opens the same drug order from a live consultation and the archived online record', async () => {
  vi.useFakeTimers()
  const consult = {
    session_id: 'SES_1', prescription: { ...prescription, pay_order_no: 'ORD_2' },
    doctor_name: '医生', fsm_state: 'S4_WAIT_PAY', final_state: 'S4_WAIT_PAY',
  }
  api.mockResolvedValueOnce({ doctors: [{ doctor_id: 'DOC_1', name: '医生' }] })
    .mockResolvedValueOnce(consult).mockResolvedValueOnce(consult)
  const live = mount(Consult, { global: { stubs } })
  await flushPromises()
  await live.get('.complaint').setValue('测试主诉')
  await live.get('.primary').trigger('tap')
  await flushPromises()
  expect(live.get('.bottom navigator').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_2')
  live.unmount()
  page.query = { id: 'SES_1', type: 'consult' }
  const history = mount(RecordDetail, { global: { stubs } })
  await flushPromises()
  expect(history.get('.order-link').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_2')
  history.unmount()
})
