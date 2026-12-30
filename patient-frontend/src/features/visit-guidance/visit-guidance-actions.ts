import {
  billingOrderUrl,
  examJourneyUrl,
  examReportUrl,
  followUpUrl,
  isExamOrderCalled,
  visitRecordUrl,
} from '@/api/patient-visit-guidance'
import type {
  AppointmentQueue,
  VisitAppointment,
  VisitBillingOrder,
  VisitExam,
  VisitFollowUpPlan,
  VisitFollowUpTask,
  VisitJourney,
  VisitOutpatientRecord,
} from '@/api/patient-visit-guidance'
import { isFormalTask } from '@/features/exam-journey/api'

export type ActionTone = 'called' | 'exam' | 'billing' | 'followup' | 'record' | 'primary'

export interface GuidanceAction {
  key: string
  title: string
  detail: string
  url: string
  linkLabel: string
  tone: ActionTone
  priority: number
}

export interface GuidanceActionsInput {
  exams: VisitExam[]
  orders: VisitBillingOrder[]
  queue?: AppointmentQueue
  journey?: VisitJourney
  appointment?: VisitAppointment
  followUpTasks: VisitFollowUpTask[]
  followUpPlans: VisitFollowUpPlan[]
  record?: VisitOutpatientRecord
}

export function beijingDate(ms = Date.now()) {
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export function beijingDateTime(ms?: number | null) {
  if (ms == null || !Number.isFinite(ms)) return ''
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ')
}

export function queuePriority(nextQueue?: AppointmentQueue) {
  switch (nextQueue?.queue_status) {
    case 'CALLED': return 0
    case 'WAITING': return 1
    case 'SKIPPED': return 2
    case 'IN_PROGRESS': return 3
    default: return 20
  }
}

export function appointmentPriority(item: VisitAppointment, nextQueue: AppointmentQueue | undefined, date: string) {
  const queueRank = queuePriority(nextQueue)
  if (queueRank < 20) return queueRank
  if (item.status === 'IN_PROGRESS') return 4
  if (item.date === date && item.status === 'BOOKED' && item.checked_in_at_ms != null) return 5
  if (item.date === date && item.status === 'BOOKED') return 6
  if (item.date === date && item.status === 'COMPLETED') return 7
  if (item.date > date && item.status === 'BOOKED') return 8
  if (item.status === 'COMPLETED') return 9
  return 10
}

export function chooseVisit(items: VisitAppointment[], queues: Map<string, AppointmentQueue>, date: string) {
  return [...items]
    .filter(item => item.status !== 'CANCELLED'
      && (item.date >= date || item.status === 'IN_PROGRESS'))
    .sort((left, right) => {
      const priority = appointmentPriority(left, queues.get(left.appointment_id), date)
        - appointmentPriority(right, queues.get(right.appointment_id), date)
      if (priority) return priority
      const day = right.date.localeCompare(left.date)
      if (day) return day
      return Number(right.time_slot === 'PM') - Number(left.time_slot === 'PM')
    })[0]
}

export function examRoom(examId: string, journey?: VisitJourney) {
  const currentJourney = journey
  const plannedTask = currentJourney?.plan?.exam_sequence.find(task => task.task_id === examId)
  const currentTask = currentJourney?.current_task?.task_id === examId ? currentJourney.current_task : undefined
  const roomId = plannedTask?.room_id || currentTask?.room_id
    || (currentTask ? currentJourney?.queue?.location_id : undefined)
  const roomName = plannedTask?.room_name || currentTask?.room_name
    || currentJourney?.locations?.find(location => location.id === roomId)?.name
    || (roomId && currentTask && currentJourney?.queue?.location_id === roomId
      ? currentJourney.queue.location_name : undefined)
  return { id: roomId, name: roomName }
}

export function money(cents: number) {
  return '¥' + (Math.max(0, cents) / 100).toFixed(2)
}

function examBillingAction(status: string, orderNo: string, amountCents: number, name: string): GuidanceAction | undefined {
  const url = billingOrderUrl(orderNo)
  switch (status) {
    case 'UNPAID':
    case 'FAILED':
      return { key: `billing-${orderNo}`, title: `${name}待缴费`, detail: `检查费用 ${money(amountCents)}`, url, linkLabel: '去缴费', tone: 'primary', priority: 10 }
    case 'PAYING':
      return { key: `billing-${orderNo}`, title: `${name}检查费支付处理中`, detail: '请查看支付结果', url, linkLabel: '查看进度', tone: 'billing', priority: 45 }
    case 'REFUNDING':
      return { key: `billing-${orderNo}`, title: `${name}检查费退款处理中`, detail: '退款完成后检查申请将撤销', url, linkLabel: '查看进度', tone: 'billing', priority: 45 }
    case 'PAID':
    case 'DISPENSE_PENDING':
    case 'PICKED_UP':
      return { key: `billing-${orderNo}`, title: `${name}检查费已支付`, detail: '检查费账单可在统一账单查看', url, linkLabel: '查看账单', tone: 'exam', priority: 55 }
    default:
      return undefined
  }
}

function examAction(exam: VisitExam, billingOrder: VisitBillingOrder | undefined, journey: VisitJourney | undefined): GuidanceAction | undefined {
  const current = exam
  const name = current.name || billingOrder?.exam_name || '检查项目'
  if (billingOrder && current.status === 'UNPAID') {
    const action = examBillingAction(billingOrder.status, billingOrder.order_no, billingOrder.total_amount_cents, name)
    if (action || ['CANCELLED', 'REFUNDED'].includes(billingOrder.status)) return action
  }
  if (billingOrder?.status === 'REFUNDING' && current.status === 'PAID') {
    return examBillingAction(billingOrder.status, billingOrder.order_no, billingOrder.total_amount_cents, name)
  }
  if (current.journey_status === 'COMPLETED' && !['PUBLISHED', 'REVIEWED'].includes(current.status)) {
    return undefined
  }
  const room = examRoom(current.exam_id, journey)
  const journeyUrl = examJourneyUrl(null, current.appointment_id)
  if (isExamOrderCalled(current)) {
    const destination = room.id ? `请前往${room.name || '检查室'}` : '请核对检查地点'
    return { key: `exam-${current.exam_id}`, title: `${name}已叫号`, detail: `${destination}，叫号时间 ${beijingDateTime(current.called_at_ms)}`, url: journeyUrl, linkLabel: '查看检查安排', tone: 'called', priority: 0 }
  }
  switch (current.status) {
    case 'UNPAID': {
      if (current.order_no) {
        return examBillingAction(current.billing_status || 'UNPAID', current.order_no, current.price_cents, name)
      }
      return { key: `exam-${current.exam_id}`, title: `${name}待缴费`, detail: `检查费用 ${money(current.price_cents)}，缴费订单正在生成`, url: examReportUrl(current.exam_id), linkLabel: '查看订单', tone: 'primary', priority: 10 }
    }
    case 'PAID': {
      const destination = room.id ? `请前往${room.name || '检查室'}候检` : '请查看检查安排'
      return { key: `exam-${current.exam_id}`, title: `${name}已缴费，查看检查安排`, detail: `${destination}；按当前检查顺序扫码报到后候检`, url: journeyUrl, linkLabel: room.id ? '检查导航' : '查看检查安排', tone: 'exam', priority: 20 }
    }
    case 'ACCEPTED':
      return { key: `exam-${current.exam_id}`, title: `${name}已受理`, detail: '检验科正在安排采样或检查，请留意现场叫号', url: journeyUrl, linkLabel: room.id ? '检查导航' : '查看检查安排', tone: 'exam', priority: 25 }
    case 'PERFORMED':
      return { key: `exam-${current.exam_id}`, title: `${name}采样已完成`, detail: '正式报告正在生成，可查看报告进度', url: examReportUrl(current.exam_id), linkLabel: '报告进度', tone: 'exam', priority: 30 }
    case 'PUBLISHED':
      return { key: `exam-${current.exam_id}`, title: `${name}报告已发布`, detail: '可查看本次检查结果', url: examReportUrl(current.exam_id), linkLabel: '查看报告', tone: 'exam', priority: 35 }
    default:
      return undefined
  }
}

function billingAction(order: VisitBillingOrder): GuidanceAction | undefined {
  if (order.order_type === 'EXAMINATION') {
    return examBillingAction(order.status, order.order_no, order.total_amount_cents, order.exam_name || '检查项目')
  }
  switch (order.status) {
    case 'UNPAID':
    case 'FAILED':
      return { key: `billing-${order.order_no}`, title: '药费待支付', detail: `本次药费 ${money(order.total_amount_cents)}`, url: billingOrderUrl(order.order_no), linkLabel: '去缴费', tone: 'billing', priority: 15 }
    case 'PAYING':
      return { key: `billing-${order.order_no}`, title: '药费支付处理中', detail: '请查看支付结果', url: billingOrderUrl(order.order_no), linkLabel: '查看进度', tone: 'billing', priority: 45 }
    case 'DISPENSE_PENDING':
      return { key: `billing-${order.order_no}`, title: '药费已支付，正在配药', detail: '配药完成后可凭取药码取药', url: billingOrderUrl(order.order_no), linkLabel: '查看进度', tone: 'billing', priority: 50 }
    case 'PAID':
      return { key: `billing-${order.order_no}`, title: '药费已支付，可以取药', detail: '请到药房出示取药码', url: billingOrderUrl(order.order_no), linkLabel: '查看取药码', tone: 'billing', priority: 55 }
    default:
      return undefined
  }
}

export function buildGuidanceActions(input: GuidanceActionsInput): GuidanceAction[] {
  const { journey, appointment, followUpTasks, followUpPlans } = input
  const encounterId = appointment?.encounter_id
  if (!appointment || !encounterId) return []
  const exams = input.exams.filter(exam => exam.encounter_id === encounterId
    && exam.appointment_id === appointment.appointment_id)
  const orders = input.orders.filter(order => order.session_id === encounterId)
  const queue = input.queue?.appointment_id === appointment.appointment_id ? input.queue : undefined
  const record = input.record?.id === encounterId
    && (!input.record.appointment_id || input.record.appointment_id === appointment.appointment_id) ? input.record : undefined
  const items: GuidanceAction[] = []
  const examIds = new Set(exams.map(exam => exam.exam_id))
  const returnQueue = queue
  if (appointment.status === 'IN_PROGRESS' && journey?.status === 'COMPLETED' && returnQueue?.location_id
    && journey.tasks?.some(task => isFormalTask(task) && examIds.has(task.task_id))) {
    items.push({
      key: 'return-clinic',
      title: '返回原诊室复诊',
      detail: `请返回${returnQueue.location_name || '原诊室'}，按医嘱继续本次就诊`,
      url: examJourneyUrl(returnQueue.location_id, appointment.appointment_id),
      linkLabel: '回诊导航',
      tone: 'primary',
      priority: 1,
    })
  }
  const examOrderByExamId = new Map<string, VisitBillingOrder>()
  const examOrderByOrderNo = new Map<string, VisitBillingOrder>()
  for (const order of orders) {
    if (order.order_type !== 'EXAMINATION') continue
    if (order.exam_id) examOrderByExamId.set(order.exam_id, order)
    examOrderByOrderNo.set(order.order_no, order)
  }
  const examOrderNos = new Set(exams
    .map(exam => exam.order_no)
    .filter((orderNo): orderNo is string => Boolean(orderNo)))
  const plannedExamIds = new Set(journey?.plan?.exam_sequence.map(task => task.task_id) || [])
  const plannedPaidExams = exams.filter(exam =>
    plannedExamIds.has(exam.exam_id) && ['PAID', 'ACCEPTED'].includes(exam.status),
  )
  const hasOptimizedRoute = journey?.status === 'ACTIVE' && plannedPaidExams.length > 0
    && Boolean(journey.plan?.exam_sequence.length)
  if (hasOptimizedRoute) {
    items.push({
      key: 'exam-optimized-route',
      title: `${plannedPaidExams.length} 项检查已生成最优路线`,
      detail: '检查调度已综合检查室位置和候检情况规划路线，可从一个导航入口开始。',
      url: examJourneyUrl(null, appointment.appointment_id),
      linkLabel: '开始导航',
      tone: 'exam',
      priority: 18,
    })
  }
  for (const exam of exams) {
    if (hasOptimizedRoute && plannedPaidExams.some(item => item.exam_id === exam.exam_id)
      && ['PAID', 'ACCEPTED'].includes(exam.status) && !isExamOrderCalled(exam)) continue
    const matchedOrder = examOrderByExamId.get(exam.exam_id)
      || (exam.order_no ? examOrderByOrderNo.get(exam.order_no) : undefined)
    const action = examAction(exam, matchedOrder, journey)
    if (action) items.push(action)
  }
  for (const order of orders) {
    if (order.order_type === 'EXAMINATION'
      && ((order.exam_id && examIds.has(order.exam_id)) || examOrderNos.has(order.order_no))) continue
    const action = billingAction(order)
    if (action) items.push(action)
  }
  const pendingFollowUp = followUpTasks.find(task => task.encounter_id === encounterId)
  if (pendingFollowUp) {
    items.push({ key: `followup-${pendingFollowUp.id}`, title: '有待填写的随访', detail: `请于 ${beijingDate(pendingFollowUp.due_at_ms)} 前完成随访`, url: followUpUrl, linkLabel: '填写随访', tone: 'followup', priority: 60 })
  } else {
    const plan = followUpPlans.find(item => item.encounter_id === encounterId && item.completed_times < item.total_times)
    if (plan) {
      items.push({ key: `followup-plan-${plan.id}`, title: '随访计划进行中', detail: `已完成 ${plan.completed_times}/${plan.total_times} 次`, url: followUpUrl, linkLabel: '查看计划', tone: 'followup', priority: 62 })
    }
  }
  if (record?.follow_up_due_at_ms != null) {
    items.push({ key: 'revisit', title: '按医嘱复诊', detail: `建议于 ${beijingDate(record.follow_up_due_at_ms)} 复诊，请提前安排`, url: visitRecordUrl(record.id), linkLabel: '查看医嘱', tone: 'followup', priority: 65 })
  }
  if (record) {
    items.push({ key: `record-${record.id}`, title: '本次门诊病历已生成', detail: record.diagnosis ? `诊断：${record.diagnosis}` : '查看医生签署的本次门诊病历', url: visitRecordUrl(record.id), linkLabel: '查看病历', tone: 'record', priority: 70 })
  }
  return items.sort((left, right) => left.priority - right.priority)
}
