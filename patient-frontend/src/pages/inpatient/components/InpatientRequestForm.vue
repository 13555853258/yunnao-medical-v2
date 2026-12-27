<template>
  <view class="panel">
    <text class="section-title">提交服务请求</text>
    <text class="muted">可补充入院资料、提交投诉建议或满意度反馈；提交后会进入医院工作人员处理队列，处理结果在“住院记录”中查看。</text>

    <view class="type-row">
      <button
        v-for="item in requestTypes"
        :key="item.value"
        class="type-chip"
        :class="{ selected: requestType === item.value }"
        :disabled="busy"
        @tap="selectRequestType(item.value)"
      >{{ item.label }}</button>
    </view>
    <text v-if="!hasPreAdmission" class="muted pre-admission-hint">入院资料补充需先由医院登记预入院。</text>

    <view v-if="encounters.length" class="encounter-row">
      <text class="field-label">关联住院周期（可选）</text>
      <view class="encounter-chips">
        <button
          class="type-chip"
          :class="{ selected: !encounterNo }"
          :disabled="busy"
          @tap="encounterNo = ''"
        >不关联</button>
        <button
          v-for="item in encounters"
          :key="item.encounter_no"
          class="type-chip"
          :class="{ selected: encounterNo === item.encounter_no }"
          :disabled="busy"
          @tap="encounterNo = item.encounter_no"
        >{{ item.encounter_no }}</button>
      </view>
    </view>

    <text class="field-label">标题（必填）</text>
    <input
      v-model="title"
      class="field"
      maxlength="128"
      :disabled="busy"
      :placeholder="titlePlaceholder"
    />
    <text class="field-label">详细说明（必填）</text>
    <textarea
      v-model="detail"
      class="detail-input"
      maxlength="2000"
      :disabled="busy"
      placeholder="请填写具体情况、时间或诉求"
    />
    <text v-if="error" class="error" role="alert">{{ error }}</text>
    <button
      class="primary submit"
      :disabled="busy || !title.trim() || !detail.trim()"
      @tap="submit"
    >{{ busy ? '正在提交…' : '提交请求' }}</button>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  patientInpatientErrorMessage,
  submitPatientInpatientRequest,
  type InpatientEncounter,
  type InpatientPreAdmission,
} from '@/api/gateway-inpatient'
import { IN_REQUEST_TYPE_LABELS } from '@/utils/inpatient-display'
import { isUnauthorizedError, readPatientToken } from '@/utils/inpatient-session'
import { createRetryableRequestId } from '@/utils/retry-request-id'

type InpatientRequestType = 'ADMISSION_INFO' | 'CARE_COMPLAINT' | 'SATISFACTION'

const props = defineProps<{
  encounters: InpatientEncounter[]
  preAdmissions?: InpatientPreAdmission[]
}>()
const emit = defineEmits<{
  (event: 'submitted'): void
  (event: 'unauthorized'): void
}>()

const ALL_REQUEST_TYPES: InpatientRequestType[] = ['CARE_COMPLAINT', 'SATISFACTION', 'ADMISSION_INFO']
const hasPreAdmission = computed(() => (props.preAdmissions || []).length > 0)
const requestTypes = computed(() => ALL_REQUEST_TYPES
  .filter(value => value !== 'ADMISSION_INFO' || hasPreAdmission.value)
  .map(value => ({ value, label: IN_REQUEST_TYPE_LABELS[value] || value })))
const requestType = ref<InpatientRequestType>('CARE_COMPLAINT')
const encounterNo = ref('')
const title = ref('')
const detail = ref('')
const error = ref('')
const busy = ref(false)
const retryRequestId = createRetryableRequestId()

const titlePlaceholder = computed(() => {
  if (requestType.value === 'ADMISSION_INFO') return '例如 补充既往用药与过敏信息'
  if (requestType.value === 'SATISFACTION') return '例如 对本次住院服务的反馈'
  return '例如 对病区服务的建议'
})

watch(hasPreAdmission, available => {
  if (!available && requestType.value === 'ADMISSION_INFO') {
    requestType.value = 'CARE_COMPLAINT'
  }
})

function selectRequestType(next: InpatientRequestType) {
  if (busy.value) return
  requestType.value = next
  error.value = ''
}

async function submit() {
  if (busy.value) return
  error.value = ''
  const titleText = title.value.trim()
  const detailText = detail.value.trim()
  if (!titleText) {
    error.value = '请填写标题'
    return
  }
  if (!detailText) {
    error.value = '请填写详细说明'
    return
  }
  if (requestType.value === 'ADMISSION_INFO' && !hasPreAdmission.value) {
    error.value = '入院资料补充需先由医院登记预入院'
    return
  }
  const dataJson = JSON.stringify({ detail: detailText })
  const payload = {
    request_type: requestType.value,
    title: titleText,
    data_json: dataJson,
    encounter_no: encounterNo.value || undefined,
  }
  const fingerprint = JSON.stringify([
    payload.request_type,
    payload.title,
    payload.data_json,
    payload.encounter_no || '',
  ])
  const tokenAtRequest = readPatientToken()
  busy.value = true
  try {
    await submitPatientInpatientRequest({
      ...payload,
      requestId: retryRequestId.idFor(fingerprint),
    })
    uni.showToast({ title: '请求已提交', icon: 'none' })
    title.value = ''
    detail.value = ''
    encounterNo.value = ''
    retryRequestId.reset()
    emit('submitted')
  } catch (failure) {
    const currentToken = readPatientToken()
    if ((isUnauthorizedError(failure) || !currentToken) &&
      (!currentToken || currentToken === tokenAtRequest)) {
      retryRequestId.reset()
      emit('unauthorized')
      return
    }
    error.value = patientInpatientErrorMessage(failure)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.panel { margin-top: 20rpx; padding: 22rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); }
.section-title { display: block; font-size: 30rpx; font-weight: 750; color: var(--yn-ink); margin-bottom: 8rpx; }
.muted { display: block; color: var(--yn-muted); font-size: 24rpx; line-height: 1.6; }
.type-row, .encounter-chips { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 14rpx; }
.type-chip { margin: 0; padding: 0 20rpx; height: 60rpx; line-height: 60rpx; border: 1rpx solid var(--yn-line); border-radius: 30rpx; background: #fff; color: var(--yn-ink); font-size: 24rpx; }
.type-chip.selected { border-color: var(--yn-accent); background: var(--yn-teal-light); color: var(--yn-teal-mark); font-weight: 700; }
.pre-admission-hint { margin-top: 10rpx; }
.encounter-row { margin-top: 12rpx; }
.field-label { display: block; margin-top: 16rpx; color: var(--yn-muted); font-size: 24rpx; }
.field { box-sizing: border-box; width: 100%; height: 76rpx; margin-top: 8rpx; padding: 0 16rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: #fff; font-size: 26rpx; }
.detail-input { box-sizing: border-box; width: 100%; min-height: 160rpx; margin-top: 8rpx; padding: 16rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: #fff; font-size: 26rpx; line-height: 1.5; }
.error { display: block; margin-top: 10rpx; color: #9b3a2c; font-size: 24rpx; line-height: 1.55; }
.submit { margin-top: 18rpx; }
button.primary { background: var(--yn-accent); color: #fff; border: 0; }
</style>
