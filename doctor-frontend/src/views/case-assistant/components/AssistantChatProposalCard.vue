<template>
  <div class="chat-proposal" :class="`is-${status}`" role="group" :aria-label="`待确认操作：${title}`">
    <div class="prop-head">
      <strong class="prop-title">{{ title }}</strong>
      <el-tag size="small" effect="plain" :type="statusTone">{{ statusLabel }}</el-tag>
    </div>
    <p v-if="summaryText" class="prop-summary">{{ summaryText }}</p>

    <dl v-if="paramRows.length" class="prop-params">
      <div v-for="row in paramRows" :key="row.label" class="prop-param">
        <dt>{{ row.label }}</dt>
        <dd>{{ row.value }}</dd>
      </div>
    </dl>

    <div v-if="error" class="ca-error prop-error" role="alert">{{ error }}</div>

    <div v-if="task" class="prop-result">
      <div class="prop-result-head">
        <div class="prop-result-tags">
          <el-tag size="small" effect="plain" :type="taskStateTone">{{ taskStateLabel }}</el-tag>
        </div>
        <div class="ca-inline-actions">
          <el-button type="primary" size="small" @click="openTaskDetail">查看处理详情</el-button>
        </div>
      </div>
      <div v-if="taskPollError" class="ca-error prop-task-poll-error" role="alert">
        <span>{{ taskPollError }}</span>
        <el-button
          size="small"
          text
          type="primary"
          :loading="taskRefreshing"
          @click="refreshTask"
        >重试刷新</el-button>
      </div>
      <template v-if="isTaskActive">
        <div v-if="taskPaused" class="ca-warn prop-result-text" role="status">
          还在处理中，可点击“查看处理详情”查看进度。
        </div>
        <div v-else class="ca-hint prop-result-text" role="status">
          处理中，完成后会在这里直接显示结果…
        </div>
      </template>
      <template v-else-if="taskState === 'COMPLETED'">
        <div class="prop-result-summary" role="status">{{ taskResultSummary.text }}</div>
        <div v-if="taskResultSummary.citationsCount > 0" class="ca-meta prop-result-citations">
          内容依据 {{ taskResultSummary.citationsCount }} 条
        </div>
      </template>
      <div v-else-if="taskState === 'FAILED'" class="ca-warn prop-result-text" role="alert">
        {{ taskFailedText }}
      </div>
      <div v-else-if="taskStateHint" class="ca-meta prop-result-text" role="status">
        {{ taskStateHint }}
      </div>
    </div>

    <div v-if="generationTask" class="prop-result">
      <div class="prop-result-head">
        <el-tag size="small" effect="plain" :type="generationStatusTone">
          {{ generationTaskStatusLabel(generationStatus) }}
        </el-tag>
        <div class="ca-inline-actions">
          <el-button
            v-if="!isGenerationSettled"
            size="small"
            plain
            :loading="generationRefreshing"
            @click="refreshGenerationTask"
          >刷新状态</el-button>
          <el-button
            v-if="generationResultDocumentId"
            size="small"
            type="primary"
            @click="openGenerationResult"
          >打开这份文书</el-button>
        </div>
      </div>
      <div v-if="generationStatus === 'READY'" class="ca-hint prop-result-text">{{ generationReadyText }}</div>
      <div v-else-if="generationStatus === 'FAILED'" class="ca-warn prop-result-text">{{ generationFailedText }}</div>
      <div v-else-if="generationStatus === 'CANCELLED'" class="ca-meta prop-result-text">已取消</div>
      <div v-else-if="generationPaused" class="ca-warn prop-result-text">{{ POLL_PAUSED_TEXT }}</div>
      <div v-else class="ca-meta prop-result-text">{{ generationTaskStatusLabel(generationStatus) }}，请稍候…</div>
    </div>

    <div v-if="qualityRun" class="prop-result">
      <div class="prop-result-head">
        <div class="prop-result-tags">
          <el-tag
            v-if="qualityDeterministicLabel"
            size="small"
            effect="plain"
            :type="qualityDeterministicTone"
          >{{ qualityDeterministicLabel }}</el-tag>
          <el-tag size="small" effect="plain" :type="qualityAiStatusTone">{{ qualityAiStatusLabel }}</el-tag>
          <span v-if="!isQualityActive" class="ca-meta">
            必须先改 {{ qualityRun.blocker_count ?? 0 }} 项 · 问题 {{ qualityRun.defect_count ?? 0 }} 项
          </span>
        </div>
        <div class="ca-inline-actions">
          <el-button
            v-if="isQualityActive"
            size="small"
            plain
            :loading="qualityRefreshing"
            @click="refreshQualityRun"
          >刷新状态</el-button>
          <el-button size="small" type="primary" @click="openQualityDocument">打开这份文书处理问题</el-button>
        </div>
      </div>
      <div v-if="qualityAiStatus === 'FAILED'" class="ca-warn prop-result-text">
        <div>{{ qualityFailureText }}</div>
        <div class="ca-meta prop-failure-note">基础规则检查结果仍然有效，请由医生人工核对。</div>
      </div>
      <div v-else-if="qualityPaused" class="ca-warn prop-result-text">{{ POLL_PAUSED_TEXT }}</div>
      <div v-else-if="isQualityActive" class="ca-meta prop-result-text">AI 检查中，请稍候…</div>
    </div>

    <div v-if="showActions" class="prop-actions ca-inline-actions">
      <template v-if="status === 'pending'">
        <el-button type="primary" size="small" :loading="submitting" :disabled="submitting" @click="handleAllow">
          允许
        </el-button>
        <el-button size="small" plain :disabled="submitting" @click="handleReject">拒绝</el-button>
      </template>
      <span v-else-if="status === 'rejected'" class="prop-rejected ca-meta">已拒绝，不会执行</span>
      <el-button
        v-else-if="status === 'failed' && canRetry"
        type="primary"
        size="small"
        :loading="submitting"
        :disabled="submitting"
        @click="handleAllow"
      >重试</el-button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { createAgentTask, getAgentTask } from '@/api/agentTasks'
