<template>
  <view v-if="appointment" class="visit-guide">
    <view class="guide-header">
      <view class="guide-heading">
        <view class="guide-icon" aria-hidden="true">
          <image src="/static/icons/care/calendar-check.svg" mode="aspectFit" />
        </view>
        <text class="guide-kicker">本次就诊</text>
      </view>
      <view class="guide-status" :class="{ attention: needsAttention }">
        <view v-if="needsAttention" class="status-dot" aria-hidden="true"></view>
        <text>{{ statusLabel }}</text>
      </view>
    </view>

    <view class="guide-summary">
      <text class="guide-title">{{ primaryUrgent ? '今日就诊' : visitTitle }}</text>
      <view class="guide-meta">
        <view class="guide-clinician">
          <text class="guide-department">{{ appointment.department }}</text>
          <text class="guide-doctor">{{ appointment.doctor_name }}</text>
        </view>
        <view class="guide-time">
          <image src="/static/icons/care/clock.svg" mode="aspectFit" aria-hidden="true" />
          <text>{{ appointment.date }} {{ periodLabel }}</text>
        </view>
      </view>
    </view>

    <AppointmentQueueCard
      v-if="queue || (appointment.checked_in_at_ms != null && appointment.status === 'BOOKED')"
      :queue="queue"
      :loading="queueLoading"
      :error="queueError"
    />
    <OutpatientQueueDialog :appointment-id="appointment.appointment_id" :queue="queue" @visibility-change="outpatientDialogOpen = $event" />
    <ExamCallDialog :calls="examCalls" :blocked="outpatientDialogOpen" />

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
        另有 {{ actions.length - visibleActions.length }} 项本次就诊事项，可在挂号详情中查看。
      </text>
    </view>

    <view class="guide-footer">
      <text v-if="primaryTip" class="guide-next">{{ primaryUrgent ? '报到后可查看实时叫号。' : primaryTip }}</text>
      <button
        v-if="primaryUrgent"
        class="guide-detail-link is-primary"
        :loading="checkingIn"
        :disabled="checkingIn"
        @tap="checkInAndNavigate"
      >
        <view class="guide-detail-content">
          <text>前往报到</text>
          <view class="detail-chevron" aria-hidden="true"></view>
        </view>
      </button>
      <navigator
        v-else
        class="guide-detail-link"
        :url="appointmentDetailUrl(appointment.appointment_id)"
        hover-class="guide-action-hover"
      >
        <view class="guide-detail-content">
          <text>挂号详情</text>
          <view class="detail-chevron" aria-hidden="true"></view>
        </view>
      </navigator>
    </view>
  </view>
  <view v-else-if="error" class="visit-guide guide-error">
    <text>{{ error }}</text>
    <button size="mini" @tap="refreshAll">重试</button>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppointmentQueueCard from '@/components/AppointmentQueueCard.vue'
import OutpatientQueueDialog from '@/components/OutpatientQueueDialog.vue'
import ExamCallDialog from '@/components/ExamCallDialog.vue'
import { payExamOrder } from '@/api/gateway-exams'
import { money } from '@/api/gateway-billing'
import { appointmentDetailUrl, examJourneyUrl, listEncounterExams } from '@/api/patient-visit-guidance'
import type { VisitAppointment } from '@/api/patient-visit-guidance'
import { useVisitGuidance } from '@/features/visit-guidance/useVisitGuidance'
import { useHomeCheckIn } from '@/features/visit-guidance/useHomeCheckIn'
import { replanJourney } from '@/features/exam-journey/api'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

const {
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
} = useVisitGuidance()
const outpatientDialogOpen = ref(false)
const { checkingIn, checkInAndNavigate } = useHomeCheckIn(appointment)
const emit = defineEmits<{ (event: 'visit-change', visit: VisitAppointment | undefined): void }>()
watch(appointment, visit => emit('visit-change', visit), { immediate: true })

const payingExams = ref(false)
const promptOpen = ref(false)
let promptedBatch = ''
const unpaidExams = computed(() => exams.value.filter(exam => exam.status === 'UNPAID'))
const unpaidBatchKey = computed(() => {
  const encounterId = appointment.value?.encounter_id
  if (!encounterId || !unpaidExams.value.length) return ''
  return encounterId + ':' + unpaidExams.value.map(exam => exam.exam_id).sort().join(',')
})

function showChoice(title: string, content: string, confirmText: string) {
  return new Promise<boolean>(resolve => uni.showModal({
    title,
    content,
    confirmText,
    cancelText: '稍后',
    success: result => resolve(result.confirm),
    fail: () => resolve(false),
  }))
}

async function payPublishedExams(examIds: string[], encounterId: string, patientToken: string) {
  for (const examId of examIds) {
    if (patientToken !== String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
      || appointment.value?.encounter_id !== encounterId) return false
    const result = await payExamOrder(examId)
    if (!['PAID', 'ACCEPTED', 'PERFORMED', 'PUBLISHED', 'REVIEWED'].includes(result.status)) {
      throw new Error('部分检查项目尚未缴费，请稍后查看缴费状态。')
    }
  }
  return true
}

