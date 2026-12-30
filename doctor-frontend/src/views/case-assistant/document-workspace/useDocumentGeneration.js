import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createDocumentGenerationTask,
  getDocumentGenerationTask
} from '@/api/caseAssistant'
import { AI_EDITABLE_DOCUMENT_STATUSES } from '@/utils/caseAssistant'
import { documentAiRequestErrorText } from '@/utils/documentLabels'

const noop = () => {}
const noopAsync = async () => {}

export function useDocumentGeneration({
  document,
  isDisposed = () => false,
  dirty,
  editorStale = ref(false),
  loadDocument = noopAsync,
  loadVersions = noopAsync,
  refreshDefects = noopAsync,
  refreshQualityRuns = noopAsync,
  stopQualityPolling = noop,
  clearQualityRun = noop,
  isGenerationDisabled = () => false,
  generationDisabledNotice = () => '',
  isArchived = () => false,
  isHomepage = () => false
}) {
  const generationVisible = ref(false)
  const generationSubmitting = ref(false)
  const generationRefreshing = ref(false)
  const generationNotes = ref('')
  const generationTask = ref(null)
  const generationMode = ref('DRAFT')
  const generationTaskMode = ref('DRAFT')
  const generationPolling = ref(false)
  let generationTimer = null
  let generationAttempts = 0

  const canGenerate = computed(() =>
    Boolean(document.value && AI_EDITABLE_DOCUMENT_STATUSES.includes(document.value.status))
  )
  const canGenerateRevision = computed(() =>
    Boolean(
      document.value &&
      document.value.status === 'SIGNED' &&
      document.value.current?.signed &&
      !isHomepage() &&
      !isArchived()
    )
  )
  const generationActive = computed(() =>
    Boolean(generationTask.value && ['PENDING', 'PROCESSING'].includes(generationTask.value.status)) || generationPolling.value
  )
  const generationAwaitingRefresh = computed(() =>
    Boolean(
      generationTask.value &&
      ['PENDING', 'PROCESSING'].includes(generationTask.value.status) &&
      !generationPolling.value
    )
  )

  function openGenerationDialog() {
    if (!canGenerate.value) {
      ElMessage.warning('只有草稿或 AI 初稿状态可以生成初稿')
      return
    }
    if (isGenerationDisabled()) {
      ElMessage.warning(generationDisabledNotice() || 'AI 生成初稿当前不可用，请继续人工编辑文书或联系管理员配置模型')
      return
    }
    if (generationActive.value) {
      if (generationAwaitingRefresh.value) {
        ElMessage.warning('AI 初稿状态还没确认，请先点击“刷新状态”，或点击“收起”后重新生成')
      } else {
        ElMessage.warning('已有一份初稿正在生成，请等它完成或失败')
      }
      return
    }
    generationMode.value = 'DRAFT'
    generationNotes.value = ''
    generationVisible.value = true
  }

  function openRevisionGenerationDialog() {
    if (!document.value) return
    if (document.value.status !== 'SIGNED' || !document.value.current?.signed) {
      ElMessage.warning('只有已签署的文书可以 AI 生成修订稿')
      return
    }
    if (isArchived()) {
      ElMessage.warning('归档病案不可 AI 修订，请使用“归档后修订”')
      return
    }
    if (isGenerationDisabled()) {
      ElMessage.warning(generationDisabledNotice() || 'AI 生成修订稿当前不可用，请继续人工修订或联系管理员配置模型')
      return
    }
    if (generationActive.value) {
      if (generationAwaitingRefresh.value) {
        ElMessage.warning('AI 处理状态还没确认，请先点击“刷新状态”，或点击“收起”后重新生成')
      } else {
        ElMessage.warning('已有一份 AI 生成任务正在处理，请等它完成或失败')
      }
      return
    }
    generationMode.value = 'REVISION'
    generationNotes.value = ''
    generationVisible.value = true
  }

  function clearGenerationTask() {
    stopGenerationPolling()
    generationTask.value = null
    generationTaskMode.value = 'DRAFT'
  }

  function stopGenerationPolling() {
    if (generationTimer) clearTimeout(generationTimer)
    generationTimer = null
    generationPolling.value = false
  }

  function scheduleGenerationPoll(taskId) {
    if (isDisposed() || generationTimer) return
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
          scheduleGenerationPoll(taskId)
        } else {
          stopGenerationPolling()
          if (task?.status === 'READY') await reloadAfterGeneration()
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
        scheduleGenerationPoll(taskId)
      } else {
        stopGenerationPolling()
        if (task?.status === 'READY') await reloadAfterGeneration()
      }
    } catch (failure) {
      ElMessage.error(documentAiRequestErrorText(failure, '刷新初稿生成状态失败'))
    } finally {
      generationRefreshing.value = false
    }
  }

  async function confirmGeneration() {
    if (generationMode.value === 'REVISION') return confirmRevisionGeneration()
    if (generationSubmitting.value || !document.value) return
    if (isGenerationDisabled()) {
      generationVisible.value = false
      ElMessage.warning(generationDisabledNotice() || 'AI 生成初稿当前不可用，请继续人工编辑文书或联系管理员配置模型')
      return
    }
    const targetDocumentId = document.value.document_id
    generationSubmitting.value = true
    try {
      const data = await createDocumentGenerationTask({
        encounter_no: document.value.encounter_no,
        document_id: targetDocumentId,
        doc_type: document.value.doc_type,
        clinician_notes: generationNotes.value.trim() || undefined
      })
      if (isDisposed() || document.value?.document_id !== targetDocumentId) return
      const task = data?.task
      if (!task?.task_id) throw new Error('未获取到初稿编号，请稍后重试')
      stopGenerationPolling()
      generationAttempts = 0
      generationTask.value = task
      generationTaskMode.value = 'DRAFT'
      generationVisible.value = false
      ElMessage.success('已开始生成初稿')
      if (['PENDING', 'PROCESSING'].includes(task.status)) scheduleGenerationPoll(task.task_id)
      else if (task.status === 'READY') await reloadAfterGeneration()
    } catch (failure) {
      if (isDisposed() || document.value?.document_id !== targetDocumentId) return
      ElMessage.error(documentAiRequestErrorText(failure, '生成初稿失败'))
    } finally {
      generationSubmitting.value = false
    }
  }

  async function confirmRevisionGeneration() {
    if (generationSubmitting.value || !document.value) return
    if (document.value.status !== 'SIGNED' || !document.value.current?.signed) {
      ElMessage.warning('只有已签署的文书可以 AI 生成修订稿')
      return
    }
    if (isArchived()) {
      ElMessage.warning('归档病案不可 AI 修订，请使用“归档后修订”')
      return
    }
    if (isGenerationDisabled()) {
      generationVisible.value = false
      ElMessage.warning(generationDisabledNotice() || 'AI 生成修订稿当前不可用，请继续人工修订或联系管理员配置模型')
      return
    }
    const targetDocumentId = document.value.document_id
    generationSubmitting.value = true
    try {
      const data = await createDocumentGenerationTask({
        encounter_no: document.value.encounter_no,
        document_id: targetDocumentId,
        doc_type: document.value.doc_type,
        clinician_notes: generationNotes.value.trim() || undefined
      })
      if (isDisposed() || document.value?.document_id !== targetDocumentId) return
      const task = data?.task
      if (!task?.task_id) throw new Error('未获取到修订稿编号，请稍后重试')
      stopGenerationPolling()
      generationAttempts = 0
      generationTask.value = task
      generationTaskMode.value = 'REVISION'
      generationVisible.value = false
      ElMessage.success('AI 修订任务已提交，完成后会生成下一版本')
      if (['PENDING', 'PROCESSING'].includes(task.status)) scheduleGenerationPoll(task.task_id)
      else if (task.status === 'READY') await reloadAfterGeneration()
    } catch (failure) {
      if (isDisposed() || document.value?.document_id !== targetDocumentId) return
      ElMessage.error(documentAiRequestErrorText(failure, '生成修订稿失败'))
    } finally {
      generationSubmitting.value = false
    }
  }

  async function reloadAfterGeneration() {
    await loadDocument()
    await loadVersions()
    stopQualityPolling()
    clearQualityRun()
    await refreshDefects()
    // AI 生成完成后后端会自动创建检查运行，短暂重试以等待列表同步。
    await refreshQualityRuns({ retryEmpty: true, retries: 2, delayMs: 500 })
    if (generationTask.value?.status === 'READY') {
      const isRevision = generationTaskMode.value === 'REVISION'
      if (editorStale.value) {
        ElMessage.warning(isRevision
          ? 'AI 已生成修订稿，但当前编辑区有未保存修改，未自动覆盖；请载入最新版本内容后再编辑'
          : 'AI 已生成新版本，但当前编辑区有未保存修改，未自动覆盖；请载入最新版本内容后再编辑')
      } else if (isRevision) {
        const versionText = document.value?.current_version ? `（第 ${document.value.current_version} 版）` : ''
        ElMessage.success(`AI 修订稿已生成${versionText}，请核对后重新检查、提交、签署`)
      } else {
        ElMessage.success('AI 初稿已生成，请核对后重新检查、提交和签署')
      }
    }
  }

  function resetForDocument() {
    stopGenerationPolling()
    generationTask.value = null
    generationRefreshing.value = false
    generationMode.value = 'DRAFT'
    generationTaskMode.value = 'DRAFT'
    generationVisible.value = false
  }

  return {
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
    stopGenerationPolling,
    refreshGenerationTask,
    confirmGeneration,
    confirmRevisionGeneration,
    resetForDocument
  }
}
