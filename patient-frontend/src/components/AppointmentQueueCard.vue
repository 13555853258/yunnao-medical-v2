<template>
  <view v-if="queue" class="queue-card" :class="queue.queue_status.toLowerCase()">
    <view v-if="isCompleted" class="queue-ended">
      <text class="queue-title">{{ title }}</text>
      <text class="queue-tip">{{ tip }}</text>
    </view>
    <view v-else class="queue-heading">
      <view>
        <text class="queue-kicker">{{ kicker }}</text>
        <text class="queue-title">{{ title }}</text>
      </view>
      <text v-if="showQueueNumber" class="queue-number">{{ queue.queue_no }}</text>
    </view>

    <view v-if="kind === 'exam' && queue.queue_status === 'CALLED'" class="called-banner" role="status" aria-live="polite">
      <text>正在叫号，请立即前往{{ queue.location_name || '检查区域' }}</text>
    </view>
    <text v-else-if="!isCompleted && queue.queue_status === 'SKIPPED'" class="queue-tip warning">
      已过号，请联系{{ kind === 'exam' ? '检查科室工作人员' : '分诊台' }}处理。
    </text>
    <text v-else-if="!isCompleted && queue.queue_status !== 'CALLED'" class="queue-tip">{{ tip }}</text>

    <view v-if="showWaitingMetrics" class="queue-metrics">
      <view v-if="queue.queue_no != null">
        <text class="metric-label">候诊号</text>
        <text class="metric-value">{{ queue.queue_no }}</text>
      </view>
      <view v-if="queue.current_no != null">
        <text class="metric-label">当前号</text>
        <text class="metric-value">{{ queue.current_no }}</text>
      </view>
      <view v-if="queue.ahead_count != null">
        <text class="metric-label">前方人数</text>
        <text class="metric-value">{{ queue.ahead_count }} 人</text>
      </view>
      <view v-if="queue.estimated_minutes != null">
        <text class="metric-label">预计等待</text>
        <text class="metric-value">约 {{ queue.estimated_minutes }} 分钟</text>
      </view>
      <view v-if="queue.my_position != null"><text class="metric-label">我的候检位置</text><text class="metric-value">第 {{ queue.my_position }} 位</text></view>
      <view v-if="queue.waiting_count != null"><text class="metric-label">候检人数</text><text class="metric-value">{{ queue.waiting_count }}</text></view>
      <view v-if="queue.in_service_count != null"><text class="metric-label">检查中</text><text class="metric-value">{{ queue.in_service_count }}</text></view>
    </view>

    <view v-if="!isCompleted && queue.location_name" class="queue-location">
      <text>就诊地点</text>
      <text>{{ queue.location_name }}</text>
    </view>
    <template v-if="showLocationNavigation">
      <navigator
        v-if="queue.location_id"
        class="queue-action"
        :url="examJourneyUrl(queue.location_id, queue.appointment_id)"
        hover-class="queue-action-hover"
      >前往科室</navigator>
      <text v-else class="queue-tip">地点信息暂不可用，请稍后刷新。</text>
    </template>
    <text v-if="error" class="queue-tip warning">刷新失败：{{ error }}，以上为上次查询结果。</text>
    <text v-if="showWaitingDetail && !preview" class="queue-privacy">仅展示您的候诊信息，请以现场叫号为准。</text>
  </view>
  <view v-else-if="loading || error" class="queue-card queue-placeholder">
    <text>{{ loading ? '正在更新叫号信息…' : error }}</text>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { examJourneyUrl } from '@/api/patient-visit-guidance'
import type { AppointmentQueue } from '@/api/patient-visit-guidance'

const props = defineProps<{
  queue?: Partial<AppointmentQueue> & { queue_status: AppointmentQueue['queue_status']; my_position?: number | null; waiting_count?: number; in_service_count?: number }
  kind?: 'outpatient' | 'exam'
  preview?: boolean
  loading?: boolean
  error?: string
}>()

const isCompleted = computed(() => props.queue?.queue_status === 'COMPLETED')
const isConsulting = computed(() => props.queue?.queue_status === 'IN_PROGRESS')
const showWaitingDetail = computed(() => !isCompleted.value && !isConsulting.value)
const showWaitingMetrics = computed(() => showWaitingDetail.value)
const showQueueNumber = computed(() => showWaitingDetail.value)
const showLocationNavigation = computed(() => props.kind !== 'exam' && showWaitingDetail.value)

