<template>
  <el-dialog
    :model-value="modelValue"
    :title="dialogTitle"
    width="680px"
    :close-on-click-modal="false"
    @update:model-value="onDialogVisibleChange"
  >
    <div v-if="modeTip" class="ca-dialog-tip">{{ modeTip }}</div>
    <div v-if="documentGenerationNotice" class="ca-warn" role="status">{{ documentGenerationNotice }}</div>
    <div v-if="qualityAiNotice" class="ca-warn" role="status">{{ qualityAiNotice }}</div>
    <div v-if="submitError" class="ca-error" role="alert">{{ submitError }}</div>

    <el-form class="ca-dialog-form" label-position="top" @submit.prevent>
      <el-form-item label="住院号（必填）" required>
        <div class="ada-encounter-row">
          <el-input
            v-model="form.encounter_no"
            maxlength="64"
            placeholder="例如 ENC_20261226_0001"
            :disabled="submitting"
            @keyup.enter="handleLoadDocuments"
          />
          <el-button
            :loading="documentsLoading"
            :disabled="submitting || documentsLoading"
            @click="handleLoadDocuments"
          >读取患者文书</el-button>
        </div>
        <div v-if="documentsError" class="ca-error ada-inline-error" role="alert">{{ documentsError }}</div>
      </el-form-item>

      <!-- generate：AI 写文书初稿 -->
      <template v-if="activeMode === 'generate'">
        <el-form-item label="文书类型（必填）" required>
          <el-select v-model="form.doc_type" :disabled="submitting" style="width: 100%" @change="onDocTypeChange">
            <el-option v-for="type in DOC_TYPES" :key="type" :label="DOC_TYPE_LABELS[type]" :value="type" />
          </el-select>
        </el-form-item>
        <el-form-item label="基于已有草稿（可选）">
          <el-select
            v-model="form.document_id"
            clearable
            :disabled="submitting || !generationCandidates.length"
            placeholder="不选则新建一份独立文书；选择后会在该文书上生成下一版"
            style="width: 100%"
          >
            <el-option
              v-for="doc in generationCandidates"
              :key="doc.document_id"
              :label="documentOptionLabel(doc)"
              :value="doc.document_id"
            />
          </el-select>
          <div v-if="selectedGenerationHint" class="ca-meta ada-field-hint">
            {{ selectedGenerationHint }}
          </div>
          <div v-else-if="hasCurrentDocuments && !generationCandidates.length" class="ca-meta ada-field-hint">
            当前没有同类型的草稿或 AI 初稿；不选即可新建一份独立文书，不会改动已有文书。
          </div>
        </el-form-item>
        <el-form-item label="想补充给 AI 的要点（选填）">
          <el-input
            v-model="form.clinician_notes"
            type="textarea"
            :rows="4"
            maxlength="8000"
            show-word-limit
            :disabled="submitting"
            placeholder="例如：患者入院后体温变化、查体发现与今日处理要点"
          />
        </el-form-item>
      </template>

      <!-- quality：AI 检查文书 -->
      <template v-else-if="activeMode === 'quality'">
        <el-form-item label="选择文书（必填）" required>
          <el-select
            v-model="form.document_id"
            :disabled="submitting || !qualityCandidates.length"
            placeholder="请选择要检查的文书"
            style="width: 100%"
          >
            <el-option
              v-for="doc in qualityCandidates"
              :key="doc.document_id"
              :label="documentOptionLabel(doc, { statusFirst: true })"
              :value="doc.document_id"
            />
          </el-select>
          <div v-if="documentsLoading" class="ca-meta ada-field-hint">正在读取患者文书…</div>
          <div v-else-if="!hasCurrentDocuments" class="ca-meta ada-field-hint">{{ documentsNeedLoadHint }}</div>
          <div v-else-if="!qualityCandidates.length" class="ca-meta ada-field-hint">这位患者还没有可检查的文书</div>
        </el-form-item>
      </template>

      <!-- revise：AI 修订已签署文书 -->
      <template v-else>
        <el-form-item label="选择已签署文书（必填）" required>
          <el-select
            v-model="form.document_id"
            :disabled="submitting || !reviseCandidates.length"
            placeholder="请选择要修订的已签署文书"
            style="width: 100%"
          >
            <el-option
              v-for="doc in reviseCandidates"
              :key="doc.document_id"
              :label="documentOptionLabel(doc)"
              :value="doc.document_id"
            />
          </el-select>
          <div v-if="documentsLoading" class="ca-meta ada-field-hint">正在读取患者文书…</div>
          <div v-else-if="!hasCurrentDocuments" class="ca-meta ada-field-hint">{{ documentsNeedLoadHint }}</div>
          <div v-else-if="!reviseCandidates.length" class="ca-meta ada-field-hint">
            这位患者还没有已签署的文书。已签署的文书才能用 AI 修订，请先完成签署。
          </div>
        </el-form-item>
        <el-form-item label="补充修订要求（选填）">
          <el-input
            v-model="form.clinician_notes"
            type="textarea"
            :rows="4"
            maxlength="8000"
            show-word-limit
            :disabled="submitting"
            placeholder="例如：请根据最新查房情况补充今日病情变化与处理"
          />
        </el-form-item>
      </template>
    </el-form>

    <!-- 生成任务结果（generate / revise） -->
    <div v-if="generationTask && activeMode !== 'quality'" class="ada-result">
      <div class="ada-result-head">
        <div class="ada-result-tags">
          <strong>{{ activeMode === 'revise' ? '修订任务' : '初稿生成任务' }}</strong>
          <el-tag size="small" effect="plain" :type="generationStatusTone">
            {{ generationTaskStatusLabel(generationTask.status) }}
          </el-tag>
        </div>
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

      <div v-if="generationStatus === 'READY'" class="ca-hint ada-result-text">{{ generationReadyText }}</div>
      <div v-else-if="generationStatus === 'FAILED'" class="ca-warn ada-result-text">{{ generationFailedText }}</div>
      <div v-else-if="generationStatus === 'CANCELLED'" class="ca-meta ada-result-text">已取消</div>
      <div v-else-if="generationPaused" class="ca-warn ada-result-text">{{ POLL_PAUSED_TEXT }}</div>
      <div v-else class="ca-meta ada-result-text">{{ generationTaskStatusLabel(generationTask.status) }}，请稍候…</div>
    </div>

    <!-- 检查结果（quality） -->
    <div v-if="qualityRun && activeMode === 'quality'" class="ada-result">
      <div class="ada-result-head">
        <div class="ada-result-tags">
          <el-tag
            size="small"
            effect="plain"
            :type="qualityRun.deterministic_status === 'PASS' ? 'success' : 'danger'"
          >
            {{ qualityRun.deterministic_status === 'PASS' ? '基础规则检查通过' : '基础规则检查未通过' }}
          </el-tag>
          <el-tag size="small" effect="plain" :type="AI_STATUS_TONES[qualityRun.ai_status] || 'info'">
            {{ qualityAiStatusLabel }}
          </el-tag>
          <span class="ca-meta">必须先改 {{ qualityRun.blocker_count ?? 0 }} 项 · 共发现 {{ qualityRun.defect_count ?? 0 }} 项问题</span>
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

      <div v-if="qualityRun.ai_status === 'FAILED'" class="ca-warn ada-result-text">
        <div>{{ qualityFailureText }}</div>
        <div class="ca-meta ada-failure-note">基础规则检查结果仍然有效，请由医生人工核对。</div>
      </div>
      <div v-else-if="qualityPaused" class="ca-warn ada-result-text">{{ POLL_PAUSED_TEXT }}</div>
      <div v-else-if="isQualityActive" class="ca-meta ada-result-text">AI 检查中，请稍候…</div>

      <div class="ada-defects">
        <div class="ada-defects-title">检查发现的问题</div>
        <div v-if="defectsLoading" class="ca-meta">正在加载问题…</div>
        <div v-else-if="defectsError" class="ca-error ada-defects-empty" role="alert">{{ defectsError }}</div>
        <template v-else-if="defectsLoaded">
          <div v-if="!defects.length" class="ca-meta ada-defects-empty">未发现需要处理的问题</div>
          <div v-for="(defect, index) in defects" :key="defect.defect_id || index" class="ada-defect-item">
            <div class="ada-defect-tags">
              <el-tag size="small" effect="plain" :type="DEFECT_SEVERITY_TONES[defect.severity] || 'info'">
                {{ defectSeverityLabel(defect) }}
              </el-tag>
              <el-tag size="small" effect="plain" :type="defect.source === 'AI' ? 'warning' : 'info'">
                {{ defectSourceLabel(defect) }}
              </el-tag>
              <el-tag size="small" effect="plain" :type="DEFECT_STATUS_TONES[defect.status] || 'info'">
                {{ defectStatusLabel(defect) }}
              </el-tag>
            </div>
            <div class="ada-defect-message">{{ defect.message || '（无描述）' }}</div>
            <div v-if="defect.suggestion" class="ca-meta">参考建议：{{ defect.suggestion }}</div>
          </div>
        </template>
        <div v-else class="ca-meta">AI 检查完成后会显示发现的问题。</div>
      </div>
    </div>

    <template #footer>
      <el-button @click="closeDialog">关闭</el-button>
      <el-button type="primary" :loading="submitting" :disabled="submitDisabled" @click="submit">
        {{ submitButtonText }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createDocumentGenerationTask,
  createQualityRun,
  getDocumentGenerationTask,
  getQualityRun,
  listDocuments,
  listQualityDefects
} from '@/api/caseAssistant'
import {
  AI_EDITABLE_DOCUMENT_STATUSES,
  AI_STATUS_LABELS,
  AI_STATUS_TONES,
  DEFECT_SEVERITY_LABELS,
  DEFECT_SEVERITY_TONES,
  DEFECT_SOURCE_LABELS,
  DEFECT_STATUS_LABELS,
  DEFECT_STATUS_TONES,
  DOCUMENT_STATUS_LABELS,
  DOC_TYPES,
  DOC_TYPE_LABELS
} from '@/utils/caseAssistant'
import {
  documentAiErrorText,
  documentAiReadinessNotice,
  documentAiRequestErrorText,
  documentCustomTitle,
  documentTypeTitle,
  generationTaskResultDocumentId,
  generationTaskStatusLabel,
  isAiServiceNotReady,
  qualityAiErrorText,
  qualityAiReadinessNotice
} from '@/utils/documentLabels'

