<template>
  <view class="page">
    <view class="intro">
      <view>
        <text class="heading">AI 导诊</text>
        <text class="subheading">描述症状，查询出诊医生，选择时段后确认预约。</text>
      </view>
      <button class="secondary" :disabled="busy" @tap="reset">新导诊</button>
    </view>

    <view v-for="(message, index) in history" :key="index" class="bubble" :class="message.role">
      <text class="speaker">{{ message.role === 'patient' ? '你' : '导诊助手' }}</text>
      <rich-text v-if="message.role === 'agent'" class="message rich-message" :nodes="renderTriageRichText(message.text)" />
      <text v-else selectable class="message">{{ message.text }}</text>
    </view>

    <view v-if="reply?.department && !reply.booking" class="options">
      <text class="section-title">{{ reply.department.name }}可预约时段</text>
      <text v-if="!reply.slots.length" class="muted">当前没有可预约时段。可以补充其他就诊日期。</text>
      <view v-for="slot in reply.slots" :key="slot.slotId" class="slot" :class="{ selected: selected === slot.slotId }"
        @tap="selectSlot(slot.slotId)">
        <view>
          <text class="slot-name">{{ slot.doctorName }} {{ slot.title || '' }}</text>
          <view class="slot-meta">
            <text class="muted">{{ slot.date }} · {{ slot.timeSlot }}</text>
            <text class="slot-fee">挂号费 ￥{{ DEMO_REGISTRATION_FEE_CNY }}</text>
          </view>
        </view>
        <text class="remaining">余 {{ slot.remaining }} 号</text>
      </view>
      <view v-if="USE_UNIFIED_GATEWAY && selectedSlot && complaint" class="complaint">
        <text class="muted">确认挂号后，接诊医生将看到以下主诉</text>
        <text selectable class="message">{{ complaint }}</text>
      </view>
      <button v-if="selectedSlot && !confirmationOpen" class="primary" :loading="busy"
        :disabled="busy || recording || transcribing" @tap="confirm">
        {{ pendingConfirmation ? '重试确认' : '确认挂号' }}
      </button>
      <view v-if="confirmationOpen && selectedSlot" class="confirmation-panel">
        <text class="confirmation-title">请核对预约信息</text>
        <text>{{ selectedSlot.doctorName }}　{{ selectedSlot.date }} {{ selectedSlot.timeSlot }}</text>
        <text class="confirmation-fee">挂号费 ￥{{ DEMO_REGISTRATION_FEE_CNY }}</text>
        <view class="confirmation-actions">
          <button class="secondary" :disabled="busy || pendingConfirmation" @tap="cancelConfirmation">返回修改</button>
          <button class="primary" :loading="busy" :disabled="busy || recording || transcribing" @tap="confirm">
            {{ pendingConfirmation ? '重试预约' : '确认预约' }}
          </button>
        </view>
      </view>
    </view>

    <view v-if="reply?.state === 'URGENT'" class="urgent" role="alert">
      <text class="urgent-title">请优先寻求线下急救</text>
      <text class="urgent-copy">{{ reply.text }}</text>
      <text class="urgent-copy">本次导诊已停止号源查询。需要开始新的常规导诊时，请点击页面上方「新导诊」。</text>
    </view>

    <view v-if="reply?.booking" class="receipt">
      <text class="section-title">预约编号 {{ reply.booking.id }}</text>
      <text>{{ reply.booking.doctorName }}　{{ reply.booking.date }} {{ reply.booking.timeSlot }}</text>
      <button class="primary" @tap="openBooking">查看挂号详情</button>
    </view>

    <view v-if="errorText" role="alert" class="error">{{ errorText }}</view>
    <text v-if="busy" class="working">导诊助手正在处理，请稍候…</text>

    <view v-if="!reply?.booking && reply?.state !== 'URGENT' && !pendingConfirmation" class="composer">
      <textarea v-if="!voiceMode" v-model="draft" auto-height :maxlength="800" :disabled="busy"
        placeholder="例如，咳嗽三天，今天开始有点发热" />
      <button v-else class="voice-hold" :class="{ recording }" hover-class="none"
        :disabled="busy || transcribing" @touchstart.stop.prevent="beginVoice"
        @touchend.stop.prevent="finishVoice" @touchcancel.stop.prevent="discardVoice">
        {{ transcribing ? '正在转写…' : recording ? '松手转成文字' : '按住说话' }}
      </button>
      <text v-if="voiceError" class="muted" role="alert">{{ voiceError }}</text>
      <text v-else-if="voiceNotice" class="muted" role="status">{{ voiceNotice }}</text>
      <view class="composer-actions">
        <!-- #ifdef MP-WEIXIN -->
        <button v-if="voiceAvailable" class="secondary" :disabled="busy || recording || transcribing"
          @tap="switchInputMode">{{ voiceMode ? '切换到文字' : '语音输入' }}</button>
        <!-- #endif -->
        <button v-if="!voiceMode" class="primary" :disabled="busy || !draft.trim()" @tap="send">发送</button>
      </view>
    </view>
    <button v-if="reply?.state !== 'URGENT'" class="manual" @tap="manualBooking">手动挂号</button>
  </view>
