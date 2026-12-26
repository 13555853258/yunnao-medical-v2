<template>
  <div class="ca-page">
    <button type="button" class="ca-back" @click="goBack">← 返回住院工作台</button>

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
            · 文书 <span class="ca-mono">{{ document.document_id }}</span>
            · 住院 <span class="ca-mono">{{ document.encounter_no }}</span>
          </p>
        </div>
        <div class="ca-page-actions">
          <el-button :loading="loading" @click="refreshDocument">刷新</el-button>
          <el-button plain @click="openRevisionDialog">发起修订</el-button>
        </div>
      </div>

      <div v-if="fatalError" class="ca-error" role="alert">{{ fatalError }}</div>

      <div v-if="versionConflict" class="ca-warn" role="alert">
        文书版本已变化（可能其他医生刚保存或 AI 已生成新版本）。你的编辑内容已保留，没有覆盖任何数据。
        <el-button size="small" type="warning" plain style="margin-left: 8px" :loading="loading" @click="refreshDocument">
          刷新最新版本信息
        </el-button>
        <el-button size="small" plain :loading="loading" @click="resetEditorFromCurrent">放弃我的修改并载入最新版本内容</el-button>
      </div>
      <div v-if="editorStale" class="ca-hint" role="alert">
        服务端已有新版本 v{{ staleVersion }}，当前编辑区仍基于旧版本内容。为避免覆盖他人或 AI 的修改，保存已暂停。
        请先点击
        <el-button size="small" text type="primary" :disabled="loading" @click="resetEditorFromCurrent">载入最新版本内容</el-button>
        （会覆盖编辑区当前内容），再重新编辑或保存。
      </div>

      <div class="doc-layout">
        <div class="doc-main">
          <DocumentEditorCard
            :document="document"
            :can-edit="canEdit"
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
            :quality-creating="qualityCreating"
            :quality-polling="qualityPolling"
            :defects="defects"
            :defects-loading="defectsLoading"
            @refresh-defects="handleDefectsUpdated"
            @start-quality="startDocumentQuality"
            @refresh-quality="refreshQualityRun"
            @defects-updated="handleDefectsUpdated"
          />
        </div>

        <div class="doc-side">
          <DocumentActionsCard
            :document="document"
            :can-edit="canEdit"
            :can-submit="canSubmit"
            :can-revise="canRevise"
            :can-generate="canGenerate"
            :generation-active="generationActive"
            :dirty="dirty"
            :editor-stale="editorStale"
            :version-conflict="versionConflict"
            @submit="openSubmitDialog"
            @sign="openSignDialog"
            @revision="openRevisionDialog"
            @generate="openGenerationDialog"
          />

          <DocumentVersionHistory
            :document="document"
            :versions="versions"
            :versions-loading="versionsLoading"
            @refresh="loadVersions"
            @preview="previewVersion"
          />
        </div>
      </div>

      <!-- AI 生成任务卡片 -->
      <DocumentGenerationTaskCard
        v-if="generationTask"
        :generation-task="generationTask"
        :generation-refreshing="generationRefreshing"
        :generation-awaiting-refresh="generationAwaitingRefresh"
        @refresh="refreshGenerationTask"
        @reload="reloadAfterGeneration"
        @clear="clearGenerationTask"
      />

      <!-- 保存原因、提交、签署、修订、AI 对话框 -->
      <DocumentActionDialogs
        v-model:submit-visible="submitVisible"
        v-model:submit-reason="submitReason"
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
        :dirty="dirty"
        :version-preview="versionPreview"
        @confirm-submit="confirmSubmit"
        @confirm-sign="confirmSign"
        @confirm-revision="confirmRevision"
        @confirm-generation="confirmGeneration"
      />
    </template>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { listDocumentVersions } from '@/api/caseAssistant'
import {
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_STATUS_TONES,
  DOC_TYPE_LABELS,
  labelOf
} from '@/utils/caseAssistant'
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

const router = useRouter()
const document = ref(null)
const versions = ref([])
const loading = ref(false)
const versionsLoading = ref(false)
const fatalError = ref('')
let disposed = false

function goBack() {
  router.push({
    name: 'CaseAssistantEncounter',
    params: { encounterNo: props.encounterNo },
    query: { tab: 'documents' }
  })
}

async function loadVersions() {
  versionsLoading.value = true
  try {
    const data = await listDocumentVersions(props.documentId, { limit: 100, offset: 0 })
    versions.value = Array.isArray(data?.versions) ? data.versions : []
  } catch (failure) {
    ElMessage.error(failure?.message || '加载版本历史失败')
  } finally {
    versionsLoading.value = false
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
  qualityCreating,
  qualityPolling,
  defects,
  defectsLoading,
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
  stopQualityPolling: quality.stopQualityPolling,
  clearQualityRun: quality.clearQualityRun
})

const {
  generationVisible,
  generationSubmitting,
  generationRefreshing,
  generationNotes,
  generationTask,
  canGenerate,
  generationActive,
  generationAwaitingRefresh,
  openGenerationDialog,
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
  isDisposed: () => disposed
})

const {
  submitting,
  signing,
  revising,
  submitVisible,
  submitReason,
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
  openSignDialog,
  confirmSign,
  openRevisionDialog,
  confirmRevision,
  previewVersion
} = actions

watch(
  [() => props.encounterNo, () => props.documentId],
  () => {
    actions.resetForDocument()
    quality.stopQualityPolling()
    generation.stopGenerationPolling()
    document.value = null
    versions.value = []
    editor.resetForDocument()
    quality.resetForDocument()
    generation.resetForDocument()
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
  loadAll()
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onBeforeUnmount(() => {
  disposed = true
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
