<template>
  <div>
    <div class="ca-toolbar">
      <el-button type="primary" :loading="creating" :disabled="isReadOnly" @click="startEncounterQuality">发起住院级质控</el-button>
      <el-button :loading="defectsLoading" @click="loadDefects">刷新缺陷</el-button>
      <span class="ca-toolbar-label">缺陷状态</span>
      <el-select v-model="statusFilter" clearable placeholder="全部状态" style="width: 200px" @change="searchDefects">
        <el-option v-for="(label, value) in DEFECT_STATUS_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <span class="ca-meta">住院级质控检查出院完整性、时限、签署与病案首页规则；单份文书的当前版本质控请在文书页发起。</span>
    </div>
    <div v-if="isReadOnly" class="ca-warn">{{ readOnlyMessage }}</div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

    <div class="ca-meta" style="margin-top: 8px">
      质控运行记录按当前医生和住院记录保存，刷新页面后自动恢复；文书正文不会被保存。
    </div>
    <div v-if="runs.length > 0" class="ca-section-title">质控运行记录</div>
    <div v-for="run in runs" :key="run.run_id" class="run-card">
      <div class="run-head">
        <div class="run-tags">
          <el-tag size="small" effect="plain" :type="run.deterministic_status === 'PASS' ? 'success' : 'danger'">
            {{ labelOf(QUALITY_DETERMINISTIC_LABELS, run.deterministic_status) }}
          </el-tag>
          <el-tag size="small" effect="plain" :type="AI_STATUS_TONES[run.ai_status] || 'info'">
            {{ labelOf(AI_STATUS_LABELS, run.ai_status) }}
          </el-tag>
          <span class="ca-meta">阻断缺陷 {{ run.blocker_count ?? 0 }} · 缺陷总数 {{ run.defect_count ?? 0 }}</span>
        </div>
        <span class="ca-meta">
          {{ formatDateTime(run.created_at_ms) }}
          <template v-if="run.completed_at_ms"> · 完成 {{ formatDateTime(run.completed_at_ms) }}</template>
          <el-button
            v-if="['PENDING', 'PROCESSING'].includes(run.ai_status)"
            size="small"
            text
            type="primary"
            :loading="pollingIds.has(run.run_id)"
            @click="refreshRun(run.run_id)"
          >刷新状态</el-button>
        </span>
      </div>
      <details class="ca-tech-details">
        <summary>技术信息（仅供核对）</summary>
        <div class="ca-meta">质控运行编号 <span class="ca-mono">{{ run.run_id }}</span></div>
        <template v-if="run.document_id">
          <div class="ca-meta">文书编号 <span class="ca-mono">{{ run.document_id }}</span></div>
        </template>
        <template v-if="run.ai_task_id">
          <div class="ca-meta">AI 任务编号 <span class="ca-mono">{{ run.ai_task_id }}</span></div>
        </template>
        <template v-if="run.document_version">
          <div class="ca-meta">文书版本 第 {{ run.document_version }} 版</div>
        </template>
        <template v-if="run.ai_error_code">
          <div class="ca-meta">错误码 <span class="ca-mono">{{ run.ai_error_code }}</span></div>
        </template>
        <template v-if="run.ai_error_message">
          <div class="ca-meta">错误信息 <span class="ca-mono">{{ run.ai_error_message }}</span></div>
        </template>
      </details>
      <div v-if="run.ai_status === 'FAILED'" class="ca-warn ai-quality-failure" style="margin: 8px 0 0">
        <div>AI 质控任务失败：{{ runFailureText(run) }}（这不代表质控通过）</div>
        <div v-if="runAiModelDisabled(run)" class="ca-meta" style="margin-top: 4px">
          确定性规则仍有效；人工文书可继续编辑与提交；AI 来源文书需 AI 质控 READY 并完成质控后才能提交；请联系管理员配置模型后再试。
        </div>
        <div v-else class="ca-meta" style="margin-top: 4px">
          确定性规则仍有效，但 AI 质控未完成不能视为质控通过；请核对模型配置或联系管理员后再重新发起住院级质控，或由医生人工核查。
        </div>
      </div>
    </div>

    <div class="ca-section-title">质控缺陷{{ statusFilter ? `（${labelOf(DEFECT_STATUS_LABELS, statusFilter)}）` : '' }}</div>
    <div v-if="defectsLoading" class="ca-empty">正在加载缺陷…</div>
    <QualityDefectList v-else :defects="defects" :archived="isReadOnly" @updated="loadDefects" />

    <CaPager
      v-model:page="defectsPage"
      v-model:limit="defectsLimit"
      :count="defects.length"
      :loading="defectsLoading"
      may-have-more
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createQualityRun,
  getQualityRun,
  listQualityDefects
} from '@/api/caseAssistant'
import {
  AI_STATUS_LABELS,
  AI_STATUS_TONES,
  DEFECT_STATUS_LABELS,
  ENCOUNTER_STATUS_LABELS,
  QUALITY_DETERMINISTIC_LABELS,
  TERMINAL_ENCOUNTER_STATUSES,
  formatDateTime,
  labelOf
} from '@/utils/caseAssistant'
import { isAiModelDisabled, qualityAiErrorText } from '@/utils/documentLabels'
import QualityDefectList from './QualityDefectList.vue'
import CaPager from './CaPager.vue'
import { useCaseAssistantStore } from '@/stores/caseAssistant'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const store = useCaseAssistantStore()
const runs = ref([])
const creating = ref(false)
const defects = ref([])
const defectsLoading = ref(false)
const error = ref('')
// DISCHARGED 仍需完成住院级质控与缺陷整改后才能归档，只有归档或终末状态（死亡/转院/自动离院）只读。
const isReadOnly = computed(() =>
  props.encounter?.status === 'ARCHIVED' || TERMINAL_ENCOUNTER_STATUSES.includes(props.encounter?.status)
)
const readOnlyMessage = computed(() => props.encounter?.status === 'ARCHIVED'
  ? '住院病案已归档，不能发起新的住院级质控；历史缺陷只读，不能提交整改证据或医生裁决。'
  : `住院记录已关闭（${labelOf(ENCOUNTER_STATUS_LABELS, props.encounter?.status)}），不能发起新的住院级质控；历史缺陷只读，不能提交整改证据或医生裁决。`)