</template>

<script setup lang="ts">
import { onHide } from '@dcloudio/uni-app'
import { computed, onUnmounted, ref } from 'vue'
import {
  appointmentDetailUrl, confirmGatewayTriage, sendGatewayTriageMessage, transcribeGatewayTriageAudio,
} from '@/api/gateway-triage'
import type { BookingReply } from '@/api/gateway-triage'
import { DEMO_REGISTRATION_FEE_CNY } from '@/api/gateway-doctors'
import { confirmTriageAppointment, sendTriageMessage, triageDisplayText } from '@/api/patient'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { startTriageRecording } from './voice-recorder'
import { renderTriageRichText } from '@/utils/triage-rich-text'

const first = { role: 'agent', text: '你好。你哪里不舒服？可以说说症状和大概持续多久。' }
const history = ref([first])
const complaint = computed(() => history.value.find(message => message.role === 'patient')?.text)
const reply = ref<BookingReply>()
const draft = ref('')
const busy = ref(false)
const pendingConfirmation = ref(false)
const confirmationOpen = ref(false)
const selected = ref<number | string>()
const errorText = ref('')
const selectedSlot = computed(() => reply.value?.slots.find(slot => slot.slotId === selected.value))
const voiceAvailable = USE_UNIFIED_GATEWAY && typeof uni.getRecorderManager === 'function'
const voiceMode = ref(false)
const recording = ref(false)
const transcribing = ref(false)
const voiceError = ref('')
const voiceNotice = ref('')
let capture: ReturnType<typeof startTriageRecording> | undefined
let voiceAttempt = 0

function receive(result: BookingReply, text = result.text) {
  const recommendationId = result.recommendationId
    || (result.booking && result.sessionId === reply.value?.sessionId ? reply.value.recommendationId : undefined)
  history.value.push({ role: 'agent', text })
  reply.value = { ...result, recommendationId }
  selected.value = undefined
  pendingConfirmation.value = false
  confirmationOpen.value = false
}

function switchInputMode() {
  voiceMode.value = !voiceMode.value
  voiceError.value = ''
  voiceNotice.value = ''
}

function finishVoice() {
  capture?.stop()
}

function discardVoice() {
  capture?.cancel()
}

async function beginVoice() {
  if (!voiceMode.value || !voiceAvailable || busy.value || recording.value || transcribing.value || !canUseTriage()) return
  const attempt = ++voiceAttempt
  voiceError.value = ''
  voiceNotice.value = ''
  recording.value = true
  try {
    capture = startTriageRecording()
    const audio = await capture.audio
    if (attempt !== voiceAttempt || !audio) return
    capture = undefined
    recording.value = false
    if (audio.duration != null && audio.duration < 500) {
      voiceNotice.value = '录音太短，请按住按钮后再说话。'
      return
    }
    transcribing.value = true
    const text = await transcribeGatewayTriageAudio(audio.tempFilePath)
    if (attempt !== voiceAttempt) return
    const previous = draft.value
    const separator = previous && !/\s$/.test(previous) ? '\n' : ''
    const available = Math.max(0, 800 - previous.length - separator.length)
    if (available > 0) draft.value = previous + separator + text.slice(0, available)
    voiceMode.value = false
    voiceNotice.value = text.length > available ? '输入已接近 800 字上限，请核对保留下来的文字。' : '请核对转写文字，再点击发送。'
  } catch (error) {
    if (attempt !== voiceAttempt) return
    const message = error instanceof Error ? error.message : '语音识别失败。'
    voiceError.value = `${message}你也可以切换到文字输入。`
  } finally {
    if (attempt === voiceAttempt) {
      capture = undefined
      recording.value = false
      transcribing.value = false
    }
  }
}

