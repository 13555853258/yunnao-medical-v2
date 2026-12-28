import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  reviseDocument,
  signDocument,
  submitDocument
} from '@/api/caseAssistant'
import { SUBMITTABLE_DOCUMENT_STATUSES } from '@/utils/caseAssistant'
import { DEFAULT_SIGN_STATEMENT } from './documentWorkspaceModel'

export function useDocumentActions({
  props,
  document,
  editor,
  quality,
  loadVersions,
  refreshDefects,
  isDisposed
}) {
  const submitting = ref(false)
  const signing = ref(false)
  const revising = ref(false)

  const submitVisible = ref(false)
  const submitReason = ref('提交审签')
  const signVisible = ref(false)
  const signStatement = ref(DEFAULT_SIGN_STATEMENT)
  const revisionVisible = ref(false)
  const revisionReason = ref('')
  const versionPreviewVisible = ref(false)
  const versionPreview = ref(null)

  const canSubmit = computed(() =>
    Boolean(document.value && SUBMITTABLE_DOCUMENT_STATUSES.includes(document.value.status))
  )
  const canRevise = computed(() =>
    Boolean(document.value && ['SIGNED', 'ARCHIVED'].includes(document.value.status) && document.value.current?.signed)
  )

  function openSubmitDialog() {
    if (editor.versionConflict.value) {
      ElMessage.warning('文书版本已变化，请先刷新最新版本信息并确认后再提交')
      return
    }
    if (editor.editorStale.value) {
      ElMessage.warning('编辑区内容基于旧版本，请先载入最新版本内容后再提交')
      return
    }
    if (editor.dirty.value) {
      ElMessage.warning('当前有未保存的修改，请先保存为新草稿版本后再提交')
      return
    }
    submitReason.value = '提交审签'
    submitVisible.value = true
  }

  async function confirmSubmit() {
    if (submitting.value || !document.value) return
    const reason = submitReason.value.trim()
    if (!reason) {
      ElMessage.warning('请填写提交原因')
      return
    }
    submitting.value = true
    try {
      const data = await submitDocument(document.value.document_id, {
        expected_version: document.value.current_version,
        reason
      })
      document.value = data?.document || document.value
      submitVisible.value = false
      ElMessage.success('文书已提交，等待医生签署')
      await loadVersions()
    } catch (failure) {
      if (failure?.code === 40901) {
        await editor.handleMutationVersionConflict()
        submitVisible.value = false
      } else {
        ElMessage.error(failure?.message || '提交文书失败')
      }
    } finally {
      submitting.value = false
    }
  }

  function openSignDialog() {
    if (!document.value) return
    if (editor.versionConflict.value) {
      ElMessage.warning('文书版本已变化，请先刷新最新版本信息并确认后再签署')
      return
    }
    if (editor.editorStale.value) {
      ElMessage.warning('编辑区内容基于旧版本，请先载入最新版本内容后再签署')
      return
    }
    if (editor.dirty.value) {
      ElMessage.warning('当前有未保存的修改，请先保存为新草稿版本后再签署')
      return
    }
    signStatement.value = DEFAULT_SIGN_STATEMENT
    signVisible.value = true
  }

  async function confirmSign() {
    if (signing.value || !document.value) return
    const statement = signStatement.value.trim()
    if (!statement) {
      ElMessage.warning('请填写签署声明')
      return
    }
    if (statement.length > 500) {
      ElMessage.warning('签署声明最多 500 字')
      return
    }
    signing.value = true
    try {
      const data = await signDocument(document.value.document_id, {
        expected_version: document.value.current_version,
        statement
      })
      document.value = data?.document || document.value
      signVisible.value = false
      ElMessage.success('文书已签署')
      await loadVersions()
    } catch (failure) {
      if (failure?.code === 40901) {
        await editor.handleMutationVersionConflict()
        signVisible.value = false
      } else {
        ElMessage.error(failure?.message || '签署文书失败')
      }
    } finally {
      signing.value = false
    }
  }

  function openRevisionDialog() {
    if (!canRevise.value) {
      ElMessage.warning('只有已签署的当前版本才能发起修订')
      return
    }
    revisionReason.value = ''
    revisionVisible.value = true
  }

  async function confirmRevision() {
    if (revising.value || !document.value) return
    const reason = revisionReason.value.trim()
    if (!reason) {
      ElMessage.warning('请填写修订原因')
      return
    }
    const documentId = document.value.document_id
    const signedVersion = document.value.current_version
    revising.value = true
    try {
      const data = await reviseDocument(documentId, { expected_version: signedVersion, reason })
      if (isDisposed() || props.documentId !== documentId) return
      const updated = data?.document
      if (!updated) throw new Error('未获取到修订后的文书，请稍后重试')
      revisionVisible.value = false
      if (document.value?.current_version > updated.current_version) return

      quality.stopQualityPolling()
      quality.clearQualityRun()
      if (updated.current_version !== signedVersion + 1) {
        editor.applyLoadedDocument(updated)
      } else {
        document.value = updated
        if (editor.dirty.value) {
          editor.carryEditsIntoRevision()
        } else {
          editor.syncEditorFromDocument()
          editor.saveReason.value = '人工修订文书内容'
        }
      }

      if (editor.dirty.value) {
        ElMessage.success('已创建修订草稿。之前的修改仍未保存，请核对内容后继续。')
      } else {
        ElMessage.success('已创建修订草稿，请修改后重新保存、质控、提交与签署')
      }
      await Promise.all([loadVersions(), refreshDefects()])
    } catch (failure) {
      if (isDisposed() || props.documentId !== documentId) return
      if (failure?.code === 40901) {
        await editor.handleMutationVersionConflict()
        revisionVisible.value = false
      } else {
        ElMessage.error(failure?.message || '发起修订失败')
      }
    } finally {
      revising.value = false
    }
  }

  function previewVersion(version) {
    versionPreview.value = version
    versionPreviewVisible.value = true
  }

  function resetForDocument() {
    revisionVisible.value = false
  }

  return {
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
    previewVersion,
    resetForDocument
  }
}
