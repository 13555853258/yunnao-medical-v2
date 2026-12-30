<template>
  <div class="ca-page">
    <button type="button" class="ca-back" @click="goBack">← 返回患者页</button>

    <div v-if="loading && !document" class="ca-card"><div class="ca-empty">正在加载文书…</div></div>
    <div v-else-if="fatalError && !document" class="ca-card">
      <div class="ca-error">{{ fatalError }}</div>
      <el-button type="primary" @click="loadAll">重新加载</el-button>
    </div>

    <template v-else-if="document">
      <div class="ca-page-head">
        <div>
          <h1>
            {{ document.title || labelOf(DOC_TYPE_LABELS, document.doc_type) }}
            <el-tag size="small" effect="plain" :type="DOCUMENT_STATUS_TONES[document.status] || 'info'" style="margin-left: 8px; vertical-align: middle">
              {{ labelOf(DOCUMENT_STATUS_LABELS, document.status) }}
            </el-tag>
          </h1>
          <p>
            {{ labelOf(DOC_TYPE_LABELS, document.doc_type) }}
            · 当前版本 v{{ document.current_version }}
            · 住院号 {{ encounterNo }}
          </p>
        </div>
        <div class="ca-page-actions">
          <el-button :loading="loading" @click="refreshDocument">刷新</el-button>
          <el-button
            v-if="effectiveCanRevise"
            plain
            :disabled="generationActive"
            :title="generationActive ? 'AI 生成任务进行中，请等待完成后再发起修订' : ''"
            @click="openRevisionDialog"
          >发起修订</el-button>
        </div>
      </div>

      <div v-if="fatalError" class="ca-error" role="alert">{{ fatalError }}</div>

      <div v-if="isHomepageProjection" class="ca-warn" role="alert">
        病案首页由「首页与归档 → 病案首页」统一维护，这里只能查看。
        <el-button size="small" type="primary" plain style="margin-left: 8px" @click="openHomepage">前往病案首页</el-button>
      </div>

      <div v-if="versionConflict" class="ca-warn" role="alert">
        文书已被更新（可能其他医生刚保存，或 AI 已生成新版本）。你的修改已保留，没有覆盖任何数据。
        <el-button size="small" type="warning" plain style="margin-left: 8px" :loading="loading" @click="refreshDocument">
          刷新最新内容
        </el-button>
        <el-button size="small" plain :loading="loading" @click="resetEditorFromCurrent">放弃我的修改并载入最新版本内容</el-button>
      </div>
      <div v-if="editorStale" class="ca-hint" role="alert">
        系统已有新版本 v{{ staleVersion }}，当前编辑区还是旧版本内容。为避免覆盖他人或 AI 的修改，保存已暂停。
        请先点击
        <el-button size="small" text type="primary" :disabled="loading" @click="resetEditorFromCurrent">载入最新版本内容</el-button>
        （会覆盖编辑区当前内容），再重新编辑或保存。
      </div>

      <div class="doc-layout">
        <div class="doc-main">
          <DocumentEditorCard
            :document="document"
            :can-edit="effectiveCanEdit"
            :dirty="dirty"
            :saving="saving"
            :editor-stale="editorStale"
            :version-conflict="versionConflict"
            :edit-error="editError"
            :section-keys="sectionKeys"
            :current-section-keys="currentSectionKeys"
            :draft="draft"
            v-model:save-reason="saveReason"
            @save="saveDraft"
            @discard="discardPreservedDraft"
          />

          <DocumentQualityCard
            :document="document"
            :quality-run="qualityRun"
            :quality-run-history="qualityRunHistory"
            :quality-runs-loading="qualityRunsLoading"
            :quality-runs-error="qualityRunsError"
            :quality-creating="qualityCreating"
            :quality-polling="qualityPolling"
            :defects="defects"
            :defects-loading="defectsLoading"
            :archived="isArchived"
            :quality-ai-status="qualityAiStatus"
            :current-version-id="currentVersionId"
            :is-run-current="isRunCurrent"
            :current-version-defects="currentVersionDefects"
            :active-current-defects="activeCurrentDefects"
            :closed-current-defects="closedCurrentDefects"
            :historical-defects="historicalDefects"
            :active-blocker-count="activeBlockerCount"
            :active-defect-count="activeDefectCount"
            @refresh-defects="handleDefectsUpdated"
            @start-quality="handleStartQuality"
            @refresh-quality="refreshQualityRun"
            @defects-updated="handleDefectsUpdated"
          />
        </div>

        <div class="doc-side">
          <DocumentActionsCard
            :document="document"
            :can-edit="effectiveCanEdit"
            :can-submit="effectiveCanSubmit"
            :can-submit-and-sign="effectiveCanSubmitAndSign"
            :can-revise="effectiveCanRevise"
            :can-generate="effectiveCanGenerate"
            :can-generate-revision="effectiveCanGenerateRevision"
            :generation-active="generationActive"
            :ai-generation-disabled="aiGenerationDisabled"
            :ai-generation-notice="aiGenerationNotice"
            :can-delete="canDeleteDocument"
            :dirty="dirty"
            :editor-stale="editorStale"
            :version-conflict="versionConflict"
            @submit="openSubmitDialog"
            @submit-sign="openSubmitAndSignDialog"
            @sign="openSignDialog"
            @revision="openRevisionDialog"
            @generate="openGenerationDialog"
            @generate-revision="openRevisionGenerationDialog"
            @delete="openDeleteDialog"
          />

          <DocumentVersionHistory
            :document="document"
            :versions="versions"
            :versions-loading="versionsLoading"
            :can-restore="restoreAvailable"
            :restore-disabled-reason="restoreDisabledReason"
            :restoring-version-no="restoringVersionNo"
            @refresh="loadVersions"
            @preview="previewVersion"
            @restore="restoreVersion"
          />
        </div>
      </div>

      <!-- AI 生成任务卡片 -->
      <DocumentGenerationTaskCard
        v-if="generationTask"
        :generation-task="generationTask"
        :generation-refreshing="generationRefreshing"
        :generation-awaiting-refresh="generationAwaitingRefresh"
        :mode="generationTaskMode"
        :document-version="document.current_version"
        @refresh="refreshGenerationTask"
        @reload="reloadAfterGeneration"
        @clear="clearGenerationTask"
      />

      <!-- 保存原因、提交、签署、修订、AI 对话框 -->
      <DocumentActionDialogs
        v-model:submit-visible="submitVisible"
        v-model:submit-reason="submitReason"
        v-model:submit-sign-visible="submitSignVisible"
        v-model:submit-sign-reason="submitSignReason"
        v-model:submit-sign-statement="submitSignStatement"
        v-model:sign-visible="signVisible"
        v-model:sign-statement="signStatement"
        v-model:revision-visible="revisionVisible"
        v-model:revision-reason="revisionReason"
        v-model:generation-visible="generationVisible"
        v-model:generation-notes="generationNotes"
        v-model:version-preview-visible="versionPreviewVisible"
        :submitting="submitting"
        :signing="signing"
        :revising="revising"
        :generation-submitting="generationSubmitting"
        :submit-sign-phase="submitSignPhase"
        :submit-sign-busy="submitSignBusy"
        :generation-mode="generationMode"
        :document-version="document.current_version"
        :dirty="dirty"
        :version-preview="versionPreview"
        @confirm-submit="confirmSubmit"
        @confirm-submit-sign="confirmSubmitAndSign"
        @confirm-sign="confirmSign"
        @confirm-revision="confirmRevision"
        @confirm-generation="confirmGeneration"
      />

      <DeleteDocumentDraftDialog
        v-model:visible="deleteVisible"
        :document="document"
        :title="document.title || ''"
        :doc-type="document.doc_type || ''"
        :current-version="document.current_version"
        :busy="deleteBusy"
        :error="deleteError"
        @confirm="confirmDeleteDraft"
      />
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  deleteDocumentDraft,
  getAssistantAiStatus,
  getEncounter,
  listDocumentVersions,
  updateDocumentVersion
} from '@/api/caseAssistant'
import {
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_STATUS_TONES,
  DOC_TYPE_LABELS,
  EDITABLE_DOCUMENT_STATUSES,
  labelOf
} from '@/utils/caseAssistant'
import {
  canDeleteDocumentDraft,
  deleteDocumentDraftErrorText,
  documentAiReadinessNotice,
  isAiServiceNotReady
} from '@/utils/documentLabels'
import DeleteDocumentDraftDialog from './components/DeleteDocumentDraftDialog.vue'
import DocumentActionDialogs from './document-workspace/DocumentActionDialogs.vue'
import DocumentActionsCard from './document-workspace/DocumentActionsCard.vue'
import DocumentEditorCard from './document-workspace/DocumentEditorCard.vue'
import DocumentGenerationTaskCard from './document-workspace/DocumentGenerationTaskCard.vue'
import DocumentQualityCard from './document-workspace/DocumentQualityCard.vue'
import DocumentVersionHistory from './document-workspace/DocumentVersionHistory.vue'
import { useDocumentActions } from './document-workspace/useDocumentActions'
import { useDocumentEditor } from './document-workspace/useDocumentEditor'
import { useDocumentGeneration } from './document-workspace/useDocumentGeneration'
import { useDocumentQuality } from './document-workspace/useDocumentQuality'

