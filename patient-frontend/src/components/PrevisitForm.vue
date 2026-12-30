<template>
  <view class="previsit">
    <button class="toggle" @tap="toggle">候诊预问诊（选填）<view class="toggle-action"><text>{{ expanded ? '收起' : '填写或查看' }}</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></button>
    <view v-if="expanded" class="form">
      <text class="hint">接诊前可以补充近况。只有确认后的摘要会交给接诊医生，不影响排队。急症请立即联系现场医护人员。</text>
      <template v-if="saved">
        <text class="label">主要症状</text>
        <textarea v-model="symptoms" :disabled="busy" :maxlength="600" placeholder="哪里不舒服？症状有何变化？" />
        <input v-model="duration" :disabled="busy" :maxlength="120" placeholder="持续时间（选填）" />
        <input v-model="medication" :disabled="busy" :maxlength="300" placeholder="近期用药（选填）" />
        <view class="actions">
          <button :disabled="busy || !symptoms.trim()" @tap="compose">按原文整理</button>
          <button :disabled="busy || !symptoms.trim()" @tap="suggest">AI 整理并补充提问</button>
        </view>
        <view v-if="draft" class="draft">
          <text class="label">{{ draft.ai_generated ? 'AI 草稿，请核实' : '根据原文整理的草稿' }}</text>
          <text selectable>{{ draft.summary }}</text>
          <text v-for="(question, i) in draft.questions" :key="i" class="hint">可补充　{{ question }}</text>
          <button :disabled="busy" @tap="adopt">将草稿填入下方摘要</button>
        </view>
        <text class="label">交给医生的摘要</text>
        <textarea v-model="summary" :disabled="busy" class="summary" :maxlength="1200" placeholder="可直接手动填写，核对后再提交" />
        <text class="hint">{{ saved.version ? '已确认过摘要，再次提交会更新内容。' : '尚未提交，请确认内容准确。' }}</text>
        <button class="submit" :disabled="busy || !summary.trim() || summary.trim() === saved.summary" @tap="confirm">确认并提交摘要</button>
      </template>
      <text v-if="busy" class="hint">正在处理，请稍候…</text>
      <text v-if="error" role="alert" class="error">{{ error }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { requestGateway } from '@/utils/request'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'

type Confirmed = { summary: string; confirmed_at_ms: number | null; version: number }
type Draft = { summary: string; questions: string[]; ai_generated: boolean }
const props = defineProps<{ appointmentId: string }>()
const url = '/v1/ai-triage/appointments/' + encodeURIComponent(props.appointmentId) + '/previsit'
const owner = uni.getStorageSync(PATIENT_TOKEN_KEY)
const expanded = ref(false)
const busy = ref(false)
const error = ref('')
const symptoms = ref('')
const duration = ref('')
const medication = ref('')
const summary = ref('')
const draft = ref<Draft>()
const saved = ref<Confirmed>()

function verifyOwner() {
  if (!owner || uni.getStorageSync(PATIENT_TOKEN_KEY) !== owner) throw Error('登录已变化，请重新打开挂号详情。')
}

async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    verifyOwner()
    await task()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '操作未完成，请稍后重试。'
  } finally {
    busy.value = false
  }
}

function toggle() {
  expanded.value = !expanded.value
  if (expanded.value && !saved.value) void run(async () => {
    const result = await requestGateway<Confirmed>({ url })
    verifyOwner()
    saved.value = result
    summary.value = result.summary
  })
}

function compose() {
  draft.value = {
    summary: ['主要症状：' + symptoms.value.trim(), duration.value.trim() && '持续时间：' + duration.value.trim(),
      medication.value.trim() && '近期用药：' + medication.value.trim()].filter(Boolean).join('\n'),
    ai_generated: false, questions: [],
  }
}

function suggest() {
  return run(async () => {
    const agreed = await new Promise<boolean>(resolve => uni.showModal({
      title: '使用 AI 整理自述？',
      content: '本次填写的症状、持续时间和用药信息将发送至模型服务。请勿填写姓名、证件号等身份信息。也可选择按原文整理。',
      confirmText: '同意并整理',
      success: result => resolve(result.confirm), fail: () => resolve(false),
    }))
    if (!agreed) return
    verifyOwner()
    draft.value = undefined
    const result = await requestGateway<Draft>({
      url: url + '/suggest', method: 'POST',
      data: { symptoms: symptoms.value.trim(), duration: duration.value.trim(), medication: medication.value.trim() },
    })
    verifyOwner()
    draft.value = result
    if (!result.ai_generated) error.value = 'AI 暂不可用，已按原文整理。'
  })
}

function adopt() {
  if (draft.value) summary.value = draft.value.summary
}

function confirm() {
  return run(async () => {
    if (!saved.value || !summary.value.trim()) return
    const result = await requestGateway<Confirmed>({
      url, method: 'PUT', data: { summary: summary.value.trim(), version: saved.value.version },
    })
    verifyOwner()
    saved.value = result
    summary.value = result.summary
    uni.showToast({ title: '摘要已提交' })
  })
}
</script>

<style scoped>
.previsit { margin: 18rpx 0; border: 1rpx solid var(--yn-line); background: var(--yn-paper); }
.toggle, .actions { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
button { margin: 0; border-radius: 6rpx; color: var(--yn-teal-mark); background: var(--yn-teal-light); font-size: 25rpx; line-height: 76rpx; }
button::after { border: 0; }
.toggle { background: #fff; padding: 0 22rpx; color: var(--yn-ink); font-size: 28rpx; font-weight: 650; }
.toggle text { color: var(--yn-teal-mark); font-weight: 400; font-size: 24rpx; }
.toggle-action { display: flex; align-items: center; gap: 6rpx; flex: none; }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
.form { padding: 0 22rpx 24rpx; font-size: 26rpx; line-height: 1.55; }
.hint, .error, .label { display: block; margin: 12rpx 0; }
.hint { font-size: 24rpx; color: var(--yn-muted); }
.error { color: #a33123; }
.label { font-weight: 650; }
textarea, input { box-sizing: border-box; width: 100%; padding: 12rpx; margin-bottom: 14rpx; border: 1rpx solid var(--yn-line); font-size: 26rpx; }
input { height: 76rpx; }
textarea { height: 130rpx; }
textarea.summary { height: 208rpx; }
.draft { margin-top: 20rpx; padding: 12rpx; white-space: pre-wrap; overflow-wrap: anywhere; background: var(--yn-hover); }
.actions button { padding: 0 8rpx; flex: 1; font-size: 23rpx; }
.submit { background: var(--yn-accent); color: #fff; }
button[disabled] { background: var(--yn-neutral); color: var(--yn-muted); }
</style>