import {
  createDocumentGenerationTask,
  createQualityRun,
  getDocumentGenerationTask,
  getQualityRun
} from '@/api/caseAssistant'
import {
  AGENT_ACTIVE_STATES,
  AI_STATUS_LABELS,
  AI_STATUS_TONES,
  QUALITY_DETERMINISTIC_LABELS,
  agentErrorCodeLabel,
  agentTaskStateLabel,
  agentTaskStateTone,
  newRequestId
} from '@/utils/caseAssistant'
import {
  documentAiErrorText,
  documentAiRequestErrorText,
  generationTaskResultDocumentId,
  generationTaskStatusLabel,
  qualityAiErrorText
} from '@/utils/documentLabels'
import {
  SUMMARY_TASK_KIND,
  WORKFLOW_TASK_KIND,
  assistantChatErrorText,
  describeProposalParams,
  parseJsonObject,
  summarizeAgentTaskResult
} from '@/utils/assistantChat'
import { assistantActionCopy } from '@/utils/assistantCapabilities'

const POLL_INTERVAL_MS = 2000
const MAX_POLL_ATTEMPTS = 60
const POLL_PAUSED_TEXT = '还在处理中，请点击“刷新状态”查看最新结果'
const ACTIVE_TASK_STATUSES = ['PENDING', 'PROCESSING', 'QUEUED', 'RUNNING']
const SETTLED_TASK_STATUSES = ['READY', 'FAILED', 'CANCELLED']
const ACTIVE_AI_STATUSES = ['PENDING', 'PROCESSING']
const GENERATION_TASK_TONES = {
  PENDING: 'warning',
  QUEUED: 'warning',
  PROCESSING: 'warning',
  RUNNING: 'warning',
  READY: 'success',
  FAILED: 'danger',
  CANCELLED: 'info'
}

const STATUS_LABELS = {
  pending: '待你确认',
  rejected: '已拒绝',
  running: '执行中',
  allowed: '已允许',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消'
}
const STATUS_TONES = {
  pending: 'warning',
  rejected: 'info',
  running: 'warning',
  allowed: 'success',
  completed: 'success',
  failed: 'danger',
  cancelled: 'info'
}

const props = defineProps({
  proposal: { type: Object, required: true },
  fallbackEncounterNo: { type: String, default: '' },
  fallbackPatientId: { type: String, default: '' }
})

