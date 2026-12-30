import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { requestGateway } from '@/utils/request'
import { loadTimeline, mergeTimeline } from '@/api/gateway-timeline'
import { markRead, readIds } from '@/utils/timeline-notices'
import Timeline from '@/pages/timeline/index.vue'
import TimelineNotices from '@/components/TimelineNotices.vue'

const state = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  gatewayProfile: { patient_id: 'P1' },
  hide: () => {},
}))
vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'patient' }))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => state }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (cb: (query: object) => void) => cb(state.query),
  onShow: (cb: () => void) => cb(),
  onHide: (cb: () => void) => { state.hide = cb },
  onUnload: vi.fn(),
}))

const requests = vi.mocked(requestGateway)
const local = new Map<string, unknown>()
const now = Date.UTC(2026, 11, 20, 16, 30)
const record = { id: 'ENC_1', appointment_id: 'APPT_1', doctor_name: '医生甲', created_at_ms: now, diagnosis: '诊断隐私' }
const exam = { exam_id: 'EXAM_1', name: '检查项', created_at_ms: now - 8000, published_at_ms: now + 4000, status: 'PUBLISHED' }
const order = { order_no: 'ORD_1', created_at_ms: now, paid_at_ms: now + 1000, status: 'PAID', pickup_code: 'PICK_TEST', source: 'OUTPATIENT' }
const examOrder = { ...order, order_no: 'ORD_EXAM', order_type: 'EXAMINATION', exam_id: 'EXAM_1', exam_name: '胸部CT', prescription_id: '', items: [], pickup_code: 'PICK_EXAM' }
const session = { session_id: 'SES_1', created_at_ms: now - 3600000, final_state: 'S_WAIT_DOCTOR', consult_mode: 'HUMAN' }

function respond() {
  requests.mockImplementation(async ({ url }) => {
    if (url.endsWith('/outpatient-records')) return { items: [record, { ...record, id: 'demo', demo: true }], total: 2 }
    if (url.endsWith('/exam-orders')) return { items: [exam], total: 1 }
    if (url.endsWith('/orders')) return { orders: [order, examOrder], total: 2 }
    if (url.endsWith('/me')) return { sessions: [session] }
    throw Error('Unexpected request')
  })
}

