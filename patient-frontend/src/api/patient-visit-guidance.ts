import { markCall } from '@/utils/call-reminders'
import { requestGateway } from '@/utils/request'

const triageRoot = '/v1/ai-triage'
const billingRoot = '/v1/billing'

export type AppointmentStatus = 'BOOKED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'

export interface VisitAppointment {
  appointment_id: string
  doctor_name: string
  department: string
  date: string
  time_slot: 'AM' | 'PM'
  status: AppointmentStatus
  checked_in_at_ms: number | null
  encounter_id?: string | null
}

export type QueueStatus = 'WAITING' | 'CALLED' | 'SKIPPED' | 'IN_PROGRESS' | 'COMPLETED'

export interface AppointmentQueue {
  appointment_id: string
  queue_no: string
  current_no: string | null
  ahead_count: number
  estimated_minutes: number
  queue_status: QueueStatus
  called_at_ms: number | null
  location_id: string | null
  location_name: string | null
}

export type ExamStatus = 'UNPAID' | 'PAID' | 'ACCEPTED' | 'PERFORMED' | 'PUBLISHED' | 'REVIEWED' | 'CANCELLED'

export interface VisitExam {
  journey_status?: 'PENDING' | 'WAITING' | 'COMPLETED' | 'CANCELLED' | null
  journey_completed_at_ms?: number | null
  exam_id: string
  encounter_id: string
  appointment_id: string
  name: string
  price_cents: number
  created_at_ms: number
  status: ExamStatus
  called_at_ms?: number | null
  performed_at_ms?: number | null
  published_at_ms?: number | null
  reviewed_at_ms?: number | null
  order_no?: string | null
  billing_status?: string | null
}

export interface VisitExamDetail {
  status: ExamStatus
  called_at_ms: number | null
  performed_at_ms: number | null
  appointment_id: string
  encounter_id: string
  order_no?: string | null
  billing_status?: string | null
}

export type BillingOrderStatus =
  | 'UNPAID' | 'CANCELLED' | 'PAYING' | 'DISPENSE_PENDING' | 'PAID'
  | 'PICKED_UP' | 'REFUNDING' | 'REFUNDED' | 'FAILED'

export interface VisitBillingOrder {
  order_no: string
  session_id: string
  status: BillingOrderStatus
  total_amount_cents: number
  created_at_ms: number
  order_type?: 'EXAMINATION' | 'MEDICATION'
  exam_id?: string
  exam_name?: string
}

export interface VisitOutpatientRecord {
  id: string
  appointment_id?: string | null
  follow_up_due_at_ms?: number | null
  doctor_name?: string
  diagnosis?: string
  created_at_ms: number
}

export interface VisitFollowUpPlan {
  id: string
  encounter_id?: string | null
  disease: string
  plan_type: string
  total_times: number
  completed_times: number
}

export interface VisitFollowUpTask {
  id: string
  plan_id: string
  encounter_id?: string | null
  due_at_ms: number
}

export interface VisitJourneyTask {
  task_id: string
  room_id?: string
  exam_item_id?: string
  exam_name?: string
  room_name?: string
  source_system?: string | null
  is_formal?: boolean | null
  is_demo?: boolean | null
}

export interface VisitJourney {
  status: 'ACTIVE' | 'REPLAN_REQUIRED' | 'COMPLETED' | 'EMPTY'
  current_location?: string
  locations?: { id: string; name: string }[]
  plan?: { exam_sequence: VisitJourneyTask[] } | null
  current_task?: VisitJourneyTask | null
  queue?: {
    location_id: string
    location_name: string
    my_position: number | null
  } | null
  tasks?: {
    task_id: string
    status?: string
    source_system?: string | null
    is_formal?: boolean | null
    is_demo?: boolean | null
  }[]
}

interface AppointmentPage {
  appointments: VisitAppointment[]
}

interface ItemPage<T> {
  items: T[]
  total: number
}

interface OrderPage {
  orders: VisitBillingOrder[]
  total: number
}