const emit = defineEmits(['task-created', 'open-task', 'open-document'])

const status = ref('pending')
const submitting = ref(false)
const error = ref('')
const task = ref(null)
const taskPaused = ref(false)
const taskRefreshing = ref(false)
const taskPollError = ref('')
const generationTask = ref(null)
const generationTaskEncounterNo = ref('')
const generationRefreshing = ref(false)
const generationPaused = ref(false)
const qualityRun = ref(null)
const qualityRunEncounterNo = ref('')
const qualityTargetDocumentId = ref('')
const qualityRefreshing = ref(false)
const qualityPaused = ref(false)

let disposed = false
let lifeSeq = 0
let taskTimer = null
let taskAttempts = 0
let taskPollToken = 0
let generationTimer = null
let generationAttempts = 0
let generationPollToken = 0
let qualityTimer = null
let qualityAttempts = 0
let qualityPollToken = 0

function toTrim(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeUpper(value) {
  return String(value ?? '').trim().toUpperCase()
}

const actionKey = computed(() =>
  toTrim(props.proposal?.actionKey ?? props.proposal?.action_key).toLowerCase()
)
const params = computed(() => {
  const raw = props.proposal?.params ?? props.proposal?.params_json
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : parseJsonObject(raw)
})
const proposalGoal = computed(() => toTrim(props.proposal?.goal))
const proposalInputJson = computed(() => {
  const raw = props.proposal?.inputJson ?? props.proposal?.input_json
  if (typeof raw === 'string') return raw.trim()
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    try {
      return JSON.stringify(raw)
    } catch {
      return ''
    }
  }
  return ''
})
const isTaskAction = computed(() => ['summary', 'treatment', 'archive'].includes(actionKey.value))
const title = computed(() =>
  toTrim(props.proposal?.displayName ?? props.proposal?.display_name) || assistantActionCopy(actionKey.value).title
)
const summaryText = computed(() =>
  toTrim(props.proposal?.summary) || assistantActionCopy(actionKey.value).description
)
const paramRows = computed(() =>
  describeProposalParams(props.proposal, {
    encounterNo: props.fallbackEncounterNo,
    patientId: props.fallbackPatientId
  })
)
const effectiveTaskKind = computed(() => {
  const raw = toTrim(props.proposal?.taskKind ?? props.proposal?.task_kind)
  if (raw) return raw
  if (actionKey.value === 'summary') return SUMMARY_TASK_KIND
  if (actionKey.value === 'treatment' || actionKey.value === 'archive') return WORKFLOW_TASK_KIND
  return ''
})
const statusLabel = computed(() => STATUS_LABELS[status.value] || STATUS_LABELS.pending)
const statusTone = computed(() => STATUS_TONES[status.value] || 'info')
const canRetry = computed(() =>
  status.value === 'failed' && !task.value && !generationTask.value && !qualityRun.value
)
const showActions = computed(() =>
  status.value === 'pending' || status.value === 'rejected' || (status.value === 'failed' && canRetry.value)
)

// ---------------------------------------------------------------------------
// 任务类（汇总住院资料 / 诊疗记录整理）状态与结果
// ---------------------------------------------------------------------------

const TASK_STATE_HINTS = {
  WAITING_REVIEW: '任务正在等待审核，可点击“查看处理详情”查看进度。',
  WAITING_HUMAN: '任务正在等待你确认，请点击“查看处理详情”继续处理。',
  CANCELLED: '任务已取消，不会继续处理。',
  HUMAN_TAKEOVER: '任务已转为手动处理，请直接在住院工作台继续处理。'
}

const taskState = computed(() => {
  if (!task.value) return ''
  return normalizeUpper(task.value.state) || 'CREATED'
})
const isTaskActive = computed(() => AGENT_ACTIVE_STATES.includes(taskState.value))
const taskStateLabel = computed(() => agentTaskStateLabel(taskState.value))
const taskStateTone = computed(() => agentTaskStateTone(taskState.value))
const taskResultSummary = computed(() => summarizeAgentTaskResult(task.value))
const taskFailedText = computed(() => {
  const code = String(task.value?.error_code ?? '').trim()
  if (!code) return '处理失败'
  const label = agentErrorCodeLabel(code)
  if (!label || label === '处理失败') return '处理失败'
  return `处理失败：${label}`
})
const taskStateHint = computed(() => {
  const state = taskState.value
  if (TASK_STATE_HINTS[state]) return TASK_STATE_HINTS[state]
  if (!AGENT_ACTIVE_STATES.includes(state) && state !== 'COMPLETED' && state !== 'FAILED') {
    return '可点击“查看处理详情”查看最新进度。'
  }
  return ''
})

