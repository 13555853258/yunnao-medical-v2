<template>
  <div class="ca-card assistant-chat-card">
    <div class="ca-card-head chat-card-head">
      <div>
        <h2>和 AI 助手说说你想做什么</h2>
        <p>普通问题直接回答；需要调用功能时，会先显示参数并等你允许。</p>
      </div>
      <div class="chat-head-actions">
        <CaHelpTip label="对话助手说明" :text="CHAT_HELP_TEXT" />
        <el-button
          class="chat-reset-btn"
          size="small"
          plain
          :disabled="isResetDisabled"
          @click="resetConversation"
        >重置对话</el-button>
      </div>
    </div>

    <div class="chat-context">
      <div class="chat-context-field">
        <label class="chat-field-label" for="assistant-chat-patient-id">患者编号（选填）</label>
        <el-input
          id="assistant-chat-patient-id"
          v-model="patientIdInput"
          maxlength="64"
          placeholder="例如 P10001"
          aria-label="患者编号（选填）"
          :disabled="sending"
          @input="handleContextChange"
        />
      </div>
      <div class="chat-context-field">
        <label class="chat-field-label" for="assistant-chat-encounter-no">住院号（必填）</label>
        <el-input
          id="assistant-chat-encounter-no"
          v-model="encounterNoInput"
          maxlength="64"
          placeholder="例如 ENC_20261226_0001"
          aria-label="住院号（必填）"
          :disabled="sending"
          @input="handleContextChange"
        />
      </div>
    </div>

    <div
      ref="logEl"
      class="chat-log"
      role="log"
      aria-live="polite"
      aria-label="AI 对话记录"
    >
      <div v-if="entries.length === 0" class="chat-empty">
        <p class="chat-empty-title">直接问病情，或者让 AI 助手帮你整理资料、写文书初稿。</p>
        <p class="ca-meta chat-empty-hint">可以试试这样问：</p>
        <div class="chat-quick-prompts">
          <button
            v-for="prompt in QUICK_PROMPTS"
            :key="prompt"
            type="button"
            class="chat-quick-prompt"
            :disabled="sending"
            @click="handleQuickPrompt(prompt)"
          >{{ prompt }}</button>
        </div>
      </div>

      <template v-for="entry in entries" :key="entry.id">
        <div
          v-if="entry.type === 'message'"
          class="chat-msg"
          :class="entry.role === 'user' ? 'chat-msg-user' : 'chat-msg-assistant'"
        >
          <div class="chat-bubble">
            <div class="chat-role">{{ entry.role === 'user' ? '医生' : 'AI 助手' }}</div>
            <div class="chat-text">{{ entry.content }}</div>
            <div v-if="entry.role === 'assistant'" class="chat-note">AI 回复仅供核对</div>
          </div>
        </div>
        <AssistantChatProposalCard
          v-else-if="entry.type === 'proposal'"
          :proposal="entry.proposal"
          :fallback-encounter-no="encounterNoInput.trim()"
          :fallback-patient-id="patientIdInput.trim()"
          @task-created="handleTaskCreated"
          @open-task="$emit('open-task', $event)"
          @open-document="$emit('open-document', $event)"
        />
      </template>

      <div v-if="sending" class="chat-pending" role="status">AI 正在思考…</div>
    </div>

    <div
      v-if="entries.length > 0 && suggestions.length && !sending"
      class="chat-suggestions"
      role="group"
      aria-label="AI 推荐下一步"
    >
      <span class="ca-meta">下一步可以试试：</span>
      <button
        v-for="suggestion in suggestions"
        :key="suggestion"
        type="button"
        class="chat-suggestion-btn"
        :disabled="sending"
        @click="handleQuickPrompt(suggestion)"
      >{{ suggestion }}</button>
    </div>

    <div v-if="error" class="ca-error chat-error" role="alert">
      <span class="chat-error-text">{{ error }}</span>
      <el-button
        v-if="canRetryChat"
        size="small"
        text
        type="primary"
        :disabled="sending"
        @click="retryLast"
      >重试</el-button>
    </div>

    <div class="chat-composer">
      <el-input
        v-model="draft"
        class="chat-composer-input"
        type="textarea"
        :rows="2"
        maxlength="1000"
        resize="none"
        placeholder="例如：帮我生成一下这个患者的住院资料"
        aria-label="输入想对 AI 助手说的话"
        :disabled="sending"
        @keydown="handleComposerKeydown"
      />
      <el-button
        class="chat-send-btn"
        type="primary"
        :loading="sending"
        :disabled="!draft.trim() || sending"
        @click="handleSendClick"
      >发送</el-button>
    </div>
    <p class="chat-footnote ca-meta">AI 只能读取你有权查看的住院资料，回答仅供核对；调用功能前都会先请你确认。</p>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { sendAssistantChat } from '@/api/assistantChat'
