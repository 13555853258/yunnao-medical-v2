<template>
  <view v-if="visibleCall" class="exam-call-backdrop">
    <view class="exam-call-dialog" role="dialog" aria-modal="true" aria-label="可以检查了">
      <button class="exam-call-close" aria-label="关闭" @tap="close">×</button>
      <text class="exam-call-title">可以检查了</text>
      <text class="exam-call-info">{{ visibleCall.name }}已叫号，请按现场指引进行检查。</text>
      <text v-if="visibleCall.location" class="exam-call-info">检查地点：{{ visibleCall.location }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { markCall, wasCallHandled } from '@/utils/call-reminders'

interface ExamCall {
  examId: string
  calledAt: number
  name: string
  location?: string
}

const props = defineProps<{ calls: ExamCall[]; blocked?: boolean }>()
const emit = defineEmits<{ (event: 'visibility-change', open: boolean): void }>()
const activeCall = shallowRef<ExamCall>()
const visibleCall = computed(() => props.blocked ? undefined : activeCall.value)

function selectCall() {
  const available = props.calls.filter(call => !wasCallHandled('exam', call.examId, call.calledAt))
  const current = activeCall.value
  activeCall.value = available.find(call => call.examId === current?.examId && call.calledAt === current.calledAt)
    || available[0]
}

watch(() => [props.calls, props.blocked], selectCall, { immediate: true })
watch(() => Boolean(visibleCall.value), open => emit('visibility-change', open), { immediate: true })

function close() {
  const call = visibleCall.value
  if (!call) return
  markCall('exam', call.examId, call.calledAt)
  selectCall()
}
</script>

<style scoped>
.exam-call-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 40rpx; background: rgba(16, 37, 28, .48); }
.exam-call-dialog { position: relative; box-sizing: border-box; width: 100%; max-width: 580rpx; padding: 36rpx 32rpx; border-radius: 20rpx; background: #fff; color: #20352c; }
.exam-call-close { position: absolute; top: 12rpx; right: 12rpx; display: flex; align-items: center; justify-content: center; width: 72rpx; height: 72rpx; margin: 0; padding: 0; background: transparent; color: #426457; font-size: 44rpx; line-height: 1; }
.exam-call-close::after { border: 0; }
.exam-call-title, .exam-call-info { display: block; line-height: 1.55; }
.exam-call-title { padding-right: 56rpx; font-size: 36rpx; font-weight: 700; }
.exam-call-info { margin-top: 16rpx; font-size: 28rpx; }
</style>
