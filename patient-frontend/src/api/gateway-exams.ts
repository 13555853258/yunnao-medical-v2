import { requestGateway } from '@/utils/request'

export const examStatus = {
  UNPAID: '待缴费',
  PAID: '已缴费待检查',
  ACCEPTED: '检验中',
  PERFORMED: '已采样待出报告',
  PUBLISHED: '报告已发布',
  REVIEWED: '医生已阅',
  CANCELLED: '已撤销',
}
export interface ExamOrder {
  exam_id: string
  patient_id?: string
  journey_status?: 'PENDING' | 'WAITING' | 'COMPLETED' | 'CANCELLED' | null
  journey_completed_at_ms?: number | null
  encounter_id: string
  appointment_id?: string | null
  code?: string
  name: string
  doctor_name: string
  department: string
  note?: string
  price_cents: number
  created_at_ms: number
  status: keyof typeof examStatus
  paid_at_ms?: number
  called_at_ms?: number | null
  performed_at_ms?: number | null
  receipt_no?: string
  published_at_ms?: number
  reviewed_at_ms?: number
  report_text?: string
  summary?: string
  order_no?: string | null
  billing_status?: string | null
}

const root = '/v1/ai-triage/exam-orders'
export function listExamOrders(encounterId: string, offset: number) {
  return requestGateway<{ items: ExamOrder[]; total: number }>({
    url: root,
    data: { limit: 20, offset, ...(encounterId ? { encounter_id: encounterId } : {}) },
  })
}
export const examDetail = (id: string) =>
  requestGateway<ExamOrder>({ url: root + '/' + encodeURIComponent(id) })
export function payExamOrder(id: string) {
  return requestGateway<ExamOrder>({
    url: root + '/' + encodeURIComponent(id) + '/pay',
    method: 'POST',
    data: { channel: 'mockpay', use_balance: true },
  })
}
export const examUrl = (id: string) => '/pages/reports/detail?examId=' + encodeURIComponent(id)
export const examListUrl = (id: string) => '/pages/reports/list?encounterId=' + encodeURIComponent(id)
export const examJourneyUrl = '/pages/exam-journey/index?mode=exam'

export function examProgress(order: Pick<ExamOrder, 'status' | 'journey_status' | 'billing_status'>) {
  if (order.status === 'CANCELLED' || ['REFUNDED', 'CANCELLED'].includes(order.billing_status || '')) return '已取消'
  if (['PUBLISHED', 'REVIEWED'].includes(order.status)) return examStatus[order.status]
  if (order.journey_status === 'COMPLETED') return '采样已完成'
  if (order.journey_status === 'CANCELLED') return '已取消'
  if (order.journey_status === 'WAITING') return '已报到候检'
  return examStatus[order.status]
}
export function canNavigateExam(order: Pick<ExamOrder, 'status' | 'journey_status' | 'billing_status'>) {
  return ['PAID', 'ACCEPTED', 'PERFORMED'].includes(order.status)
    && !['COMPLETED', 'CANCELLED'].includes(order.journey_status || '')
    && !['REFUNDING', 'REFUNDED', 'CANCELLED'].includes(order.billing_status || '')
}