const POLL_INTERVAL_MS = 2000
const MAX_POLL_ATTEMPTS = 90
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

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  mode: { type: String, default: 'generate' },
  initialEncounterNo: { type: String, default: '' },
  aiStatus: { type: Object, default: null }
})

const emit = defineEmits(['update:modelValue', 'openDocument'])

const form = reactive({
  encounter_no: '',
  doc_type: 'DAILY_PROGRESS_NOTE',
  document_id: '',
  clinician_notes: ''
})

// 文书列表
const documents = ref([])
const documentsLoading = ref(false)
const documentsLoaded = ref(false)
const documentsError = ref('')
const documentsEncounterNo = ref('')

// 提交与行内错误
const submitting = ref(false)
const submitError = ref('')

// 生成任务（generate / revise）
const generationTask = ref(null)
const generationTaskEncounterNo = ref('')
const generationPolling = ref(false)
const generationRefreshing = ref(false)
const generationPaused = ref(false)
// 本次 generate 提交是否为“新建独立文书”，用于 READY 结果文案，避免误写成修改已有文书。
const createdAsNewDocument = ref(false)

// 质控运行（quality）
const qualityRun = ref(null)
const qualityRunEncounterNo = ref('')
const qualityTargetDocumentId = ref('')
const qualityPolling = ref(false)
const qualityRefreshing = ref(false)
const qualityPaused = ref(false)