const props = defineProps({
  encounterNo: { type: String, required: true },
  documentId: { type: String, required: true }
})

const route = useRoute()
const router = useRouter()
const document = ref(null)
const versions = ref([])
const loading = ref(false)
const versionsLoading = ref(false)
const restoringVersionNo = ref(0)
const fatalError = ref('')
const encounterArchived = ref(false)
let disposed = false
let versionsSeq = 0
let encounterStateSeq = 0
let aiStatusSeq = 0
const aiStatus = ref(null)
const documentGenerationStatus = computed(() => aiStatus.value?.document_generation || null)
const qualityAiStatus = computed(() => aiStatus.value?.quality_ai || null)
// 仅在明确拿到 document_generation.ready === false 时禁用/提示；接口失败或字段缺失保持原有行为。
const aiGenerationDisabled = computed(() => isAiServiceNotReady(documentGenerationStatus.value))
const aiGenerationNotice = computed(() => documentAiReadinessNotice(documentGenerationStatus.value))

async function loadAiStatus() {
  const seq = ++aiStatusSeq
  try {
    const data = await getAssistantAiStatus()
    if (seq !== aiStatusSeq || disposed) return
    aiStatus.value = data && typeof data === 'object' ? data : null
  } catch {
    // AI 就绪状态仅用于提示与禁用，读取失败时静默降级，不阻塞文书工作区。
    if (seq === aiStatusSeq && !disposed) aiStatus.value = null
  }
}

