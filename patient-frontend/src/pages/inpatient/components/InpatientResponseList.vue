<template>
  <view class="panel">
    <view class="panel-head">
      <text class="section-title">待确认事项</text>
      <text class="muted">共 {{ actionable.length }} 项</text>
    </view>
    <text v-if="notice" class="notice" role="status">{{ notice }}</text>
    <text v-if="!actionable.length" class="muted">暂无待确认的知情同意或患者确认项。</text>

    <view v-for="item in actionable" :key="item.record_id" class="pending-card">
      <view class="pending-head">
        <text class="badge">{{ typeLabel(item.resource_type) }}</text>
        <text class="status">{{ statusLabel(item.status) }}</text>
      </view>
      <text class="pending-title">{{ summaryOf(item) }}</text>
      <text v-if="detailOf(item)" class="pending-detail">{{ detailOf(item) }}</text>
      <button
        v-if="target?.record_id !== item.record_id"
        class="primary small"
        :disabled="busy"
        @tap="begin(item, 'CONFIRM')"
      >查看并确认 / 拒绝</button>
    </view>

    <view v-if="target" class="action-card">
      <text class="action-title">处理：{{ summaryOf(target) }}</text>
      <text v-if="detailOf(target)" class="pending-detail">{{ detailOf(target) }}</text>
      <view class="action-switch">
        <button
          class="choice"
          :class="{ selected: action === 'CONFIRM' }"
          :disabled="busy"
          @tap="chooseAction('CONFIRM')"
        >确认</button>
        <button
          class="choice danger"
          :class="{ selected: action === 'REFUSE' }"
          :disabled="busy"
          @tap="chooseAction('REFUSE')"
        >拒绝</button>
      </view>
      <textarea
        v-model="reason"
        class="reason-input"
        maxlength="500"
        :disabled="busy"
        :placeholder="action === 'CONFIRM' ? '确认说明（必填，例如 本人已阅读并理解）' : '拒绝原因（必填）'"
      />
      <text v-if="error" class="error" role="alert">{{ error }}</text>
      <view class="action-buttons">
        <button :disabled="busy" @tap="cancel">取消</button>
        <button class="primary" :disabled="busy || !reason.trim()" @tap="submit">
          {{ busy ? '正在提交…' : action === 'CONFIRM' ? '确认提交' : '确认拒绝' }}
        </button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  patientInpatientErrorMessage,
  respondPatientInpatientRecord,
  type InpatientRecord,
} from '@/api/gateway-inpatient'
import {
  IN_RECORD_STATUS_LABELS,
  IN_RECORD_TYPE_LABELS,
  recordDetail,
  recordSummary,
} from '@/utils/inpatient-display'
import { isUnauthorizedError, readPatientToken } from '@/utils/inpatient-session'
import { createRetryableRequestId } from '@/utils/retry-request-id'

const props = defineProps<{ records: InpatientRecord[] }>()
const emit = defineEmits<{
  (event: 'updated'): void
  (event: 'unauthorized'): void
}>()

const target = ref<InpatientRecord | null>(null)
const action = ref<'CONFIRM' | 'REFUSE'>('CONFIRM')
const reason = ref('')
const error = ref('')
const notice = ref('')
const busy = ref(false)
const locallyResolvedIds = ref<Set<string>>(new Set())
const retryRequestId = createRetryableRequestId()
let lastAttemptUncertain = false
let lastAttemptFingerprint = ''

const actionable = computed(() => props.records.filter(record =>
  !locallyResolvedIds.value.has(record.record_id) &&
  ((record.resource_type === 'PATIENT_CONFIRMATION' && record.status === 'PUBLISHED')
  || (record.resource_type === 'INFORMED_CONSENT' && record.status === 'PRESENTED'))
))

watch(() => props.records, records => {
  if (!locallyResolvedIds.value.size) return
  const presentIds = new Set(records.map(record => record.record_id))
  for (const id of [...locallyResolvedIds.value]) {
    if (!presentIds.has(id)) locallyResolvedIds.value.delete(id)
  }
})

function resetRetryState() {
  lastAttemptUncertain = false
  lastAttemptFingerprint = ''
  retryRequestId.reset()
}

function errorMessageText(failure: unknown) {
  return (failure instanceof Error ? failure.message : String(failure || '')).toLowerCase()
}

function errorCode(failure: unknown) {
  return Number((failure as { code?: number } | null)?.code)
}

function isUncertainFailure(failure: unknown) {
  const code = errorCode(failure)
  if (code === 50401 || code === 50001 || code === 50301) return true
  if (Number.isFinite(code) && code !== 0) return false
  const message = errorMessageText(failure)
  if (message.includes('not found')) return false
  return message.includes('超时') || message.includes('timeout') ||
    message.includes('无法连接') || message.includes('网络') || message.includes('网关')
}

function isReplayResolvedFailure(failure: unknown) {
  const code = errorCode(failure)
  const message = errorMessageText(failure)
  if (code === 40401 || message.includes('not found')) return true
  if (message.includes('record version conflict') || message.includes('记录已被更新')) return true
  return code === 40901 && (message.includes('version conflict') || message.includes('版本冲突'))
}

function typeLabel(type?: string) {
  return IN_RECORD_TYPE_LABELS[type || ''] || '患者确认'
}
function statusLabel(status?: string) {
  return IN_RECORD_STATUS_LABELS[status || ''] || status || '待确认'
}
function summaryOf(record: InpatientRecord) {
  return recordSummary(record)
}
function detailOf(record: InpatientRecord) {
  return recordDetail(record)
}

