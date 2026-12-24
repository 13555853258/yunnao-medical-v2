<template>
  <view v-if="appointment" class="visit-guide">
    <view class="guide-header">
      <view>
        <text class="guide-kicker">本次就诊</text>
        <text class="guide-title">{{ visitTitle }}</text>
      </view>
      <text class="guide-status" :class="{ called: queue?.queue_status === 'CALLED' }">{{ statusLabel }}</text>
    </view>
    <view class="guide-meta"><text>{{ appointment.department }}</text><text>{{ appointment.doctor_name }}</text><text>{{ appointment.date }} {{ periodLabel }}</text></view>

    <AppointmentQueueCard
      v-if="queue || (appointment.checked_in_at_ms != null && appointment.status === 'BOOKED')"
      :queue="queue"
      :loading="queueLoading"
      :error="queueError"
    />

    <view v-if="primaryTip" class="guide-next" :class="{ urgent: primaryUrgent }">
      <text>{{ primaryTip }}</text>
    </view>

    <view v-if="visibleActions.length" class="guide-actions">
      <navigator
        v-for="action in visibleActions"
        :key="action.key"
        class="guide-action"
        :class="action.tone"
        :url="action.url"
        hover-class="guide-action-hover"
      >
        <view class="guide-action-inner">
          <view class="guide-action-copy">
            <text class="guide-action-title">{{ action.title }}</text>
            <text class="guide-action-detail">{{ action.detail }}</text>
          </view>
        <view class="guide-action-link"><text>{{ action.linkLabel }}</text><image class="care-chevron" :src="action.tone === 'called' ? '/static/icons/care/chevron-right-warning.svg' : '/static/icons/care/chevron-right.svg'" mode="aspectFit" aria-hidden="true" /></view>
        </view>
      </navigator>
      <text v-if="actions.length > visibleActions.length" class="guide-more">
        另有 {{ actions.length - visibleActions.length }} 项本次就诊事项，可在下方原挂号中查看。
      </text>
    </view>

    <navigator class="guide-detail-link" :url="appointmentDetailUrl(appointment.appointment_id)">
      <view class="guide-detail-inner">
        <text>进入原挂号</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
      </view>
    </navigator>
  </view>
  <view v-else-if="error" class="visit-guide guide-error">
    <text>{{ error }}</text>
    <button size="mini" @tap="refreshAll">重试</button>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import AppointmentQueueCard from '@/components/AppointmentQueueCard.vue'
import {
  appointmentDetailUrl,
  billingOrderUrl,
  examJourneyUrl,
  examReportUrl,
  followUpUrl,
  getAppointmentQueue,
  getVisitJourney,
  getVisitOutpatientRecord,
  isExamOrderCalled,
  listEncounterExams,
  listOwnAppointments,
  listPendingVisitFollowUps,
  listSessionBillingOrders,
  listVisitFollowUpPlans,
  shouldNotifyExamOrderCall,
  shouldNotifyQueueCall,
  visitRecordUrl,
} from '@/api/patient-visit-guidance'
import type {
  AppointmentQueue,
  ExamStatus,
  VisitAppointment,
  VisitBillingOrder,
  VisitExam,
  VisitFollowUpPlan,
  VisitFollowUpTask,
  VisitJourney,
  VisitOutpatientRecord,
} from '@/api/patient-visit-guidance'
import { isFormalTask } from '@/features/exam-journey/api'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

type ActionTone = 'called' | 'exam' | 'billing' | 'followup' | 'record' | 'primary'

interface GuidanceAction {
  key: string
  title: string
  detail: string
  url: string
  linkLabel: string
  tone: ActionTone
  priority: number
}

const appointment = ref<VisitAppointment>()
const queue = ref<AppointmentQueue>()
const exams = ref<VisitExam[]>([])
const ownAppointments = ref<VisitAppointment[]>([])
const checkedInAppointments = ref<VisitAppointment[]>([])
const orders = ref<VisitBillingOrder[]>([])
const record = ref<VisitOutpatientRecord>()
const followUpTasks = ref<VisitFollowUpTask[]>([])
const followUpPlans = ref<VisitFollowUpPlan[]>([])
const journey = ref<VisitJourney>()
const loading = ref(false)
const queueLoading = ref(false)
const error = ref('')
const queueError = ref('')
const today = ref(beijingDate())