// 质控缺陷
const defects = ref([])
const defectsLoading = ref(false)
const defectsLoaded = ref(false)
const defectsError = ref('')

let disposed = false
let activeSeq = 0
let documentsSeq = 0
let defectsSeq = 0
let generationTimer = null
let generationAttempts = 0
let generationPollToken = 0
let qualityTimer = null
let qualityAttempts = 0
let qualityPollToken = 0

const activeMode = computed(() => {
  const mode = String(props.mode || '').trim()
  return ['generate', 'quality', 'revise'].includes(mode) ? mode : 'generate'
})

const dialogTitle = computed(() => {
  if (activeMode.value === 'quality') return 'AI 检查文书'
  if (activeMode.value === 'revise') return 'AI 修订已签署文书'
  return 'AI 写文书初稿'
})

const modeTip = computed(() => {
  if (activeMode.value === 'quality') {
    return 'AI 会先对所选文书做基础规则检查，再进行 AI 检查；发现的问题会显示在下方，可打开文书修改后重新检查。'
  }
  if (activeMode.value === 'revise') {
    return 'AI 会以已签署的内容为基础生成下一版修订稿，旧版本和签名会保留；生成后请核对，并重新检查、提交、签署。'
  }
  return '不选已有草稿时，AI 会新建一份独立的文书初稿（草稿），不会修改已有文书；生成后请核对再检查、提交、签署。生成失败不会产生新文书。'
})

const submitButtonText = computed(() => {
  if (activeMode.value === 'quality') return '开始检查'
  if (activeMode.value === 'revise') return '生成修订稿'
  return '开始写初稿'
})