const isArchived = computed(() =>
  encounterArchived.value || document.value?.status === 'ARCHIVED'
)
const isHomepageProjection = computed(() =>
  document.value?.doc_type === 'HOMEPAGE' ||
  String(document.value?.document_id || '').startsWith('HOME_')
)

function openHomepage() {
  const query = { tab: 'homepage' }
  if (route.query?.from) query.from = route.query.from
  router.push({
    name: 'CaseAssistantEncounter',
    params: { encounterNo: props.encounterNo },
    query
  })
}

function goBack() {
  const query = { tab: 'documents' }
  if (route.query?.from) query.from = route.query.from
  router.push({
    name: 'CaseAssistantEncounter',
    params: { encounterNo: props.encounterNo },
    query
  })
}

async function loadVersions() {
  const documentId = props.documentId
  const seq = ++versionsSeq
  versionsLoading.value = true
  try {
    const data = await listDocumentVersions(documentId, { limit: 100, offset: 0 })
    if (seq !== versionsSeq || props.documentId !== documentId) return
    versions.value = Array.isArray(data?.versions) ? data.versions : []
  } catch (failure) {
    if (seq !== versionsSeq || props.documentId !== documentId) return
    ElMessage.error(failure?.message || '加载版本历史失败')
  } finally {
    if (seq === versionsSeq) versionsLoading.value = false
  }
}

// 住院病案归档后质控缺陷只读；getEncounter 失败或未返回状态时静默按未归档处理。
async function loadEncounterArchiveState() {
  const encounterNo = props.encounterNo
  const seq = ++encounterStateSeq
  if (!encounterNo) {
    encounterArchived.value = false
    return
  }
  try {
    const data = await getEncounter(encounterNo)
    if (seq !== encounterStateSeq || props.encounterNo !== encounterNo) return
    encounterArchived.value = data?.encounter?.status === 'ARCHIVED'
  } catch {
    if (seq !== encounterStateSeq || props.encounterNo !== encounterNo) return
    encounterArchived.value = false
  }
}

