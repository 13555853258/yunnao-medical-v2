import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getDocument,
  listDocumentTemplates,
  updateDocumentVersion
} from '@/api/caseAssistant'
import { EDITABLE_DOCUMENT_STATUSES } from '@/utils/caseAssistant'
import {
  isDraftDirty,
  normalizeSectionInput,
  prepareDraftPayload,
  sectionKeysFor,
  snapshotFromDocument as makeSnapshot
} from './documentWorkspaceModel'

const noop = () => {}
const noopAsync = async () => {}

export function useDocumentEditor({
  props,
  document,
  loading,
  fatalError,
  isDisposed = () => false,
  loadVersions = noopAsync,
  refreshDefects = noopAsync,
  refreshQualityRuns = noopAsync,
  stopQualityPolling = noop,
  clearQualityRun = noop
}) {
  const editError = ref('')
  const versionConflict = ref(false)
  const editorStale = ref(false)
  const staleVersion = ref(0)

  const draft = reactive({ sections: {}, narrative: '' })
  const editorBaseline = ref(null)
  const templateSections = ref([])
  const saveReason = ref('人工修订文书内容')
  let templateLoadedFor = ''
  let documentLoadSeq = 0
  const saving = ref(false)

  function isCurrentLoad(seq, requestedId) {
    return seq === documentLoadSeq && props.documentId === requestedId
  }

  const canEdit = computed(() =>
    Boolean(document.value && EDITABLE_DOCUMENT_STATUSES.includes(document.value.status))
  )
  const sectionKeys = computed(() =>
    sectionKeysFor(draft.sections, document.value?.current?.sections)
  )
  const currentSectionKeys = computed(() => Object.keys(document.value?.current?.sections || {}))
  const dirty = computed(() => isDraftDirty(editorBaseline.value, draft.sections, draft.narrative))

  function snapshotFromDocument(doc = document.value) {
    return makeSnapshot(doc, templateSections.value)
  }

  function setEditorBaseline(snapshot) {
    editorBaseline.value = {
      version: snapshot.version,
      versionId: snapshot.versionId,
      sections: { ...snapshot.sections },
      narrative: snapshot.narrative
    }
  }

  function updateEditorBaseline(snapshot) {
    setEditorBaseline(snapshot)
    editorStale.value = false
    staleVersion.value = snapshot.version
    versionConflict.value = false
  }

  function syncEditorFromDocument() {
    const snapshot = snapshotFromDocument()
    draft.sections = { ...snapshot.sections }
    draft.narrative = snapshot.narrative
    updateEditorBaseline(snapshot)
  }

  /**
   * 应用服务端返回的最新文书对象：
   * - 版本未变：只更新文书状态（签名/提交/质控状态），保留用户正在编辑的内容；
   * - 版本变了且本地没有未保存修改：自动同步编辑区到最新版本；
   * - 版本变了且本地有未保存修改：保留输入并标记 editorStale，阻止用旧草稿覆盖新版本。
   */
  function applyLoadedDocument(nextDoc, { initial = false } = {}) {
    const baseline = editorBaseline.value
    const hadLocalEdits = Boolean(baseline) && dirty.value
    document.value = nextDoc
    versionConflict.value = false
    if (!nextDoc) return
    if (initial || !baseline) {
      syncEditorFromDocument()
      return
    }
    const baselineStillCurrent =
      baseline.version === nextDoc.current_version &&
      baseline.versionId === (nextDoc.current?.version_id || '')
    if (baselineStillCurrent) return
    if (!hadLocalEdits) {
      syncEditorFromDocument()
    } else {
      editorStale.value = true
      staleVersion.value = nextDoc.current_version
    }
  }

  async function loadTemplateSections(doc = document.value, isStale = () => false) {
    if (!doc) return
    const key = `${doc.document_id}:${doc.template_id || ''}:${doc.template_version || ''}`
    if (templateLoadedFor === key) return
    try {
      const data = await listDocumentTemplates({ doc_type: doc.doc_type, limit: 100, offset: 0 })
      if (isStale()) return
      const templates = Array.isArray(data?.templates) ? data.templates : []
      const bound = templates.find((item) => item.template_id && item.template_id === doc.template_id)
        || templates.find((item) => item.version === doc.template_version && item.published !== false)
        || templates.find((item) => item.published !== false)
        || templates[0]
      templateSections.value = Array.isArray(bound?.sections) ? bound.sections : []
      templateLoadedFor = key
    } catch {
      if (isStale()) return
      // 模板只用于在文书章节为空时补齐键，不阻塞编辑
      templateSections.value = []
    }
  }

  async function loadDocument() {
    const requestedId = props.documentId
    const seq = ++documentLoadSeq
    loading.value = true
    try {
      const data = await getDocument(requestedId)
      if (!isCurrentLoad(seq, requestedId)) return false
      const nextDoc = data?.document || null
      if (!nextDoc) {
        if (!document.value) fatalError.value = '未获取到文书数据，请稍后重试'
        return false
      }
      if (nextDoc.document_id && nextDoc.document_id !== requestedId) return false
      fatalError.value = ''
      const initial = !document.value || document.value.document_id !== nextDoc.document_id
      if (initial) {
        await loadTemplateSections(nextDoc, () => !isCurrentLoad(seq, requestedId))
        if (!isCurrentLoad(seq, requestedId)) return false
      }
      applyLoadedDocument(nextDoc, { initial })
      return true
    } catch (failure) {
      if (!isCurrentLoad(seq, requestedId)) return false
      if (!document.value) fatalError.value = failure?.message || '加载文书失败'
      else ElMessage.error(failure?.message || '刷新文书失败')
      return false
    } finally {
      if (seq === documentLoadSeq) loading.value = false
    }
  }

  async function refreshDocument() {
    const ok = await loadDocument()
    if (ok) await Promise.all([loadVersions(), refreshDefects(), refreshQualityRuns()])
    if (ok && editorStale.value) {
      ElMessage.info('系统已有新版本，当前编辑区仍基于旧版本；请载入最新版本内容后再保存')
    }
  }

  async function loadAll() {
    const requestedId = props.documentId
    const seq = ++documentLoadSeq
    loading.value = true
    fatalError.value = ''
    editError.value = ''
    try {
      const data = await getDocument(requestedId)
      if (!isCurrentLoad(seq, requestedId)) return
      const nextDoc = data?.document || null
      if (!nextDoc) {
        document.value = null
        fatalError.value = '未获取到文书数据，请稍后重试'
        return
      }
      if (nextDoc.document_id && nextDoc.document_id !== requestedId) return
      // 先加载模板，再一次性发布文书并初始化编辑区：避免模板请求期间编辑器提前渲染，
      // 用户输入随后被 syncEditorFromDocument() 静默覆盖。
      await loadTemplateSections(nextDoc, () => !isCurrentLoad(seq, requestedId))
      if (!isCurrentLoad(seq, requestedId)) return
      document.value = nextDoc
      editorBaseline.value = null
      syncEditorFromDocument()
      saveReason.value = '人工修订文书内容'
      versionConflict.value = false
      editorStale.value = false
      await Promise.all([loadVersions(), refreshDefects(), refreshQualityRuns()])
    } catch (failure) {
      if (!isCurrentLoad(seq, requestedId)) return
      fatalError.value = failure?.message || '加载文书失败'
    } finally {
      if (seq === documentLoadSeq) loading.value = false
    }
  }

  /**
   * 质控运行、缺陷裁决可能改变文书状态（QC_BLOCKED / READY_TO_SUBMIT），只刷新文书元数据。
   */
  async function refreshDocumentState() {
    if (!document.value) return
    const targetId = document.value.document_id
    try {
      const data = await getDocument(targetId)
      if (props.documentId !== targetId || document.value?.document_id !== targetId) return
      const next = data?.document
      if (!next || next.document_id !== targetId) return
      applyLoadedDocument(next)
    } catch {
      // 状态刷新失败不阻塞当前界面，用户可手动点击刷新
    }
  }

  async function handleMutationVersionConflict() {
    versionConflict.value = true
    await loadDocument()
    ElMessage.warning('文书已被更新，已刷新最新内容，请核对后重新操作')
  }

  async function saveDraft() {
    if (saving.value || !document.value || !canEdit.value) return
    const reason = saveReason.value.trim()
    if (!reason) {
      ElMessage.warning('请填写这次修改了什么')
      return
    }
    if (versionConflict.value) {
      ElMessage.warning('文书已被更新，请先刷新最新内容并确认后再保存')
      return
    }
    if (editorStale.value) {
      ElMessage.warning('编辑区内容还是旧版本，请先点击“载入最新版本内容”后再保存')
      return
    }
    if (!dirty.value) {
      ElMessage.warning('文书内容没有修改')
      return
    }

    const payload = prepareDraftPayload(sectionKeys.value, draft.sections, draft.narrative)
    if (payload.error) {
      editError.value = payload.error
      return
    }

    saving.value = true
    editError.value = ''
    const submittedSections = { ...payload.sections }
    const submittedNarrative = payload.narrative
    const saveDocument = document.value
    const saveDocumentId = saveDocument.document_id
    try {
      const previousVersion = saveDocument.current_version
      const previousVersionId = saveDocument.current?.version_id || ''
      const data = await updateDocumentVersion(saveDocumentId, {
        expected_version: previousVersion,
        sections: submittedSections,
        narrative: submittedNarrative,
        reason
      })
      const updated = data?.document
      if (!updated) throw new Error('未获取到保存后的文书，请稍后重试')
      const current = document.value
      const currentVersionId = current?.current?.version_id || ''
      const switchedDocument = !current || current.document_id !== saveDocumentId
      // 保存请求挂起期间，刷新/状态同步可能已经载入了更新的版本或状态；
      // 此时迟到的保存响应不能把文书版本与状态回退到旧结果。
      const documentChangedDuringSave =
        switchedDocument ||
        current.current_version !== previousVersion ||
        currentVersionId !== previousVersionId
      if (!switchedDocument) {
        if (!documentChangedDuringSave) {
          document.value = updated
          if (updated.current_version !== previousVersion) {
            stopQualityPolling()
            clearQualityRun()
          }
        } else if (
          updated.current_version !== previousVersion &&
          current.current_version <= updated.current_version
        ) {
          // 保存期间已载入的正是本次保存生成的新版本（或更早的中间态），旧版本质控结论同样已失效。
          stopQualityPolling()
          clearQualityRun()
        }
        const savedSnapshot = snapshotFromDocument(updated)
        const draftMatchesSubmitted =
          sectionKeys.value.every(
            (key) => normalizeSectionInput(draft.sections[key]) === normalizeSectionInput(submittedSections[key])
          ) && normalizeSectionInput(draft.narrative) === submittedNarrative
        if (!documentChangedDuringSave) {
          if (draftMatchesSubmitted) {
            syncEditorFromDocument()
          } else {
            // 保存请求进行期间编辑区又产生了新输入：以刚保存的版本为基线保留新输入，不能静默覆盖。
            updateEditorBaseline(savedSnapshot)
          }
        } else {
          // 保存成功对应的基准仍是服务端实际返回的保存结果；草稿保留用户当前输入（含请求期间输入）。
          // 若当前已载入的文书与该保存结果不同，保持 editorStale 提示，且不要清除现有冲突提示。
          setEditorBaseline(savedSnapshot)
          const currentMatchesSaved =
            current.current_version === savedSnapshot.version &&
            (current.current?.version_id || '') === savedSnapshot.versionId
          if (currentMatchesSaved) {
            editorStale.value = false
            staleVersion.value = savedSnapshot.version
          } else {
            editorStale.value = true
            staleVersion.value = current.current_version || savedSnapshot.version
          }
        }
        saveReason.value = '人工修订文书内容'
      }
      // 若保存挂起期间已切到另一份文书，旧文书的保存结果只提示成功，不得改写新文书的基线、脏状态或提示。
      ElMessage.success(`已保存为第 ${updated.current_version} 版，系统会自动检查这一版`)
      // 后端保存新版本时会同步创建自动检查运行，刷新运行列表让新 run 立即展示；若列表短暂滞后则稍后重试一次。
      await Promise.all([
        loadVersions(),
        refreshDefects(),
        refreshQualityRuns({ retryEmpty: true, retries: 1, delayMs: 400 })
      ])
    } catch (failure) {
      if (document.value?.document_id !== saveDocumentId) {
        ElMessage.error(failure?.message || '上一份文书保存失败')
        return
      }
      if (failure?.code === 40901) {
        versionConflict.value = true
        editError.value = ''
        const ok = await loadDocument()
        if (ok) {
          ElMessage.warning('文书已被更新，已获取最新内容；你的输入仍保留，请先载入最新版本内容后再保存')
        } else {
          ElMessage.warning('文书已被更新，你的输入已保留；请刷新最新内容后重新确认保存')
        }
      } else {
        editError.value = failure?.message || '保存文书失败'
        ElMessage.error(editError.value)
      }
    } finally {
      saving.value = false
    }
  }

  /**
   * 放弃本地草稿并载入最新版本内容：必须真正向服务端重新获取最新文书。
   * 失败时保留当前草稿、版本冲突/旧版本提示，不得把本地旧内容当作“最新版本”。
   */
  async function resetEditorFromCurrent() {
    if (loading.value) return
    const targetId = document.value?.document_id || props.documentId
    if (!targetId) return
    const seq = ++documentLoadSeq
    loading.value = true
    try {
      const data = await getDocument(targetId)
      if (!isCurrentLoad(seq, targetId)) return
      const nextDoc = data?.document || null
      if (!nextDoc || nextDoc.document_id !== targetId) {
        throw new Error('未获取到最新版本文书，请稍后重试')
      }
      await loadTemplateSections(nextDoc, () => !isCurrentLoad(seq, targetId))
      if (!isCurrentLoad(seq, targetId)) return
      document.value = nextDoc
      syncEditorFromDocument()
      fatalError.value = ''
      editError.value = ''
      ElMessage.success('已载入最新版本内容')
      await Promise.all([loadVersions(), refreshDefects(), refreshQualityRuns()])
    } catch (failure) {
      if (!isCurrentLoad(seq, targetId)) return
      ElMessage.error(failure?.message || '获取最新版本失败，请稍后重试')
    } finally {
      if (seq === documentLoadSeq) loading.value = false
    }
  }

  function discardPreservedDraft() {
    syncEditorFromDocument()
    ElMessage.info('已放弃未保存的草稿修改')
  }

  function carryEditsIntoRevision() {
    const baseline = editorBaseline.value
    const editedSections = Object.entries(draft.sections).filter(
      ([key, value]) => normalizeSectionInput(value) !== normalizeSectionInput(baseline.sections[key])
    )
    const narrative = draft.narrative
    const narrativeEdited = normalizeSectionInput(narrative) !== normalizeSectionInput(baseline.narrative)

    syncEditorFromDocument()
    Object.assign(draft.sections, Object.fromEntries(editedSections))
    if (narrativeEdited) draft.narrative = narrative
  }

  function resetForDocument() {
    documentLoadSeq += 1
    templateSections.value = []
    editorBaseline.value = null
    templateLoadedFor = ''
    staleVersion.value = 0
    versionConflict.value = false
    editorStale.value = false
  }

  return {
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
    loadDocument,
    refreshDocument,
    refreshDocumentState,
    applyLoadedDocument,
    syncEditorFromDocument,
    saveDraft,
    resetEditorFromCurrent,
    discardPreservedDraft,
    handleMutationVersionConflict,
    carryEditsIntoRevision,
    resetForDocument
  }
}
