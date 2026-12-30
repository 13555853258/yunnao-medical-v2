<template>
  <div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="!canCreateManualDraft" @click="openDraftDialog">新建文书草稿</el-button>
      <span class="toolbar-btn-with-help">
        <el-button plain :disabled="!canCreateNew || aiGenerationDisabled" @click="openGenerationDialog">AI 生成文书初稿</el-button>
        <CaHelpTip label="AI 生成文书初稿说明" text="不选已有文书时会新建一份独立文书初稿，不会修改已有文书；选择已有文书则在这份文书上生成下一版。" />
      </span>
      <el-button :loading="loading" @click="loadDocuments">刷新</el-button>
      <span class="ca-toolbar-label">类型</span>
      <el-select v-model="filters.doc_type" clearable placeholder="全部类型" style="width: 170px" @change="search">
        <el-option v-for="type in DOC_TYPES" :key="type" :label="DOC_TYPE_LABELS[type]" :value="type" />
      </el-select>
      <span class="ca-toolbar-label">状态</span>
      <el-select v-model="filters.status" clearable placeholder="全部状态" style="width: 170px" @change="search">
        <el-option v-for="(label, value) in DOCUMENT_STATUS_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <span class="toolbar-btn-with-help">
        <span class="ca-toolbar-label">说明</span>
        <CaHelpTip label="病历文书说明" :text="DOCUMENTS_GUIDE_TEXT" />
      </span>
    </div>

    <div v-if="aiGenerationNotice" class="ca-warn ai-generation-notice" role="status">
      {{ aiGenerationNotice }}
    </div>
    <div v-if="isDischarged" class="ca-warn">
      当前住院状态为“{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}”，仅可人工补建缺失的出院小结，不能新建其他类型文书或 AI 生成初稿。已有出院小结仍可打开查看。
    </div>
    <div v-else-if="!canCreateNew" class="ca-warn">
      当前住院状态为“{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}”，不能新建文书草稿或 AI 生成初稿；已有文书仍可打开查看（已签署文书可发起修订）。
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
      <el-table-column label="文书" min-width="230">
        <template #default="{ row }">
          <el-button link type="primary" class="doc-main-title" @click="openDocument(row)">{{ documentTypeTitle(row) }}</el-button>
          <div v-if="documentCustomTitle(row)" class="ca-meta doc-custom-title">{{ documentCustomTitle(row) }}</div>
          <div class="ca-meta ca-mono doc-id-line">编号 {{ row.document_id || '—' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="150">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="DOCUMENT_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(DOCUMENT_STATUS_LABELS, row.status) }}
          </el-tag>
          <el-tag v-if="row.current?.signed" size="small" type="success" effect="plain" style="margin-left: 4px">已签署 v{{ row.current_version }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="当前版本" width="90">
        <template #default="{ row }">第 {{ row.current_version ?? '—' }} 版</template>
      </el-table-column>
      <el-table-column label="来源" min-width="110">
        <template #default="{ row }">
          <span
            class="doc-source-cell"
            :title="row.current?.model_name ? `生成模型：${row.current.model_name}` : undefined"
          >{{ labelOf(DOCUMENT_SOURCE_LABELS, row.current?.source_type) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="记录时间 / 最近保存" min-width="180">
        <template #header>
          <span title="记录时间：这份文书对应的实际记录时间；最近保存：最后一次保存或修改的时间">记录时间 / 最近保存</span>
        </template>
        <template #default="{ row }">
          <div :title="`记录时间：${formatDateTime(row.occurred_at_ms)}`">{{ formatDateTime(row.occurred_at_ms) }}</div>
          <div class="ca-meta" :title="`最近保存：${formatDateTime(row.updated_at_ms)}`">最近保存 {{ formatDateTime(row.updated_at_ms) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="160" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDocument(row)">打开</el-button>
          <el-button
            v-if="canDeleteDocument(row)"
            link
            type="danger"
            @click="openDeleteDialog(row)"
          >删除草稿</el-button>
        </template>
      </el-table-column>
    </el-table>

    <CaPager v-model:page="page" v-model:limit="limit" :count="documents.length" :loading="loading" />

    <el-dialog v-if="draftVisible" v-model="draftVisible" title="新建文书草稿" width="560px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">新建说明</span>
        <CaHelpTip label="新建文书草稿说明" :text="draftDialogHelpText" />
      </div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="文书类型（必填）" required>
          <el-select v-model="draftForm.doc_type" :disabled="isDischarged" style="width: 100%" @change="onDraftTypeChange">
            <el-option v-for="type in draftTypeOptions" :key="type" :label="DOC_TYPE_LABELS[type]" :value="type" />
          </el-select>
          <div v-if="draftTemplate" class="ca-meta" style="margin-top: 4px">
            当前模板：{{ draftTemplate.name }}（第 {{ draftTemplate.version }} 版，需在 {{ draftTemplate.due_minutes }} 分钟内完成）
            <template v-if="draftTemplateSectionLabels.length">，章节：{{ draftTemplateSectionLabels.join('、') }}</template>
          </div>
          <div v-else class="ca-meta" style="margin-top: 4px">未找到该类型的可用模板，暂时无法创建。</div>
        </el-form-item>
        <el-form-item label="文书标题（选填，不填就用文书类型名）">
          <el-input v-model="draftForm.title" maxlength="128" />
        </el-form-item>
        <el-form-item label="记录时间（选填，默认现在）">
          <el-date-picker v-model="draftForm.occurred_at" type="datetime" placeholder="选择记录时间" style="width: 100%" />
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

    <el-dialog v-if="generationVisible" v-model="generationVisible" title="AI 生成文书初稿" width="600px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">生成说明</span>
        <CaHelpTip label="AI 生成文书初稿说明" :text="GENERATION_DIALOG_HELP_TEXT" />
      </div>
      <div v-if="aiGenerationNotice" class="ca-warn" style="margin-bottom: 10px">{{ aiGenerationNotice }}</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="文书类型（必填）" required>
          <el-select v-model="generationForm.doc_type" style="width: 100%" @change="onGenerationTypeChange">
            <el-option v-for="type in DOC_TYPES" :key="type" :label="DOC_TYPE_LABELS[type]" :value="type" />
          </el-select>
        </el-form-item>
        <el-form-item label="基于已有文书（可选）">
          <el-select v-model="generationForm.document_id" clearable placeholder="不选则新建一份独立文书；选择后会在该文书上生成下一版" style="width: 100%">
            <el-option
              v-for="doc in generationCandidateDocuments"
              :key="doc.document_id"
              :label="`${documentTypeTitle(doc)}${documentCustomTitle(doc) ? ' · ' + documentCustomTitle(doc) : ''}（第 ${doc.current_version} 版，${labelOf(DOCUMENT_STATUS_LABELS, doc.status)}）`"
              :value="doc.document_id"
            />
          </el-select>
          <div v-if="selectedGenerationHint" class="ca-meta" style="margin-top: 4px">
            {{ selectedGenerationHint }}
          </div>
        </el-form-item>
        <el-form-item label="想补充给 AI 的要点（选填）">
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
        <el-button type="primary" :loading="generationSubmitting" @click="submitGeneration">开始生成</el-button>
      </template>
    </el-dialog>

    <DeleteDocumentDraftDialog
      v-model:visible="deleteVisible"
      :document="deleteTarget"
      :title="deleteTarget?.title || ''"
      :doc-type="deleteTarget?.doc_type || ''"
      :current-version="deleteTarget?.current_version ?? ''"
      :busy="deleteBusy"
      :error="deleteError"
      @confirm="confirmDeleteDraft"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  createDocumentDraft,
  createDocumentGenerationTask,
  deleteDocumentDraft,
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
  canDeleteDocumentDraft,
  deleteDocumentDraftErrorText,
  documentAiReadinessNotice,
  documentAiRequestErrorText,
  documentCustomTitle,
  documentSectionLabel,
  documentTypeTitle,
  isAiServiceNotReady
} from '@/utils/documentLabels'
import CaPager from './CaPager.vue'
import CaHelpTip from './CaHelpTip.vue'
import DeleteDocumentDraftDialog from './DeleteDocumentDraftDialog.vue'
import EncounterDocumentGenerationTask from './EncounterDocumentGenerationTask.vue'

const DOCUMENTS_GUIDE_TEXT = '这里管理本次住院的正式文书：可新建文书草稿或让 AI 生成初稿；每保存一次都会生成新版本，核对无误并通过检查后再提交、签署；签署后如需修改，请发起修订。'
const GENERATION_DIALOG_HELP_TEXT = '不选已有文书时，AI 会新建一份独立的同类型文书初稿，不会修改已有文书；如选择了已有草稿，则在该文书上生成下一版（旧版本保留，但当前版本会切换为新版本）；生成后请核对、修改，再检查、提交和签署；生成失败不会产生新文书或新版本。只有草稿或 AI 初稿可以继续让 AI 修改；这里只列出当前页的文书。'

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

const deleteVisible = ref(false)
const deleteBusy = ref(false)
const deleteError = ref('')
const deleteTarget = ref(null)
let deleteSeq = 0

const generationActive = computed(() =>
  Boolean(generationTask.value && ['PENDING', 'PROCESSING'].includes(generationTask.value.status))
)

const canCreateNew = computed(() => !CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const isDischarged = computed(() => props.encounter?.status === 'DISCHARGED')
const canCreateManualDraft = computed(() => canCreateNew.value || isDischarged.value)
const draftDialogHelpText = computed(() => isDischarged.value
  ? '已出院待归档时，只能补建缺失的出院小结；如果当前页已有出院小结，会优先帮你打开。'
  : '会按所选文书类型套用模板，创建一个空白草稿；创建后填写内容并保存即可。')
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

const selectedGenerationDocument = computed(() => {
  if (!generationForm.document_id) return null
  return generationCandidateDocuments.value.find((doc) => doc.document_id === generationForm.document_id) || null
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

function canDeleteDocument(row) {
  return canDeleteDocumentDraft(row, {
    encounterStatus: props.encounter?.status || '',
    generationActive: generationActive.value
  })
}

function openDeleteDialog(row) {
  if (!canDeleteDocument(row)) {
    ElMessage.warning('只有未提交、未签署且未归档的文书草稿可以删除')
    return
  }
  deleteSeq += 1
  deleteTarget.value = row
  deleteError.value = ''
  deleteVisible.value = true
}

async function confirmDeleteDraft(reason) {
  if (deleteBusy.value || !deleteTarget.value) return
  const reasonText = String(reason || '').trim()
  if (!reasonText) {
    ElMessage.warning('请填写删除原因')
    return
  }
  const target = deleteTarget.value
  const seq = ++deleteSeq
  deleteBusy.value = true
  deleteError.value = ''
  try {
    await deleteDocumentDraft(target.document_id, {
      expected_version: target.current_version,
      reason: reasonText
    })
    if (seq !== deleteSeq || disposed) return
    deleteVisible.value = false
    deleteTarget.value = null
    ElMessage.success('已删除文书草稿')
    if (documents.value.length <= 1 && page.value > 1) {
      page.value -= 1
    } else {
      await loadDocuments()
    }
  } catch (failure) {
    if (seq !== deleteSeq || disposed) return
    if (failure?.code === 40901) {
      deleteError.value = '文书版本已变化（版本冲突），已刷新最新列表；请核对后再操作。'
      ElMessage.error(deleteError.value)
      deleteVisible.value = false
      await loadDocuments()
    } else {
      const message = deleteDocumentDraftErrorText(failure)
      deleteError.value = message
      ElMessage.error(message)
      await loadDocuments()
    }
  } finally {
    if (seq === deleteSeq) deleteBusy.value = false
  }
}

function openGenerationDialog() {
  if (!canCreateNew.value) {
    ElMessage.warning('当前住院状态不能 AI 生成初稿')
    return
  }
  if (aiGenerationDisabled.value) {
    ElMessage.warning(aiGenerationNotice.value || 'AI 生成初稿当前不可用，请新建文书草稿并手工编辑')
    return
  }
  if (generationTask.value && ['PENDING', 'PROCESSING'].includes(generationTask.value.status)) {
    if (!generationPolling.value) {
      ElMessage.warning('AI 初稿状态还没确认，请先点击“刷新状态”，或点击“收起”后重新生成')
    } else {
      ElMessage.warning('已有一份初稿正在生成，请等它完成或失败后再试')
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
    ElMessage.info('初稿还在生成中，请点击任务卡片上的“刷新状态”继续确认')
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
      ElMessage.error(`${documentAiRequestErrorText(failure, '查询初稿生成进度失败')}，请点击任务卡片上的“刷新状态”重试`)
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
    ElMessage.error(documentAiRequestErrorText(failure, '刷新初稿生成状态失败'))
  } finally {
    generationRefreshing.value = false
  }
}

async function submitGeneration() {
  if (generationSubmitting.value) return
  if (!canCreateNew.value) {
    ElMessage.warning('当前住院状态不能 AI 生成初稿')
    return
  }
  if (aiGenerationDisabled.value) {
    ElMessage.warning(aiGenerationNotice.value || 'AI 生成初稿当前不可用，请新建文书草稿并手工编辑')
    return
  }
  if (!generationForm.doc_type) {
    ElMessage.warning('请选择文书类型')
    return
  }
  if (generationTask.value && ['PENDING', 'PROCESSING'].includes(generationTask.value.status)) {
    ElMessage.warning('已有一份初稿还没生成完，请先刷新状态确认结果，或收起任务卡片')
    return
  }
  generationSubmitting.value = true
  try {
    const payload = {
      encounter_no: props.encounter.encounter_no,
      doc_type: generationForm.doc_type,
      clinician_notes: generationForm.clinician_notes.trim() || undefined
    }
    if (generationForm.document_id) payload.document_id = generationForm.document_id
    else payload.create_new_document = true
    const data = await createDocumentGenerationTask(payload)
    const task = data?.task
    if (!task?.task_id) throw new Error('未获取到初稿编号，请稍后重试')
    stopGenerationPolling()
    generationAttempts = 0
    generationTask.value = task
    generationVisible.value = false
    ElMessage.success('已开始生成初稿')
    if (['PENDING', 'PROCESSING'].includes(task.status)) scheduleGenerationPoll()
    else await loadDocuments()
  } catch (failure) {
    ElMessage.error(documentAiRequestErrorText(failure, '生成初稿失败'))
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

<style scoped>
.toolbar-btn-with-help { display: inline-flex; align-items: center; gap: 4px; }
</style>
