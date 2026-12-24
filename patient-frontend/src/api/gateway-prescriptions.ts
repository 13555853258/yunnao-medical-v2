import type { BillingOrder, OrderItem } from './gateway-billing'

export interface SignedPrescription {
  prescription_id: string
  items: OrderItem[] | null
  total_amount_cents: number
}

export interface OutpatientPrescription extends SignedPrescription {
  status: 'PENDING' | 'ORDERED' | 'FAILED'
  order_no?: string | null
  error_message?: string | null
}

export interface OnlinePrescription extends SignedPrescription {
  pay_order_no?: string
}

export function prescriptionDetailUrl(order: Pick<BillingOrder, 'order_no'>) {
  return '/pages/prescriptions/detail?orderNo=' + encodeURIComponent(order.order_no)
}

export function prescriptionSource(order: BillingOrder) {
  return order.source === 'OUTPATIENT' ? '门诊处方' : '在线问诊处方'
}
