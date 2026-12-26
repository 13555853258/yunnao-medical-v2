import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import MedicationSheet from '@/components/MedicationSheet.vue'
import { requestGateway } from '@/utils/request'
import type { BillingOrder } from '@/api/gateway-billing'

vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'token' }))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn() }))

const order: BillingOrder = {
  source: 'OUTPATIENT', status: 'PICKED_UP', prescription_id: 'RX_01', order_no: 'ORD_01',
  created_at_ms: 1700000000000, session_id: 'ENC_1', total_amount_cents: 999,
  balance_paid_cents: 0, channel_paid_cents: 999, current_balance_cents: 0,
  channel: 'mockpay', channel_trade_no: 'SECRET', pickup_code: 'PICK-SECRET', paid_at_ms: 1700000000000,
  items: [{ drug_id: 7, drug_name: '示例药品', spec: '规格甲', boxes: 1, unit_price_cents: 999,
    dosage: '签署用量', frequency: '签署频次', duration: '签署疗程' }],
}
const storage = new Map<string, unknown>()
const render = () => mount(MedicationSheet, {
  props: { order }, global: { stubs: { picker: { template: '<div class="picker"><slot /></div>' } } },
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 24, 11, 0))
  storage.clear()
  storage.set('token', 'token-A')
  vi.mocked(uni.getStorageSync).mockImplementation((key) => storage.get(key))
  vi.mocked(uni.setStorageSync).mockImplementation((key, data) => { storage.set(key, data) })
  vi.mocked(uni.removeStorageSync).mockImplementation((key) => { storage.delete(key) })
  vi.mocked(requestGateway).mockReset().mockResolvedValue({ patient_id: 'PAT_A' })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('prints signed instructions only and suppresses the guide on inactive or incomplete orders', async () => {
  const page = render()
  const print = vi.fn(() => {
    const text = document.querySelector('.medication-print')?.textContent
    expect(text).toContain('签署用量')
    expect(text).toContain('签署频次')
    expect(text).toContain('签署疗程')
    expect(text).not.toContain('SECRET')
    expect(text).not.toContain('设置用药提醒')
  })
  const original = window.print
  window.print = print
  try {
    await page.get('.head button').trigger('tap')
  } finally {
    window.print = original
  }
  expect(print).toHaveBeenCalledOnce()
  expect(document.querySelector('.medication-print')).toBeNull()
  await page.setProps({ order: { ...order, status: 'PAID' } })
  expect(page.find('.reminder-toggle').exists()).toBe(false)
  for (const status of ['CANCELLED', 'REFUNDING', 'REFUNDED', 'UNPAID'] as const) {
    await page.setProps({ order: { ...order, status } })
    expect(page.find('.sheet').exists()).toBe(false)
  }
  await page.setProps({ order: { ...order, items: [{ ...order.items![0], dosage: '' }] } })
  expect(page.find('.sheet').exists()).toBe(false)
  page.unmount()
})

it('never renders medication instructions for an examination billing order', () => {
  const page = mount(MedicationSheet, {
    props: {
      order: {
        ...order, status: 'PAID', order_type: 'EXAMINATION', exam_id: 'EXAM_1', exam_name: '胸部CT',
        prescription_id: '', pickup_code: '',
      },
    },
  })
  expect(page.find('.sheet').exists()).toBe(false)
  expect(page.text()).toBe('')
  page.unmount()
})

it('keeps times user-selected, isolated per account and order, and stores no medication text or tokens', async () => {
  const page = render()
  await page.get('.reminder-toggle').trigger('tap')
  await flushPromises()
  expect(page.find('.entry').exists()).toBe(false)
  await page.get('.picker[mode="time"]').trigger('change', { detail: { value: '11:01' } })
  await page.get('.row button').trigger('tap')
  expect(page.get('.entry').text()).toContain('待提醒')
  const data = storage.get('yn_medication_PAT_A_ORD_01')
  expect(data).toEqual([{ at: new Date(2026, 11, 24, 11, 1).getTime(), drugId: 7, done: false }])
  await page.get('.row button').trigger('tap')
  expect(page.findAll('.entry')).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(60000)
  expect(page.get('.entry').text()).toContain('已到提醒时间')
  await page.get('.entry button').trigger('tap')
  expect(page.get('.entry').text()).toContain('已记录')
  await page.setProps({ order: { ...order, order_no: 'ORD_02' } })
  await page.get('.reminder-toggle').trigger('tap')
  await flushPromises()
  expect(page.find('.entry').exists()).toBe(false)
  page.unmount()
  storage.set('token', 'token-B')
  vi.mocked(requestGateway).mockResolvedValue({ patient_id: 'PAT_B' })
  const second = render()
  await second.get('.reminder-toggle').trigger('tap')
  await flushPromises()
  expect(second.find('.entry').exists()).toBe(false)
  second.unmount()
})
