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
  isDisposed,
  isGenerationActive = () => false
}) {
  const submitting = ref(false)
  const signing = ref(false)
  const revising = ref(false)

  const submitVisible = ref(false)
  const submitReason = ref('提交审签')
  const signVisible = ref(false)
  const signStatement = ref(DEFAULT_SIGN_STATEMENT)
  const submitSignVisible = ref(false)
  const submitSignPhase = ref('SUBMIT')
  const submitSignReason = ref('提交审签')
  const submitSignStatement = ref(DEFAULT_SIGN_STATEMENT)
  const revisionVisible = ref(false)
  const revisionReason = ref('')
  const versionPreviewVisible = ref(false)
  const versionPreview = ref(null)

  const submitSignBusy = computed(() => submitting.value || signing.value)

  const canSubmit = computed(() =>
    Boolean(document.value && SUBMITTABLE_DOCUMENT_STATUSES.includes(document.value.status))
  )
  const canRevise = computed(() =>
    Boolean(document.value && ['SIGNED', 'ARCHIVED'].includes(document.value.status) && document.value.current?.signed)
  )

  function guardSubmitPreconditions(actionLabel) {
    if (editor.versionConflict.value) {
      ElMessage.warning(`文书已被更新，请先刷新最新内容并确认后再${actionLabel}`)
      return false
    }
    if (editor.editorStale.value) {
      ElMessage.warning(`编辑区内容还是旧版本，请先载入最新版本内容后再${actionLabel}`)
      return false
    }
    if (editor.dirty.value) {
      ElMessage.warning(`当前有未保存的修改，请先保存后再${actionLabel}`)
      return false
    }
    return true
  }

  function openSubmitDialog() {
    if (!guardSubmitPreconditions('提交')) return
    submitReason.value = '提交审签'
    submitVisible.value = true
  }

  function openSubmitAndSignDialog() {
    if (!guardSubmitPreconditions('提交')) return
    submitSignPhase.value = 'SUBMIT'
    submitSignReason.value = '提交审签'
    submitSignStatement.value = DEFAULT_SIGN_STATEMENT
    submitSignVisible.value = true
  }

  function validatedSubmitReason(rawReason) {
    const reason = String(rawReason || '').trim()
    if (!reason) {
      ElMessage.warning('请填写提交原因')
      return ''
    }
    return reason
  }

  function validatedSignStatement(rawStatement) {
    const statement = String(rawStatement || '').trim()
    if (!statement) {
      ElMessage.warning('请填写签署声明')
      return ''
    }
    if (statement.length > 500) {
      ElMessage.warning('签署声明最多 500 字')
      return ''
    }
    return statement
  }

  async function handleVersionConflict(visibleRef) {
    await editor.handleMutationVersionConflict()
    if (visibleRef) visibleRef.value = false
  }

  async function confirmSubmit() {
    if (submitting.value || !document.value) return
    const reason = validatedSubmitReason(submitReason.value)
    if (!reason) return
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
        await handleVersionConflict(submitVisible)
      } else {
        ElMessage.error(failure?.message || '提交文书失败')
      }
    } finally {
      submitting.value = false
    }
  }

  function openSignDialog() {
    if (!document.value) return
    if (!guardSubmitPreconditions('签署')) return
    signStatement.value = DEFAULT_SIGN_STATEMENT
    signVisible.value = true
  }

  async function confirmSign() {
    if (signing.value || !document.value) return
    const statement = validatedSignStatement(signStatement.value)
    if (!statement) return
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
        await handleVersionConflict(signVisible)
      } else {
        ElMessage.error(failure?.message || '签署文书失败')
      }
    } finally {
      signing.value = false
    }
  }

  async function signAfterSubmit(targetDocumentId) {
    const statement = validatedSignStatement(submitSignStatement.value)
    if (!statement) return
    signing.value = true
    try {
      const data = await signDocument(targetDocumentId, {
        expected_version: document.value.current_version,
        statement
      })
      if (isDisposed() || props.documentId !== targetDocumentId) return
      if (document.value?.document_id !== targetDocumentId) return
      const updated = data?.document
      if (!updated || updated.status !== 'SIGNED') {
        ElMessage.warning('已提交，但签署结果未确认，请刷新后核对')
        return
      }
      document.value = updated
      submitSignVisible.value = false
      ElMessage.success('文书已提交并签署')
      await loadVersions()
      await refreshDefects()
    } catch (failure) {
      if (isDisposed() || props.documentId !== targetDocumentId) return
      if (failure?.code === 40901) {
        await handleVersionConflict(submitSignVisible)
      } else {
        ElMessage.error(`文书已提交成功，但签署未完成：${failure?.message || '请稍后重试'}`)
      }
    } finally {
      signing.value = false
    }
  }

  async function confirmSubmitAndSign() {
    if (submitSignBusy.value || !document.value) return
    const targetDocumentId = document.value.document_id

    if (submitSignPhase.value === 'SUBMIT') {
      const reason = validatedSubmitReason(submitSignReason.value)
      if (!reason) return
      submitting.value = true
      try {
        const data = await submitDocument(targetDocumentId, {
          expected_version: document.value.current_version,
          reason
        })
        if (isDisposed() || props.documentId !== targetDocumentId) return
        if (document.value?.document_id !== targetDocumentId) return
        const updated = data?.document
        if (!updated || updated.status !== 'SUBMITTED') {
          ElMessage.error('提交结果未确认，请刷新后核对文书状态')
          return
        }
        // 提交成功后不关闭弹窗，立即用返回的已提交版本继续签署；签署失败时停留在 SIGN_PENDING 供重试。
        document.value = updated
        submitSignPhase.value = 'SIGN_PENDING'
      } catch (failure) {
        if (isDisposed() || props.documentId !== targetDocumentId) return
        if (failure?.code === 40901) {
          await handleVersionConflict(submitSignVisible)
        } else {
          ElMessage.error(failure?.message || '提交文书失败')
        }
        return
      } finally {
        submitting.value = false
      }
    }

    await signAfterSubmit(targetDocumentId)
  }

  function openRevisionDialog() {
    if (!canRevise.value) {
      ElMessage.warning('只有已签署的当前版本才能发起修订')
      return
    }
    if (isGenerationActive()) {
      ElMessage.warning('AI 生成任务进行中，请等待完成后再发起修订')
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
        ElMessage.success('已创建修订稿。之前的修改仍未保存，请核对内容后继续。')
      } else {
        ElMessage.success('已创建修订稿，请修改后重新保存、检查、提交和签署')
      }
      await Promise.all([loadVersions(), refreshDefects(), quality.refreshQualityRuns?.()])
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
    submitSignVisible.value = false
    submitSignPhase.value = 'SUBMIT'
    submitSignReason.value = '提交审签'
    submitSignStatement.value = DEFAULT_SIGN_STATEMENT
  }

  return {
    submitting,
    signing,
    revising,
    submitVisible,
    submitReason,
    signVisible,
    signStatement,
    submitSignVisible,
    submitSignPhase,
    submitSignReason,
    submitSignStatement,
    submitSignBusy,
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
    previewVersion,
    resetForDocument
  }
}
