<template>
  <view class="page safe-bottom">
    <view class="top-card">
      <text class="title">AI 健康顾问</text>
      <text class="sub">咨询就医流程和常见健康问题。</text>
    </view>

    <view class="quick-list">
      <text v-for="item in quickQuestions" :key="item" class="quick" @tap="askQuick(item)">{{ item }}</text>
    </view>

    <scroll-view class="messages" scroll-y :scroll-into-view="lastMessageId">
      <view v-for="(msg, index) in messages" :id="`msg-${index}`" :key="index" class="message" :class="msg.role">
        <view class="bubble">
          <text>{{ msg.content }}<text v-if="msg.streaming" class="stream-cursor">正在回答</text></text>
          <view v-if="msg.related?.length" class="related">
            <text v-for="q in msg.related" :key="q" @tap="askQuick(q)">{{ q }}</text>
          </view>
          <view v-if="msg.departmentId" class="recommend" @tap="openDepartment(msg.departmentId)"><text>推荐科室：{{ msg.department }}，点击查看医生</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
          <view v-if="msg.turnId" class="feedback">
            <button size="mini" :class="{ selected: msg.feedback === 'GOOD' }" @tap="rate(msg.turnId, 'GOOD')">有帮助</button>
            <button size="mini" :class="{ selected: msg.feedback === 'BAD' }" @tap="rate(msg.turnId, 'BAD')">没帮助</button>
          </view>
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
import { useAuthStore } from '@/stores/auth'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

const aiStore = usePatientAiStore()
const auth = useAuthStore()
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
  if (USE_UNIFIED_GATEWAY && !auth.isLoggedIn()) {
    uni.navigateTo({ url: '/pages/auth/index' })
    return
  }
  question.value = ''
  scrollBottom()
  try {
    await aiStore.ask(text)
  } catch (error) {
    if (USE_UNIFIED_GATEWAY && !question.value) question.value = text
    showError(error)
  } finally {
    scrollBottom()
  }
}
async function rate(id: string, value: 'GOOD' | 'BAD') {
  try { await aiStore.rate(id, value) } catch (error) { showError(error) }
}
function openDepartment(id: number) {
  uni.navigateTo({ url: `/pages/doctors/list?departmentId=${id}` })
}

watch(() => messages.value.map(item => item.content.length).join(','), scrollBottom)
onLoad(async (query) => {
  if (USE_UNIFIED_GATEWAY) {
    try { await aiStore.restoreHistory() } catch (error) { showError(error) }
  }
  const q = query?.question ? decodeURIComponent(String(query.question)) : ''
  if (q) {
    question.value = q
    send()
  }
})
</script>

<style scoped>
.feedback { display: flex; gap: 12rpx; margin-top: 12rpx; }
.feedback button { margin: 0; }
.feedback .selected { color: var(--yn-teal-ink); background: var(--yn-teal-light); }
.page{min-height:100vh;background:var(--yn-canvas);padding:24rpx 24rpx 150rpx;box-sizing:border-box}.top-card{padding:36rpx 32rpx;border-radius:34rpx;background:var(--yn-teal);color:var(--yn-teal-ink);box-shadow:none}.eyebrow,.title,.sub{display:block}.eyebrow{font-size:18rpx;letter-spacing:4rpx;opacity:.72}.title{margin-top:14rpx;font-size:44rpx;font-weight:850}.sub{margin-top:14rpx;font-size:24rpx;line-height:1.65;opacity:.86}.quick-list{display:flex;gap:14rpx;overflow-x:auto;margin:24rpx 0}.quick{white-space:nowrap;padding:14rpx 20rpx;border-radius:999rpx;background:var(--yn-paper);color:var(--yn-teal-ink);font-size:23rpx;box-shadow:none}.messages{height:calc(100vh - 420rpx)}.message{display:flex;margin:18rpx 4rpx}.message.user{justify-content:flex-end}.message.ai{justify-content:flex-start}.bubble{max-width:78%;padding:22rpx 24rpx;border-radius:26rpx;font-size:27rpx;line-height:1.65;box-shadow:none}.ai .bubble{background:var(--yn-paper);color:var(--yn-teal-ink);border-top-left-radius:8rpx}.user .bubble{background:var(--yn-teal-strong);color:var(--yn-teal-ink);border-top-right-radius:8rpx}.loading{color:var(--yn-muted)}.related{display:flex;flex-direction:column;gap:10rpx;margin-top:18rpx}.related text{padding:12rpx 16rpx;border-radius:18rpx;background:var(--yn-neutral);color:var(--yn-teal-ink);font-size:23rpx}.recommend{margin-top:18rpx;padding:16rpx;border-radius:18rpx;background:var(--yn-neutral);color:var(--yn-teal-ink);font-size:24rpx}.composer{position:fixed;left:24rpx;right:24rpx;bottom:24rpx;padding:18rpx;display:flex;gap:16rpx;border-radius:30rpx;background:var(--yn-paper);box-shadow:none;padding-bottom:calc(18rpx + env(safe-area-inset-bottom))}.input{flex:1;height:76rpx;padding:0 24rpx;border-radius:22rpx;background:var(--yn-hover);color:var(--yn-teal-ink);font-size:27rpx}.send{width:136rpx;height:76rpx;line-height:76rpx;border-radius:22rpx;background:var(--yn-accent);color:var(--yn-accent-ink);font-size:27rpx;font-weight:800}
.recommend{display:flex;align-items:center;gap:8rpx}.care-chevron{width:22rpx;height:22rpx;flex:none;display:block}.stream-cursor{display:inline-block;margin-left:8rpx;color:var(--yn-muted);font-size:22rpx}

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