// ---------------------------------------------------------------------------
// 生成/修订任务状态
// ---------------------------------------------------------------------------

const generationStatus = computed(() => {
  if (!generationTask.value) return ''
  return normalizeUpper(generationTask.value.status) || 'PENDING'
})
const isGenerationActive = computed(() => ACTIVE_TASK_STATUSES.includes(generationStatus.value))
const isGenerationSettled = computed(() => SETTLED_TASK_STATUSES.includes(generationStatus.value))
const generationStatusTone = computed(() => GENERATION_TASK_TONES[generationStatus.value] || 'info')
const generationResultDocumentId = computed(() => {
  if (generationStatus.value !== 'READY') return ''
  return generationTaskResultDocumentId(generationTask.value) || ''
})
const generationErrorFallback = computed(() =>
  actionKey.value === 'revise' ? '生成修订稿失败' : '生成初稿失败'
)
const generationReadyText = computed(() => {
  const versionNo = generationTask.value?.result_version_no
  const versionPart = versionNo !== undefined && versionNo !== null && versionNo !== ''
    ? `（第 ${versionNo} 版）`
    : ''
  return `已生成${versionPart}，请核对后检查、提交、签署`
})
const generationFailedText = computed(() => {
  const current = generationTask.value || {}
  return `生成失败：${documentAiErrorText(current.error_code, current.error_message)}`
})

// ---------------------------------------------------------------------------
// 质控运行状态
// ---------------------------------------------------------------------------

const qualityAiStatus = computed(() => normalizeUpper(qualityRun.value?.ai_status))
const isQualityActive = computed(() => ACTIVE_AI_STATUSES.includes(qualityAiStatus.value))
const qualityAiStatusLabel = computed(() => AI_STATUS_LABELS[qualityAiStatus.value] || '未进行 AI 检查')
const qualityAiStatusTone = computed(() => AI_STATUS_TONES[qualityAiStatus.value] || 'info')
const qualityDeterministicState = computed(() => {
  const raw = normalizeUpper(qualityRun.value?.deterministic_status)
  if (raw === 'PASS' || raw === 'FAIL') return raw
  if (typeof qualityRun.value?.passed === 'boolean') return qualityRun.value.passed ? 'PASS' : 'FAIL'
  return ''
})
const qualityDeterministicLabel = computed(() =>
  QUALITY_DETERMINISTIC_LABELS[qualityDeterministicState.value] || ''
)
const qualityDeterministicTone = computed(() => {
  if (qualityDeterministicState.value === 'PASS') return 'success'
  if (qualityDeterministicState.value === 'FAIL') return 'danger'
  return 'info'
})
const qualityFailureText = computed(() => {
  const run = qualityRun.value
  if (!run) return ''
  const hasDetail = Boolean(String(run.ai_error_code || '').trim() || String(run.ai_error_message || '').trim())
  if (!hasDetail) return 'AI 检查未完成（不能视为检查通过）'
  return `AI 检查未完成：${qualityAiErrorText(run.ai_error_code, run.ai_error_message)}（不能视为检查通过）`
})

// ---------------------------------------------------------------------------
// 任务类轮询（2 秒 / 最多 60 次；非 CREATED/RUNNING 即停止）
// ---------------------------------------------------------------------------

function stopTaskPolling() {
  taskPollToken += 1
  if (taskTimer) clearTimeout(taskTimer)
  taskTimer = null
}

function applyTask(next) {
  if (!next || typeof next !== 'object') return
  task.value = { ...(task.value || {}), ...next, task_id: task.value?.task_id || next.task_id }
}