const aiDocumentGenerationStatus = computed(() => props.aiStatus?.document_generation || null)
const aiQualityStatus = computed(() => props.aiStatus?.quality_ai || null)
const documentGenerationNotReady = computed(() =>
  activeMode.value !== 'quality' && isAiServiceNotReady(aiDocumentGenerationStatus.value)
)
const documentGenerationNotice = computed(() =>
  documentGenerationNotReady.value ? documentAiReadinessNotice(aiDocumentGenerationStatus.value) : ''
)
const qualityAiNotice = computed(() =>
  activeMode.value === 'quality' ? qualityAiReadinessNotice(aiQualityStatus.value) : ''
)
const submitDisabled = computed(() => documentGenerationNotReady.value)

const hasCurrentDocuments = computed(() =>
  documentsLoaded.value &&
  documentsEncounterNo.value !== '' &&
  documentsEncounterNo.value === form.encounter_no.trim()
)

const documentsNeedLoadHint = computed(() => {
  if (!form.encounter_no.trim()) return '请先输入住院号，再点击“读取患者文书”读取文书。'
  return '请点击“读取患者文书”读取这位患者的文书。'
})

const generationCandidates = computed(() => {
  if (!hasCurrentDocuments.value) return []
  return documents.value.filter((doc) =>
    doc?.doc_type === form.doc_type &&
    AI_EDITABLE_DOCUMENT_STATUSES.includes(doc?.status) &&
    !isHomepageDocument(doc)
  )
})

const selectedGenerationDocument = computed(() => {
  if (!form.document_id) return null
  return generationCandidates.value.find((doc) => doc.document_id === form.document_id) || null
})

const selectedGenerationHint = computed(() => {
  const doc = selectedGenerationDocument.value
  if (!doc) return ''
  const title = documentTypeTitle(doc)
  const custom = documentCustomTitle(doc)
  const label = custom ? `${title} · ${custom}` : title
  const rawVersion = doc.current_version
  const currentVersion = Number(rawVersion)
  const hasVersion = rawVersion !== undefined && rawVersion !== null && rawVersion !== '' && Number.isFinite(currentVersion)
  const nextPart = hasVersion ? `（第 ${currentVersion + 1} 版）` : ''
  return `已选择基于《${label}》生成下一版${nextPart}；旧版本保留在版本历史中，但这份文书的当前版本会切换为新版本。`
})

const qualityCandidates = computed(() => {
  if (!hasCurrentDocuments.value) return []
  return documents.value.filter((doc) => !isHomepageDocument(doc) && doc?.status !== 'ARCHIVED')
})

const reviseCandidates = computed(() => {
  if (!hasCurrentDocuments.value) return []
  return documents.value.filter((doc) => !isHomepageDocument(doc) && doc?.status === 'SIGNED')
})

const modeCandidates = computed(() => {
  if (activeMode.value === 'quality') return qualityCandidates.value
  if (activeMode.value === 'revise') return reviseCandidates.value
  return generationCandidates.value
})

function normalizeUpper(value) {
  return String(value ?? '').trim().toUpperCase()
}

function isActiveTaskStatus(status) {
  return ACTIVE_TASK_STATUSES.includes(normalizeUpper(status))
}

function isActiveAiStatus(status) {
  return ACTIVE_AI_STATUSES.includes(normalizeUpper(status))
}

function isHomepageDocument(doc) {
  return doc?.doc_type === 'HOMEPAGE' || String(doc?.document_id || '').startsWith('HOME_')
}

// ---------------------------------------------------------------------------
// 生成任务展示
// ---------------------------------------------------------------------------

const generationStatus = computed(() => normalizeUpper(generationTask.value?.status))
const isGenerationActive = computed(() => isActiveTaskStatus(generationStatus.value))
const isGenerationSettled = computed(() => SETTLED_TASK_STATUSES.includes(generationStatus.value))
const generationStatusTone = computed(() => GENERATION_TASK_TONES[generationStatus.value] || 'info')
const generationResultDocumentId = computed(() => {
  if (generationStatus.value !== 'READY') return ''
  return generationTaskResultDocumentId(generationTask.value) || ''
})
const generationErrorFallback = computed(() =>
  activeMode.value === 'revise' ? '生成修订稿失败' : '生成初稿失败'
)
const generationReadyText = computed(() => {
  const task = generationTask.value
  if (!task) return ''
  const versionNo = task.result_version_no
  const versionPart = versionNo !== undefined && versionNo !== null && versionNo !== ''
    ? `（第 ${versionNo} 版）`
    : ''
  if (activeMode.value === 'revise') {
    return `修订稿已生成${versionPart}，旧签名保留，请核对后重新检查、提交、签署`
  }
  if (createdAsNewDocument.value) {
    return `已新建文书并生成初稿${versionPart}，请核对后检查、提交、签署`
  }
  return `初稿已生成${versionPart}，请核对后检查、提交、签署`
})
const generationFailedText = computed(() => {
  const task = generationTask.value || {}
  return `生成失败：${documentAiErrorText(task.error_code, task.error_message)}`
})