beforeEach(() => {
  state.gatewayProfile.patient_id = 'P1'
  state.query = {}
  local.clear()
  local.set('patient', 'token')
  vi.mocked(uni.getStorageSync).mockImplementation(key => local.get(key))
  vi.mocked(uni.setStorageSync).mockImplementation((key, value) => { local.set(key, value) })
  requests.mockReset()
  respond()
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

it('joins authenticated clinical sources using release times and never inserts demonstration records', async () => {
  const { entries, next } = await loadTimeline({ visit: 0, exam: 0, order: 0, consult: 0 })
  const merged = mergeTimeline(entries, entries)
  expect(merged.map(row => row.key)).toEqual(['exam:EXAM_1', 'order:ORD_1', 'visit:ENC_1', 'consult:SES_1'])
  expect(merged.some(row => row.key === 'order:ORD_EXAM')).toBe(false)
  expect(merged.map(row => row.url)).toEqual([
    '/pages/reports/detail?examId=EXAM_1', '/pages/billing/detail?orderNo=ORD_1',
    '/pages/medical-records/detail?id=ENC_1&type=outpatient', '/pages/consult/index?sessionId=SES_1',
  ])
  expect(next).toEqual({})
  expect(JSON.stringify(merged)).not.toMatch(/PICK_TEST|PICK_EXAM|胸部CT|诊断隐私/)
})

it('loads only more sources and retries a failed channel from the same offset', async () => {
  requests.mockRejectedValueOnce(Error('timeout')).mockResolvedValueOnce({
    items: Array.from({ length: 20 }, (_, i) => ({ ...exam, exam_id: 'EXAM_' + i })), total: 21,
  })
  const first = await loadTimeline({ visit: 0, exam: 0, order: 0 })
  expect(first.failures).toEqual(['visit'])
  expect(first.next).toEqual({ visit: 0, exam: 20 })
  await loadTimeline(first.next)
  expect(requests).toHaveBeenLastCalledWith({ url: '/v1/ai-triage/exam-orders', data: { limit: 20, offset: 20 } })
})

it('displays dates in Shanghai time and isolates acknowledgements by patient', async () => {
  const page = mount(Timeline)
  await flushPromises()
  expect(page.findAll('.date').map(d => d.text())).toEqual(['2026-12-21', '2026-12-20'])
  expect(page.findAll('.unread')).toHaveLength(3)
  await page.get('.entry').trigger('tap')
  expect(readIds('P1')).toEqual(new Set(['exam:EXAM_1']))
  await page.get('.summary .action').trigger('tap')
  expect(readIds('P1').size).toBe(3)
  expect(readIds('P2').size).toBe(0)
  expect(JSON.stringify([...local.values()])).not.toMatch(/PICK_TEST|诊断隐私|检查项|医生甲/)
  page.unmount()
})

it('never applies late reads from the previous account', async () => {
  const page = mount(Timeline)
  local.set('patient', 'other-token')
  await flushPromises()
  expect(page.findAll('.entry')).toHaveLength(0)
  expect(page.text()).toContain('登录信息已变化')
  page.unmount()
})

it('shows unread releases while visible and stops polling on unmount', async () => {
  vi.useFakeTimers()
  const previous = mount(TimelineNotices, { props: { patient: 'P1' } })
  await vi.advanceTimersByTimeAsync(1200)
  previous.unmount()
  const inbox = mount(TimelineNotices, { props: { patient: 'P1' } })
  await vi.advanceTimersByTimeAsync(1999)
  expect(requests).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(requests).toHaveBeenCalledTimes(3)
  expect(inbox.text()).toContain('检查报告已发布')
  expect(inbox.text()).toContain('另有 2 条')
  expect(inbox.get('.alerts').attributes('url')).toBe('/pages/timeline/index?unread=1')
  markRead('P1', ['exam:EXAM_1', 'order:ORD_1', 'visit:ENC_1'])
  await vi.advanceTimersByTimeAsync(60000)
  expect(inbox.find('.alerts').exists()).toBe(false)
  await inbox.setProps({ patient: 'P2' })
  await vi.advanceTimersByTimeAsync(2000)
  expect(inbox.find('.alerts').exists()).toBe(true)
  const calls = requests.mock.calls.length
  inbox.unmount()
  await vi.advanceTimersByTimeAsync(60000)
  expect(requests).toHaveBeenCalledTimes(calls)
})

it('labels inpatient settlement orders as settled billing instead of consultation prescriptions', async () => {
  const inpatient = {
    ...order, order_no: 'ORD_INPATIENT', order_type: 'INPATIENT', source: 'INPATIENT',
    status: 'PAID', total_amount_cents: 1200, balance_paid_cents: 1200, items: [], pickup_code: '',
  }
  requests.mockImplementation(async ({ url }) => {
    if (url.endsWith('/orders')) return { orders: [inpatient], total: 1 }
    throw Error('Unexpected request')
  })
  const { entries } = await loadTimeline({ order: 0 })
  expect(entries).toHaveLength(1)
  expect(entries[0]).toMatchObject({
    key: 'order:ORD_INPATIENT', source: 'order', title: '住院费用结算', status: '已缴费',
    url: '/pages/billing/detail?orderNo=ORD_INPATIENT',
  })
  expect(entries[0].notice).toBeUndefined()
})

it('skips pre-release exams, unpaid orders and refunded pickup codes', async () => {
  requests.mockResolvedValueOnce({ items: [{ ...exam, status: 'ACCEPTED' }], total: 1 })
    .mockResolvedValueOnce({ orders: [{ ...order, status: 'REFUNDED' }, { ...order, status: 'UNPAID' }, { ...examOrder, status: 'PAID' }], total: 3 })
  const { entries } = await loadTimeline({ exam: 0, order: 0 })
  expect(entries.filter(item => item.notice)).toHaveLength(0)
})
