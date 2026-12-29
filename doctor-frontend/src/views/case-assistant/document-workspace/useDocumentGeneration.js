import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createDocumentGenerationTask,
  getDocumentGenerationTask
} from '@/api/caseAssistant'
import { AI_EDITABLE_DOCUMENT_STATUSES } from '@/utils/caseAssistant'
import { documentAiRequestErrorText } from '@/utils/documentLabels'

export function useDocumentGeneration({
  document,
  isDisposed,
  dirty,
  editorStale,
  loadDocument,
  loadVersions,
  refreshDefects,
  stopQualityPolling,
  clearQualityRun,
  isGenerationDisabled = () => false,
  generationDisabledNotice = () => ''
}) {
  const generationVisible = ref(false)
  const generationSubmitting = ref(false)
  const generationRefreshing = ref(false)
  const generationNotes = ref('')
  const generationTask = ref(null)
  const generationPolling = ref(false)
  let generationTimer = null
  let generationAttempts = 0

  const canGenerate = computed(() =>
    Boolean(document.value && AI_EDITABLE_DOCUMENT_STATUSES.includes(document.value.status))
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
      ElMessage.warning('只有草稿或待审核状态的文书可以使用 AI 生成')
      return
    }
    if (isGenerationDisabled()) {
      ElMessage.warning(generationDisabledNotice() || 'AI 生成当前不可用，请继续人工编辑文书或联系管理员配置模型')
      return
    }
    if (generationActive.value) {
      if (generationAwaitingRefresh.value) {
        ElMessage.warning('AI 生成任务状态尚未确认，请先点击任务卡片上的“刷新状态”，或点击“收起”后重新发起')
      } else {
        ElMessage.warning('已有 AI 生成任务正在处理中，请等待任务完成或失败')
      }
      return
    }
    generationNotes.value = ''
    generationVisible.value = true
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

  function scheduleGenerationPoll(taskId) {
    if (isDisposed() || generationTimer) return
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
          scheduleGenerationPoll(taskId)
        } else {
          stopGenerationPolling()
          if (task?.status === 'READY') await reloadAfterGeneration()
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
        scheduleGenerationPoll(taskId)
      } else {
        stopGenerationPolling()
        if (task?.status === 'READY') await reloadAfterGeneration()
      }
    } catch (failure) {
      ElMessage.error(documentAiRequestErrorText(failure, '刷新 AI 生成任务失败'))
    } finally {
      generationRefreshing.value = false
    }
  }

  async function confirmGeneration() {
    if (generationSubmitting.value || !document.value) return
    if (isGenerationDisabled()) {
      generationVisible.value = false
      ElMessage.warning(generationDisabledNotice() || 'AI 生成当前不可用，请继续人工编辑文书或联系管理员配置模型')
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
      if (!task?.task_id) throw new Error('未获取到生成任务编号，请稍后重试')
      stopGenerationPolling()
      generationAttempts = 0
      generationTask.value = task
      generationVisible.value = false
      ElMessage.success('AI 生成任务已受理')
      if (['PENDING', 'PROCESSING'].includes(task.status)) scheduleGenerationPoll(task.task_id)
      else if (task.status === 'READY') await reloadAfterGeneration()
    } catch (failure) {
      if (isDisposed() || document.value?.document_id !== targetDocumentId) return
      ElMessage.error(documentAiRequestErrorText(failure, '创建 AI 生成任务失败'))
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
    if (generationTask.value?.status === 'READY') {
      if (editorStale.value) {
        ElMessage.warning('AI 已生成新版本，但当前编辑区有未保存修改，未自动覆盖；请载入最新版本内容后再编辑')
      } else {
        ElMessage.success('AI 生成结果已载入，请审核内容并重新质控、提交与签署')
      }
    }
  }

  function resetForDocument() {
    stopGenerationPolling()
    generationTask.value = null
    generationRefreshing.value = false
  }

  return {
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
    stopGenerationPolling,
    refreshGenerationTask,
    confirmGeneration,
    resetForDocument
  }
}