function syncStatusFromTask() {
  const state = taskState.value
  if (state === 'COMPLETED') status.value = 'completed'
  else if (state === 'FAILED') status.value = 'failed'
  else if (state === 'CANCELLED') status.value = 'cancelled'
  else status.value = 'allowed'
  if (!isTaskActive.value) stopTaskPolling()
}

function scheduleTaskPoll() {
  if (disposed || taskTimer) return
  const taskId = task.value?.task_id
  if (!taskId) return
  if (!isTaskActive.value) {
    stopTaskPolling()
    return
  }
  if (taskAttempts >= MAX_POLL_ATTEMPTS) {
    stopTaskPolling()
    taskPaused.value = true
    return
  }
  taskAttempts += 1
  const life = lifeSeq
  const token = taskPollToken
  taskTimer = setTimeout(async () => {
    taskTimer = null
    if (disposed || life !== lifeSeq || token !== taskPollToken) return
    try {
      const data = await getAgentTask(taskId)
      if (disposed || life !== lifeSeq || token !== taskPollToken) return
      if (!task.value || task.value.task_id !== taskId) return
      const next = data?.task
      if (!next || typeof next !== 'object') throw new Error('未获取到任务进度，请稍后重试')
      applyTask(next)
      taskPaused.value = false
      taskPollError.value = ''
      syncStatusFromTask()
      if (isTaskActive.value) scheduleTaskPoll()
    } catch (failure) {
      if (disposed || life !== lifeSeq || token !== taskPollToken) return
      if (!task.value || task.value.task_id !== taskId) return
      stopTaskPolling()
      taskPaused.value = true
      taskPollError.value = assistantChatErrorText(failure, '查询处理进度失败')
    }
  }, POLL_INTERVAL_MS)
}

async function refreshTask() {
  const taskId = task.value?.task_id
  if (!taskId || taskRefreshing.value) return
  const life = lifeSeq
  taskRefreshing.value = true
  stopTaskPolling()
  try {
    const data = await getAgentTask(taskId)
    if (disposed || life !== lifeSeq) return
    if (!task.value || task.value.task_id !== taskId) return
    const next = data?.task
    if (!next || typeof next !== 'object') throw new Error('未获取到任务进度，请稍后重试')
    applyTask(next)
    taskPollError.value = ''
    taskPaused.value = false
    syncStatusFromTask()
    if (isTaskActive.value) {
      taskAttempts = 0
      scheduleTaskPoll()
    }
  } catch (failure) {
    if (disposed || life !== lifeSeq) return
    taskPaused.value = true
    taskPollError.value = assistantChatErrorText(failure, '刷新处理进度失败')
  } finally {
    if (!disposed && life === lifeSeq) taskRefreshing.value = false
  }
}

function openTaskDetail() {
  if (!task.value) return
  emit('open-task', task.value)
}

// ---------------------------------------------------------------------------
// 生成任务轮询
// ---------------------------------------------------------------------------

function stopGenerationPolling() {
  generationPollToken += 1
  if (generationTimer) clearTimeout(generationTimer)
  generationTimer = null
}

function applyGenerationTask(next) {
  if (!next || typeof next !== 'object') return
  generationTask.value = { ...(generationTask.value || {}), ...next }
}

function syncStatusFromGeneration() {
  const current = generationStatus.value
  if (current === 'READY') {
    stopGenerationPolling()
    status.value = 'completed'
  } else if (current === 'FAILED') {
    stopGenerationPolling()
    status.value = 'failed'
  } else if (current === 'CANCELLED') {
    stopGenerationPolling()
    status.value = 'cancelled'
  } else {
    status.value = 'running'
  }
}

function scheduleGenerationPoll() {
  if (disposed || generationTimer) return
  const taskId = generationTask.value?.task_id
  if (!taskId) return
  if (!isGenerationActive.value) {
    stopGenerationPolling()
    return
  }
  if (generationAttempts >= MAX_POLL_ATTEMPTS) {
    stopGenerationPolling()
    generationPaused.value = true
    return
  }
  generationAttempts += 1
  const life = lifeSeq
  const token = generationPollToken
  generationTimer = setTimeout(async () => {
    generationTimer = null
    if (disposed || life !== lifeSeq || token !== generationPollToken) return
    try {
      const data = await getDocumentGenerationTask(taskId)
      if (disposed || life !== lifeSeq || token !== generationPollToken) return
      if (!generationTask.value || generationTask.value.task_id !== taskId) return
      applyGenerationTask(data?.task)
      if (isGenerationActive.value) {
        scheduleGenerationPoll()
      } else {
        generationPaused.value = false
        syncStatusFromGeneration()
      }
    } catch (failure) {
      if (disposed || life !== lifeSeq || token !== generationPollToken) return
      if (!generationTask.value || generationTask.value.task_id !== taskId) return
      stopGenerationPolling()
      generationPaused.value = true
      error.value = documentAiRequestErrorText(failure, '查询生成进度失败')
    }
  }, POLL_INTERVAL_MS)
}