watch(unpaidBatchKey, async batchKey => {
  if (!batchKey || promptOpen.value || payingExams.value || promptedBatch === batchKey) return
  const currentAppointment = appointment.value
  if (!currentAppointment?.encounter_id) return
  const patientToken = String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
  const pending = unpaidExams.value.slice()
  const totalCents = pending.reduce((sum, exam) => sum + Math.max(0, exam.price_cents), 0)
  if (totalCents <= 0) return

  promptedBatch = batchKey
  promptOpen.value = true
  const projectNames = pending.map(exam => exam.name).filter(Boolean)
  const extra = projectNames.length > 3 ? `等 ${pending.length} 项检查` : projectNames.join('、')
  let accepted = false
  try {
    accepted = await showChoice(
      '医生已开具检查项目',
      `${extra || `${pending.length} 项检查`}，费用合计 ${money(totalCents)}。缴费成功后可开始检查导航。`,
      '前往缴费',
    )
  } catch {
    promptOpen.value = false
    return
  }
  if (!accepted
    || patientToken !== String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
    || appointment.value?.encounter_id !== currentAppointment.encounter_id) {
    promptOpen.value = false
    return
  }

  payingExams.value = true
  uni.showLoading({ title: '正在缴纳检查费', mask: true })
  try {
    const paid = await payPublishedExams(pending.map(exam => exam.exam_id), currentAppointment.encounter_id, patientToken)
    if (!paid) {
      promptOpen.value = false
      return
    }

    const latest = await listEncounterExams(currentAppointment.encounter_id, 50, 0)
    const stillUnpaid = latest.filter(exam => exam.status === 'UNPAID')
    if (stillUnpaid.length) {
      promptedBatch = ''
      throw new Error('仍有检查项目待缴费，请稍后重试。')
    }
    // Payment creates the formal scheduling tasks through an outbox. Ask the
    // optimizer to refresh once immediately; its background worker remains the
    // fallback when the outbox has not arrived yet.
    await replanJourney().catch(() => undefined)
    await refreshAll()
  } catch (error) {
    promptedBatch = ''
    promptOpen.value = false
    showError(error)
    return
  } finally {
    uni.hideLoading()
    payingExams.value = false
  }

  if (patientToken !== String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
    || appointment.value?.encounter_id !== currentAppointment.encounter_id) {
    promptOpen.value = false
    return
  }
  try {
    const goToNavigation = await showChoice(
      '检查费缴费成功',
      '本次检查项目已全部缴费，是否现在开始检查导航？',
      '前往导航',
    )
    if (goToNavigation
      && patientToken === String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
      && appointment.value?.encounter_id === currentAppointment.encounter_id) {
      uni.navigateTo({ url: examJourneyUrl(null, currentAppointment.appointment_id) })
    }
  } finally {
    promptOpen.value = false
  }
})

const needsAttention = computed(() =>
  primaryUrgent.value || queue.value?.queue_status === 'CALLED' || queue.value?.queue_status === 'SKIPPED'
)
</script>

<style scoped>
.visit-guide {
  margin: var(--home-inset) 0 14rpx;
  padding: 24rpx 24rpx 18rpx;
  border: 1rpx solid #DCE7DF;
  border-radius: var(--radius-lg);
  background: #fff;
  color: #202621;
  box-shadow: 0 5rpx 20rpx rgba(34, 72, 54, .06);
}
.guide-header, .guide-heading, .guide-meta, .guide-clinician, .guide-time {
  display: flex;
  align-items: center;
}
.guide-header { align-items: flex-start; justify-content: space-between; gap: 14rpx; }
.guide-heading { flex: 1; min-width: 0; gap: 12rpx; }
.guide-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 48rpx;
  height: 48rpx;
  border-radius: var(--radius-lg);
  background: #EAF3ED;
}
.guide-icon image { width: 28rpx; height: 28rpx; }
.guide-kicker {
  flex-shrink: 0;
  color: #3F6455;
  font-size: 23rpx;
  font-weight: 700;
  white-space: nowrap;
}
.guide-title { display: block; color: #244C3D; font-size: 34rpx; font-weight: 760; line-height: 1.3; }
.guide-status {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex: none;
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: #EAF3ED;
  color: #3A6652;
  font-size: 21rpx;
  font-weight: 700;
  line-height: 1.5;
}
.status-dot { width: 9rpx; height: 9rpx; flex: none; border-radius: 50%; background: currentColor; }
.guide-status.attention { background: #FBF0E2; color: #875016; }
.guide-summary { margin: 17rpx 0; }
.guide-meta { flex-wrap: wrap; justify-content: space-between; gap: 8rpx 20rpx; margin-top: 10rpx; }
.guide-clinician { flex-wrap: wrap; min-width: 0; gap: 4rpx 12rpx; font-size: 24rpx; line-height: 1.5; overflow-wrap: anywhere; }
.guide-department { color: #273C32; font-weight: 650; }
.guide-doctor { color: #54665B; }
.guide-time { gap: 7rpx; color: #53665A; font-size: 22rpx; line-height: 1.5; }
.guide-time image { width: 24rpx; height: 24rpx; flex: none; }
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
.guide-footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx 18rpx;
  margin-top: 18rpx;
  padding-top: 14rpx;
  border-top: 1rpx solid #E7EDE8;
}
.guide-next { flex: 1 1 230rpx; color: #51665A; font-size: 23rpx; line-height: 1.55; }
.guide-detail-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  flex: none;
  min-height: 72rpx;
  margin-left: auto;
  padding: 0 18rpx;
  color: #366650;
  font-size: 24rpx;
  font-weight: 700;
  box-sizing: border-box;
}
.guide-detail-link.is-primary { min-width: 176rpx; border-radius: 12rpx; background: #477F6B; color: #fff; }
button.guide-detail-link { margin: 0 0 0 auto; line-height: 1.4; }
button.guide-detail-link::after { border: 0; }
.guide-detail-content { display: flex; align-items: center; gap: 10rpx; white-space: nowrap; }
.detail-chevron { flex: none; width: 9rpx; height: 9rpx; border-top: 2rpx solid currentColor; border-right: 2rpx solid currentColor; transform: rotate(45deg); }
.guide-error { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; color: #4D5751; font-size: 24rpx; }
.guide-error button { flex: none; margin: 0; background: #477F6B; color: #fff; }
</style>