let editor
const quality = useDocumentQuality({
  document,
  isDisposed: () => disposed,
  refreshDocumentState: (...args) => editor.refreshDocumentState(...args)
})
editor = useDocumentEditor({
  props,
  document,
  loading,
  fatalError,
  isDisposed: () => disposed,
  loadVersions,
  refreshDefects: quality.refreshDefects,
  refreshQualityRuns: quality.refreshQualityRuns,
  stopQualityPolling: quality.stopQualityPolling,
  clearQualityRun: quality.clearQualityRun
})

const {
  draft,
  saveReason,
  saving,
  editError,
  versionConflict,
  editorStale,
  staleVersion,
  canEdit,
  sectionKeys,
  currentSectionKeys,
  dirty,
  loadAll,
  refreshDocument,
  saveDraft,
  resetEditorFromCurrent,
  discardPreservedDraft
} = editor

const {
  qualityRun,
  qualityRunHistory,
  qualityRunsLoading,
  qualityRunsError,
  qualityCreating,
  qualityPolling,
  defects,
  defectsLoading,
  currentVersionId,
  isRunCurrent,
  currentVersionDefects,
  historicalDefects,
  activeCurrentDefects,
  closedCurrentDefects,
  activeBlockerCount,
  activeDefectCount,
  handleDefectsUpdated,
  refreshQualityRun,
  startDocumentQuality
} = quality

const generation = useDocumentGeneration({
  document,
  isDisposed: () => disposed,
  dirty: editor.dirty,
  editorStale: editor.editorStale,
  loadDocument: editor.loadDocument,
  loadVersions,
  refreshDefects: quality.refreshDefects,
  refreshQualityRuns: quality.refreshQualityRuns,
  stopQualityPolling: quality.stopQualityPolling,
  clearQualityRun: quality.clearQualityRun,
  isGenerationDisabled: () => aiGenerationDisabled.value,
  generationDisabledNotice: () => aiGenerationNotice.value,
  isArchived: () => isArchived.value,
  isHomepage: () => isHomepageProjection.value
})

const {
  generationVisible,
  generationSubmitting,
  generationRefreshing,
  generationNotes,
  generationTask,
  generationMode,
  generationTaskMode,
  canGenerate,
  canGenerateRevision,
  generationActive,
  generationAwaitingRefresh,
  openGenerationDialog,
  openRevisionGenerationDialog,
  clearGenerationTask,
  refreshGenerationTask,
  confirmGeneration,
  reloadAfterGeneration
} = generation

const actions = useDocumentActions({
  props,
  document,
  editor,
  quality,
  loadVersions,
  refreshDefects: quality.refreshDefects,
  isDisposed: () => disposed,
  isGenerationActive: () => generationActive.value
})

const {
  submitting,
  signing,
  revising,
  submitVisible,
  submitReason,
  submitSignVisible,
  submitSignPhase,
  submitSignReason,
  submitSignStatement,
  submitSignBusy,
  signVisible,
  signStatement,
  revisionVisible,
  revisionReason,
  versionPreviewVisible,
  versionPreview,
  canSubmit,
  canRevise,
  openSubmitDialog,
  confirmSubmit,
  openSubmitAndSignDialog,
  confirmSubmitAndSign,
  openSignDialog,
  confirmSign,
  openRevisionDialog,
  confirmRevision,
  previewVersion
} = actions

function handleStartQuality() {
  if (isArchived.value || isHomepageProjection.value) return
  void startDocumentQuality()
}

const effectiveCanEdit = computed(() => canEdit.value && !isHomepageProjection.value)
const effectiveCanSubmit = computed(() => canSubmit.value && !isHomepageProjection.value)
const effectiveCanSubmitAndSign = computed(() => canSubmit.value && !isHomepageProjection.value)
const effectiveCanGenerate = computed(() => canGenerate.value && !isHomepageProjection.value)
const effectiveCanGenerateRevision = computed(() => canGenerateRevision.value && !isHomepageProjection.value)
const effectiveCanRevise = computed(() => canRevise.value && !isHomepageProjection.value)