function cancelVoice() {
  voiceAttempt++
  capture?.cancel()
  capture = undefined
  recording.value = false
  transcribing.value = false
}

onHide(cancelVoice)
onUnmounted(cancelVoice)

async function send() {
  const text = draft.value.trim()
  if (!text || busy.value || pendingConfirmation.value) return
  if (!canUseTriage()) return
  busy.value = true
  errorText.value = ''
  voiceNotice.value = ''
  try {
    const sessionId = reply.value?.sessionId
    if (USE_UNIFIED_GATEWAY) {
      const result = await sendGatewayTriageMessage(text, sessionId)
      history.value.push({ role: 'patient', text })
      receive(result)
    } else {
      const result = await sendTriageMessage(text, sessionId)
      history.value.push({ role: 'patient', text })
      receive(result, triageDisplayText(result))
    }
    draft.value = ''
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '发送失败，请重试'
  } finally {
    busy.value = false
  }
}

function selectSlot(slotId: number | string) {
  if (!busy.value && !pendingConfirmation.value) {
    selected.value = slotId
    confirmationOpen.value = false
  }
}

async function confirm() {
  const slot = selectedSlot.value
  const sessionId = reply.value?.sessionId
  if (!slot || !sessionId || busy.value || recording.value || transcribing.value) return
  if (!canUseTriage()) return
  if (!confirmationOpen.value && !pendingConfirmation.value) {
    confirmationOpen.value = true
    return
  }
  busy.value = true
  errorText.value = ''
  try {
    pendingConfirmation.value = true
    if (typeof slot.slotId === 'string') {
      receive(await confirmGatewayTriage(sessionId, slot.slotId))
    } else {
      const result = await confirmTriageAppointment(sessionId, slot.slotId)
      receive(result, triageDisplayText(result))
    }
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '未收到预约结果，请重试确认'
  } finally {
    busy.value = false
  }
}

function cancelConfirmation() {
  if (busy.value || pendingConfirmation.value) return
  confirmationOpen.value = false
}

function reset() {
  if (busy.value) return
  cancelVoice()
  voiceMode.value = false
  voiceError.value = ''
  voiceNotice.value = ''
  reply.value = undefined
  history.value = [first]
  draft.value = ''
  errorText.value = ''
  selected.value = undefined
  pendingConfirmation.value = false
  confirmationOpen.value = false
}

function openBooking() {
  if (reply.value?.booking) uni.navigateTo({ url: appointmentDetailUrl(reply.value.booking.id) })
}

function manualBooking() {
  if (USE_UNIFIED_GATEWAY && !canUseTriage()) return
  uni.navigateTo({ url: '/pages/doctors/list' })
}

function canUseTriage() {
  if (!USE_UNIFIED_GATEWAY || uni.getStorageSync(PATIENT_TOKEN_KEY)) return true
  errorText.value = '请登录后使用导诊或挂号服务。'
  uni.navigateTo({ url: '/pages/auth/index' })
  return false
}
</script>