const statusFilter = ref('')
const defectsPage = ref(1)
const defectsLimit = ref(20)
const pollingIds = ref(new Set())
const timers = new Map()
const pollAttempts = new Map()
const MAX_POLL_ATTEMPTS = 90
let disposed = false

function updateRun(run) {
  if (!run?.run_id) return
  const index = runs.value.findIndex((item) => item.run_id === run.run_id)
  if (index >= 0) {
    const next = [...runs.value]
    next[index] = { ...next[index], ...run }
    runs.value = next
  } else {
    runs.value = [run, ...runs.value]
  }
  persistRuns()
}

const PERSISTED_RUN_FIELDS = [
  'run_id', 'encounter_no', 'document_id', 'document_version', 'ai_task_id',
  'deterministic_status', 'ai_status', 'ai_error_code', 'ai_error_message',
  'blocker_count', 'defect_count', 'created_at_ms', 'completed_at_ms'
]

function runFailureText(run) {
  const hasDetail = Boolean(String(run?.ai_error_code || '').trim() || String(run?.ai_error_message || '').trim())
  if (!hasDetail) return 'AI 质控未完成'
  return qualityAiErrorText(run.ai_error_code, run.ai_error_message)
}

function runAiModelDisabled(run) {
  return isAiModelDisabled(run?.ai_error_code, run?.ai_error_message)
}

function storageKey() {
  if (!store.doctorId || !props.encounter?.encounter_no) return ''
  return `case_assistant_quality_runs_v1:${store.doctorId}:${props.encounter.encounter_no}`
}

function persistRuns() {
  const key = storageKey()
  if (!key) return
  try {
    const items = runs.value
      .filter((run) => run?.run_id)
      .map((run) => {
        const item = {}
        PERSISTED_RUN_FIELDS.forEach((field) => {
          if (run[field] !== undefined && run[field] !== null) item[field] = run[field]
        })
        return item
      })
    if (items.length) localStorage.setItem(key, JSON.stringify(items))
    else localStorage.removeItem(key)
  } catch {
    // 本地存储不可用时仍可在当前会话查看
  }
}

function restoreRuns() {
  const key = storageKey()
  if (!key) return []
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => item && typeof item.run_id === 'string' && item.run_id)
  } catch {
    return []
  }
}

function stopPolling(runId) {
  const timer = timers.get(runId)
  if (timer) clearTimeout(timer)
  timers.delete(runId)
  const nextSet = new Set(pollingIds.value)
  nextSet.delete(runId)
  pollingIds.value = nextSet
}

function stopAllPolling() {
  timers.forEach((timer) => clearTimeout(timer))
  timers.clear()
  pollingIds.value = new Set()
  pollAttempts.clear()
}

let identityEpoch = 0

function restoreRunsForDoctor() {
  identityEpoch += 1
  stopAllPolling()
  runs.value = []
  if (!store.doctorId) return
  runs.value = restoreRuns()
  if (runs.value.length === 0) persistRuns()
  for (const run of runs.value) {
    if (['PENDING', 'PROCESSING'].includes(run.ai_status)) {
      pollAttempts.set(run.run_id, 0)
      schedulePoll(run.run_id)
    }
  }
}

