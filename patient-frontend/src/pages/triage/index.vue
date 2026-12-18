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
      <text selectable class="message">{{ message.text }}</text>
    </view>

    <view v-if="reply?.department && !reply.booking" class="options">
      <text class="section-title">{{ reply.department.name }} · 可预约时段</text>
      <text v-if="!reply.slots.length" class="muted">当前没有可预约时段。可以补充其他就诊日期。</text>
      <view v-for="slot in reply.slots" :key="slot.slotId" class="slot" :class="{ selected: selected === slot.slotId }"
        @tap="selectSlot(slot.slotId)">
        <view>
          <text class="slot-name">{{ slot.doctorName }} {{ slot.title || '' }}</text>
          <text class="muted">{{ slot.date }} · {{ slot.timeSlot }}</text>
        </view>
        <text class="remaining">余 {{ slot.remaining }} 号</text>
      </view>
      <button v-if="selectedSlot" class="primary" :loading="busy" :disabled="busy" @tap="confirm">
        {{ pendingConfirmation ? '重试确认' : '确认挂号' }}
      </button>
    </view>

    <view v-if="reply?.booking" class="receipt">
      <text class="section-title">预约编号 {{ reply.booking.id }}</text>
      <text>{{ reply.booking.doctorName }} · {{ reply.booking.date }} {{ reply.booking.timeSlot }}</text>
      <button class="primary" @tap="openBooking">查看挂号详情</button>
    </view>

    <view v-if="errorText" role="alert" class="error">{{ errorText }}</view>
    <text v-if="busy" class="working">导诊助手正在处理，请稍候…</text>

    <view v-if="!reply?.booking && !pendingConfirmation" class="composer">
      <textarea v-model="draft" auto-height :maxlength="800" :disabled="busy"
        placeholder="例如，咳嗽三天，今天开始有点发热" />
      <button class="primary" :disabled="busy || !draft.trim()" @tap="send">发送</button>
    </view>
    <button class="manual" @tap="manualBooking">手动挂号</button>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { confirmTriageAppointment, sendTriageMessage } from '@/api/patient'
import type { TriageReply } from '@/api/patient'

const first = { role: 'agent', text: '你好。你哪里不舒服？可以说说症状和大概持续多久。' }
const history = ref([first])
const reply = ref<TriageReply>()
const draft = ref('')
const busy = ref(false)
const pendingConfirmation = ref(false)
const selected = ref<number>()
const errorText = ref('')
const selectedSlot = computed(() => reply.value?.slots.find(slot => slot.slotId === selected.value))

function receive(result: TriageReply) {
  history.value.push({ role: 'agent', text: result.text })
  reply.value = result
  selected.value = undefined
  pendingConfirmation.value = false
}

async function send() {
  const text = draft.value.trim()
  if (!text || busy.value || pendingConfirmation.value) return
  busy.value = true
  errorText.value = ''
  try {
    const result = await sendTriageMessage(text, reply.value?.sessionId)
    history.value.push({ role: 'patient', text })
    receive(result)
    draft.value = ''
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '发送失败，请重试'
  } finally {
    busy.value = false
  }
}

function selectSlot(slotId: number) {
  if (!busy.value && !pendingConfirmation.value) selected.value = slotId
}

async function confirm() {
  const slot = selectedSlot.value
  const sessionId = reply.value?.sessionId
  if (!slot || !sessionId || busy.value) return
  busy.value = true
  if (!pendingConfirmation.value) {
    const accepted = await new Promise<boolean>(resolve => uni.showModal({
      confirmColor: '#8D452F',
      title: '确认挂号',
      content: `${slot.doctorName} · ${slot.date} ${slot.timeSlot}`,
      confirmText: '确认预约',
      success: result => resolve(result.confirm),
      fail: () => resolve(false),
    }))
    if (!accepted) {
      busy.value = false
      return
    }
  }
  pendingConfirmation.value = true
  errorText.value = ''
  try {
    receive(await confirmTriageAppointment(sessionId, slot.slotId))
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '未收到预约结果，请重试确认'
  } finally {
    busy.value = false
  }
}

function reset() {
  if (busy.value) return
  reply.value = undefined
  history.value = [first]
  draft.value = ''
  errorText.value = ''
  selected.value = undefined
  pendingConfirmation.value = false
}

function openBooking() {
  if (reply.value?.booking) uni.navigateTo({ url: `/pages/registrations/detail?id=${reply.value.booking.id}` })
}

function manualBooking() {
  uni.navigateTo({ url: '/pages/doctors/list' })
}
</script>

<style scoped>
.page{max-width:760px;margin:0 auto;padding:28rpx 28rpx calc(36rpx + env(safe-area-inset-bottom));color:var(--yn-teal-ink);background:var(--yn-canvas)}
.intro,.receipt,.options,.composer{margin-bottom:24rpx;padding:24rpx;background:var(--yn-paper);border:1px solid var(--yn-teal-border);border-radius:24rpx}
.intro{display:flex;align-items:flex-start;justify-content:space-between;gap:18rpx;background:var(--yn-teal)}
.heading,.section-title,.slot-name,.speaker,.message,.muted,.subheading,.working{display:block}
.heading{font-size:40rpx;font-weight:800}.section-title{font-size:30rpx;font-weight:750;margin-bottom:16rpx}
.subheading,.muted{font-size:23rpx;color:var(--yn-muted);line-height:1.55;margin-top:8rpx}
.bubble{margin:16rpx 48rpx 16rpx 0;padding:22rpx;border-radius:24rpx;background:var(--yn-paper)}
.bubble.patient{margin:16rpx 0 16rpx 48rpx;background:var(--yn-teal-light)}
.speaker{font-size:21rpx;font-weight:700;color:var(--yn-teal-ink);margin-bottom:8rpx}
.message{white-space:pre-wrap;line-height:1.65;font-size:28rpx;overflow-wrap:anywhere}
.options,.receipt,.composer{margin-top:22rpx}
.slot{display:flex;align-items:center;justify-content:space-between;gap:12rpx;margin:12rpx 0;padding:18rpx;border:2rpx solid var(--yn-teal-border);border-radius:16rpx}
.slot.selected{border-color:var(--yn-teal-mark);background:var(--yn-neutral)}
.slot-name{font-size:27rpx;font-weight:700}.remaining{color:var(--yn-teal-ink);font-size:23rpx;white-space:nowrap}
.composer textarea{width:100%;min-height:75rpx;line-height:1.5;font-size:28rpx}
.primary,.secondary,.manual{border-radius:16rpx;font-size:25rpx}
.primary{background:var(--yn-accent);color:var(--yn-accent-ink);margin-top:16rpx}.primary[disabled]{background:var(--yn-teal);color:var(--yn-teal-text)}
.secondary,.manual{background:var(--yn-hover);color:var(--yn-teal-ink)}.secondary{margin:0;flex:none}
.error{margin:14rpx 0;padding:18rpx;background:#ffefea;color:#9a3a30;border-radius:15rpx}
.working{margin:18rpx 0;color:var(--yn-teal-ink)}

.primary:active:not([disabled]) {
  background: var(--yn-accent-hover);
}
</style>
