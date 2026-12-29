import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createQualityRun,
  getQualityRun,
  listQualityDefects
} from '@/api/caseAssistant'

export function useDocumentQuality({ document, isDisposed, refreshDocumentState }) {
  const qualityRun = ref(null)
  const qualityCreating = ref(false)
  const qualityPolling = ref(false)
  let qualityTimer = null
  let qualityAttempts = 0
  let qualityCreateSeq = 0

  const defects = ref([])
  const defectsLoading = ref(false)
  let defectsSeq = 0

  async function refreshDefects() {
    const target = document.value
    if (!target) return
    const documentId = target.document_id
    const seq = ++defectsSeq
    defectsLoading.value = true
    try {
      const data = await listQualityDefects({ document_id: documentId, limit: 100, offset: 0 })
      if (seq !== defectsSeq || document.value?.document_id !== documentId) return
      defects.value = Array.isArray(data?.defects) ? data.defects : []
    } catch (failure) {
      if (seq !== defectsSeq || document.value?.document_id !== documentId) return
      ElMessage.error(failure?.message || '加载问题列表失败')
    } finally {
      if (seq === defectsSeq) defectsLoading.value = false
    }
  }

  async function handleDefectsUpdated() {
    await refreshDocumentState()
    await refreshDefects()
  }

  function stopQualityPolling() {
    if (qualityTimer) clearTimeout(qualityTimer)
    qualityTimer = null
    qualityPolling.value = false
  }

  function scheduleQualityPoll(runId) {
    if (isDisposed() || qualityTimer) return
    if (qualityAttempts >= 90) {
      stopQualityPolling()
      ElMessage.info('AI 检查还在进行中，请稍后点击“刷新状态”查看结果')
      return
    }
    qualityAttempts += 1
    qualityPolling.value = true
    qualityTimer = setTimeout(async () => {
      qualityTimer = null
      try {
        const data = await getQualityRun(runId)
        if (!qualityRun.value || qualityRun.value.run_id !== runId) return
        qualityRun.value = { ...qualityRun.value, ...(data?.run || {}) }
        if (data?.run && ['PENDING', 'PROCESSING'].includes(data.run.ai_status)) {
          scheduleQualityPoll(runId)
        } else {
          stopQualityPolling()
          await refreshDocumentState()
          await refreshDefects()
        }
      } catch (failure) {
        stopQualityPolling()
        ElMessage.error(failure?.message || '查询检查进度失败')
      }
    }, 2000)
  }

  async function refreshQualityRun() {
    const runId = qualityRun.value?.run_id
    if (!runId) return
    try {
      const data = await getQualityRun(runId)
      // 请求期间可能已发起新的质控运行（或已清空运行）；旧运行响应必须丢弃，
      // 不能覆盖新运行信息或为旧运行重新调度轮询。
      if (!qualityRun.value || qualityRun.value.run_id !== runId) return
      const run = data?.run
      if (run) {
        qualityRun.value = { ...qualityRun.value, ...run, run_id: runId }
      }
      if (run && ['PENDING', 'PROCESSING'].includes(run.ai_status)) {
        qualityAttempts = 0
        scheduleQualityPoll(runId)
      } else {
        stopQualityPolling()
        await refreshDocumentState()
        await refreshDefects()
      }
    } catch (failure) {
      if (!qualityRun.value || qualityRun.value.run_id !== runId) return
      ElMessage.error(failure?.message || '刷新检查状态失败')
    }
  }

  async function startDocumentQuality() {
    if (qualityCreating.value || !document.value) return
    if (document.value.status === 'ARCHIVED') return
    const target = document.value
    const documentId = target.document_id
    const seq = ++qualityCreateSeq
    qualityCreating.value = true
    try {
      const data = await createQualityRun({
        encounter_no: target.encounter_no,
        document_id: documentId
      })
      if (seq !== qualityCreateSeq || isDisposed() || document.value?.document_id !== documentId) return
      const run = data?.run
      if (!run) throw new Error('未获取到检查结果，请稍后重试')
      stopQualityPolling()
      qualityAttempts = 0
      qualityRun.value = run
      ElMessage.success('已开始检查当前版本')
      if (['PENDING', 'PROCESSING'].includes(run.ai_status)) scheduleQualityPoll(run.run_id)
      await refreshDocumentState()
      await refreshDefects()
    } catch (failure) {
      if (seq !== qualityCreateSeq || isDisposed() || document.value?.document_id !== documentId) return
      ElMessage.error(failure?.message || '开始检查失败')
    } finally {
      if (seq === qualityCreateSeq) qualityCreating.value = false
    }
  }

  function clearQualityRun() {
    stopQualityPolling()
    qualityRun.value = null
  }

  function resetForDocument() {
    stopQualityPolling()
    defectsSeq += 1
    qualityCreateSeq += 1
    defectsLoading.value = false
    qualityCreating.value = false
    defects.value = []
    qualityRun.value = null
  }

  return {
    qualityRun,
    qualityCreating,
    qualityPolling,
    defects,
    defectsLoading,
    refreshDefects,
    handleDefectsUpdated,
    stopQualityPolling,
    clearQualityRun,
    refreshQualityRun,
    startDocumentQuality,
    resetForDocument
  }
}