// ---------------------------------------------------------------------------
// 质控运行展示
// ---------------------------------------------------------------------------

const isQualityActive = computed(() => isActiveAiStatus(qualityRun.value?.ai_status))
const qualityAiStatusLabel = computed(() => AI_STATUS_LABELS[qualityRun.value?.ai_status] || '未进行 AI 检查')
const qualityFailureText = computed(() => {
  const run = qualityRun.value
  if (!run) return ''
  const hasDetail = Boolean(String(run.ai_error_code || '').trim() || String(run.ai_error_message || '').trim())
  if (!hasDetail) return 'AI 检查未完成（不能视为检查通过）'
  return `AI 检查未完成：${qualityAiErrorText(run.ai_error_code, run.ai_error_message)}（不能视为检查通过）`
})

function defectSeverityLabel(defect) {
  return DEFECT_SEVERITY_LABELS[defect?.severity] || '—'
}

function defectSourceLabel(defect) {
  return DEFECT_SOURCE_LABELS[defect?.source] || '—'
}

function defectStatusLabel(defect) {
  return DEFECT_STATUS_LABELS[defect?.status] || '—'
}

function documentOptionLabel(doc, { statusFirst = false } = {}) {
  const title = documentTypeTitle(doc)
  const custom = documentCustomTitle(doc)
  const base = custom ? `${title} · ${custom}` : title
  const status = DOCUMENT_STATUS_LABELS[doc?.status] || doc?.status || '—'
  const version = doc?.current_version ?? '—'
  return statusFirst ? `${base}（${status}，第 ${version} 版）` : `${base}（第 ${version} 版，${status}）`
}

// ---------------------------------------------------------------------------
// 生命周期与重置
// ---------------------------------------------------------------------------

function resetDialogState() {
  activeSeq += 1
  documentsSeq += 1
  defectsSeq += 1
  stopGenerationPolling()
  stopQualityPolling()

  form.encounter_no = String(props.initialEncounterNo || '').trim()
  form.doc_type = 'DAILY_PROGRESS_NOTE'
  form.document_id = ''
  form.clinician_notes = ''

  documents.value = []
  documentsLoading.value = false
  documentsLoaded.value = false
  documentsError.value = ''
  documentsEncounterNo.value = ''

  submitting.value = false
  submitError.value = ''

  generationTask.value = null
  generationTaskEncounterNo.value = ''
  generationRefreshing.value = false
  generationPaused.value = false
  generationAttempts = 0
  createdAsNewDocument.value = false

  qualityRun.value = null
  qualityRunEncounterNo.value = ''
  qualityTargetDocumentId.value = ''
  qualityRefreshing.value = false
  qualityPaused.value = false
  qualityAttempts = 0

  defects.value = []
  defectsLoading.value = false
  defectsLoaded.value = false
  defectsError.value = ''

  if (form.encounter_no) {
    loadDocuments()
  }
}

function onDialogVisibleChange(value) {
  if (!value) {
    stopGenerationPolling()
    stopQualityPolling()
  }
  emit('update:modelValue', Boolean(value))
}

function closeDialog() {
  stopGenerationPolling()
  stopQualityPolling()
  emit('update:modelValue', false)
}

// ---------------------------------------------------------------------------
// 文书读取
// ---------------------------------------------------------------------------

function handleLoadDocuments() {
  if (submitting.value || documentsLoading.value) return
  loadDocuments()
}

function syncSelectedDocument() {
  if (!form.document_id) return
  const list = modeCandidates.value
  if (!list.some((doc) => doc.document_id === form.document_id)) {
    form.document_id = ''
  }
}

