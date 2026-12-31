import { computed, onMounted, onUnmounted, ref } from 'vue'
import { listExamOrders } from '@/api/gateway-exams'
import {
  getAppointmentQueue,
  getVisitJourney,
  getVisitOutpatientRecord,
  listEncounterExams,
  listOwnAppointments,
  listPendingVisitFollowUps,
  listSessionBillingOrders,
  listVisitFollowUpPlans,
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
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import {
  beijingDate,
  buildGuidanceActions,
  chooseVisit,
  examRoom,
} from '@/features/visit-guidance/visit-guidance-actions'
import {
  periodLabelOf,
  primaryTipOf,
  primaryUrgentOf,
  statusLabelOf,
  visitTitleOf,
} from '@/features/visit-guidance/visit-guidance-status'

const QUEUE_POLL_MS = 10000
const FULL_REFRESH_MS = 60000
const COMPLETED_FOLLOW_UP_DELAY_MS = 1000
const POLLABLE_EXAM_STATUSES: ExamStatus[] = ['PAID', 'ACCEPTED', 'PERFORMED']

export function useVisitGuidance() {
  const appointment = ref<VisitAppointment>()
  const queue = ref<AppointmentQueue>()
  const exams = ref<VisitExam[]>([])
  const standaloneCalledExams = ref<VisitExam[]>([])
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

  function hasActiveJourneyExam() {
    return exams.value.some(exam => POLLABLE_EXAM_STATUSES.includes(exam.status)
      && !['COMPLETED', 'CANCELLED'].includes(exam.journey_status || ''))
  }

  function hasUnboundUnpaidExam() {
    return exams.value.some(exam => exam.status === 'UNPAID'
      && !exam.order_no
      && !['CANCELLED', 'REFUNDED'].includes(exam.billing_status || ''))
  }

  function hasPollableExam() {
    const checkedInVisit = appointment.value?.checked_in_at_ms != null
      && (appointment.value.status === 'BOOKED' || appointment.value.status === 'IN_PROGRESS')
      && Boolean(appointment.value.encounter_id)
    return checkedInVisit || hasActiveJourneyExam() || hasUnboundUnpaidExam()
  }

  function needsQueuePoll(item: VisitAppointment) {
    return item.date === today.value
      && item.checked_in_at_ms != null
      && (item.status === 'BOOKED' || item.status === 'IN_PROGRESS')
  }

  function activeCheckedInAppointments() {
    return checkedInAppointments.value.filter(needsQueuePoll)
  }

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

  async function refreshJourney(requestToken: string, requestRevision: number) {
    try {
      const nextJourney = await getVisitJourney(appointment.value?.appointment_id || '')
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
      items = (await listEncounterExams(encounterId)).filter(exam => exam.encounter_id === encounterId
        && exam.appointment_id === appointment.value?.appointment_id)
    } catch {
      return false
    }
    if (!isCurrent(requestToken, requestRevision)) return false
    const previous = new Map(exams.value.map(exam => [exam.exam_id, exam]))
    const advanced = items.some(exam => !examOrderPerformed(previous.get(exam.exam_id)) && examOrderPerformed(exam))
    exams.value = items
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
      nextExams = (await listEncounterExams(encounterId)).filter(exam => exam.encounter_id === encounterId
        && exam.appointment_id === item.appointment_id)
    } catch {
      nextExams = []
    }
    if (!isCurrent(requestToken, requestRevision)) return
    exams.value = nextExams

    let nextOrders: VisitBillingOrder[] = []
    try {
      nextOrders = (await listSessionBillingOrders(encounterId)).filter(order => order.session_id === encounterId)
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

  async function loadStandaloneCalledExams(requestToken: string, requestRevision: number) {
    try {
      const page = await listExamOrders('', 0)
      if (!isCurrent(requestToken, requestRevision)) return
      standaloneCalledExams.value = (page.items || []).filter(exam =>
        exam.status === 'PAID' && exam.called_at_ms != null && exam.performed_at_ms == null,
      )
    } catch {
      if (isCurrent(requestToken, requestRevision)) standaloneCalledExams.value = []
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
        await loadStandaloneCalledExams(requestToken, requestRevision)
        if (!isCurrent(requestToken, requestRevision)) return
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
      loading.value = false

      await loadRelated(chosen, requestToken, requestRevision)
      if (!isCurrent(requestToken, requestRevision)) return
      await loadStandaloneCalledExams(requestToken, requestRevision)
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

  const actions = computed(() => buildGuidanceActions({
    exams: exams.value,
    orders: orders.value,
    queue: queue.value,
    journey: journey.value,
    appointment: appointment.value,
    followUpTasks: followUpTasks.value,
    followUpPlans: followUpPlans.value,
    record: record.value,
  }))
  const visibleActions = computed(() => actions.value.slice(0, 5))
  const examCalls = computed(() => {
    const seen = new Set<string>()
    const all = [...exams.value, ...standaloneCalledExams.value]
    return all.flatMap(exam => {
      if (seen.has(exam.exam_id) || exam.status !== 'PAID' || exam.called_at_ms == null || exam.performed_at_ms != null) return []
      seen.add(exam.exam_id)
      return [{
        examId: exam.exam_id,
        calledAt: exam.called_at_ms,
        name: exam.name || '检查项目',
        location: examRoom(exam.exam_id, journey.value).name,
      }]
    })
  })
  const periodLabel = computed(() => periodLabelOf(appointment.value))
  const visitTitle = computed(() => visitTitleOf(appointment.value, queue.value, today.value))
  const statusLabel = computed(() => statusLabelOf(appointment.value, queue.value, today.value))
  const primaryTip = computed(() => primaryTipOf(appointment.value, queue.value, today.value, actions.value.length))
  const primaryUrgent = computed(() => primaryUrgentOf(appointment.value, today.value))

  onMounted(() => {
    token = currentToken()
    if (!USE_UNIFIED_GATEWAY || !token) return
    void refreshAll()
  })

  onUnmounted(stop)

  return {
    appointment,
    queue,
    exams,
    actions,
    visibleActions,
    examCalls,
    periodLabel,
    visitTitle,
    statusLabel,
    primaryTip,
    primaryUrgent,
    queueLoading,
    queueError,
    error,
    refreshAll,
  }
}
