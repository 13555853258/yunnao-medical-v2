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
import AppointmentQueueCard from '@/components/AppointmentQueueCard.vue'
import { appointmentDetailUrl } from '@/api/patient-visit-guidance'
import { useVisitGuidance } from '@/features/visit-guidance/useVisitGuidance'

const {
  appointment,
  queue,
  actions,
  visibleActions,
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