async function loadDocuments() {
  const encounterNo = form.encounter_no.trim()
  if (!encounterNo) {
    documentsError.value = '请填写住院号'
    return
  }
  const seq = ++documentsSeq
  const life = activeSeq
  documentsLoading.value = true
  documentsError.value = ''
  try {
    const data = await listDocuments({ encounter_no: encounterNo, limit: 100, offset: 0 })
    if (disposed || life !== activeSeq || seq !== documentsSeq) return
    const list = Array.isArray(data?.documents) ? data.documents : []
    const seen = new Set()
    // 排除病案首页投影并按文书编号去重
    documents.value = list.filter((doc) => {
      if (!doc || typeof doc !== 'object') return false
      if (isHomepageDocument(doc)) return false
      const key = doc.document_id || `${doc.doc_type || ''}:${doc.encounter_no || ''}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    documentsEncounterNo.value = encounterNo
    documentsLoaded.value = true
    syncSelectedDocument()
  } catch (failure) {
    if (disposed || life !== activeSeq || seq !== documentsSeq) return
    documents.value = []
    documentsEncounterNo.value = ''
    documentsLoaded.value = false
    documentsError.value = failure?.message || '读取患者文书失败'
  } finally {
    if (!disposed && life === activeSeq && seq === documentsSeq) documentsLoading.value = false
  }
}

function onDocTypeChange() {
  form.document_id = ''
}

// ---------------------------------------------------------------------------
// 生成任务（generate / revise）提交与轮询
// ---------------------------------------------------------------------------

function stopGenerationPolling() {
  generationPollToken += 1
  if (generationTimer) clearTimeout(generationTimer)
  generationTimer = null
  generationPolling.value = false
}

function applyGenerationTask(task) {
  if (!task || typeof task !== 'object') return
  generationTask.value = { ...(generationTask.value || {}), ...task }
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
    ElMessage.info(POLL_PAUSED_TEXT)
    return
  }
  generationAttempts += 1
  const life = activeSeq
  const token = generationPollToken
  generationPolling.value = true
  generationTimer = setTimeout(async () => {
    generationTimer = null
    if (disposed || life !== activeSeq || token !== generationPollToken) return
    try {
      const data = await getDocumentGenerationTask(taskId)
      if (disposed || life !== activeSeq || token !== generationPollToken) return
      if (!generationTask.value || generationTask.value.task_id !== taskId) return
      applyGenerationTask(data?.task)
      if (isGenerationActive.value) {
        scheduleGenerationPoll()
      } else {
        stopGenerationPolling()
      }
    } catch (failure) {
      if (disposed || life !== activeSeq || token !== generationPollToken) return
      if (!generationTask.value || generationTask.value.task_id !== taskId) return
      stopGenerationPolling()
      generationPaused.value = true
      const message = documentAiRequestErrorText(failure, generationErrorFallback.value)
      submitError.value = message
      ElMessage.error(message)
    }
  }, POLL_INTERVAL_MS)
}

async function refreshGenerationTask() {
  const taskId = generationTask.value?.task_id
  if (!taskId || generationRefreshing.value) return
  const life = activeSeq
  generationRefreshing.value = true
  stopGenerationPolling()
  try {
    const data = await getDocumentGenerationTask(taskId)
    if (disposed || life !== activeSeq) return
    if (!generationTask.value || generationTask.value.task_id !== taskId) return
    applyGenerationTask(data?.task)
    submitError.value = ''
    generationPaused.value = false
    if (isGenerationActive.value) {
      generationAttempts = 0
      scheduleGenerationPoll()
    } else {
      stopGenerationPolling()
    }
  } catch (failure) {
    if (disposed || life !== activeSeq) return
    generationPaused.value = true
    const message = documentAiRequestErrorText(failure, generationErrorFallback.value)
    submitError.value = message
    ElMessage.error(message)
  } finally {
    if (!disposed && life === activeSeq) generationRefreshing.value = false
  }
}

async function submitGeneration() {
  const mode = activeMode.value
  const encounterNo = form.encounter_no.trim()
  if (!encounterNo) {
    submitError.value = '请填写住院号'
    ElMessage.warning('请填写住院号')
    return
  }
  if (documentGenerationNotReady.value) {
    const message = documentGenerationNotice.value || 'AI 生成当前不可用'
    submitError.value = message
    ElMessage.warning(message)
    return
  }
  let selectedDoc = null
  if (mode === 'revise') {
    selectedDoc = reviseCandidates.value.find((doc) => doc.document_id === form.document_id) || null
    if (!selectedDoc) {
      submitError.value = '请选择要修订的已签署文书'
      ElMessage.warning('请选择要修订的已签署文书')
      return
    }
  }

  const life = activeSeq
  submitting.value = true
  submitError.value = ''
  stopGenerationPolling()
  generationTask.value = null
  generationTaskEncounterNo.value = ''
  generationAttempts = 0
  generationPaused.value = false
  createdAsNewDocument.value = false
  try {
    const clinicianNotes = form.clinician_notes.trim() || undefined
    let payload
    let submittedAsNewDocument = false
    if (mode === 'revise') {
      payload = {
        encounter_no: encounterNo,
        document_id: selectedDoc.document_id,
        doc_type: selectedDoc.doc_type,
        clinician_notes: clinicianNotes
      }
    } else {
      payload = {
        encounter_no: encounterNo,
        doc_type: form.doc_type,
        clinician_notes: clinicianNotes
      }
      if (form.document_id) {
        payload.document_id = form.document_id
      } else {
        payload.create_new_document = true
        submittedAsNewDocument = true
      }
    }
    const data = await createDocumentGenerationTask(payload)
    if (disposed || life !== activeSeq) return
    const task = data?.task
    if (!task?.task_id) throw new Error('未获取到任务编号，请稍后重试')
    generationTask.value = task
    generationTaskEncounterNo.value = encounterNo
    createdAsNewDocument.value = mode === 'generate' && submittedAsNewDocument
    ElMessage.success(mode === 'revise'
      ? 'AI 修订任务已提交，完成后会生成下一版'
      : '已开始写初稿')
    if (isGenerationActive.value) {
      scheduleGenerationPoll()
    }
  } catch (failure) {
    if (disposed || life !== activeSeq) return
    const message = documentAiRequestErrorText(failure, generationErrorFallback.value)
    submitError.value = message
    ElMessage.error(message)
  } finally {
    if (!disposed && life === activeSeq) submitting.value = false
  }
}

function openGenerationResult() {
  const documentId = generationResultDocumentId.value
  if (!documentId) return
  emit('openDocument', {
    encounterNo: generationTaskEncounterNo.value || form.encounter_no.trim(),
    documentId
  })
}

// ---------------------------------------------------------------------------
// 质控运行（quality）提交与轮询
// ---------------------------------------------------------------------------

function stopQualityPolling() {
  qualityPollToken += 1
  if (qualityTimer) clearTimeout(qualityTimer)
  qualityTimer = null
  qualityPolling.value = false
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
    ElMessage.info(POLL_PAUSED_TEXT)
    return
  }
  qualityAttempts += 1
  const life = activeSeq
  const token = qualityPollToken
  qualityPolling.value = true
  qualityTimer = setTimeout(async () => {
    qualityTimer = null
    if (disposed || life !== activeSeq || token !== qualityPollToken) return
    try {
      const data = await getQualityRun(runId)
      if (disposed || life !== activeSeq || token !== qualityPollToken) return
      if (!qualityRun.value || qualityRun.value.run_id !== runId) return
      if (data?.run) {
        qualityRun.value = { ...qualityRun.value, ...data.run, run_id: runId }
      }
      if (isQualityActive.value) {
        scheduleQualityPoll()
      } else {
        stopQualityPolling()
        await loadDefects()
      }
    } catch (failure) {
      if (disposed || life !== activeSeq || token !== qualityPollToken) return
      if (!qualityRun.value || qualityRun.value.run_id !== runId) return
      stopQualityPolling()
      qualityPaused.value = true
      const message = documentAiRequestErrorText(failure, '查询检查进度失败')
      submitError.value = message
      ElMessage.error(message)
    }
  }, POLL_INTERVAL_MS)
}

async function refreshQualityRun() {
  const runId = qualityRun.value?.run_id
  if (!runId || qualityRefreshing.value) return
  const life = activeSeq
  qualityRefreshing.value = true
  stopQualityPolling()
  try {
    const data = await getQualityRun(runId)
    if (disposed || life !== activeSeq) return
    if (!qualityRun.value || qualityRun.value.run_id !== runId) return
    if (data?.run) {
      qualityRun.value = { ...qualityRun.value, ...data.run, run_id: runId }
    }
    submitError.value = ''
    qualityPaused.value = false
    if (isQualityActive.value) {
      qualityAttempts = 0
      scheduleQualityPoll()
    } else {
      stopQualityPolling()
      await loadDefects()
    }
  } catch (failure) {
    if (disposed || life !== activeSeq) return
    qualityPaused.value = true
    const message = documentAiRequestErrorText(failure, '刷新检查状态失败')
    submitError.value = message
    ElMessage.error(message)
  } finally {
    if (!disposed && life === activeSeq) qualityRefreshing.value = false
  }
}

async function loadDefects() {
  const documentId = qualityTargetDocumentId.value || qualityRun.value?.document_id || ''
  if (!documentId) return
  const seq = ++defectsSeq
  const life = activeSeq
  defectsLoading.value = true
  defectsError.value = ''
  try {
    const data = await listQualityDefects({ document_id: documentId, limit: 100, offset: 0 })
    if (disposed || life !== activeSeq || seq !== defectsSeq) return
    defects.value = Array.isArray(data?.defects) ? data.defects : []
    defectsLoaded.value = true
  } catch (failure) {
    if (disposed || life !== activeSeq || seq !== defectsSeq) return
    defectsError.value = failure?.message || '读取问题列表失败'
  } finally {
    if (!disposed && life === activeSeq && seq === defectsSeq) defectsLoading.value = false
  }
}

async function submitQuality() {
  const encounterNo = form.encounter_no.trim()
  if (!encounterNo) {
    submitError.value = '请填写住院号'
    ElMessage.warning('请填写住院号')
    return
  }
  const selectedDoc = qualityCandidates.value.find((doc) => doc.document_id === form.document_id) || null
  if (!selectedDoc) {
    submitError.value = '请选择要检查的文书'
    ElMessage.warning('请选择要检查的文书')
    return
  }

  const life = activeSeq
  submitting.value = true
  submitError.value = ''
  stopQualityPolling()
  qualityRun.value = null
  qualityRunEncounterNo.value = ''
  qualityAttempts = 0
  qualityPaused.value = false
  qualityTargetDocumentId.value = selectedDoc.document_id
  defects.value = []
  defectsLoaded.value = false
  defectsError.value = ''
  defectsSeq += 1
  try {
    const data = await createQualityRun({
      encounter_no: encounterNo,
      document_id: selectedDoc.document_id
    })
    if (disposed || life !== activeSeq) return
    const run = data?.run
    if (!run?.run_id) throw new Error('未获取到检查结果，请稍后重试')
    qualityRun.value = run
    qualityRunEncounterNo.value = encounterNo
    qualityTargetDocumentId.value = selectedDoc.document_id
    ElMessage.success('已开始检查')
    if (isQualityActive.value) {
      scheduleQualityPoll()
    } else {
      await loadDefects()
    }
  } catch (failure) {
    if (disposed || life !== activeSeq) return
    const message = documentAiRequestErrorText(failure, '开始检查失败')
    submitError.value = message
    ElMessage.error(message)
  } finally {
    if (!disposed && life === activeSeq) submitting.value = false
  }
}

function openQualityDocument() {
  const documentId = qualityTargetDocumentId.value || qualityRun.value?.document_id || form.document_id
  if (!documentId) return
  emit('openDocument', {
    encounterNo: qualityRunEncounterNo.value || form.encounter_no.trim(),
    documentId
  })
}

function submit() {
  if (submitting.value) return
  if (activeMode.value === 'quality') return submitQuality()
  return submitGeneration()
}

watch(
  () => [props.modelValue, props.mode],
  ([visible]) => {
    if (visible) {
      resetDialogState()
    } else {
      activeSeq += 1
      stopGenerationPolling()
      stopQualityPolling()
      submitting.value = false
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  disposed = true
  activeSeq += 1
  stopGenerationPolling()
  stopQualityPolling()
})
</script>

<style scoped>
.ada-encounter-row { display: flex; align-items: center; gap: 8px; width: 100%; }
.ada-encounter-row .el-input { flex: 1 1 auto; min-width: 0; }
.ada-encounter-row .el-button { flex: 0 0 auto; }
.ada-inline-error { margin: 8px 0 0; }
.ada-field-hint { margin-top: 4px; }
.ada-result { margin-top: 12px; padding: 12px 14px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.ada-result-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.ada-result-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ada-result-text { margin: 8px 0 0; }
.ada-failure-note { margin-top: 4px; }
.ada-defects { margin-top: 10px; padding-top: 8px; border-top: 1px dashed #e1e7e2; }
.ada-defects-title { margin-bottom: 6px; color: #242724; font-size: 13px; font-weight: 600; }
.ada-defects-empty { padding: 2px 0; }
.ada-defect-item { margin-bottom: 8px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fff; }
.ada-defect-item:last-child { margin-bottom: 0; }
.ada-defect-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }
.ada-defect-message { margin-bottom: 4px; color: #242724; font-size: 13px; font-weight: 600; line-height: 1.6; word-break: break-word; }
</style>