import {
  assistantChatErrorText,
  buildChatHistory,
  normalizeAssistantChatResponse
} from '@/utils/assistantChat'
import CaHelpTip from './CaHelpTip.vue'
import AssistantChatProposalCard from './AssistantChatProposalCard.vue'

const QUICK_PROMPTS = [
  '帮我汇总这个患者的住院资料',
  '这个患者目前有什么异常检查结果？',
  '帮我写一份日常病程记录初稿',
  '帮我检查一下日常病程记录'
]
const CHAT_HELP_TEXT = 'AI 助手会读取你有权限查看的住院资料来回答问题或整理内容，不会自动执行任何操作；需要调用功能时会先显示参数，得到你的允许后才执行。回答仅供核对，提交和签署仍由医生本人完成。'

const props = defineProps({
  patientId: { type: String, default: '' },
  encounterNo: { type: String, default: '' }
})

const emit = defineEmits(['task-created', 'open-task', 'open-document'])

const patientIdInput = ref(String(props.patientId || '').trim())
const encounterNoInput = ref(String(props.encounterNo || '').trim())
const entries = ref([])
const suggestions = ref([])
const draft = ref('')
const sending = ref(false)
const error = ref('')
const lastFailedMessage = ref('')
const logEl = ref(null)

let entrySeq = 0
let chatSeq = 0
let disposed = false

const canRetryChat = computed(() => Boolean(lastFailedMessage.value) && !sending.value)
const isResetDisabled = computed(() =>
  entries.value.length === 0 &&
  suggestions.value.length === 0 &&
  !error.value &&
  !draft.value.trim()
)

function nextEntryId() {
  entrySeq += 1
  return `chat-entry-${entrySeq}`
}

function scrollToBottom() {
  nextTick(() => {
    const el = logEl.value
    if (!el) return
    el.scrollTop = el.scrollHeight
  })
}

// 清空当前对话、建议、错误与草稿，并作废进行中的请求；保留患者编号/住院号输入不变。
function resetConversation() {
  chatSeq += 1
  entries.value = []
  suggestions.value = []
  error.value = ''
  lastFailedMessage.value = ''
  draft.value = ''
  sending.value = false
}

function handleContextChange() {
  resetConversation()
}

function syncFromProp(inputRef, nextValue, prevValue) {
  const next = String(nextValue || '').trim()
  const prev = String(prevValue || '').trim()
  // 仅当输入框为空、或仍是上一次 props 预填值（医生未自行修改）时，才跟随 props 更新。
  if (inputRef.value && inputRef.value !== prev) return false
  if (inputRef.value === next) return false
  inputRef.value = next
  return true
}

watch(
  () => props.patientId,
  (value, oldValue) => {
    if (syncFromProp(patientIdInput, value, oldValue)) resetConversation()
  }
)
watch(
  () => props.encounterNo,
  (value, oldValue) => {
    if (syncFromProp(encounterNoInput, value, oldValue)) resetConversation()
  }
)

function pushMessage(role, content) {
  entries.value.push({ id: nextEntryId(), type: 'message', role, content })
}

async function sendMessage(rawMessage, { pushUser = true } = {}) {
  if (sending.value) return
  const message = String(rawMessage ?? '').trim()
  if (!message) return
  const encounterNo = encounterNoInput.value.trim()
  if (!encounterNo) {
    error.value = '请先填写住院号'
    lastFailedMessage.value = ''
    return
  }
  const patientId = patientIdInput.value.trim()
  // 重试时最后一条用户消息已在记录中，不重复加入历史上下文。
  const historySource = pushUser ? entries.value : entries.value.slice(0, -1)
  const history = buildChatHistory(historySource)
  const seq = ++chatSeq
  if (pushUser) {
    pushMessage('user', message)
    draft.value = ''
  }
  suggestions.value = []
  sending.value = true
  error.value = ''
  lastFailedMessage.value = ''
  scrollToBottom()
  try {
    const data = await sendAssistantChat({
      encounter_no: encounterNo,
      patient_id: patientId || undefined,
      message,
      history
    })
    if (disposed || seq !== chatSeq) return
    const { reply, proposals, suggestions: nextSuggestions } = normalizeAssistantChatResponse(data)
    if (reply) pushMessage('assistant', reply)
    for (const proposal of proposals) {
      entries.value.push({ id: nextEntryId(), type: 'proposal', proposal })
    }
    if (!reply && proposals.length === 0) {
      pushMessage('assistant', '我没有找到合适的回答，请换个说法再试。')
    }
    suggestions.value = nextSuggestions
    scrollToBottom()
  } catch (failure) {
    if (disposed || seq !== chatSeq) return
    error.value = assistantChatErrorText(failure, 'AI 对话暂时不可用，请稍后重试')
    lastFailedMessage.value = message
  } finally {
    if (!disposed && seq === chatSeq) {
      sending.value = false
      scrollToBottom()
    }
  }
}

