<template>
  <view class="page">
    <template v-if="!session">
      <text class="title">在线就诊</text>
      <text class="label">接诊医生</text>
      <picker :range="doctorOptions" :value="doctorIndex" @change="selectDoctor">
        <view class="picker">{{ doctorOptions[doctorIndex] }} ›</view>
      </picker>
      <text class="label">主要症状</text>
      <textarea v-model="complaint" class="input" :maxlength="2000" placeholder="描述症状和持续时间" />
      <button class="primary" :loading="busy" :disabled="busy || !complaint.trim()" @tap="start">发起问诊</button>
    </template>
    <template v-else>
      <view class="heading">
        <view><text class="title">{{ session.doctor_name || '在线就诊' }}</text><text>{{ gatewayRecordStateLabel(session.fsm_state) }}</text></view>
        <button size="mini" :disabled="busy" @tap="refresh">刷新</button>
      </view>
      <view v-for="(line, index) in history" :key="index" class="turn">
        <text class="label">{{ line.from }}</text>
        <text>{{ line.text }}</text>
      </view>
      <template v-if="canReply">
        <textarea v-model="message" class="input" maxlength="2000" placeholder="补充症状或回答医生的问题" />
        <button class="primary" :loading="busy" :disabled="busy || !message.trim()" @tap="reply">发送</button>
      </template>
      <view v-else-if="session.fsm_state === 'S_WAIT_DOCTOR'" class="turn">等待医生回复，消息将自动更新。</view>
      <view v-else-if="session.fsm_state === 'S_WAIT_EXAM'" class="turn">
        <text class="label">提交检查结果</text>
        <input v-model="examName" class="picker" placeholder="检查名称" />
        <picker mode="date" :value="examDate" :end="hospitalDate()" @change="examDate = $event.detail.value">
          <view class="picker">报告日期　{{ examDate }} ›</view>
        </picker>
        <textarea v-model="summary" class="input" :maxlength="2000" placeholder="填写报告结果" />
        <button class="primary" :disabled="busy || !examName.trim() || !summary.trim()" @tap="submitExam">提交给医生</button>
      </view>
      <navigator :url="`/pages/medical-records/detail?id=${encodeURIComponent(session.session_id)}&type=consult`" class="link">查看问诊记录 ›</navigator>
    </template>
    <text v-if="error" class="error">{{ error }}</text>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { listGatewayDoctors } from '@/api/gateway-doctors'
import type { DirectoryDoctor } from '@/api/gateway-doctors'
import { gatewayRecordStateLabel } from '@/api/gateway-records'
import type { GatewayRecordSummary } from '@/api/gateway-records'
import { hospitalDate, newBookingRequestId } from '@/api/gateway-triage'
import { requestGateway } from '@/utils/request'
import { useAuthStore } from '@/stores/auth'

interface ConsultStep {
  session_id: string
  fsm_state: GatewayRecordSummary['final_state']
  doctor_name: string
  reply_text: string
}

const auth = useAuthStore()
const doctors = ref<DirectoryDoctor[]>([])
const doctorIndex = ref(0)
const complaint = ref('')
const message = ref('')
const session = ref<ConsultStep>()
const busy = ref(false)
const error = ref('')
const history = ref<{ from: string; text: string }[]>([])
let pendingRequest: { key: string; id: string } | undefined
const doctorOptions = computed(() => ['自动匹配在线医生', ...doctors.value.map(item => `${item.name} · ${item.departmentName}`)])
const canReply = computed(() => session.value?.fsm_state === 'S1_CONSULTING')
const examName = ref('')
const examDate = ref(hospitalDate())
const summary = ref('')
let timer: ReturnType<typeof setInterval> | undefined
function stopPolling() {
  clearInterval(timer)
}
onShow(() => {
  stopPolling()
  timer = setInterval(() => {
    if (session.value?.fsm_state === 'S_WAIT_DOCTOR' && !busy.value) void refresh()
  }, 3000)
})
onHide(stopPolling)
onUnload(stopPolling)
const sessionPath = '/v1/consult/sessions'