function schedulePoll(runId) {
  if (disposed || timers.has(runId)) return
  const attempts = pollAttempts.get(runId) || 0
  if (attempts >= MAX_POLL_ATTEMPTS) {
    stopPolling(runId)
    ElMessage.info('AI 质控仍在处理中，请稍后点击“刷新状态”查看结果')
    return
  }
  pollAttempts.set(runId, attempts + 1)
  const nextSet = new Set(pollingIds.value)
  nextSet.add(runId)
  pollingIds.value = nextSet
  const epoch = identityEpoch
  const timer = setTimeout(async () => {
    timers.delete(runId)
    try {
      const data = await getQualityRun(runId)
      if (disposed || epoch !== identityEpoch) return
      updateRun(data?.run)
      const latest = data?.run
      if (latest && ['PENDING', 'PROCESSING'].includes(latest.ai_status)) {
        schedulePoll(runId)
      } else {
        stopPolling(runId)
        await loadDefects()
      }
    } catch (failure) {
      if (disposed || epoch !== identityEpoch) return
      stopPolling(runId)
      ElMessage.error(failure?.message || '查询质控运行状态失败')
    }
  }, 2000)
  timers.set(runId, timer)
}

async function refreshRun(runId) {
  const epoch = identityEpoch
  try {
    const data = await getQualityRun(runId)
    if (disposed || epoch !== identityEpoch) return
    updateRun(data?.run)
    if (data?.run && ['PENDING', 'PROCESSING'].includes(data.run.ai_status)) {
      pollAttempts.set(runId, 0)
      schedulePoll(runId)
    } else {
      stopPolling(runId)
      await loadDefects()
    }
  } catch (failure) {
    if (disposed || epoch !== identityEpoch) return
    ElMessage.error(failure?.message || '刷新质控状态失败')
  }
}

async function startEncounterQuality() {
  if (creating.value) return
  if (isReadOnly.value) {
    ElMessage.warning(props.encounter?.status === 'ARCHIVED'
      ? '住院病案已归档，不能发起新的质控'
      : '住院记录已关闭，不能发起新的质控')
    return
  }
  creating.value = true
  error.value = ''
  const epoch = identityEpoch
  try {
    const data = await createQualityRun({ encounter_no: props.encounter.encounter_no })
    if (disposed || epoch !== identityEpoch) return
    const run = data?.run
    if (!run) throw new Error('未获取到质控运行结果，请重试')
    updateRun(run)
    ElMessage.success('质控运行已创建')
    if (['PENDING', 'PROCESSING'].includes(run.ai_status)) {
      pollAttempts.set(run.run_id, 0)
      schedulePoll(run.run_id)
    }
    await loadDefects()
  } catch (failure) {
    if (disposed || epoch !== identityEpoch) return
    error.value = failure?.message || '发起质控失败'
    ElMessage.error(error.value)
  } finally {
    creating.value = false
  }
}

let defectsSeq = 0
async function loadDefects() {
  if (disposed || !props.encounter?.encounter_no) return
  const seq = ++defectsSeq
  defectsLoading.value = true
  try {
    const data = await listQualityDefects({
      encounter_no: props.encounter.encounter_no,
      status: statusFilter.value || undefined,
      limit: defectsLimit.value,
      offset: (defectsPage.value - 1) * defectsLimit.value
    })
    if (disposed || seq !== defectsSeq) return
    defects.value = Array.isArray(data?.defects) ? data.defects : []
  } catch (failure) {
    if (disposed || seq !== defectsSeq) return
    ElMessage.error(failure?.message || '加载质控缺陷失败')
  } finally {
    if (seq === defectsSeq) defectsLoading.value = false
  }
}

function searchDefects() {
  if (defectsPage.value === 1) loadDefects()
  else defectsPage.value = 1
}

watch(defectsPage, () => loadDefects())
watch(defectsLimit, () => {
  if (defectsPage.value === 1) loadDefects()
  else defectsPage.value = 1
})

watch(
  () => store.doctorId,
  () => {
    restoreRunsForDoctor()
  }
)

onMounted(() => {
  restoreRunsForDoctor()
  loadDefects()
})
onBeforeUnmount(() => {
  disposed = true
  identityEpoch += 1
  defectsSeq += 1
  stopAllPolling()
})
</script>

<style scoped>
.run-card { margin-bottom: 10px; padding: 12px 14px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.run-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.run-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ca-tech-details { margin-top: 4px; color: #68716b; font-size: 12px; line-height: 1.7; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
</style>