const kicker = computed(() => props.preview ? '检查室队列' : showWaitingDetail.value ? '实时叫号' : '就诊状态')

const title = computed(() => {
  if (props.preview) return '候检队列'
  switch (props.queue?.queue_status) {
    case 'CALLED': return '已叫号'
    case 'WAITING': return props.kind === 'exam' ? '候检中' : '候诊中'
    case 'SKIPPED': return '已过号'
    case 'IN_PROGRESS': return props.kind === 'exam' ? '科室已受理' : '医生正在接诊'
    case 'COMPLETED': return props.kind === 'exam' ? '本项检查已完成' : '本次就诊已完成'
    default: return '候诊中'
  }
})

const tip = computed(() => {
  if (props.preview) return '您尚未报到，以下为该检查室当前队列情况；到达报到后加入队列。'
  switch (props.queue?.queue_status) {
    case 'WAITING': return props.kind === 'exam' ? '已登记到达，请在检查区域留意现场叫号。' : '请在候诊区留意叫号，预计时间仅供参考。'
    case 'IN_PROGRESS': return props.kind === 'exam' ? '科室已受理，请按现场工作人员指引完成检查。' : '医生正在接诊，请按现场安排完成本次就诊。'
    case 'COMPLETED': return '本次叫号流程已结束。'
    default: return '请留意现场叫号。'
  }
})
</script>

<style scoped>
.queue-card { margin-bottom: 20rpx; padding: 24rpx; border: 1rpx solid #D5DAD6; border-left: 6rpx solid #477F6B; border-radius: 8rpx; background: #fff; color: #202621; }
.queue-card.called { border-color: #D9A76B; border-left-color: #C97924; background: #FFF8EF; }
.queue-card.skipped { border-color: #D8A7A4; border-left-color: #B7413A; background: #FFF6F5; }
.queue-heading { display: flex; align-items: center; justify-content: space-between; gap: 20rpx; }
.queue-kicker, .queue-title { display: block; }
.queue-kicker { margin-bottom: 5rpx; color: #4D5751; font-size: 22rpx; }
.queue-title { color: #202621; font-size: 32rpx; font-weight: 700; }
.queue-ended { display: flex; flex-direction: column; }
.queue-number { flex: none; color: #477F6B; font-size: 40rpx; font-weight: 700; }
.queue-card.called .queue-number { color: #A45C13; }
.called-banner { margin-top: 18rpx; padding: 16rpx 18rpx; border-radius: 6rpx; background: #C97924; color: #fff; font-size: 27rpx; font-weight: 700; }
.queue-tip { display: block; margin-top: 12rpx; color: #4D5751; font-size: 24rpx; line-height: 1.6; }
.queue-tip.warning { color: #B7413A; }
.queue-metrics { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12rpx; margin-top: 20rpx; }
.queue-metrics view { padding: 16rpx; border-radius: 6rpx; background: rgba(71, 127, 107, .07); }
.metric-label, .metric-value { display: block; }
.metric-label { margin-bottom: 6rpx; color: #4D5751; font-size: 21rpx; }
.metric-value { color: #202621; font-size: 27rpx; font-weight: 700; }
.queue-location { display: flex; justify-content: space-between; gap: 18rpx; margin-top: 18rpx; padding-top: 18rpx; border-top: 1rpx solid #D5DAD6; color: #4D5751; font-size: 24rpx; }
.queue-location text:last-child { color: #202621; font-weight: 650; text-align: right; }
.queue-action { display: flex; align-items: center; justify-content: center; height: 72rpx; margin-top: 18rpx; border-radius: 8rpx; background: #477F6B; color: #fff; font-size: 26rpx; font-weight: 700; }
.queue-action-hover { opacity: .82; }
.queue-privacy { display: block; margin-top: 14rpx; color: #6D7771; font-size: 20rpx; line-height: 1.5; }
.queue-placeholder { min-height: 100rpx; color: #4D5751; font-size: 24rpx; }
</style>
