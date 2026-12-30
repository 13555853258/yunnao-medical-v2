import { isExamOrder, isInpatientOrder, isRegistrationOrder, orderDetailUrl, type BillingOrder, type OrderItem } from './gateway-billing'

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
  diagnosis?: string
  advice?: string
  pay_status?: string
  pay_order_no?: string
}

export function prescriptionDetailUrl(order: Pick<BillingOrder, 'order_no'> & Partial<Pick<BillingOrder, 'source' | 'order_type'>>) {
  if (isExamOrder(order) || isInpatientOrder(order)) return orderDetailUrl(order.order_no)
  return '/pages/prescriptions/detail?orderNo=' + encodeURIComponent(order.order_no)
}

export function prescriptionSource(order: BillingOrder) {
  if (isExamOrder(order)) return '检查费订单'
  if (isInpatientOrder(order)) return '住院费用结算'
  return order.source === 'OUTPATIENT' ? '门诊处方' : '在线问诊处方'
}

export function isPrescriptionOrder(order: Pick<BillingOrder, 'order_type' | 'prescription_id'>) {
  if (isExamOrder(order) || isRegistrationOrder(order) || order.order_type === 'INPATIENT') return false
  return order.order_type === 'MEDICATION' || Boolean(order.prescription_id)
}