async function refreshGenerationTask() {
  const taskId = generationTask.value?.task_id
  if (!taskId || generationRefreshing.value) return
  const life = lifeSeq
  generationRefreshing.value = true
  stopGenerationPolling()
  try {
    const data = await getDocumentGenerationTask(taskId)
    if (disposed || life !== lifeSeq) return
    if (!generationTask.value || generationTask.value.task_id !== taskId) return
    applyGenerationTask(data?.task)
    error.value = ''
    generationPaused.value = false
    if (isGenerationActive.value) {
      generationAttempts = 0
      syncStatusFromGeneration()
      scheduleGenerationPoll()
    } else {
      syncStatusFromGeneration()
    }
  } catch (failure) {
    if (disposed || life !== lifeSeq) return
    generationPaused.value = true
    error.value = documentAiRequestErrorText(failure, '刷新生成进度失败')
  } finally {
    if (!disposed && life === lifeSeq) generationRefreshing.value = false
  }
}

// ---------------------------------------------------------------------------
// 质控轮询
// ---------------------------------------------------------------------------

function stopQualityPolling() {
  qualityPollToken += 1
  if (qualityTimer) clearTimeout(qualityTimer)
  qualityTimer = null
}

function applyQualityRun(next) {
  if (!next || typeof next !== 'object') return
  const runId = qualityRun.value?.run_id || next.run_id
  qualityRun.value = { ...(qualityRun.value || {}), ...next, run_id: runId }
}

function syncStatusFromQuality() {
  if (isQualityActive.value) {
    status.value = 'running'
  } else {
    stopQualityPolling()
    status.value = 'completed'
  }
}

function scheduleQualityPoll() {
  if (disposed || qualityTimer) return
  const runId = qualityRun.value?.run_id
  if (!runId) return
  if (!isQualityActive.value) {
    stopQualityPolling()
    return
  }
  if (qualityAttempts >= MAX_POLL_ATTEMPTS) {
    stopQualityPolling()
    qualityPaused.value = true
    return
  }
  qualityAttempts += 1
  const life = lifeSeq
  const token = qualityPollToken
  qualityTimer = setTimeout(async () => {
    qualityTimer = null
    if (disposed || life !== lifeSeq || token !== qualityPollToken) return
    try {
      const data = await getQualityRun(runId)
      if (disposed || life !== lifeSeq || token !== qualityPollToken) return
      if (!qualityRun.value || qualityRun.value.run_id !== runId) return
      applyQualityRun(data?.run)
      if (isQualityActive.value) {
        scheduleQualityPoll()
      } else {
        qualityPaused.value = false
        syncStatusFromQuality()
      }
    } catch (failure) {
      if (disposed || life !== lifeSeq || token !== qualityPollToken) return
      if (!qualityRun.value || qualityRun.value.run_id !== runId) return
      stopQualityPolling()
      qualityPaused.value = true
      error.value = documentAiRequestErrorText(failure, '查询检查进度失败')
    }
  }, POLL_INTERVAL_MS)
}

async function refreshQualityRun() {
  const runId = qualityRun.value?.run_id
  if (!runId || qualityRefreshing.value) return
  const life = lifeSeq
  qualityRefreshing.value = true
  stopQualityPolling()
  try {
    const data = await getQualityRun(runId)
    if (disposed || life !== lifeSeq) return
    if (!qualityRun.value || qualityRun.value.run_id !== runId) return
    applyQualityRun(data?.run)
    error.value = ''
    qualityPaused.value = false
    if (isQualityActive.value) {
      qualityAttempts = 0
      syncStatusFromQuality()
      scheduleQualityPoll()
    } else {
      syncStatusFromQuality()
    }
  } catch (failure) {
    if (disposed || life !== lifeSeq) return
    qualityPaused.value = true
    error.value = documentAiRequestErrorText(failure, '刷新检查状态失败')
  } finally {
    if (!disposed && life === lifeSeq) qualityRefreshing.value = false
  }
}

