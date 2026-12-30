<template>
  <view v-if="open" class="queue-dialog-backdrop">
    <view class="queue-dialog" role="dialog" aria-modal="true" :aria-label="title">
      <button class="queue-dialog-close" aria-label="关闭" @tap="close">×</button>
      <text class="queue-dialog-title">{{ title }}</text>
      <template v-if="activeCall">
        <text class="queue-dialog-info">医生已叫到您的候诊号 {{ activeCall.queue_no }}。</text>
        <text v-if="activeCall.location_name" class="queue-dialog-info">就诊地点：{{ activeCall.location_name }}</text>
      </template>
      <template v-else-if="queue?.queue_status === 'WAITING'">
        <text class="queue-dialog-info">前面还有 <text class="queue-dialog-count">{{ queue.ahead_count }}</text> 人</text>
        <text class="queue-dialog-info">候诊号 {{ queue.queue_no }}{{ queue.current_no ? ' · 当前叫号 ' + queue.current_no : '' }}</text>
      </template>
      <text v-else class="queue-dialog-info">{{ statusText }}</text>
      <text v-if="error && !activeCall" class="queue-dialog-error">{{ error }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AppointmentQueue } from '@/api/patient-visit-guidance'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { wasCallHandled, markCall } from '@/utils/call-reminders'

const props = defineProps<{
  appointmentId?: string
  queue?: AppointmentQueue
  arrived?: boolean
  error?: string
}>()
const emit = defineEmits<{ (event: 'visibility-change', open: boolean): void }>()
const activeCall = ref<AppointmentQueue>()
const waitingDismissed = ref(false)
let token: unknown

watch(() => props.appointmentId, () => {
  activeCall.value = undefined
  waitingDismissed.value = false
}, { flush: 'sync' })

watch(() => [props.appointmentId, props.queue] as const, ([id, queue]) => {
  const currentToken = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (token !== currentToken) {
    activeCall.value = undefined
    waitingDismissed.value = false
    token = currentToken
  }
  if (!currentToken || !id || !queue || queue.appointment_id !== id
    || queue.queue_status !== 'CALLED' || queue.called_at_ms == null) return
  if (!wasCallHandled('outpatient', id, queue.called_at_ms)) activeCall.value = queue
}, { immediate: true })

const open = computed(() => Boolean(activeCall.value || (props.arrived && !waitingDismissed.value)))
const title = computed(() => activeCall.value ? '可以就诊' : '候诊信息')
const statusText = computed(() => {
  switch (props.queue?.queue_status) {
    case 'CALLED': return '已叫号。'
    case 'SKIPPED': return '已过号，请联系分诊台。'
    case 'IN_PROGRESS': return '医生正在接诊。'
    case 'COMPLETED': return '本次就诊已完成。'
    default: return props.error ? '暂时无法读取候诊人数。' : '正在读取候诊人数…'
  }
})
watch(open, value => emit('visibility-change', value), { immediate: true })

function close() {
  const call = activeCall.value
  if (call?.called_at_ms != null) markCall('outpatient', call.appointment_id, call.called_at_ms)
  activeCall.value = undefined
  waitingDismissed.value = true
}
</script>

<style scoped>
.queue-dialog-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 40rpx; background: rgba(16, 37, 28, .48); }
.queue-dialog { position: relative; box-sizing: border-box; width: 100%; max-width: 580rpx; padding: 36rpx 32rpx; border-radius: 20rpx; background: #fff; color: #20352c; }
.queue-dialog-close { position: absolute; top: 12rpx; right: 12rpx; display: flex; align-items: center; justify-content: center; width: 72rpx; height: 72rpx; margin: 0; padding: 0; background: transparent; color: #426457; font-size: 44rpx; line-height: 1; }
.queue-dialog-close::after { border: 0; }
.queue-dialog-title, .queue-dialog-info, .queue-dialog-error { display: block; line-height: 1.55; }
.queue-dialog-title { padding-right: 56rpx; font-size: 36rpx; font-weight: 700; }
.queue-dialog-info { margin-top: 16rpx; font-size: 28rpx; }
.queue-dialog-count { color: #39735e; font-size: 38rpx; font-weight: 700; }
.queue-dialog-error { margin-top: 16rpx; color: #83511c; font-size: 24rpx; }
</style>
