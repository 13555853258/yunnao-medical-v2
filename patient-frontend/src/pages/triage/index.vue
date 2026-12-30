<template>
  <view class="page" :class="{ 'voice-mode': voiceMode }">
    <view v-if="collapsed" class="new-triage-bar">
      <button class="new-triage" aria-label="新导诊" :disabled="busy" @tap="reset">
        <image src="/static/icons/care/new-chat.svg" mode="aspectFit" aria-hidden="true" />
        <!-- #ifdef MP-WEIXIN -->
        <text>新导诊</text>
        <!-- #endif -->
      </button>
    </view>
    <view class="intro-wrap" :class="{ collapsed }" :aria-hidden="collapsed">
      <view class="intro">
        <view>
          <text class="heading">AI 导诊</text>
          <text class="subheading">描述症状，查询出诊医生，选择时段后确认预约。</text>
        </view>
        <button class="secondary" :disabled="busy || collapsed" @tap="reset">新导诊</button>
      </view>
    </view>

    <view v-for="(message, index) in history" :key="index" class="bubble" :class="message.role">
      <text class="speaker">{{ message.role === 'patient' ? '你' : '导诊助手' }}</text>
      <rich-text v-if="message.role === 'agent'" class="message rich-message" :nodes="renderTriageRichText(message.text)" />
      <text v-else selectable class="message">{{ message.text }}</text>
    </view>

    <view v-if="thinking" class="bubble agent thinking" role="status" aria-live="polite">
      <image src="/static/icons/reasoning.svg" class="reasoning-icon" mode="aspectFit" aria-hidden="true" />
      <text>正在思考...</text>
    </view>

    <view v-else-if="reply?.department && !reply.booking" class="options">
      <text class="section-title">{{ reply.department.name }}可预约时段</text>
      <text v-if="!reply.slots.length" class="muted">当前没有可预约时段。可以补充其他就诊日期。</text>
      <view v-for="slot in reply.slots" :key="slot.slotId" class="slot" :class="{ selected: selected === slot.slotId }"
        @tap="selectSlot(slot.slotId)">
        <view>
          <text class="slot-name">{{ slot.doctorName }} {{ slot.title || '' }}</text>
          <view class="slot-meta">
            <text class="muted">{{ slot.date }}　{{ slot.timeSlot }}</text>
            <text v-if="slot.registrationFeeCents != null" class="slot-fee">挂号费 {{ registrationFeeText(slot.registrationFeeCents) }}</text>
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
        <text class="confirmation-fee">挂号费 {{ registrationFeeText(selectedSlot.registrationFeeCents) || "暂未提供" }}</text>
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
    <text v-if="busy && pendingConfirmation" class="working" role="status">正在确认预约…</text>

    <view v-if="reply?.state !== 'URGENT'" class="triage-footer">
      <view v-if="!reply?.booking && !pendingConfirmation" class="composer">
        <textarea v-if="!voiceMode" v-model="draft" auto-height :maxlength="800" :disabled="busy"
          :placeholder="inputPlaceholder" />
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
      <button class="manual" @tap="manualBooking">手动挂号</button>
    </view>
    <view id="triage-tail" aria-hidden="true" />
  </view>
</template>

<script setup lang="ts">
import { onHide } from '@dcloudio/uni-app'
import { computed, onUnmounted, ref, watch } from 'vue'
import {
  appointmentDetailUrl, confirmGatewayTriage, sendGatewayTriageMessage, transcribeGatewayTriageAudio,
} from '@/api/gateway-triage'
import type { BookingReply } from '@/api/gateway-triage'
import { confirmTriageAppointment, sendTriageMessage, triageDisplayText } from '@/api/patient'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { startTriageRecording } from './voice-recorder'
import { renderTriageRichText } from '@/utils/triage-rich-text'
import { registrationFeeText } from '@/utils/registration-fee'

const first = { role: 'agent', text: '你好。你哪里不舒服？可以说说症状和大概持续多久。' }
const history = ref([first])
const complaint = computed(() => history.value.find(message => message.role === 'patient')?.text)
const reply = ref<BookingReply>()
const draft = ref('')
const busy = ref(false)
const pendingConfirmation = ref(false)
const thinking = computed(() => busy.value && !pendingConfirmation.value)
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

const collapsed = computed(() => history.value.length > 1)
const inputPlaceholder = computed(() => {
  if (!collapsed.value) return '例如，咳嗽三天，今天开始有点发热'
  if (reply.value?.state === 'NO_SLOTS') return '请换个就诊日期，例如明天或下周一'
  if (reply.value?.state === 'SELECT_SLOT') return '想换个时间？请输入其他就诊日期'
  return '请回答上面的问题，或补充其他信息'
})

watch(busy, sending => {
  uni.pageScrollTo({ selector: '#triage-tail', duration: sending ? 0 : 160 })
}, { flush: 'post' })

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
  const original = draft.value
  const text = original.trim()
  if (!text || busy.value || pendingConfirmation.value) return
  if (!canUseTriage()) return
  busy.value = true
  errorText.value = ''
  voiceNotice.value = ''
  history.value.push({ role: 'patient', text })
  draft.value = ''
  try {
    const sessionId = reply.value?.sessionId
    if (USE_UNIFIED_GATEWAY) {
      const result = await sendGatewayTriageMessage(text, sessionId)
      receive(result)
    } else {
      const result = await sendTriageMessage(text, sessionId)
      receive(result, triageDisplayText(result))
    }
  } catch (error) {
    history.value.pop()
    draft.value = original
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
      const result = await confirmGatewayTriage(sessionId, slot.slotId)
      receive(result)
      if (result.booking) uni.showToast({ title: '预约并缴费成功', icon: 'success' })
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
  uni.pageScrollTo({ scrollTop: 0, duration: 0 })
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

<style scoped src="./triage-index-style.css"></style>