// ---------------------------------------------------------------------------
// 医生确认：允许 / 拒绝
// ---------------------------------------------------------------------------

function handleReject() {
  if (status.value !== 'pending' || submitting.value) return
  status.value = 'rejected'
  error.value = ''
  taskPaused.value = false
  taskPollError.value = ''
  stopTaskPolling()
  stopGenerationPolling()
  stopQualityPolling()
}

async function allowTaskAction() {
  const life = lifeSeq
  submitting.value = true
  error.value = ''
  taskPollError.value = ''
  taskPaused.value = false
  taskAttempts = 0
  stopTaskPolling()
  status.value = 'running'
  try {
    const p = params.value
    const payload = {
      task_kind: effectiveTaskKind.value,
      patient_id: toTrim(p.patient_id) || toTrim(props.fallbackPatientId) || undefined,
      encounter_no: toTrim(p.encounter_no) || toTrim(props.fallbackEncounterNo) || undefined,
      goal: proposalGoal.value || toTrim(p.goal) || undefined,
      input_json: proposalInputJson.value || undefined,
      requestId: newRequestId()
    }
    const data = await createAgentTask(payload)
    if (disposed || life !== lifeSeq) return
    const created = data?.task
    if (!created?.task_id) throw new Error('未获取到任务编号，请稍后重试')
    task.value = created
    status.value = 'allowed'
    emit('task-created', created)
    syncStatusFromTask()
    if (isTaskActive.value) scheduleTaskPoll()
  } catch (failure) {
    if (disposed || life !== lifeSeq) return
    status.value = 'failed'
    error.value = assistantChatErrorText(failure, '提交失败，请稍后重试')
  } finally {
    if (!disposed && life === lifeSeq) submitting.value = false
  }
}

async function allowGeneration() {
  const p = params.value
  const encounterNo = toTrim(p.encounter_no) || toTrim(props.fallbackEncounterNo)
  error.value = ''
  if (!encounterNo) {
    status.value = 'failed'
    error.value = '请先填写住院号'
    return
  }
  const life = lifeSeq
  submitting.value = true
  status.value = 'running'
  stopGenerationPolling()
  generationPaused.value = false
  generationAttempts = 0
  try {
    const isRevise = actionKey.value === 'revise'
    const data = await createDocumentGenerationTask({
      encounter_no: encounterNo,
      doc_type: toTrim(p.doc_type) || undefined,
      document_id: isRevise ? (toTrim(p.document_id) || undefined) : undefined,
      clinician_notes: toTrim(p.clinician_notes) || undefined,
      create_new_document: isRevise ? undefined : true
    })
    if (disposed || life !== lifeSeq) return
    const created = data?.task
    if (!created?.task_id) throw new Error('未获取到任务编号，请稍后重试')
    generationTask.value = created
    generationTaskEncounterNo.value = toTrim(created.encounter_no) || encounterNo
    generationPaused.value = false
    syncStatusFromGeneration()
    if (isGenerationActive.value) scheduleGenerationPoll()
  } catch (failure) {
    if (disposed || life !== lifeSeq) return
    status.value = 'failed'
    error.value = documentAiRequestErrorText(failure, generationErrorFallback.value)
  } finally {
    if (!disposed && life === lifeSeq) submitting.value = false
  }
}