function begin(record: InpatientRecord, next: 'CONFIRM' | 'REFUSE') {
  target.value = record
  action.value = next
  reason.value = next === 'CONFIRM' ? '本人已阅读并确认' : ''
  error.value = ''
  notice.value = ''
  resetRetryState()
}

function chooseAction(next: 'CONFIRM' | 'REFUSE') {
  const previous = action.value
  action.value = next
  if (next === 'CONFIRM' && (!reason.value.trim() || (previous === 'REFUSE' && reason.value === ''))) {
    reason.value = '本人已阅读并确认'
  }
  if (next === 'REFUSE' && previous === 'CONFIRM' && reason.value === '本人已阅读并确认') {
    reason.value = ''
  }
  error.value = ''
  notice.value = ''
}

function cancel() {
  if (busy.value) return
  target.value = null
  error.value = ''
  notice.value = ''
  resetRetryState()
}

async function submit() {
  if (busy.value || !target.value) return
  error.value = ''
  notice.value = ''
  const recordId = target.value.record_id
  const text = reason.value.trim()
  if (!text) {
    error.value = '请填写确认或拒绝的原因'
    return
  }
  const fingerprint = JSON.stringify([recordId, action.value, text])
  const replayAfterUncertain = lastAttemptUncertain && lastAttemptFingerprint === fingerprint
  const requestId = retryRequestId.idFor(fingerprint)
  const tokenAtRequest = readPatientToken()
  busy.value = true
  try {
    await respondPatientInpatientRecord(recordId, {
      action: action.value,
      reason: text,
      requestId,
    })
    uni.showToast({ title: action.value === 'CONFIRM' ? '已确认' : '已拒绝', icon: 'none' })
    locallyResolvedIds.value.add(recordId)
    target.value = null
    reason.value = ''
    resetRetryState()
    emit('updated')
  } catch (failure) {
    const currentToken = readPatientToken()
    if ((isUnauthorizedError(failure) || !currentToken) &&
      (!currentToken || currentToken === tokenAtRequest)) {
      target.value = null
      reason.value = ''
      error.value = ''
      notice.value = ''
      resetRetryState()
      emit('unauthorized')
      return
    }
    if (replayAfterUncertain && isReplayResolvedFailure(failure)) {
      locallyResolvedIds.value.add(recordId)
      target.value = null
      reason.value = ''
      error.value = ''
      notice.value = '该事项可能已处理，已刷新最新状态，请核对'
      resetRetryState()
      emit('updated')
      return
    }
    error.value = patientInpatientErrorMessage(failure)
    lastAttemptUncertain = isUncertainFailure(failure)
    lastAttemptFingerprint = fingerprint
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.panel { margin-top: 20rpx; padding: 22rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); }
.panel-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12rpx; }
.section-title { font-size: 30rpx; font-weight: 750; color: var(--yn-ink); }
.muted { color: var(--yn-muted); font-size: 24rpx; line-height: 1.6; }
.notice { display: block; margin-bottom: 12rpx; padding: 12rpx 16rpx; border: 1rpx solid var(--yn-teal-border); border-radius: 6rpx; background: var(--yn-teal-light); color: var(--yn-teal-mark); font-size: 24rpx; line-height: 1.55; }
.pending-card { margin-top: 14rpx; padding: 18rpx; border: 1rpx solid var(--yn-line); border-left: 6rpx solid var(--yn-teal-mark); border-radius: 8rpx; background: var(--yn-hover); }
.pending-head { display: flex; justify-content: space-between; align-items: center; }
.badge { padding: 4rpx 10rpx; border-radius: 4rpx; background: var(--yn-teal-light); color: var(--yn-teal-mark); font-size: 22rpx; }
.status { color: #825813; font-size: 23rpx; }
.pending-title { display: block; margin-top: 10rpx; font-size: 28rpx; font-weight: 700; color: var(--yn-ink); overflow-wrap: anywhere; }
.pending-detail { display: block; margin-top: 8rpx; color: var(--yn-muted); font-size: 25rpx; line-height: 1.65; overflow-wrap: anywhere; white-space: pre-wrap; }
.small { margin-top: 12rpx; font-size: 25rpx; }
button.primary { background: var(--yn-accent); color: #fff; border: 0; }
.action-card { margin-top: 18rpx; padding: 20rpx; border: 1rpx solid var(--yn-teal-border); border-radius: 8rpx; background: #fff; }
.action-title { display: block; font-size: 28rpx; font-weight: 700; overflow-wrap: anywhere; }
.action-switch { display: flex; gap: 14rpx; margin: 16rpx 0; }
.choice { flex: 1; height: 68rpx; line-height: 68rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: #fff; color: var(--yn-ink); font-size: 26rpx; }
.choice.selected { border-color: var(--yn-accent); background: var(--yn-teal-light); color: var(--yn-teal-mark); font-weight: 700; }
.choice.danger.selected { border-color: #b04a3a; background: #fdeceb; color: #9b3a2c; }
.reason-input { box-sizing: border-box; width: 100%; min-height: 120rpx; padding: 16rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; font-size: 26rpx; line-height: 1.5; background: #fff; }
.action-buttons { display: flex; gap: 14rpx; margin-top: 16rpx; }
.action-buttons button { flex: 1; font-size: 26rpx; }
.error { display: block; margin-top: 10rpx; color: #9b3a2c; font-size: 24rpx; line-height: 1.55; }
</style>
