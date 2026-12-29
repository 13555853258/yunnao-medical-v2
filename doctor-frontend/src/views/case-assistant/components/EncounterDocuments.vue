<template>
  <div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="!canCreateManualDraft" @click="openDraftDialog">新建人工文书草稿</el-button>
      <el-button plain :disabled="!canCreateNew || aiGenerationDisabled" @click="openGenerationDialog">AI 生成文书草稿</el-button>
      <el-button :loading="loading" @click="loadDocuments">刷新</el-button>
      <span class="ca-toolbar-label">类型</span>
      <el-select v-model="filters.doc_type" clearable placeholder="全部类型" style="width: 170px" @change="search">
        <el-option v-for="type in DOC_TYPES" :key="type" :label="DOC_TYPE_LABELS[type]" :value="type" />
      </el-select>
      <span class="ca-toolbar-label">状态</span>
      <el-select v-model="filters.status" clearable placeholder="全部状态" style="width: 170px" @change="search">
        <el-option v-for="(label, value) in DOCUMENT_STATUS_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
    </div>

    <div v-if="aiGenerationNotice" class="ca-warn ai-generation-notice" role="status">
      {{ aiGenerationNotice }}
    </div>
    <div v-if="isDischarged" class="ca-warn">
      当前住院状态为“{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}”，仅可人工补建缺失的出院小结，不能新建其他类型文书或发起 AI 生成。已有出院小结仍可打开查看。
    </div>
    <div v-else-if="!canCreateNew" class="ca-warn">
      当前住院状态为“{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}”，不能新建人工草稿或发起 AI 生成；已有文书仍可打开查看（已签署文书可发起修订）。
    </div>
    <EncounterDocumentGenerationTask
      :task="generationTask"
      :polling="generationPolling"
      :refreshing="generationRefreshing"
      @refresh="refreshGenerationTask"
      @clear="clearGenerationTask"
      @open="openDocument"
    />

    <div v-if="error" class="ca-error">{{ error }}</div>

    <el-table v-loading="loading" :data="documents" empty-text="该住院记录暂无文书">
      <el-table-column label="文书标题" min-width="200">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDocument(row)">{{ row.title || labelOf(DOC_TYPE_LABELS, row.doc_type) }}</el-button>
          <div class="ca-meta ca-mono">{{ row.document_id }}</div>
        </template>
      </el-table-column>
      <el-table-column label="类型" min-width="120">
        <template #default="{ row }">{{ labelOf(DOC_TYPE_LABELS, row.doc_type) }}</template>
      </el-table-column>
      <el-table-column label="状态" min-width="140">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="DOCUMENT_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(DOCUMENT_STATUS_LABELS, row.status) }}
          </el-tag>
          <el-tag v-if="row.current?.signed" size="small" type="success" effect="plain" style="margin-left: 4px">已签署 v{{ row.current_version }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="当前版本" width="90">
        <template #default="{ row }">v{{ row.current_version ?? '—' }}</template>
      </el-table-column>
      <el-table-column label="来源" min-width="110">
        <template #default="{ row }">
          {{ labelOf(DOCUMENT_SOURCE_LABELS, row.current?.source_type) }}
          <div v-if="row.current?.model_name" class="ca-meta">模型：{{ row.current.model_name }}</div>
        </template>
      </el-table-column>
      <el-table-column label="发生 / 更新时间" min-width="160">
        <template #default="{ row }">
          <div>{{ formatDateTime(row.occurred_at_ms) }}</div>
          <div class="ca-meta">更新 {{ formatDateTime(row.updated_at_ms) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="90" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDocument(row)">打开</el-button>
        </template>
      </el-table-column>
    </el-table>

    <CaPager v-model:page="page" v-model:limit="limit" :count="documents.length" :loading="loading" />

    <el-dialog v-model="draftVisible" title="新建人工文书草稿" width="560px" :close-on-click-modal="false">
      <div v-if="isDischarged" class="ca-dialog-tip">
        待归档住院记录只能人工补建缺失的出院小结。当前页已有出院小结时会优先打开；如已有出院小结但未显示在当前页，创建时系统会提示不能重复创建。
      </div>
      <div v-else class="ca-dialog-tip">
        草稿将按所选文书类型对应的已发布模板创建，初始为空内容。创建后可填写内容并保存为新版本。
      </div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="文书类型（必填）" required>
          <el-select v-model="draftForm.doc_type" :disabled="isDischarged" style="width: 100%" @change="onDraftTypeChange">
            <el-option v-for="type in draftTypeOptions" :key="type" :label="DOC_TYPE_LABELS[type]" :value="type" />
          </el-select>
          <div v-if="draftTemplate" class="ca-meta" style="margin-top: 4px">
            当前发布模板：{{ draftTemplate.name }}（v{{ draftTemplate.version }}，时限 {{ draftTemplate.due_minutes }} 分钟）
            <template v-if="draftTemplateSectionLabels.length">，章节：{{ draftTemplateSectionLabels.join('、') }}</template>
          </div>
          <div v-else class="ca-meta" style="margin-top: 4px">未找到该类型已发布的模板，暂时无法创建该类型文书。</div>
        </el-form-item>
        <el-form-item label="标题（可选，留空使用默认标题）">
          <el-input v-model="draftForm.title" maxlength="128" />
        </el-form-item>
        <el-form-item label="发生时间（可选，默认当前时间）">
          <el-date-picker v-model="draftForm.occurred_at" type="datetime" placeholder="选择发生时间" style="width: 100%" />
        </el-form-item>
        <el-form-item label="创建原因（必填）" required>
          <el-input v-model="draftForm.reason" maxlength="500" placeholder="例如 完成今日查房记录" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="draftCreating" @click="draftVisible = false">取消</el-button>
        <el-button type="primary" :loading="draftCreating" @click="submitDraft">创建草稿</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="generationVisible" title="AI 生成文书草稿" width="600px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">
        系统会在后台生成候选草稿，生成完成后仍需医生审核、修改，并完成质控、提交和签署；生成失败不会创建新的文书版本。
      </div>
      <div v-if="aiGenerationNotice" class="ca-warn" style="margin-bottom: 10px">{{ aiGenerationNotice }}</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="文书类型（必填）" required>
          <el-select v-model="generationForm.doc_type" style="width: 100%" @change="onGenerationTypeChange">
            <el-option v-for="type in DOC_TYPES" :key="type" :label="DOC_TYPE_LABELS[type]" :value="type" />
          </el-select>
        </el-form-item>
        <el-form-item label="基于已有文书（可选）">
          <el-select v-model="generationForm.document_id" clearable placeholder="留空则由系统自动查找同类文书或新建" style="width: 100%">
            <el-option
              v-for="doc in generationCandidateDocuments"
              :key="doc.document_id"
              :label="`${doc.title || labelOf(DOC_TYPE_LABELS, doc.doc_type)}（v${doc.current_version}，${labelOf(DOCUMENT_STATUS_LABELS, doc.status)}）`"
              :value="doc.document_id"
            />
          </el-select>
          <div class="ca-meta" style="margin-top: 4px">仅草稿或 AI 待审核状态的同类文书可以由 AI 继续编辑；这里只列出当前页的文书，留空时系统会自动查找或新建。</div>
        </el-form-item>
        <el-form-item label="医生补充要点（可选，最多 8000 字）">
          <el-input
            v-model="generationForm.clinician_notes"
            type="textarea"
            :rows="4"
            maxlength="8000"
            show-word-limit
            placeholder="例如：患者入院后体温变化、查体发现与今日处理要点"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="generationSubmitting" @click="generationVisible = false">关闭</el-button>
        <el-button type="primary" :loading="generationSubmitting" @click="submitGeneration">创建生成任务</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  createDocumentDraft,
  createDocumentGenerationTask,
  getAssistantAiStatus,
  getDocumentGenerationTask,
  listDocumentTemplates,
  listDocuments
} from '@/api/caseAssistant'
import {
  AI_EDITABLE_DOCUMENT_STATUSES,
  CLOSED_ENCOUNTER_STATUSES,
  DOCUMENT_SOURCE_LABELS,
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_STATUS_TONES,
  DOC_TYPES,
  DOC_TYPE_LABELS,
  ENCOUNTER_STATUS_LABELS,
  formatDateTime,
  labelOf,
  toEpochMs
} from '@/utils/caseAssistant'
import {
  documentAiReadinessNotice,
  documentAiRequestErrorText,
  documentSectionLabel,
  isAiServiceNotReady
} from '@/utils/documentLabels'
import CaPager from './CaPager.vue'
import EncounterDocumentGenerationTask from './EncounterDocumentGenerationTask.vue'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const route = useRoute()
const router = useRouter()

const documents = ref([])
const loading = ref(false)
const error = ref('')
const filters = reactive({ doc_type: '', status: '' })
const page = ref(1)
const limit = ref(20)

const templates = ref([])
const draftVisible = ref(false)
const draftCreating = ref(false)
const draftForm = reactive({ doc_type: 'ADMISSION_RECORD', title: '', occurred_at: null, reason: '创建人工文书草稿' })

const generationVisible = ref(false)
const generationSubmitting = ref(false)
const generationRefreshing = ref(false)
const generationForm = reactive({ doc_type: 'DAILY_PROGRESS_NOTE', document_id: '', clinician_notes: '' })
const generationTask = ref(null)
const generationPolling = ref(false)
let generationTimer = null
let generationAttempts = 0
let disposed = false

const canCreateNew = computed(() => !CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const isDischarged = computed(() => props.encounter?.status === 'DISCHARGED')
const canCreateManualDraft = computed(() => canCreateNew.value || isDischarged.value)
const aiStatus = ref(null)
let aiStatusSeq = 0
const documentGenerationStatus = computed(() => aiStatus.value?.document_generation || null)
// 仅在明确拿到 ready === false 时禁用 AI 生成；接口失败/字段缺失保持原有可点行为。
const aiGenerationDisabled = computed(() => isAiServiceNotReady(documentGenerationStatus.value))
const aiGenerationNotice = computed(() => documentAiReadinessNotice(documentGenerationStatus.value))

async function loadAiStatus() {
  const seq = ++aiStatusSeq
  try {
    const data = await getAssistantAiStatus()
    if (seq !== aiStatusSeq || disposed) return
    aiStatus.value = data && typeof data === 'object' ? data : null
  } catch {
    if (seq === aiStatusSeq && !disposed) aiStatus.value = null
  }
}
const draftTypeOptions = computed(() => (isDischarged.value ? ['DISCHARGE_SUMMARY'] : DOC_TYPES))
const publishedTemplates = computed(() => {
  const byType = new Map()
  for (const template of templates.value) {
    if (template.published === false) continue
    const previous = byType.get(template.doc_type)
    if (!previous || Number(template.version || 0) > Number(previous.version || 0)) {
      byType.set(template.doc_type, template)
    }
  }
  return byType
})

const draftTemplate = computed(() => publishedTemplates.value.get(draftForm.doc_type) || null)
const draftTemplateSectionLabels = computed(() =>
  Array.isArray(draftTemplate.value?.sections)
    ? draftTemplate.value.sections.map((section) => documentSectionLabel(section))
    : []
)

const generationCandidateDocuments = computed(() =>
  documents.value.filter(
    (doc) => doc.doc_type === generationForm.doc_type && AI_EDITABLE_DOCUMENT_STATUSES.includes(doc.status)
  )
)

async function loadTemplates() {
  try {
    const data = await listDocumentTemplates({ limit: 100, offset: 0 })
    templates.value = Array.isArray(data?.templates) ? data.templates : []
  } catch {
    // 模板只用于提示，失败不阻塞文书列表
  }
}

let documentsSeq = 0
async function loadDocuments() {
  if (!props.encounter?.encounter_no) return
  const seq = ++documentsSeq
  const encounterNo = props.encounter.encounter_no
  const limitValue = limit.value
  const offsetValue = (page.value - 1) * limitValue
  loading.value = true
  error.value = ''
  try {
    const data = await listDocuments({
      encounter_no: encounterNo,
      doc_type: filters.doc_type || undefined,
      status: filters.status || undefined,
      limit: limitValue,
      offset: offsetValue
    })
    if (seq !== documentsSeq) return
    const list = Array.isArray(data?.documents) ? data.documents : []
    // 病案首页并入文书后，旧版后端会在列表里重复返回同一首页投影；按 document_id 去重避免重复行。
    const seen = new Set()
    documents.value = list.filter((doc) => {
      const key = doc?.document_id || `${doc?.doc_type || ''}:${doc?.encounter_no || ''}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  } catch (failure) {
    if (seq !== documentsSeq) return
    error.value = failure?.message || '加载文书列表失败'
  } finally {
    if (seq === documentsSeq) loading.value = false
  }
}

function search() {
  if (page.value === 1) loadDocuments()
  else page.value = 1
}

function openDocument(target) {
  const documentId = typeof target === 'string' ? target : String(target?.document_id || '')
  const docType = typeof target === 'object' && target ? String(target.doc_type || '') : ''
  if (docType === 'HOMEPAGE' || documentId.startsWith('HOME_')) {
    // 病案首页的写入由专用首页命令维护，普通文书编辑器只读且后端会拒绝写入。
    const from = route?.query?.from
    router.replace({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: props.encounter.encounter_no },
      query: { tab: 'homepage', ...(from ? { from } : {}) }
    })
    return
  }
  const from = route?.query?.from
  router.push({
    name: 'CaseAssistantDocument',
    params: { encounterNo: props.encounter.encounter_no, documentId },
    ...(from ? { query: { from } } : {})
  })
}

function findExistingDischargeSummary() {
  return documents.value.find((doc) => doc.doc_type === 'DISCHARGE_SUMMARY') || null
}

function openExistingDischargeSummary() {
  if (!isDischarged.value) return false
  const existing = findExistingDischargeSummary()
  if (!existing?.document_id) return false
  ElMessage.info('该住院记录已有出院小结，已为您打开已有文书')
  draftVisible.value = false
  openDocument(existing.document_id)
  return true
}

function openDraftDialog() {
  if (!canCreateManualDraft.value) {
    ElMessage.warning('当前住院状态不允许新建文书')
    return
  }
  if (openExistingDischargeSummary()) return
  draftForm.doc_type = isDischarged.value ? 'DISCHARGE_SUMMARY' : 'ADMISSION_RECORD'
  draftForm.title = ''
  draftForm.occurred_at = null
  draftForm.reason = '创建人工文书草稿'
  draftVisible.value = true
}

function onDraftTypeChange() {
  draftForm.title = ''
}

async function submitDraft() {
  if (draftCreating.value) return
  if (!canCreateManualDraft.value) {
    ElMessage.warning('当前住院状态不允许新建文书')
    return
  }
  if (isDischarged.value && draftForm.doc_type !== 'DISCHARGE_SUMMARY') {
    ElMessage.warning('待归档住院记录仅允许补建出院小结')
    return
  }
  if (openExistingDischargeSummary()) return
  if (!draftForm.doc_type) {
    ElMessage.warning('请选择文书类型')
    return
  }
  if (!draftForm.reason.trim()) {
    ElMessage.warning('请填写创建原因')
    return
  }
  draftCreating.value = true
  try {
    const data = await createDocumentDraft({
      encounter_no: props.encounter.encounter_no,
      doc_type: draftForm.doc_type,
      title: draftForm.title.trim() || undefined,
      reason: draftForm.reason.trim(),
      occurred_at_ms: toEpochMs(draftForm.occurred_at)
    })
    const doc = data?.document
    if (!doc?.document_id) throw new Error('未获取到新建文书编号，请稍后重试')
    ElMessage.success('文书草稿已创建')
    draftVisible.value = false
    openDocument(doc.document_id)
  } catch (failure) {
    if (isDischarged.value && isDuplicateDischargeSummaryError(failure)) {
      ElMessage.warning('该住院记录已有出院小结，不能重复创建。请关闭弹窗并在文书列表或分页中打开已有出院小结')
      return
    }
    ElMessage.error(failure?.message || '创建文书草稿失败')
  } finally {
    draftCreating.value = false
  }
}

function isDuplicateDischargeSummaryError(failure) {
  const message = `${failure?.rawMessage || ''} ${failure?.message || ''}`.toLowerCase()
  return message.includes('document already exists for this encounter and type') || message.includes('该住院记录已存在相同文书')
}

function openGenerationDialog() {
  if (!canCreateNew.value) {
    ElMessage.warning('当前住院状态不允许发起 AI 生成任务')
    return
  }
  if (aiGenerationDisabled.value) {
    ElMessage.warning(aiGenerationNotice.value || 'AI 生成当前不可用，请新建人工文书草稿并手工编辑')
    return
  }
  if (generationTask.value && ['PENDING', 'PROCESSING'].includes(generationTask.value.status)) {
    if (!generationPolling.value) {
      ElMessage.warning('AI 生成任务状态尚未确认，请先点击任务卡片上的“刷新状态”，或点击“收起”后重新发起')
    } else {
      ElMessage.warning('已有 AI 生成任务正在处理中，请等待任务完成或失败后重新发起')
    }
    return
  }
  generationForm.doc_type = 'DAILY_PROGRESS_NOTE'
  generationForm.document_id = ''
  generationForm.clinician_notes = ''
  generationVisible.value = true
}

function onGenerationTypeChange() {
  generationForm.document_id = ''
}

function clearGenerationTask() {
  stopGenerationPolling()
  generationTask.value = null
}

function stopGenerationPolling() {
  if (generationTimer) clearTimeout(generationTimer)
  generationTimer = null
  generationPolling.value = false
}

function scheduleGenerationPoll() {
  if (disposed || generationTimer) return
  const taskId = generationTask.value?.task_id
  if (!taskId) return
  if (generationAttempts >= 90) {
    stopGenerationPolling()
    ElMessage.info('AI 生成任务仍在处理中，请点击任务卡片上的“刷新状态”继续确认')
    return
  }
  generationAttempts += 1
  generationPolling.value = true
  generationTimer = setTimeout(async () => {
    generationTimer = null
    try {
      const data = await getDocumentGenerationTask(taskId)
      if (!generationTask.value || generationTask.value.task_id !== taskId) return
      const task = data?.task
      if (task) generationTask.value = { ...generationTask.value, ...task }
      if (task && ['PENDING', 'PROCESSING'].includes(task.status)) {
        scheduleGenerationPoll()
      } else {
        stopGenerationPolling()
        await loadDocuments()
      }
    } catch (failure) {
      stopGenerationPolling()
      ElMessage.error(`${documentAiRequestErrorText(failure, '查询 AI 生成任务失败')}，请点击任务卡片上的“刷新状态”重试`)
    }
  }, 2000)
}

async function refreshGenerationTask() {
  const taskId = generationTask.value?.task_id
  if (!taskId || generationRefreshing.value) return
  generationRefreshing.value = true
  try {
    const data = await getDocumentGenerationTask(taskId)
    if (!generationTask.value || generationTask.value.task_id !== taskId) return
    const task = data?.task
    if (task) generationTask.value = { ...generationTask.value, ...task }
    if (task && ['PENDING', 'PROCESSING'].includes(task.status)) {
      generationAttempts = 0
      scheduleGenerationPoll()
    } else {
      stopGenerationPolling()
      await loadDocuments()
    }
  } catch (failure) {
    ElMessage.error(documentAiRequestErrorText(failure, '刷新 AI 生成任务失败'))
  } finally {
    generationRefreshing.value = false
  }
}

async function submitGeneration() {
  if (generationSubmitting.value) return
  if (!canCreateNew.value) {
    ElMessage.warning('当前住院状态不允许发起 AI 生成任务')
    return
  }
  if (aiGenerationDisabled.value) {
    ElMessage.warning(aiGenerationNotice.value || 'AI 生成当前不可用，请新建人工文书草稿并手工编辑')
    return
  }
  if (!generationForm.doc_type) {
    ElMessage.warning('请选择文书类型')
    return
  }
  if (generationTask.value && ['PENDING', 'PROCESSING'].includes(generationTask.value.status)) {
    ElMessage.warning('已有 AI 生成任务尚未完成，请先刷新状态确认结果或收起任务卡片')
    return
  }
  generationSubmitting.value = true
  try {
    const data = await createDocumentGenerationTask({
      encounter_no: props.encounter.encounter_no,
      doc_type: generationForm.doc_type,
      document_id: generationForm.document_id || undefined,
      clinician_notes: generationForm.clinician_notes.trim() || undefined
    })
    const task = data?.task
    if (!task?.task_id) throw new Error('未获取到生成任务编号，请稍后重试')
    stopGenerationPolling()
    generationAttempts = 0
    generationTask.value = task
    generationVisible.value = false
    ElMessage.success('AI 生成任务已受理')
    if (['PENDING', 'PROCESSING'].includes(task.status)) scheduleGenerationPoll()
    else await loadDocuments()
  } catch (failure) {
    ElMessage.error(documentAiRequestErrorText(failure, '创建 AI 生成任务失败'))
  } finally {
    generationSubmitting.value = false
  }
}

watch(page, () => loadDocuments())
watch(limit, () => {
  if (page.value === 1) loadDocuments()
  else page.value = 1
})

onMounted(() => {
  loadAiStatus()
  loadTemplates()
  loadDocuments()
})

onBeforeUnmount(() => {
  disposed = true
  aiStatusSeq += 1
  stopGenerationPolling()
})
</script>