async function allowQuality() {
  const p = params.value
  const encounterNo = toTrim(p.encounter_no) || toTrim(props.fallbackEncounterNo)
  error.value = ''
  if (!encounterNo) {
    status.value = 'failed'
    error.value = '请先填写住院号'
    return
  }
  const life = lifeSeq
  submitting.value = true
  status.value = 'running'
  stopQualityPolling()
  qualityPaused.value = false
  qualityAttempts = 0
  try {
    const data = await createQualityRun({
      encounter_no: encounterNo,
      document_id: p.document_id
    })
    if (disposed || life !== lifeSeq) return
    const run = data?.run
    if (!run?.run_id) throw new Error('未获取到检查结果，请稍后重试')
    qualityRun.value = run
    qualityRunEncounterNo.value = toTrim(run.encounter_no) || encounterNo
    qualityTargetDocumentId.value = toTrim(p.document_id) || toTrim(run.document_id)
    syncStatusFromQuality()
    if (isQualityActive.value) scheduleQualityPoll()
  } catch (failure) {
    if (disposed || life !== lifeSeq) return
    status.value = 'failed'
    error.value = documentAiRequestErrorText(failure, '开始检查失败')
  } finally {
    if (!disposed && life === lifeSeq) submitting.value = false
  }
}

function handleAllow() {
  if (submitting.value || status.value === 'running') return
  if (status.value !== 'pending' && status.value !== 'failed') return
  if (isTaskAction.value) return allowTaskAction()
  if (actionKey.value === 'generate' || actionKey.value === 'revise') return allowGeneration()
  if (actionKey.value === 'quality') return allowQuality()
}

function openGenerationResult() {
  const documentId = generationResultDocumentId.value
  if (!documentId) return
  emit('open-document', {
    encounterNo: generationTaskEncounterNo.value || toTrim(params.value.encounter_no) || toTrim(props.fallbackEncounterNo),
    documentId
  })
}

function openQualityDocument() {
  const documentId = qualityTargetDocumentId.value || qualityRun.value?.document_id || toTrim(params.value.document_id)
  if (!documentId) return
  emit('open-document', {
    encounterNo: qualityRunEncounterNo.value || toTrim(params.value.encounter_no) || toTrim(props.fallbackEncounterNo),
    documentId
  })
}

onBeforeUnmount(() => {
  disposed = true
  lifeSeq += 1
  stopTaskPolling()
  stopGenerationPolling()
  stopQualityPolling()
})
</script>

<style scoped>
.chat-proposal {
  margin-top: 10px;
  padding: 12px 14px;
  border: 1px solid #cfe0d3;
  border-radius: 4px;
  background: #f7fbf8;
  color: #242724;
}
.chat-proposal.is-pending { border-color: #ecd9a8; background: #fffdf6; }
.chat-proposal.is-rejected { border-color: #dfe3df; background: #f7f8f7; }
.chat-proposal.is-failed { border-color: #efc4c4; background: #fff8f8; }
.prop-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; }
.prop-title { color: #242724; font-size: 14px; font-weight: 600; line-height: 1.5; }
.prop-summary { margin: 4px 0 0; color: #34443a; font-size: 13px; line-height: 1.6; }
.prop-params {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 16px;
  margin: 10px 0 0;
  padding: 8px 10px;
  border: 1px solid #e1e7e2;
  border-radius: 3px;
  background: #fff;
}
.prop-param {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: 6px;
  align-items: start;
  min-width: 0;
  font-size: 12.5px;
  line-height: 1.55;
}
.prop-param dt { margin: 0; color: #68716b; }
.prop-param dd { margin: 0; color: #242724; overflow-wrap: anywhere; white-space: pre-wrap; }
.prop-error { margin: 10px 0 0; }
.prop-result {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid #e1e7e2;
  border-radius: 3px;
  background: #fff;
}
.prop-result-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; }
.prop-result-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.prop-result-text { margin: 8px 0 0; }
.prop-result-actions { margin-top: 8px; }
.prop-result-summary {
  margin-top: 8px;
  padding: 8px 10px;
  max-height: 180px;
  overflow: auto;
  border: 1px solid #dfe3df;
  border-radius: 3px;
  background: #fafcfa;
  color: #242724;
  font-size: 13px;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.prop-result-citations { margin-top: 6px; }
.prop-task-poll-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  margin: 8px 0 0;
}
.prop-failure-note { margin-top: 4px; }
.prop-actions { margin-top: 10px; }
.prop-rejected { color: #68716b; }
@media (max-width: 640px) {
  .prop-params { grid-template-columns: minmax(0, 1fr); }
  .prop-param { grid-template-columns: 64px minmax(0, 1fr); }
}
</style>
