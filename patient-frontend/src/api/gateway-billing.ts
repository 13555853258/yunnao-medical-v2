import { requestGateway } from '@/utils/request'

export interface LedgerEntry {
  ledger_id: string
  change_type: string
  delta_cents: number
  balance_after_cents: number
  related_order_no: string
  remark: string
  created_at_ms: number
}

export interface Wallet {
  patient_id: string
  balance_cents: number
  auto_deduct: boolean
  recent_ledgers: LedgerEntry[] | null
}

const statuses = {
  UNPAID: '待缴费',
  CANCELLED: '已取消',
  PAYING: '支付处理中',
  DISPENSE_PENDING: '已付款，待配药',
  PAID: '待取药',
  PICKED_UP: '已取药',
  REFUNDING: '退款处理中',
  REFUNDED: '已退款',
  FAILED: '支付失败',
}
export type OrderStatus = keyof typeof statuses

export interface OrderItem {
  drug_id: number
  boxes: number
  drug_name: string
  spec: string
  unit_price_cents: number
  dosage: string
  frequency: string
  duration: string
}

export interface BillingOrder {
  source: 'ONLINE' | 'OUTPATIENT' | 'INPATIENT'
  created_at_ms: number
  items: OrderItem[] | null
  order_no: string
  order_type?: 'EXAMINATION' | 'MEDICATION' | 'INPATIENT' | 'REGISTRATION'
  exam_id?: string
  exam_name?: string
  prescription_id: string
  session_id: string
  total_amount_cents: number
  balance_paid_cents: number
  channel_paid_cents: number
  current_balance_cents: number
  status: OrderStatus
  channel: string
  channel_trade_no: string
  pickup_code: string
  paid_at_ms: number
}

export function isExamOrder(order?: Pick<BillingOrder, 'order_type'> | null) {
  return order?.order_type === 'EXAMINATION'
}

export function isInpatientOrder(order?: Pick<Partial<BillingOrder>, 'source' | 'order_type'> | null) {
  return order?.source === 'INPATIENT' || order?.order_type === 'INPATIENT'
}

export function isRegistrationOrder(order?: Pick<Partial<BillingOrder>, 'order_type'> | null) {
  return order?.order_type === 'REGISTRATION'
}

export function orderStatusLabel(status: string, order?: Pick<Partial<BillingOrder>, 'source' | 'order_type'> | null) {
  // Examination, registration and inpatient settlement orders are settled once paid; only drug orders wait for pickup.
  if (status === 'PAID' && (isExamOrder(order) || isInpatientOrder(order) || isRegistrationOrder(order))) return '已缴费'
  return statuses[status as OrderStatus] || '状态待确认'
}

export function money(cents: number) {
  return '¥' + (cents / 100).toFixed(2)
}

// Parse decimal text directly to avoid rounding a floating-point yuan amount.
export function amountCents(input: string) {
  const parts = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim())
  if (!parts) return null
  const cents = Number(parts[1] + (parts[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null
}

const root = '/v1/billing'
const orderPath = (no: string) => root + '/orders/' + encodeURIComponent(no)
export const orderDetailUrl = (no: string) => '/pages/billing/detail?orderNo=' + encodeURIComponent(no)

export const getWallet = () => requestGateway<Wallet>({ url: root + '/account' })

export function setAutoDeduct(auto_deduct: boolean) {
  return requestGateway<Wallet>({ url: root + '/account/settings', method: 'PUT', data: { auto_deduct } })
}

export type Transfer = { action: 'recharge' | 'withdraw'; cents: number; requestId: string }

export function transfer({ action, cents, requestId }: Transfer) {
  return requestGateway<Wallet>({
    url: root + '/account/' + action, method: 'POST', requestId,
    data: { amount_cents: cents, ...(action === 'recharge' ? { channel: 'mockpay' } : {}) },
  })
}

export type OrderCategory = 'unpaid' | 'paid' | 'pickup' | 'refunded'
const orderCategories: OrderCategory[] = ['unpaid', 'paid', 'pickup', 'refunded']

export function listOrders(limit = 20, offset = 0, sessionId = '', category?: OrderCategory | '') {
  if (category && !orderCategories.includes(category)) {
    return Promise.reject(new Error('invalid parameter'))
  }
  return requestGateway<{ orders: BillingOrder[]; total: number }>({
    url: root + '/orders',
    data: {
      limit, offset,
      ...(sessionId ? { session_id: sessionId } : {}),
      ...(category ? { category } : {}),
    },
  })
}

export const getOrder = (no: string) => requestGateway<BillingOrder>({ url: orderPath(no) })

export function payOrder(no: string, use_balance: boolean) {
  return requestGateway<BillingOrder>({
    url: orderPath(no) + '/pay', method: 'POST', data: { channel: 'mockpay', use_balance },
  })
}

export function cancelOrder(no: string) {
  return requestGateway<BillingOrder>({ url: orderPath(no) + '/cancel', method: 'POST' })
}

export function refundOrder(no: string, reason: string) {
  return requestGateway<BillingOrder>({ url: orderPath(no) + '/refund', method: 'POST', data: { reason } })
}

export function pickupOrder(no: string, pickup_code: string) {
  return requestGateway<BillingOrder>({ url: orderPath(no) + '/pickup', method: 'POST', data: { pickup_code } })
}