export function listOwnAppointments(limit = 20, offset = 0) {
  return requestGateway<AppointmentPage>({
    url: `${triageRoot}/appointments`,
    data: { limit, offset },
  }).then(result => result.appointments)
}

export function getAppointmentQueue(appointmentId: string) {
  return requestGateway<AppointmentQueue>({
    url: `${triageRoot}/appointments/${encodeURIComponent(appointmentId)}/queue`,
  })
}

export function listEncounterExams(encounterId: string, limit = 20, offset = 0) {
  return requestGateway<ItemPage<VisitExam>>({
    url: `${triageRoot}/exam-orders`,
    data: { limit, offset, encounter_id: encounterId },
  }).then(result => result.items)
}

export function getExamOrder(examId: string) {
  return requestGateway<VisitExamDetail>({
    url: `${triageRoot}/exam-orders/${encodeURIComponent(examId)}`,
  })
}

export function listSessionBillingOrders(sessionId: string, limit = 20, offset = 0) {
  return requestGateway<OrderPage>({
    url: `${billingRoot}/orders`,
    data: { limit, offset, session_id: sessionId },
  }).then(result => result.orders)
}

export function getVisitOutpatientRecord(encounterId: string) {
  return requestGateway<VisitOutpatientRecord>({
    url: `${triageRoot}/outpatient-records/${encodeURIComponent(encounterId)}`,
  })
}

export function listPendingVisitFollowUps() {
  return requestGateway<ItemPage<VisitFollowUpTask>>({
    url: `${triageRoot}/follow-ups/pending`,
    data: { limit: 30 },
  }).then(result => result.items)
}

export function listVisitFollowUpPlans() {
  return requestGateway<ItemPage<VisitFollowUpPlan>>({
    url: `${triageRoot}/follow-ups/plans`,
    data: { limit: 20 },
  }).then(result => result.items)
}

export function getVisitJourney(appointmentId = '') {
  return requestGateway<VisitJourney>({ url: `${triageRoot}/journey/view`, data: { appointment_id: appointmentId } })
}

export const appointmentDetailUrl = (id: string) =>
  `/pages/registrations/detail?id=${encodeURIComponent(id)}`

export const visitRecordUrl = (id: string) =>
  `/pages/medical-records/detail?id=${encodeURIComponent(id)}&type=outpatient`

export const examReportUrl = (id: string) =>
  `/pages/reports/detail?examId=${encodeURIComponent(id)}`

export const billingOrderUrl = (orderNo: string) =>
  `/pages/billing/detail?orderNo=${encodeURIComponent(orderNo)}`

export const followUpUrl = '/pages/ai/followup'

export function examJourneyUrl(target?: string | null, appointmentId?: string | null) {
  const query = appointmentId ? `&appointmentId=${encodeURIComponent(appointmentId)}` : ''
  return target
    ? `/pages/exam-journey/index?mode=normal&target=${encodeURIComponent(target)}${query}`
    : `/pages/exam-journey/index?mode=exam${query}`
}

export function shouldNotifyQueueCall(queue: AppointmentQueue) {
  return queue.queue_status === 'CALLED' && queue.called_at_ms != null && markCall('outpatient', queue.appointment_id, queue.called_at_ms)
}

export function isExamOrderCalled(exam?: {
  status: ExamStatus
  called_at_ms?: number | null
  performed_at_ms?: number | null
} | null) {
  return Boolean(
    exam?.called_at_ms != null
    && exam.performed_at_ms == null
    && !['PERFORMED', 'PUBLISHED', 'REVIEWED', 'CANCELLED'].includes(exam.status),
  )
}

export function shouldNotifyExamOrderCall(
  examId: string,
  exam?: { status: ExamStatus; called_at_ms?: number | null; performed_at_ms?: number | null } | null,
) {
  if (!isExamOrderCalled(exam) || exam?.called_at_ms == null) return false
  return markCall('exam', examId, exam.called_at_ms)
}