function handleQuickPrompt(prompt) {
  if (sending.value) return
  void sendMessage(prompt)
}

function handleSendClick() {
  if (sending.value) return
  void sendMessage(draft.value)
}

function retryLast() {
  if (!lastFailedMessage.value || sending.value) return
  void sendMessage(lastFailedMessage.value, { pushUser: false })
}

function handleComposerKeydown(event) {
  if (!event || event.key !== 'Enter') return
  if (event.isComposing || event.keyCode === 229) return
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
  event.preventDefault()
  if (!sending.value) void sendMessage(draft.value)
}

function handleTaskCreated(task) {
  emit('task-created', task)
}

onBeforeUnmount(() => {
  disposed = true
  chatSeq += 1
})
</script>

<style scoped>
.assistant-chat-card { margin-bottom: 16px; }
.chat-card-head { flex-wrap: wrap; align-items: flex-start; }
.chat-card-head > div:first-child { flex: 1 1 320px; min-width: 0; }
.chat-head-actions { display: flex; flex: 0 0 auto; flex-wrap: nowrap; align-items: center; gap: 6px; margin-left: auto; }
.chat-reset-btn { flex: 0 0 auto; }
.chat-context {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
  margin-bottom: 12px;
}
.chat-context-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.chat-field-label { color: #4f5a52; font-size: 12.5px; line-height: 1.4; }
.chat-log {
  max-height: 360px;
  min-height: 120px;
  overflow-y: auto;
  padding: 12px;
  border: 1px solid #e1e7e2;
  border-radius: 3px;
  background: #fafcfa;
}
.chat-empty { padding: 8px 4px 4px; }
.chat-empty-title { margin: 0; color: #242724; font-size: 13.5px; line-height: 1.6; }
.chat-empty-hint { margin: 4px 0 8px; }
.chat-quick-prompts { display: flex; flex-wrap: wrap; gap: 8px; }
.chat-quick-prompt {
  padding: 6px 10px;
  border: 1px solid #cfe0d3;
  border-radius: 14px;
  background: #fff;
  color: #167346;
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.4;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.chat-quick-prompt:hover:not(:disabled) { border-color: #287c39; background: #f3f9f5; }
.chat-quick-prompt:disabled { color: #98a39b; cursor: not-allowed; }
.chat-msg { display: flex; margin-bottom: 10px; }
.chat-msg:last-of-type { margin-bottom: 0; }
.chat-msg-user { justify-content: flex-end; }
.chat-msg-assistant { justify-content: flex-start; }
.chat-bubble {
  min-width: 0;
  max-width: min(86%, 720px);
  padding: 8px 11px;
  border: 1px solid #dfe3df;
  border-radius: 6px;
  background: #fff;
}
.chat-msg-user .chat-bubble { border-color: #cfe3d6; background: #eef7f1; }
.chat-msg-assistant .chat-bubble { border-color: #e1e7e2; background: #fff; }
.chat-role { margin-bottom: 2px; color: #68716b; font-size: 12px; font-weight: 600; line-height: 1.4; }
.chat-msg-user .chat-role { color: #167346; text-align: right; }
.chat-text { color: #242724; font-size: 13.5px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.chat-note { margin-top: 4px; color: #8a938c; font-size: 11.5px; line-height: 1.4; }
.chat-pending { margin-top: 8px; color: #68716b; font-size: 12.5px; }
.chat-suggestions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin-top: 10px;
}
.chat-suggestion-btn {
  padding: 4px 10px;
  border: 1px solid #cfe0d3;
  border-radius: 14px;
  background: #f3f9f5;
  color: #167346;
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.45;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.chat-suggestion-btn:hover:not(:disabled) { border-color: #287c39; background: #e8f4ec; }
.chat-suggestion-btn:disabled { color: #98a39b; cursor: not-allowed; }
.chat-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  margin: 10px 0 0;
}
.chat-composer { display: flex; align-items: flex-end; gap: 8px; margin-top: 12px; }
.chat-composer-input { flex: 1 1 auto; min-width: 0; }
.chat-send-btn { flex: 0 0 auto; }
.chat-footnote { margin: 8px 0 0; }
@media (max-width: 640px) {
  .chat-context { grid-template-columns: minmax(0, 1fr); }
  .chat-head-actions { flex-wrap: wrap; }
  .chat-composer { flex-direction: column; align-items: stretch; }
  .chat-send-btn { width: 100%; }
  .chat-bubble { max-width: 94%; }
}
</style>
