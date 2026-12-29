import { requestGateway } from '@/utils/request'

export const examStatus = {
  UNPAID: '待缴费',
  PAID: '待受理',
  ACCEPTED: '检验中',
  PERFORMED: '已采样待出报告',
  PUBLISHED: '报告已发布',
  REVIEWED: '医生已阅',
  CANCELLED: '已撤销',
}
export interface ExamOrder {
  exam_id: string
  encounter_id: string
  appointment_id: string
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