let revision = 0
let token = ''
let fullLoading = false
let queueRequest = false
let fullTimer: ReturnType<typeof setTimeout> | undefined
let queueTimer: ReturnType<typeof setTimeout> | undefined
let followUpTimer: ReturnType<typeof setTimeout> | undefined

const QUEUE_POLL_MS = 10000
const FULL_REFRESH_MS = 60000
const COMPLETED_FOLLOW_UP_DELAY_MS = 1000

function beijingDate(ms = Date.now()) {
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function beijingDateTime(ms?: number | null) {
  if (ms == null || !Number.isFinite(ms)) return ''
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ')
}

function currentToken() {
  return String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
}

function isCurrent(requestToken: string, requestRevision: number) {
  return requestRevision === revision && requestToken === currentToken()
}

function clearTimers() {
  clearTimeout(fullTimer)
  clearTimeout(queueTimer)
  clearTimeout(followUpTimer)
  fullTimer = undefined
  queueTimer = undefined
  followUpTimer = undefined
}

function clearRelated() {
  exams.value = []
  orders.value = []
  record.value = undefined
  followUpTasks.value = []
  followUpPlans.value = []
  journey.value = undefined
}

function clearVisit() {
  appointment.value = undefined
  queue.value = undefined
  queueError.value = ''
  error.value = ''
  ownAppointments.value = []
  checkedInAppointments.value = []
  clearRelated()
}

function stop() {
  clearTimers()
  revision++
  fullLoading = false
  queueRequest = false
  queueLoading.value = false
  loading.value = false
  clearVisit()
}

function restartForCurrentAccount() {
  clearTimers()
  revision++
  fullLoading = false
  queueRequest = false
  queueLoading.value = false
  loading.value = false
  clearVisit()
  token = currentToken()
  if (USE_UNIFIED_GATEWAY && token) void refreshAll()
}

function ensureCurrentAccount() {
  if (currentToken() === token) return true
  restartForCurrentAccount()
  return false
}

function notifyCalled(nextQueue?: AppointmentQueue) {
  if (!nextQueue || !shouldNotifyQueueCall(nextQueue)) return
  uni.showToast({ title: '医生正在叫号，请前往诊室', icon: 'none', duration: 5000 })
}

function queuePriority(nextQueue?: AppointmentQueue) {
  switch (nextQueue?.queue_status) {
    case 'CALLED': return 0
    case 'WAITING': return 1
    case 'SKIPPED': return 2
    case 'IN_PROGRESS': return 3
    default: return 20
  }
}

function appointmentPriority(item: VisitAppointment, nextQueue: AppointmentQueue | undefined, date: string) {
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

function chooseVisit(items: VisitAppointment[], queues: Map<string, AppointmentQueue>, date: string) {
  return [...items]
    .filter(item => item.status !== 'CANCELLED')
    .sort((left, right) => {
      const priority = appointmentPriority(left, queues.get(left.appointment_id), date)
        - appointmentPriority(right, queues.get(right.appointment_id), date)
      if (priority) return priority
      const day = right.date.localeCompare(left.date)
      if (day) return day
      return Number(right.time_slot === 'PM') - Number(left.time_slot === 'PM')
    })[0]
}

function examRoom(examId: string) {
  const currentJourney = journey.value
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

function money(cents: number) {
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

function examAction(exam: VisitExam, billingOrder?: VisitBillingOrder): GuidanceAction | undefined {
  const current = exam
  const name = current.name || billingOrder?.exam_name || '检查项目'
  if (billingOrder && current.status === 'UNPAID') {
    const action = examBillingAction(billingOrder.status, billingOrder.order_no, billingOrder.total_amount_cents, name)
    if (action || ['CANCELLED', 'REFUNDED'].includes(billingOrder.status)) return action
  }
  if (billingOrder?.status === 'REFUNDING' && current.status === 'PAID') {
    return examBillingAction(billingOrder.status, billingOrder.order_no, billingOrder.total_amount_cents, name)
  }
  const room = examRoom(current.exam_id)
  const journeyUrl = examJourneyUrl(room.id)
  if (isExamOrderCalled(current)) {
    const destination = room.id ? `请前往${room.name || '检查室'}` : '请核对检查地点'
    return { key: `exam-${current.exam_id}`, title: `${name}已叫号`, detail: `${destination}，叫号时间 ${beijingDateTime(current.called_at_ms)}`, url: journeyUrl, linkLabel: room.id ? '前往检查室' : '查看检查安排', tone: 'called', priority: 0 }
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
      return { key: `exam-${current.exam_id}`, title: `${name}已缴费，等待叫号`, detail: `${destination}，叫号后将在此提醒`, url: journeyUrl, linkLabel: room.id ? '检查导航' : '查看检查安排', tone: 'exam', priority: 20 }
    }
    case 'ACCEPTED':
      return { key: `exam-${current.exam_id}`, title: `${name}已受理`, detail: '检验科正在安排采样或检查，请留意现场叫号', url: journeyUrl, linkLabel: room.id ? '检查导航' : '查看检查安排', tone: 'exam', priority: 25 }
    case 'PERFORMED':
      return { key: `exam-${current.exam_id}`, title: `${name}采样已完成`, detail: '正式报告正在生成，可查看报告进度', url: examReportUrl(current.exam_id), linkLabel: '报告进度', tone: 'exam', priority: 30 }
    case 'PUBLISHED':
      return { key: `exam-${current.exam_id}`, title: `${name}报告已发布`, detail: '可查看本次检查结果', url: examReportUrl(current.exam_id), linkLabel: '查看报告', tone: 'exam', priority: 35 }
    case 'REVIEWED':
      return { key: `exam-${current.exam_id}`, title: `${name}报告已阅`, detail: '医生已查看本次检查结果', url: examReportUrl(current.exam_id), linkLabel: '查看报告', tone: 'exam', priority: 40 }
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

const actions = computed<GuidanceAction[]>(() => {
  const items: GuidanceAction[] = []
  const examIds = new Set(exams.value.map(exam => exam.exam_id))
  const returnQueue = queue.value
  if (journey.value?.status === 'COMPLETED' && returnQueue?.location_id
    && journey.value.tasks?.some(task => isFormalTask(task) && examIds.has(task.task_id))) {
    items.push({
      key: 'return-clinic',
      title: '返回原诊室复诊',
      detail: `请返回${returnQueue.location_name || '原诊室'}，按医嘱继续本次就诊`,
      url: examJourneyUrl(returnQueue.location_id),
      linkLabel: '回诊导航',
      tone: 'primary',
      priority: 1,
    })
  }
  const examOrderByExamId = new Map<string, VisitBillingOrder>()
  const examOrderByOrderNo = new Map<string, VisitBillingOrder>()
  for (const order of orders.value) {
    if (order.order_type !== 'EXAMINATION') continue
    if (order.exam_id) examOrderByExamId.set(order.exam_id, order)
    examOrderByOrderNo.set(order.order_no, order)
  }
  const examOrderNos = new Set(exams.value
    .map(exam => exam.order_no)
    .filter((orderNo): orderNo is string => Boolean(orderNo)))
  for (const exam of exams.value) {
    const matchedOrder = examOrderByExamId.get(exam.exam_id)
      || (exam.order_no ? examOrderByOrderNo.get(exam.order_no) : undefined)
    const action = examAction(exam, matchedOrder)
    if (action) items.push(action)
  }
  for (const order of orders.value) {
    if (order.order_type === 'EXAMINATION'
      && ((order.exam_id && examIds.has(order.exam_id)) || examOrderNos.has(order.order_no))) continue
    const action = billingAction(order)
    if (action) items.push(action)
  }
  const encounterId = appointment.value?.encounter_id
  const pendingFollowUp = followUpTasks.value.find(task => !encounterId || task.encounter_id === encounterId)
  if (pendingFollowUp) {
    items.push({ key: `followup-${pendingFollowUp.id}`, title: '有待填写的随访', detail: `请于 ${beijingDate(pendingFollowUp.due_at_ms)} 前完成随访`, url: followUpUrl, linkLabel: '填写随访', tone: 'followup', priority: 60 })
  } else {
    const plan = followUpPlans.value.find(item => (!encounterId || item.encounter_id === encounterId) && item.completed_times < item.total_times)
    if (plan) {
      items.push({ key: `followup-plan-${plan.id}`, title: '随访计划进行中', detail: `已完成 ${plan.completed_times}/${plan.total_times} 次`, url: followUpUrl, linkLabel: '查看计划', tone: 'followup', priority: 62 })
    }
  }
  if (record.value?.follow_up_due_at_ms != null) {
    items.push({ key: 'revisit', title: '按医嘱复诊', detail: `建议于 ${beijingDate(record.value.follow_up_due_at_ms)} 复诊，请提前安排`, url: visitRecordUrl(record.value.id), linkLabel: '查看医嘱', tone: 'followup', priority: 65 })
  }
  if (record.value) {
    items.push({ key: `record-${record.value.id}`, title: '本次门诊病历已生成', detail: record.value.diagnosis ? `诊断：${record.value.diagnosis}` : '查看医生签署的本次门诊病历', url: visitRecordUrl(record.value.id), linkLabel: '查看病历', tone: 'record', priority: 70 })
  }
  return items.sort((left, right) => left.priority - right.priority)
})

const visibleActions = computed(() => actions.value.slice(0, 5))

const periodLabel = computed(() => appointment.value?.time_slot === 'PM' ? '下午' : '上午')

const visitTitle = computed(() => {
  if (!appointment.value) return ''
  if (queue.value?.queue_status === 'CALLED') return '请立即前往诊室'
  if (appointment.value.status === 'IN_PROGRESS') return '医生正在接诊'
  if (appointment.value.status === 'COMPLETED') return '本次就诊后续'
  if (appointment.value.date === today.value && appointment.value.checked_in_at_ms == null) return '今日就诊待报到'
  if (appointment.value.date > today.value) return '下次就诊安排'
  return '今日就诊'
})

const statusLabel = computed(() => {
  switch (queue.value?.queue_status) {
    case 'CALLED': return '已叫号'
    case 'WAITING': return '候诊中'
    case 'SKIPPED': return '已过号'
    case 'IN_PROGRESS': return '接诊中'
    case 'COMPLETED': return '已完成'
    default: break
  }
  if (appointment.value?.status === 'IN_PROGRESS') return '就诊中'
  if (appointment.value?.status === 'COMPLETED') return '已完成'
  if (appointment.value?.checked_in_at_ms != null) return '已报到'
  if (appointment.value?.date === today.value) return '待报到'
  return '已预约'
})

const primaryTip = computed(() => {
  const item = appointment.value
  if (!item || queue.value) return ''
  if (item.status === 'BOOKED' && item.checked_in_at_ms == null && item.date === today.value) return '已到就诊日，请先完成报到，报到后可查看实时叫号。'
  if (item.status === 'BOOKED' && item.date > today.value) return '请按预约时间提前到院报到。'
  if (item.status === 'IN_PROGRESS') return '请按医生安排完成本次接诊。'
  if (item.status === 'COMPLETED' && !actions.value.length) return '本次就诊已完成，暂无需处理事项。'
  return ''
})

const primaryUrgent = computed(() => appointment.value?.status === 'BOOKED'
  && appointment.value.checked_in_at_ms == null
  && appointment.value.date === today.value)

function scheduleFullRefresh(delay = FULL_REFRESH_MS) {
  clearTimeout(fullTimer)
  fullTimer = setTimeout(() => {
    if (!ensureCurrentAccount()) return
    void refreshAll()
  }, delay)
}

function scheduleQueuePoll() {
  clearTimeout(queueTimer)
  queueTimer = undefined
  if (!activeCheckedInAppointments().length && !hasPollableExam()) return
  queueTimer = setTimeout(() => {
    if (!ensureCurrentAccount()) return
    void refreshQueueOnly()
  }, QUEUE_POLL_MS)
}

const POLLABLE_EXAM_STATUSES: ExamStatus[] = ['PAID', 'ACCEPTED', 'PERFORMED']

function hasActiveJourneyExam() {
  return exams.value.some(exam => POLLABLE_EXAM_STATUSES.includes(exam.status))
}

function hasUnboundUnpaidExam() {
  return exams.value.some(exam => exam.status === 'UNPAID'
    && !exam.order_no
    && !['CANCELLED', 'REFUNDED'].includes(exam.billing_status || ''))
}

function hasPollableExam() {
  return hasActiveJourneyExam() || hasUnboundUnpaidExam()
}

function activeCheckedInAppointments() {
  return checkedInAppointments.value.filter(needsQueuePoll)
}

function needsQueuePoll(item: VisitAppointment) {
  return item.date === today.value
    && item.checked_in_at_ms != null
    && (item.status === 'BOOKED' || item.status === 'IN_PROGRESS')
}

async function refreshQueueOnly() {
  const candidates = activeCheckedInAppointments()
  if (queueRequest || (!candidates.length && !hasPollableExam())) return
  if (fullLoading) {
    scheduleQueuePoll()
    return
  }
  if (!ensureCurrentAccount()) return
  const requestToken = token
  const requestRevision = revision
  queueRequest = true
  queueLoading.value = true
  let visitCompleted = false
  try {
    if (!candidates.length) {
      const advanced = await refreshExamList(requestToken, requestRevision)
      if (advanced && isCurrent(requestToken, requestRevision)) {
        await refreshJourney(requestToken, requestRevision)
      }
      return
    }
    const queueResults = await Promise.allSettled(
      candidates.map(item => getAppointmentQueue(item.appointment_id)),
    )
    if (!isCurrent(requestToken, requestRevision)) return
    const queues = new Map<string, AppointmentQueue>()
    candidates.forEach((item, index) => {
      const result = queueResults[index]
      if (result?.status === 'fulfilled') queues.set(item.appointment_id, result.value)
    })
    const chosen = chooseVisit(ownAppointments.value, queues, today.value)
    if (!chosen) return

    const changed = appointment.value?.appointment_id !== chosen.appointment_id
    const previousQueueStatus = queue.value?.queue_status
    if (changed) clearRelated()
    appointment.value = chosen
    if (changed || queues.has(chosen.appointment_id)) queue.value = queues.get(chosen.appointment_id)
    const chosenIndex = candidates.findIndex(item => item.appointment_id === chosen.appointment_id)
    const chosenQueueResult = chosenIndex >= 0 ? queueResults[chosenIndex] : undefined
    queueError.value = chosenQueueResult?.status === 'rejected'
      ? '叫号信息暂时无法更新，请稍后重试。'
      : ''
    notifyCalled(queue.value)
    visitCompleted = previousQueueStatus !== 'COMPLETED'
      && queue.value?.queue_status === 'COMPLETED'
      && chosen.status !== 'COMPLETED'

    if (changed) {
      await loadRelated(chosen, requestToken, requestRevision)
    } else if (!visitCompleted) {
      const advanced = await refreshExamList(requestToken, requestRevision)
      if (advanced && isCurrent(requestToken, requestRevision)) {
        await refreshJourney(requestToken, requestRevision)
      }
    }
  } catch (reason) {
    if (!isCurrent(requestToken, requestRevision)) return
    if (!queue.value) queueError.value = reason instanceof Error ? reason.message : '叫号信息暂时无法更新，请稍后重试。'
  } finally {
    if (requestRevision === revision) {
      queueRequest = false
      queueLoading.value = false
      if (visitCompleted) void refreshAll()
      else scheduleQueuePoll()
    }
  }
}

function examOrderPerformed(detail?: { status: ExamStatus; performed_at_ms?: number | null } | null) {
  return Boolean(detail?.performed_at_ms != null || ['PERFORMED', 'PUBLISHED', 'REVIEWED'].includes(detail?.status || ''))
}

function notifyExamCalls(items: VisitExam[]) {
  for (const exam of items) {
    if (!shouldNotifyExamOrderCall(exam.exam_id, exam)) continue
    uni.showToast?.({ title: '检验科已叫号，请前往检查室', icon: 'none', duration: 5000 })
  }
}

async function refreshJourney(requestToken: string, requestRevision: number) {
  try {
    const nextJourney = await getVisitJourney()
    if (isCurrent(requestToken, requestRevision)) journey.value = nextJourney
  } catch {
    // Keep the last known journey when the refresh is transient.
  }
}

// One list read per poll replaces the per-exam detail fan-out and reuses the
// called_at_ms already returned by the exam list.
async function refreshExamList(requestToken: string, requestRevision: number) {
  const encounterId = appointment.value?.encounter_id || ''
  if (!encounterId || !hasPollableExam()) return false
  let items: VisitExam[]
  try {
    items = await listEncounterExams(encounterId)
  } catch {
    return false
  }
  if (!isCurrent(requestToken, requestRevision)) return false
  const previous = new Map(exams.value.map(exam => [exam.exam_id, exam]))
  const advanced = items.some(exam => !examOrderPerformed(previous.get(exam.exam_id)) && examOrderPerformed(exam))
  exams.value = items
  notifyExamCalls(items)
  return advanced
}

function canLoadCompletedFollowUps(item: VisitAppointment, requestToken: string, requestRevision: number) {
  return isCurrent(requestToken, requestRevision)
    && appointment.value?.appointment_id === item.appointment_id
    && appointment.value?.status === 'COMPLETED'
}

async function loadCompletedFollowUps(item: VisitAppointment, requestToken: string, requestRevision: number) {
  if (!canLoadCompletedFollowUps(item, requestToken, requestRevision)) return
  let pendingTasks: VisitFollowUpTask[] = []
  try {
    pendingTasks = await listPendingVisitFollowUps()
  } catch {
    pendingTasks = []
  }
  if (!canLoadCompletedFollowUps(item, requestToken, requestRevision)) return
  followUpTasks.value = pendingTasks

  let plans: VisitFollowUpPlan[] = []
  try {
    plans = await listVisitFollowUpPlans()
  } catch {
    plans = []
  }
  if (!canLoadCompletedFollowUps(item, requestToken, requestRevision)) return
  followUpPlans.value = plans
}

function scheduleCompletedFollowUps(item: VisitAppointment, requestToken: string, requestRevision: number) {
  clearTimeout(followUpTimer)
  followUpTimer = setTimeout(() => {
    followUpTimer = undefined
    if (!ensureCurrentAccount() || !canLoadCompletedFollowUps(item, requestToken, requestRevision)) return
    void loadCompletedFollowUps(item, requestToken, requestRevision)
  }, COMPLETED_FOLLOW_UP_DELAY_MS)
}

async function loadRelated(item: VisitAppointment, requestToken: string, requestRevision: number) {
  const encounterId = item.encounter_id || ''
  if (!encounterId) {
    if (isCurrent(requestToken, requestRevision)) {
      exams.value = []
      orders.value = []
      record.value = undefined
      followUpTasks.value = []
      followUpPlans.value = []
      journey.value = undefined
    }
    return
  }

  // The home page also mounts ConsultInbox and TimelineNotices, so related reads
  // run one at a time instead of adding another parallel burst to the gateway.
  let nextExams: VisitExam[] = []
  try {
    nextExams = await listEncounterExams(encounterId)
  } catch {
    nextExams = []
  }
  if (!isCurrent(requestToken, requestRevision)) return
  exams.value = nextExams
  notifyExamCalls(nextExams)

  let nextOrders: VisitBillingOrder[] = []
  try {
    nextOrders = await listSessionBillingOrders(encounterId)
  } catch {
    nextOrders = []
  }
  if (!isCurrent(requestToken, requestRevision)) return
  orders.value = nextOrders

  if (item.status === 'COMPLETED') {
    // An encounter still being treated has no signed outpatient record yet, so
    // reading it would only produce a 404. Read it after the doctor signs.
    const nextRecord = await getVisitOutpatientRecord(encounterId).catch(() => undefined)
    if (!isCurrent(requestToken, requestRevision)) return
    if (nextRecord) record.value = nextRecord
    scheduleCompletedFollowUps(item, requestToken, requestRevision)
  } else {
    record.value = undefined
    followUpTasks.value = []
    followUpPlans.value = []
  }

  const canReturnToClinic = item.status === 'IN_PROGRESS'
    && nextExams.some(exam => exam.status === 'PUBLISHED' || exam.status === 'REVIEWED')
  if (hasActiveJourneyExam() || canReturnToClinic) {
    await refreshJourney(requestToken, requestRevision)
  } else {
    journey.value = undefined
  }
}

async function refreshAll() {
  if (!USE_UNIFIED_GATEWAY || fullLoading) return
  if (queueRequest) {
    scheduleFullRefresh(2000)
    return
  }
  if (!ensureCurrentAccount()) return
  const requestToken = token
  const requestRevision = revision
  fullLoading = true
  loading.value = true
  error.value = ''
  today.value = beijingDate()
  try {
    const appointments = await listOwnAppointments()
    if (!isCurrent(requestToken, requestRevision)) return

    ownAppointments.value = appointments
    const checkedIn = appointments.filter(needsQueuePoll)
    checkedInAppointments.value = checkedIn
    const queueResults = await Promise.allSettled(
      checkedIn.map(item => getAppointmentQueue(item.appointment_id)),
    )
    if (!isCurrent(requestToken, requestRevision)) return

    const queues = new Map<string, AppointmentQueue>()
    checkedIn.forEach((item, index) => {
      const result = queueResults[index]
      if (result?.status === 'fulfilled') queues.set(item.appointment_id, result.value)
    })
    const chosen = chooseVisit(appointments, queues, today.value)
    if (!chosen) {
      clearVisit()
      loading.value = false
      scheduleFullRefresh()
      return
    }

    const changed = appointment.value?.appointment_id !== chosen.appointment_id
    if (changed) clearRelated()
    appointment.value = chosen
    queue.value = queues.get(chosen.appointment_id)
    const chosenIndex = checkedIn.findIndex(item => item.appointment_id === chosen.appointment_id)
    const chosenQueueResult = chosenIndex >= 0 ? queueResults[chosenIndex] : undefined
    queueError.value = chosenQueueResult?.status === 'rejected'
      ? '叫号信息暂时无法更新，请稍后刷新。'
      : ''
    notifyCalled(queue.value)
    loading.value = false

    await loadRelated(chosen, requestToken, requestRevision)
    if (!isCurrent(requestToken, requestRevision)) return
    scheduleFullRefresh()
    scheduleQueuePoll()
  } catch (reason) {
    if (!isCurrent(requestToken, requestRevision)) return
    error.value = reason instanceof Error ? reason.message : '本次就诊引导暂时无法更新，请稍后重试。'
    if (!appointment.value) {
      queue.value = undefined
      queueError.value = ''
      clearRelated()
    }
    scheduleFullRefresh()
  } finally {
    if (requestRevision === revision) {
      fullLoading = false
      loading.value = false
    }
  }
}

onMounted(() => {
  token = currentToken()
  if (!USE_UNIFIED_GATEWAY || !token) return
  void refreshAll()
})

onUnmounted(stop)
</script>

<style scoped>
.visit-guide { margin-bottom: 24rpx; padding: 24rpx; border: 1rpx solid #D5DAD6; border-radius: 8rpx; background: #fff; color: #202621; }
.guide-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 18rpx; }
.guide-kicker, .guide-title { display: block; }
.guide-kicker { margin-bottom: 5rpx; color: #4D5751; font-size: 21rpx; }
.guide-title { color: #202621; font-size: 31rpx; font-weight: 700; }
.guide-status { flex: none; padding: 8rpx 14rpx; border-radius: 999rpx; background: #E6F0EA; color: #477F6B; font-size: 22rpx; font-weight: 700; }
.guide-status.called { background: #C97924; color: #fff; }
.guide-meta { display: flex; flex-wrap: wrap; gap: 6rpx 14rpx; margin: 10rpx 0 20rpx; color: #4D5751; font-size: 23rpx; }
.guide-next { margin-bottom: 18rpx; padding: 17rpx 18rpx; border-radius: 6rpx; background: #EEF5F0; color: #365D4C; font-size: 25rpx; line-height: 1.6; }
.guide-next.urgent { background: #FFF2E6; color: #9A5512; }
.guide-actions { display: flex; flex-direction: column; gap: 12rpx; }
.guide-action { display: block; padding: 18rpx; border: 1rpx solid #D5DAD6; border-radius: 7rpx; background: #FBFCFB; color: #202621; }
.guide-action-inner { display: flex; align-items: center; justify-content: space-between; gap: 18rpx; width: 100%; }
.guide-action.called { border-color: #D9A76B; background: #FFF8EF; }
.guide-action-hover { opacity: .82; }
.guide-action-copy { flex: 1 1 auto; min-width: 0; text-align: left; }
.guide-action-title, .guide-action-detail { display: block; }
.guide-action-title { margin-bottom: 6rpx; font-size: 26rpx; font-weight: 700; }
.guide-action-detail { color: #4D5751; font-size: 22rpx; line-height: 1.5; }
.guide-action-link { display: flex; align-items: center; justify-content: center; gap: 6rpx; flex: none; white-space: nowrap; color: #477F6B; font-size: 23rpx; font-weight: 650; }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
.guide-action.called .guide-action-link { color: #A45C13; }
.guide-more { color: #4D5751; font-size: 22rpx; line-height: 1.6; }
.guide-detail-link { display: block; color: #477F6B; font-size: 24rpx; }
.guide-detail-inner { display: flex; align-items: center; justify-content: center; gap: 6rpx; width: 100%; padding-top: 20rpx; text-align: center; }
.guide-error { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; color: #4D5751; font-size: 24rpx; }
.guide-error button { flex: none; margin: 0; background: #477F6B; color: #fff; }
</style>
