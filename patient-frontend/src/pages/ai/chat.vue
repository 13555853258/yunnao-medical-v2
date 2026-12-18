<template>
  <view class="page safe-bottom">
    <view class="top-card">
      <text class="eyebrow">AI HEALTH ASSISTANT</text>
      <text class="title">AI 健康顾问</text>
      <text class="sub">可以咨询就医流程、常见健康问题，也可以让 AI 结合你的就诊记录给建议。</text>
    </view>

    <view class="quick-list">
      <text v-for="item in quickQuestions" :key="item" class="quick" @tap="askQuick(item)">{{ item }}</text>
    </view>

    <scroll-view class="messages" scroll-y :scroll-into-view="lastMessageId">
      <view v-for="(msg, index) in messages" :id="`msg-${index}`" :key="index" class="message" :class="msg.role">
        <view class="bubble">
          <text>{{ msg.content }}<text v-if="msg.streaming" class="stream-cursor">▋</text></text>
          <view v-if="msg.related?.length" class="related">
            <text v-for="q in msg.related" :key="q" @tap="askQuick(q)">{{ q }}</text>
          </view>
          <view v-if="msg.departmentId" class="recommend" @tap="openDepartment(msg.departmentId)">推荐科室：{{ msg.department }}，点击查看医生 ›</view>
        </view>
      </view>
      <view v-if="loading" id="loading" class="message ai"><view class="bubble loading">正在连接 AI 服务并分析问题...</view></view>
    </scroll-view>

    <view class="composer">
      <input v-model="question" class="input" confirm-type="send" placeholder="输入你想咨询的问题" @confirm="send" />
      <button class="send" :loading="loading || streaming" :disabled="loading || streaming" @tap="send">发送</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { onLoad } from '@dcloudio/uni-app'
import { showError } from '@/utils/request'
import { usePatientAiStore } from '@/stores/ai'

const aiStore = usePatientAiStore()
const { messages, loading, streaming } = storeToRefs(aiStore)
const question = ref('')
const lastMessageId = ref('')
const quickQuestions = ['发烧咳嗽应该挂什么科？', '胃痛反酸怎么办？', '高血压平时注意什么？']

function scrollBottom() {
  nextTick(() => {
    lastMessageId.value = loading.value ? 'loading' : `msg-${messages.value.length - 1}`
  })
}
function askQuick(text: string) {
  question.value = text
  send()
}
async function send() {
  const text = question.value.trim()
  if (!text || loading.value || streaming.value) return
  question.value = ''
  scrollBottom()
  try {
    await aiStore.ask(text)
  } catch (error) {
    showError(error)
  } finally {
    scrollBottom()
  }
}
function openDepartment(id: number) {
  uni.navigateTo({ url: `/pages/doctors/list?departmentId=${id}` })
}

watch(() => messages.value.map(item => item.content.length).join(','), scrollBottom)
onLoad((query) => {
  const q = query?.question ? decodeURIComponent(String(query.question)) : ''
  if (q) {
    question.value = q
    send()
  }
})
</script>

<style scoped>
.page{min-height:100vh;background:var(--yn-canvas);padding:24rpx 24rpx 150rpx;box-sizing:border-box}.top-card{padding:36rpx 32rpx;border-radius:34rpx;background:var(--yn-teal);color:var(--yn-teal-ink);box-shadow:none}.eyebrow,.title,.sub{display:block}.eyebrow{font-size:18rpx;letter-spacing:4rpx;opacity:.72}.title{margin-top:14rpx;font-size:44rpx;font-weight:850}.sub{margin-top:14rpx;font-size:24rpx;line-height:1.65;opacity:.86}.quick-list{display:flex;gap:14rpx;overflow-x:auto;margin:24rpx 0}.quick{white-space:nowrap;padding:14rpx 20rpx;border-radius:999rpx;background:var(--yn-paper);color:var(--yn-teal-ink);font-size:23rpx;box-shadow:none}.messages{height:calc(100vh - 420rpx)}.message{display:flex;margin:18rpx 4rpx}.message.user{justify-content:flex-end}.message.ai{justify-content:flex-start}.bubble{max-width:78%;padding:22rpx 24rpx;border-radius:26rpx;font-size:27rpx;line-height:1.65;box-shadow:none}.ai .bubble{background:var(--yn-paper);color:var(--yn-teal-ink);border-top-left-radius:8rpx}.user .bubble{background:var(--yn-teal-strong);color:var(--yn-teal-ink);border-top-right-radius:8rpx}.loading{color:var(--yn-muted)}.related{display:flex;flex-direction:column;gap:10rpx;margin-top:18rpx}.related text{padding:12rpx 16rpx;border-radius:18rpx;background:var(--yn-neutral);color:var(--yn-teal-ink);font-size:23rpx}.recommend{margin-top:18rpx;padding:16rpx;border-radius:18rpx;background:var(--yn-neutral);color:var(--yn-teal-ink);font-size:24rpx}.composer{position:fixed;left:24rpx;right:24rpx;bottom:24rpx;padding:18rpx;display:flex;gap:16rpx;border-radius:30rpx;background:var(--yn-paper);box-shadow:none;padding-bottom:calc(18rpx + env(safe-area-inset-bottom))}.input{flex:1;height:76rpx;padding:0 24rpx;border-radius:22rpx;background:var(--yn-hover);color:var(--yn-teal-ink);font-size:27rpx}.send{width:136rpx;height:76rpx;line-height:76rpx;border-radius:22rpx;background:var(--yn-accent);color:var(--yn-accent-ink);font-size:27rpx;font-weight:800}
.stream-cursor{display:inline-block;margin-left:3rpx;color:var(--yn-teal-ink);animation:blink .75s steps(2,start) infinite}@keyframes blink{50%{opacity:0}}
</style>