const restoreAvailable = computed(() =>
  Boolean(document.value && EDITABLE_DOCUMENT_STATUSES.includes(document.value.status)) &&
  effectiveCanEdit.value &&
  !isArchived.value &&
  !isHomepageProjection.value &&
  !generationActive.value
)

const restoreDisabledReason = computed(() => {
  if (dirty.value) return '当前有未保存的修改，请先保存或放弃修改后再恢复'
  if (editorStale.value) return '编辑区还不是最新版本，请先载入最新版本内容后再恢复'
  if (versionConflict.value) return '文书已被更新，请先刷新最新内容后再恢复'
  if (Number(restoringVersionNo.value) > 0) return '正在恢复版本，请稍候'
  return ''
})

async function restoreVersion(version) {
  if (Number(restoringVersionNo.value) > 0) return
  const currentDoc = document.value
  if (!currentDoc || !version || !version.version_no) return
  if (!restoreAvailable.value) {
    if (isArchived.value) ElMessage.warning('已归档文书不能恢复历史版本')
    else if (isHomepageProjection.value) ElMessage.warning('病案首页投影不能恢复历史版本')
    else if (generationActive.value) ElMessage.warning('AI 生成任务进行中，请等待完成后再恢复历史版本')
    else ElMessage.warning('当前文书状态不可编辑，不能恢复历史版本')
    return
  }
  const versionNo = version.version_no
  const targetId = currentDoc.document_id
  const expectedVersion = currentDoc.current_version
  if (Number(versionNo) === Number(expectedVersion)) {
    ElMessage.warning('当前版本不需要恢复')
    return
  }
  if (dirty.value) {
    ElMessage.warning('当前有未保存的修改，请先保存或放弃修改后再恢复')
    return
  }
  if (editorStale.value) {
    ElMessage.warning('编辑区还不是最新版本，请先载入最新版本内容后再恢复')
    return
  }
  if (versionConflict.value) {
    ElMessage.warning('文书已被更新，请先刷新最新内容后再恢复')
    return
  }

  const nextVersion = Number(expectedVersion) + 1
  try {
    await ElMessageBox.confirm(
      `将把第 ${versionNo} 版的内容保存为新的第 ${nextVersion} 版，当前版本不会丢失（历史版本都会保留）。是否继续？`,
      '恢复历史版本',
      {
        confirmButtonText: '恢复此版本',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
  } catch {
    return
  }
  if (disposed || props.documentId !== targetId) return
  const latestDoc = document.value
  if (!latestDoc || latestDoc.document_id !== targetId) return
  if (Number(latestDoc.current_version) !== Number(expectedVersion)) {
    ElMessage.warning('文书已被更新，请先刷新最新内容后再恢复')
    return
  }
  if (dirty.value || editorStale.value || versionConflict.value) {
    ElMessage.warning(restoreDisabledReason.value || '当前状态不能恢复历史版本，请刷新后重试')
    return
  }

  restoringVersionNo.value = versionNo
  try {
    const data = await updateDocumentVersion(targetId, {
      expected_version: expectedVersion,
      sections: version.sections || {},
      narrative: version.narrative || '',
      reason: `恢复第 ${versionNo} 版内容`
    })
    if (disposed || props.documentId !== targetId) return
    const updated = data?.document
    if (!updated) throw new Error('未获取到恢复后的文书，请稍后重试')
    const restoredVersion = Number(updated.current_version) || nextVersion
    const activeDoc = document.value
    if (!activeDoc || activeDoc.document_id !== targetId) return
    if (Number(activeDoc.current_version) > restoredVersion) {
      // 恢复请求返回前页面已载入更新的版本：保留较新版本，仅刷新列表数据。
      ElMessage.success(`已将第 ${versionNo} 版内容恢复为新版本（第 ${restoredVersion} 版）`)
    } else {
      quality.stopQualityPolling()
      quality.clearQualityRun()
      document.value = updated
      editor.syncEditorFromDocument()
      saveReason.value = '人工修订文书内容'
      ElMessage.success(`已将第 ${versionNo} 版内容恢复为新版本（第 ${restoredVersion} 版）`)
    }
    await Promise.all([
      loadVersions(),
      quality.refreshDefects(),
      quality.refreshQualityRuns({ retryEmpty: true, retries: 1, delayMs: 400 })
    ])
  } catch (failure) {
    if (disposed || props.documentId !== targetId) return
    if (failure?.code === 40901) {
      versionConflict.value = true
      const ok = await editor.loadDocument()
      if (ok) {
        await Promise.all([
          loadVersions(),
          quality.refreshDefects(),
          quality.refreshQualityRuns()
        ])
        ElMessage.warning('文书已被更新，已刷新最新内容，请重新确认后再恢复')
      } else {
        ElMessage.warning('文书已被更新，请刷新最新内容后重新确认再恢复')
      }
    } else {
      ElMessage.error(failure?.message || '恢复版本失败')
    }
  } finally {
    restoringVersionNo.value = 0
  }
}

const deleteVisible = ref(false)
const deleteBusy = ref(false)
const deleteError = ref('')
let deleteSeq = 0

const canDeleteDocument = computed(() =>
  canDeleteDocumentDraft(document.value, {
    encounterStatus: encounterArchived.value ? 'ARCHIVED' : '',
    generationActive: generationActive.value
  })
)

function openDeleteDialog() {
  if (!document.value || !canDeleteDocument.value) {
    ElMessage.warning('只有未提交、未签署且未归档的草稿可以删除')
    return
  }
  deleteSeq += 1
  deleteError.value = ''
  deleteVisible.value = true
}

async function confirmDeleteDraft(reason) {
  if (deleteBusy.value || !document.value) return
  const reasonText = String(reason || '').trim()
  if (!reasonText) {
    ElMessage.warning('请填写删除原因')
    return
  }
  const targetId = document.value.document_id
  const expectedVersion = document.value.current_version
  const seq = ++deleteSeq
  deleteBusy.value = true
  deleteError.value = ''
  try {
    await deleteDocumentDraft(targetId, { expected_version: expectedVersion, reason: reasonText })
    if (disposed || props.documentId !== targetId) return
    deleteVisible.value = false
    ElMessage.success('已删除文书草稿')
    const query = { tab: 'documents' }
    if (route.query?.from) query.from = route.query.from
    router.push({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: props.encounterNo },
      query
    })
  } catch (failure) {
    if (disposed || props.documentId !== targetId) return
    if (failure?.code === 40901) {
      deleteError.value = '文书版本已变化（版本冲突），已刷新最新内容；请核对后再操作。'
      ElMessage.error(deleteError.value)
      deleteVisible.value = false
      await refreshDocument()
    } else {
      const message = deleteDocumentDraftErrorText(failure)
      deleteError.value = message
      ElMessage.error(message)
      await refreshDocument()
    }
  } finally {
    if (seq === deleteSeq) deleteBusy.value = false
  }
}

watch(
  [() => props.encounterNo, () => props.documentId],
  () => {
    versionsSeq += 1
    versionsLoading.value = false
    restoringVersionNo.value = 0
    deleteSeq += 1
    deleteVisible.value = false
    deleteError.value = ''
    deleteBusy.value = false
    actions.resetForDocument()
    quality.stopQualityPolling()
    generation.stopGenerationPolling()
    document.value = null
    versions.value = []
    editor.resetForDocument()
    quality.resetForDocument()
    generation.resetForDocument()
    encounterArchived.value = false
    loadEncounterArchiveState()
    loadAll()
  }
)

function confirmLeavingDraft() {
  if (dirty.value) {
    try {
      return window.confirm('当前文书有未保存的修改，确定离开吗？')
    } catch {
      return true
    }
  }
  return true
}

onBeforeRouteLeave(confirmLeavingDraft)
onBeforeRouteUpdate((to, from) => {
  const sameDocument = to.params.documentId === from.params.documentId &&
    to.params.encounterNo === from.params.encounterNo
  return sameDocument || confirmLeavingDraft()
})

function handleBeforeUnload(event) {
  if (dirty.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}

onMounted(() => {
  loadEncounterArchiveState()
  loadAiStatus()
  loadAll()
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onBeforeUnmount(() => {
  disposed = true
  aiStatusSeq += 1
  generation.stopGenerationPolling()
  quality.stopQualityPolling()
  window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<style scoped>
.doc-layout { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 16px; align-items: start; }
.doc-main { min-width: 0; }
.doc-side { min-width: 0; }
@media (max-width: 1080px) {
  .doc-layout { grid-template-columns: minmax(0, 1fr); }
}
</style>