function selectDoctor(event: { detail: { value: number | string } }) {
  doctorIndex.value = Number(event.detail.value)
}

function applyStep(step: ConsultStep) {
  const changed = session.value?.fsm_state !== step.fsm_state || session.value?.reply_text !== step.reply_text
  session.value = step
  if (changed && step.reply_text && step.fsm_state !== 'S_WAIT_DOCTOR') {
    history.value.push({ from: '接诊', text: step.reply_text })
  }
}

async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await task()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '问诊请求失败，请稍后重试'
  } finally {
    busy.value = false
  }
}

function requestId(key: string) {
  if (pendingRequest?.key !== key) pendingRequest = { key, id: newBookingRequestId() }
  return pendingRequest.id
}

async function start() {
  if (!auth.isLoggedIn()) { uni.navigateTo({ url: '/pages/auth/index' }); return }
  const chief = complaint.value.trim()
  if (!chief) return
  await run(async () => {
    const doctor = doctors.value[doctorIndex.value - 1]
    const step = await requestGateway<ConsultStep>({ url: sessionPath, method: 'POST',
      data: { chief_complaint: chief, consult_mode: 'HUMAN', doctor_id: doctor?.id }, requestId: requestId(`${doctor?.id}:${chief}`),
    })
    pendingRequest = undefined
    history.value.push({ from: '我', text: chief })
    applyStep(step)
  })
}

async function refresh() {
  if (!session.value) return
  const id = encodeURIComponent(session.value.session_id)
  await run(async () => applyStep(await requestGateway<ConsultStep>({ url: `${sessionPath}/${id}/live` })))
}

async function submitExam() {
  if (session.value?.fsm_state !== 'S_WAIT_EXAM') return
  const id = encodeURIComponent(session.value.session_id)
  const result = { exam_name: examName.value.trim(), reported_at: examDate.value, summary: summary.value.trim() }
  await run(async () => {
    const step = await requestGateway<ConsultStep>({
      url: sessionPath + '/' + id + '/exam-results', method: 'POST',
      data: { exam_results: [result] }, requestId: requestId(id + ':exam:' + JSON.stringify(result)),
    })
    pendingRequest = undefined
    history.value.push({ from: '检查结果', text: result.exam_name + ' · ' + result.summary })
    examName.value = summary.value = ''
    applyStep(step)
  })
}

async function reply() {
  const content = message.value.trim()
  if (!canReply.value || !session.value || !content) return
  const id = encodeURIComponent(session.value.session_id)
  await run(async () => {
    const response = await requestGateway<ConsultStep>({ url: `${sessionPath}/${id}/chat`, method: 'POST',
      data: { message: content }, requestId: requestId(`${id}:${content}`),
    })
    pendingRequest = undefined
    message.value = ''
    history.value.push({ from: '我', text: content })
    applyStep(response)
  })
}

onLoad(async () => {
  if (!auth.isLoggedIn()) { uni.redirectTo({ url: '/pages/auth/index' }); return }
  await run(async () => { doctors.value = await listGatewayDoctors(true) })
})
</script>

<style scoped>
.page { min-height: 100vh; padding: 32rpx; box-sizing: border-box; color: var(--yn-ink); background: #fff; }
.title { display: block; margin-bottom: 24rpx; font-size: 40rpx; font-weight: 700; }
.label { display: block; margin: 18rpx 0 8rpx; font-weight: 650; }
.picker,.input,.turn { border: 1rpx solid var(--yn-line); border-radius: 8rpx; padding: 18rpx; box-sizing: border-box; }
.input { width: 100%; min-height: 160rpx; }
.primary { margin: 24rpx 0; background: var(--yn-accent); color: #fff; }
.heading { display: flex; justify-content: space-between; align-items: flex-start; }
.heading button { margin: 0; }
.turn { margin: 18rpx 0; line-height: 1.5; }
.turn .label { margin-top: 0; }
.link { display: block; margin: 20rpx 0; color: var(--yn-accent); }
.error { display: block; margin-top: 20rpx; color: #ad2c24; }
</style>