<style scoped>
.page{width:100%;max-width:none;margin:0;box-sizing:border-box;padding:28rpx 28rpx calc(36rpx + env(safe-area-inset-bottom));color:var(--yn-teal-ink);background:var(--yn-canvas)}
.intro,.receipt,.options,.composer{margin-bottom:24rpx;padding:24rpx;background:var(--yn-paper);border:1px solid var(--yn-teal-border);border-radius:24rpx}
.intro{display:flex;align-items:flex-start;justify-content:space-between;gap:18rpx;background:var(--yn-teal)}
.heading,.section-title,.slot-name,.speaker,.message,.muted,.subheading,.working{display:block}
.heading{font-size:40rpx;font-weight:800}.section-title{font-size:30rpx;font-weight:750;margin-bottom:16rpx}
.subheading,.muted{font-size:23rpx;color:var(--yn-muted);line-height:1.55;margin-top:8rpx}
.bubble{margin:16rpx 48rpx 16rpx 0;padding:22rpx;border-radius:24rpx;background:var(--yn-paper)}
.bubble.patient{margin:16rpx 0 16rpx 48rpx;background:var(--yn-teal-light)}
.speaker{font-size:21rpx;font-weight:700;color:var(--yn-teal-ink);margin-bottom:8rpx}
.message{white-space:pre-wrap;line-height:1.65;font-size:28rpx;overflow-wrap:anywhere}
.rich-message{white-space:normal}
.rich-message :deep(.triage-paragraph){display:block;margin:0 0 14rpx;line-height:1.65}
.rich-message :deep(.triage-paragraph:last-child){margin-bottom:0}
.rich-message :deep(.triage-bold){font-weight:800;color:var(--yn-ink)}
.rich-message :deep(.triage-list){display:block;margin:0 0 14rpx;padding-left:34rpx}
.rich-message :deep(.triage-list-item){display:list-item;margin:6rpx 0;line-height:1.6}
.options,.receipt,.composer{margin-top:22rpx}
.slot{display:flex;align-items:center;justify-content:space-between;gap:12rpx;margin:12rpx 0;padding:18rpx;border:2rpx solid var(--yn-teal-border);border-radius:16rpx}
.slot.selected{border-color:var(--yn-teal-mark);background:var(--yn-neutral)}
.slot-name{font-size:27rpx;font-weight:700}.remaining{color:var(--yn-teal-ink);font-size:23rpx;white-space:nowrap}
.slot-meta{display:flex;flex-wrap:wrap;align-items:center;gap:16rpx;margin-top:8rpx}
.slot-meta .muted{margin-top:0}
.slot-fee{color:#B17A3B;font-size:22rpx;font-weight:700;white-space:nowrap}
.confirmation-panel{margin-top:20rpx;padding:20rpx;border:1rpx solid var(--yn-teal-border);border-radius:16rpx;background:var(--yn-teal-light)}
.confirmation-title{display:block;margin-bottom:12rpx;font-size:27rpx;font-weight:750}
.confirmation-fee{display:block;margin-top:10rpx;color:#B17A3B;font-size:25rpx;font-weight:700}
.confirmation-actions{display:flex;align-items:center;gap:14rpx;margin-top:12rpx}
.confirmation-actions .primary{flex:1;margin:0}
.confirmation-actions .secondary{flex:1}
.composer textarea{width:100%;min-height:75rpx;line-height:1.5;font-size:28rpx}
.composer textarea{box-sizing:border-box;padding:14rpx}
.composer-actions{display:flex;gap:16rpx;margin-top:16rpx}
.composer-actions button{flex:1;min-width:0;margin:0}
.voice-hold{background:var(--yn-teal-light);color:var(--yn-ink);font-size:28rpx;font-weight:650;touch-action:none;user-select:none}
.voice-hold.recording{background:var(--yn-accent);color:var(--yn-accent-ink)}
.primary,.secondary,.manual{border-radius:16rpx;font-size:25rpx}
.primary{background:var(--yn-accent);color:var(--yn-accent-ink);margin-top:16rpx}.primary[disabled]{background:var(--yn-teal);color:var(--yn-teal-text)}
.secondary,.manual{background:var(--yn-hover);color:var(--yn-teal-ink)}.secondary{margin:0;flex:none}
.error{margin:14rpx 0;padding:18rpx;background:#ffefea;color:#9a3a30;border-radius:15rpx}
.working{margin:18rpx 0;color:var(--yn-teal-ink)}
.urgent{margin:22rpx 0;padding:22rpx;border:2rpx solid #d78e80;border-radius:16rpx;background:#fff6f3;color:#512c27}
.urgent-title{display:block;color:#8c3528;font-size:30rpx;font-weight:750}
.urgent-copy{display:block;margin-top:10rpx;font-size:25rpx;line-height:1.6}

.primary:active:not([disabled]) {
  background: var(--yn-accent-hover);
}

/* PUMCH mini-program visual alignment */
.page { color: var(--yn-ink); background: var(--yn-canvas); }
.hero, .top-card, .intro {
  color: var(--yn-ink);
  background: #fff !important;
  border: 1rpx solid var(--yn-line);
  border-radius: 12rpx;
  box-shadow: none;
}
.title, .heading, .section-title, .sheet-title, .picker-title, .block-title,
.summary-title, .group-title, .task-title, .plan-name, .medicine-name,
.patient-name, .empty-title, .slot-name, .warning-title {
  color: var(--yn-ink);
}
.eyebrow, .tag, .section-tag, .section-index, .picker-tag, .section-label {
  color: var(--yn-teal-mark);
}
.card, .guide, .result, .result-card, .section, .flow-card, .topic,
.warning-item, .empty, .state, .tips, .loading-card, .empty-card,
.medicine-card, .prescription-picker, .hint-card, .receipt, .options,
.composer, .ai-note, .summary-card, .block, .task-group, .task-card,
.plan-card, .doctor-note, .quick, .recommend {
  border: 1rpx solid var(--yn-line);
  border-radius: 12rpx;
  box-shadow: none;
}
button { border-radius: 6rpx; }
input, textarea {
  border: 1rpx solid #CFD8D2;
  border-radius: 6rpx;
  background: #fff;
  color: var(--yn-ink);
}
.primary, .send, .submit, .print-button, .confirm, .report-btn {
  border: 1rpx solid var(--yn-accent);
  border-radius: 6rpx;
  background: var(--yn-accent) !important;
  color: var(--yn-accent-ink) !important;
}
.secondary, .manual, .back-button, .action, .quick {
  border: 1rpx solid var(--yn-teal-mark);
  border-radius: 6rpx;
  background: #fff !important;
  color: var(--yn-teal-mark) !important;
}
.ai .bubble, .bubble, .related text, .doctor-note, .summary-card, .block,
.hint-card, .form-guide, .usage-box, .missed, .result-actions {
  border: 1rpx solid var(--yn-line);
  border-radius: 10rpx;
  background: #fff;
  color: var(--yn-ink);
}
.user .bubble, .bubble.patient {
  border-color: #A9CDB8;
  background: #EAF3ED;
  color: var(--yn-ink);
}
.slot, .task-card, .plan-card, .prescription-item, .report-item,
.indicator-item, .medicine-card, .topic {
  border: 1rpx solid var(--yn-line);
  border-radius: 8rpx;
  background: #fff;
}
.slot.selected, .options text.active {
  border-color: var(--yn-teal-mark);
  background: var(--yn-teal-mark);
  color: #fff;
}
.slot.selected .slot-name, .slot.selected .remaining {
  color: #fff;
}
.status.confirmed, .status.processed, .rx-status.ready, .report-status.done,
.result-badge, .period-filter.active {
  border-color: var(--yn-teal-mark);
  background: var(--yn-teal-mark);
  color: #fff;
}
.progress i { background: var(--yn-teal-mark); }
.composer {
  border-top: 1rpx solid var(--yn-line);
  border-radius: 10rpx 10rpx 0 0;
  box-shadow: none;
}
.empty-icon, .loading-icon, .report-icon, .rx-icon, .medicine-no,
.group-icon, .plan-icon, .summary-icon, .hint-icon, .advice-icon,
.alarm, .patient-avatar {
  border-radius: 50%;
}
.info-row, .meta-line, .advice-row, .confirm-row, .sheet-head {
  border-color: var(--yn-line);
}

/* PUMCH visual treatment. Keeps page structure and content intact. */
.page {
  --yn-canvas: #FFFFFF;
  --yn-paper: #FFFFFF;
  --yn-ink: #202621;
  --yn-muted: #4D5751;
  --yn-subtle: #4D5751;
  --yn-line: #D5DAD6;
  --yn-rail: #EEF0EE;
  --yn-neutral: #F2F4F2;
  --yn-hover: #F7F8F7;
  --yn-teal-light: #E8F2EC;
  --yn-teal: #477F6B;
  --yn-teal-strong: #E8F2EC;
  --yn-teal-border: #D5DAD6;
  --yn-teal-mark: #477F6B;
  --yn-teal-ink: #202621;
  --yn-teal-text: #477F6B;
  --yn-focus: #477F6B;
  --yn-accent: #477F6B;
  --yn-accent-hover: #3B6F5D;
  --yn-accent-ink: #FFFFFF;
  --yn-radius-card: 8rpx;
  --yn-radius-dialog: 10rpx;
  --yn-edge: inset 0 0 0 1rpx #D5DAD6;
  --yn-floating-shadow: none;
  color: #202621;
  background: #FFFFFF;
}

.hero, .top-card, .intro {
  color: #202621;
  background: #FFFFFF;
  border: 1rpx solid #D5DAD6;
  border-radius: 12rpx;
  box-shadow: none;
}

.title, .heading, .section-title, .sheet-title, .picker-title,
.block-title, .summary-title, .group-title, .task-title, .plan-name,
.medicine-name, .patient-name, .empty-title, .slot-name, .warning-title {
  color: #202621;
}

.sub, .answer, .desc, .section-desc, .task-sub, .task-purpose,
.plan-meta, .plan-tip, .report-time, .picker-tip, .muted, .subheading {
  color: #4D5751;
}

.eyebrow, .tag, .section-tag, .section-index, .picker-tag, .section-label {
  color: #477F6B;
}

.card, .guide, .result, .result-card, .section, .flow-card, .topic,
.empty, .state, .tips, .loading-card, .empty-card, .medicine-card,
.prescription-picker, .hint-card, .receipt, .options, .composer,
.ai-note, .summary-card, .block, .task-group, .task-card, .plan-card,
.doctor-note, .quick, .recommend, .overview > view, .report-picker {
  border-color: #D5DAD6;
  border-radius: 12rpx;
  box-shadow: none;
}

input, textarea {
  border-color: #D5DAD6;
  border-radius: 10rpx;
  background: #FFFFFF;
  color: #202621;
}

button {
  border-radius: 10rpx;
}

.primary, .send, .submit, .print-button, .confirm, .report-btn {
  border-color: #477F6B;
  border-radius: 10rpx;
  background: #477F6B !important;
  color: #FFFFFF !important;
}

.secondary, .manual, .back-button, .action, .quick {
  border-color: #477F6B;
  border-radius: 10rpx;
  background: #FFFFFF !important;
  color: #477F6B !important;
}

.ai .bubble, .bubble, .related text, .doctor-note, .summary-card,
.block, .hint-card, .form-guide, .usage-box, .missed, .result-actions {
  border-color: #D5DAD6;
  border-radius: 10rpx;
  background: #FFFFFF;
  color: #202621;
}

.user .bubble, .bubble.patient {
  border-color: #B8D8C6;
  background: #E8F2EC;
  color: #202621;
}

.slot, .task-card, .plan-card, .prescription-item, .report-item,
.indicator-item, .medicine-card, .topic {
  border-color: #D5DAD6;
  border-radius: 10rpx;
  background: #FFFFFF;
}

.slot.selected, .options text.active, .status.confirmed, .status.processed,
.rx-status.ready, .report-status.done, .result-badge, .period-filter.active {
  border-color: #477F6B;
  background: #477F6B;
  color: #FFFFFF;
}

.slot.selected .slot-name, .slot.selected .remaining {
  color: #FFFFFF;
}

.progress i {
  background: #477F6B;
}

.composer {
  border-color: #D5DAD6;
  border-radius: 10rpx 10rpx 0 0;
  box-shadow: none;
}

.info-row, .meta-line, .advice-row, .confirm-row, .sheet-head {
  border-color: #D5DAD6;
}

/* Preserve urgent and abnormal state colors. */
.result-card.danger {
  border-color: #E8B2AA;
  background: #FFF2F0;
}

</style>
