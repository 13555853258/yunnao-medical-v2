import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createQualityRun,
  getQualityRun,
  listQualityDefects,
  listDocumentQualityRuns
} from '@/api/caseAssistant'
import { DEFECT_TERMINAL_STATUSES } from '@/utils/caseAssistant'

const ACTIVE_AI_STATUSES = ['PENDING', 'PROCESSING']

export function useDocumentQuality({
  document,
  isDisposed = () => false,
  refreshDocumentState = async () => {}
}) {
  const qualityRun = ref(null)
  const qualityRunHistory = ref([])
  const qualityRunsLoading = ref(false)
  const qualityRunsError = ref('')
  const qualityCreating = ref(false)
  const qualityPolling = ref(false)
  let qualityTimer = null
  let qualityAttempts = 0
  let qualityCreateSeq = 0
  let pollingRunId = ''
  // 前端刚刚创建、列表接口可能还没来得及返回的 run：刷新列表时避免被旧记录覆盖。
  let pendingCreatedRunId = ''

  const defects = ref([])
  const defectsLoading = ref(false)
  let defectsSeq = 0

  let qualityRunsSeq = 0
  let runsRetryTimer = null
  let runsRetrySeq = 0

  const currentVersionId = computed(() => document.value?.current?.version_id || '')
  const isRunCurrent = computed(() => {
    const run = qualityRun.value
    if (!run) return false
    if (run.document_version_id !== undefined && run.document_version_id !== null && run.document_version_id !== '') {
      return run.document_version_id === currentVersionId.value
    }
    if (run.document_version !== undefined && run.document_version !== null) {
      return Number(run.document_version) === Number(document.value?.current_version)
    }
    return true
  })
  const currentVersionDefects = computed(() => {
    const list = Array.isArray(defects.value) ? defects.value : []
    const versionId = currentVersionId.value
    const run = qualityRun.value
    const runId = run?.run_id
    const runHasVersionId = run?.document_version_id !== undefined &&
      run?.document_version_id !== null &&
      run?.document_version_id !== ''
    return list.filter((defect) => {
      const defectVersionId = defect?.document_version_id
      if (defectVersionId !== undefined && defectVersionId !== null && defectVersionId !== '') {
        return Boolean(versionId) && defectVersionId === versionId
      }
      if (!defect?.run_id) return false
      if (runId && defect.run_id === runId) return true
      // 检查运行已绑定版本文档时，缺少版本号的旧缺陷无法证明属于历史版本，保留在当前区避免遗漏；
      // 检查运行本身也缺少版本号（旧运行）时，只按运行编号归属当前区。
      return runHasVersionId
    })
  })
  const historicalDefects = computed(() => {
    const current = new Set(currentVersionDefects.value)
    return (Array.isArray(defects.value) ? defects.value : []).filter((defect) => !current.has(defect))
  })
  function isTerminalDefect(defect) {
    return DEFECT_TERMINAL_STATUSES.includes(defect?.status)
  }
  function isBlockingDefect(defect) {
    if (typeof defect?.blocking === 'boolean') return defect.blocking
    return defect?.severity === 'BLOCKER'
  }
  const activeCurrentDefects = computed(() =>
    currentVersionDefects.value.filter((defect) => !isTerminalDefect(defect))
  )
  const closedCurrentDefects = computed(() =>
    currentVersionDefects.value.filter((defect) => isTerminalDefect(defect))
  )
  const activeBlockerCount = computed(() =>
    activeCurrentDefects.value.filter((defect) => isBlockingDefect(defect)).length
  )
  const activeDefectCount = computed(() => activeCurrentDefects.value.length)

  function isActiveRun(run) {
    return Boolean(run && ACTIVE_AI_STATUSES.includes(run.ai_status))
  }

  function runMatchesCurrentVersion(run) {
    if (!run) return false
    const doc = document.value
    if (!doc) return false
    if (run.document_version_id !== undefined && run.document_version_id !== null && run.document_version_id !== '') {
      const versionId = doc.current?.version_id || ''
      return Boolean(versionId) && run.document_version_id === versionId
    }
    if (run.document_version !== undefined && run.document_version !== null) {
      return Number(run.document_version) === Number(doc.current_version)
    }
    return false
  }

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
    await Promise.all([refreshDefects(), refreshQualityRuns()])
  }

  function cancelRunsRetry() {
    if (runsRetryTimer) clearTimeout(runsRetryTimer)
    runsRetryTimer = null
    runsRetrySeq += 1
  }

  function stopQualityPolling() {
    if (qualityTimer) clearTimeout(qualityTimer)
    qualityTimer = null
    qualityPolling.value = false
    pollingRunId = ''
    cancelRunsRetry()
  }

  function updateHistoryRun(run) {
    if (!run?.run_id) return
    qualityRunHistory.value = qualityRunHistory.value.map((item) =>
      item?.run_id === run.run_id ? { ...item, ...run } : item
    )
  }

  function scheduleQualityPoll(runId) {
    if (isDisposed() || !runId) return
    if (qualityTimer) {
      if (pollingRunId === runId) return
      stopQualityPolling()
    }
    if (qualityAttempts >= 90) {
      stopQualityPolling()
      ElMessage.info('AI 检查还在进行中，请稍后点击“刷新状态”查看结果')
      return
    }
    qualityAttempts += 1
    pollingRunId = runId
    qualityPolling.value = true
    qualityTimer = setTimeout(async () => {
      qualityTimer = null
      try {
        const data = await getQualityRun(runId)
        if (isDisposed()) {
          stopQualityPolling()
          return
        }
        if (!qualityRun.value || qualityRun.value.run_id !== runId) {
          if (pollingRunId === runId) stopQualityPolling()
          return
        }
        const run = data?.run
        if (run) {
          qualityRun.value = { ...qualityRun.value, ...run, run_id: runId }
          updateHistoryRun(qualityRun.value)
        }
        if (run && isActiveRun(run)) {
          scheduleQualityPoll(runId)
        } else {
          stopQualityPolling()
          await refreshDocumentState()
          await Promise.all([refreshDefects(), refreshQualityRuns()])
        }
      } catch (failure) {
        stopQualityPolling()
        if (isDisposed() || !qualityRun.value || qualityRun.value.run_id !== runId) return
        ElMessage.error(failure?.message || '查询检查进度失败')
      }
    }, 2000)
  }

  function applyQualityRuns(runs) {
    const list = Array.isArray(runs) ? runs : []
    const existing = qualityRun.value
    const existingId = existing?.run_id || ''
    const existingInList = Boolean(existingId) && list.some((run) => run?.run_id === existingId)
    const currentIndex = list.findIndex((run) => runMatchesCurrentVersion(run))
    const fetchedCurrent = currentIndex >= 0 ? list[currentIndex] : null
    const fetchedHistory = list.filter((_, index) => index !== currentIndex)

    if (existing && existingId && !existingInList) {
      const keepExisting =
        runMatchesCurrentVersion(existing) &&
        (existingId === pendingCreatedRunId || !fetchedCurrent)
      if (keepExisting) {
        // 列表接口暂时还没返回当前检查（例如刚创建或自动检查正在同步）：保留当前 run，其余记录归入历史。
        const listIds = new Set(list.map((run) => run?.run_id).filter(Boolean))
        const preservedHistory = qualityRunHistory.value.filter(
          (run) => run?.run_id && run.run_id !== existingId && !listIds.has(run.run_id)
        )
        qualityRunHistory.value = [...preservedHistory, ...list.filter((run) => run?.run_id !== existingId)]
      } else if (runMatchesCurrentVersion(existing)) {
        // 列表返回了更新的当前版本检查：以列表为准，旧 run 收进历史。
        qualityRun.value = fetchedCurrent
        qualityRunHistory.value = [...fetchedHistory, existing]
        pendingCreatedRunId = ''
      } else {
        // 文书已切到新版本：旧 run 收进历史，当前 run 以列表为准。
        qualityRun.value = fetchedCurrent
        qualityRunHistory.value = [...fetchedHistory, existing].filter(
          (run, index, array) => array.findIndex((item) => item === run) === index
        )
        pendingCreatedRunId = ''
      }
    } else {
      qualityRun.value = fetchedCurrent
      qualityRunHistory.value = fetchedHistory
      pendingCreatedRunId = ''
    }

    const activeId = qualityRun.value?.run_id || ''
    if (qualityRun.value && isActiveRun(qualityRun.value) && activeId) {
      if (!qualityTimer || pollingRunId !== activeId) {
        stopQualityPolling()
        qualityAttempts = 0
        scheduleQualityPoll(activeId)
      }
    } else {
      // 终态或无当前 run：停止旧轮询；若仍在轮询本地刚创建、列表尚未同步的新 run，则不动它。
      const pollingLocalActive = pollingRunId && pollingRunId === pendingCreatedRunId && pollingRunId !== activeId
      if (!pollingLocalActive) stopQualityPolling()
    }
  }

  function scheduleQualityRunsRetry({ documentId, versionSignature, remaining, delayMs, sourceSeq }) {
    if (remaining <= 0 || isDisposed()) return
    if (sourceSeq !== qualityRunsSeq) return
    if (runsRetryTimer) clearTimeout(runsRetryTimer)
    const token = ++runsRetrySeq
    qualityRunsLoading.value = true
    runsRetryTimer = setTimeout(async () => {
      runsRetryTimer = null
      if (token !== runsRetrySeq || isDisposed()) return
      if (qualityRun.value) {
        qualityRunsLoading.value = false
        return
      }
      const doc = document.value
      if (!doc || doc.document_id !== documentId) {
        qualityRunsLoading.value = false
        return
      }
      if (`${doc.current_version ?? ''}:${doc.current?.version_id || ''}` !== versionSignature) {
        qualityRunsLoading.value = false
        return
      }
      const seq = ++qualityRunsSeq
      qualityRunsLoading.value = true
      try {
        const data = await listDocumentQualityRuns(documentId, { limit: 20, offset: 0 })
        if (seq !== qualityRunsSeq || isDisposed() || document.value?.document_id !== documentId) return
        const runs = Array.isArray(data?.runs) ? data.runs : []
        qualityRunsError.value = ''
        applyQualityRuns(runs)
        if (!qualityRun.value && remaining - 1 > 0) {
          scheduleQualityRunsRetry({ documentId, versionSignature, remaining: remaining - 1, delayMs, sourceSeq: seq })
        }
      } catch (failure) {
        if (seq !== qualityRunsSeq || isDisposed() || document.value?.document_id !== documentId) return
        qualityRunsError.value = '检查记录加载失败，请点击“刷新问题列表”重试'
      } finally {
        if (seq === qualityRunsSeq && !runsRetryTimer) qualityRunsLoading.value = false
      }
    }, delayMs)
  }

  async function refreshQualityRuns(options = {}) {
    const { retryEmpty = false, retries = 2, delayMs = 500 } = options || {}
    const target = document.value
    if (!target) return
    const documentId = target.document_id
    const versionSignature = `${target.current_version ?? ''}:${target.current?.version_id || ''}`
    cancelRunsRetry()
    const seq = ++qualityRunsSeq
    qualityRunsLoading.value = true
    try {
      const data = await listDocumentQualityRuns(documentId, { limit: 20, offset: 0 })
      if (seq !== qualityRunsSeq || document.value?.document_id !== documentId) return
      const runs = Array.isArray(data?.runs) ? data.runs : []
      qualityRunsError.value = ''
      applyQualityRuns(runs)
      if (retryEmpty && !qualityRun.value && retries > 0) {
        scheduleQualityRunsRetry({ documentId, versionSignature, remaining: retries, delayMs, sourceSeq: seq })
      }
    } catch (failure) {
      if (seq !== qualityRunsSeq || document.value?.document_id !== documentId) return
      qualityRunsError.value = '检查记录加载失败，请点击“刷新问题列表”重试'
    } finally {
      if (seq === qualityRunsSeq && !runsRetryTimer) qualityRunsLoading.value = false
    }
  }

  async function refreshQualityRun() {
    const runId = qualityRun.value?.run_id
    if (!runId) {
      await refreshQualityRuns()
      return
    }
    try {
      const data = await getQualityRun(runId)
      // 请求期间可能已发起新的质控运行（或已清空运行）；旧运行响应必须丢弃，
      // 不能覆盖新运行信息或为旧运行重新调度轮询。
      if (!qualityRun.value || qualityRun.value.run_id !== runId) return
      const run = data?.run
      if (run) {
        qualityRun.value = { ...qualityRun.value, ...run, run_id: runId }
        updateHistoryRun(qualityRun.value)
      }
      if (run && isActiveRun(run)) {
        qualityAttempts = 0
        scheduleQualityPoll(runId)
      } else {
        stopQualityPolling()
        await refreshDocumentState()
        await Promise.all([refreshDefects(), refreshQualityRuns()])
      }
    } catch (failure) {
      if (!qualityRun.value || qualityRun.value.run_id !== runId) return
      ElMessage.error(failure?.message || '刷新检查状态失败')
    }
  }

  async function startDocumentQuality() {
    if (qualityCreating.value || !document.value) return
    if (document.value.status === 'ARCHIVED') return
    const current = qualityRun.value
    // 只有属于当前版本的运行才跳过创建；旧版本遗留的 run 不能阻止当前版本重新检查。
    const currentMatchesVersion = Boolean(current) && isRunCurrent.value
    // 当前版本已有进行中的 AI 检查：不重复创建运行，只刷新并继续轮询。
    if (currentMatchesVersion && isActiveRun(current)) {
      await refreshQualityRun()
      return
    }
    // 当前版本已成功完成检查：不重复创建运行，只刷新缺陷与检查记录。
    if (currentMatchesVersion && ['READY', 'NOT_REQUESTED'].includes(current.ai_status)) {
      await Promise.all([refreshDefects(), refreshQualityRuns()])
      return
    }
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
      const previous = qualityRun.value
      if (previous && previous.run_id && previous.run_id !== run.run_id) {
        qualityRunHistory.value = [
          previous,
          ...qualityRunHistory.value.filter(
            (item) => item?.run_id !== previous.run_id && item?.run_id !== run.run_id
          )
        ]
      }
      qualityRun.value = run
      pendingCreatedRunId = run.run_id || ''
      ElMessage.success('已开始检查当前版本')
      if (isActiveRun(run) && run.run_id) scheduleQualityPoll(run.run_id)
      await refreshDocumentState()
      await refreshDefects()
      await refreshQualityRuns()
    } catch (failure) {
      if (seq !== qualityCreateSeq || isDisposed() || document.value?.document_id !== documentId) return
      ElMessage.error(failure?.message || '开始检查失败')
    } finally {
      if (seq === qualityCreateSeq) qualityCreating.value = false
    }
  }

  function clearQualityRun() {
    stopQualityPolling()
    qualityRunsSeq += 1
    qualityRun.value = null
    qualityRunHistory.value = []
    qualityRunsError.value = ''
    qualityRunsLoading.value = false
    pendingCreatedRunId = ''
    qualityAttempts = 0
  }

  function resetForDocument() {
    stopQualityPolling()
    defectsSeq += 1
    qualityCreateSeq += 1
    qualityRunsSeq += 1
    cancelRunsRetry()
    defectsLoading.value = false
    qualityCreating.value = false
    qualityPolling.value = false
    qualityRunsLoading.value = false
    qualityRunsError.value = ''
    pendingCreatedRunId = ''
    qualityAttempts = 0
    defects.value = []
    qualityRun.value = null
    qualityRunHistory.value = []
  }

  return {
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
    refreshDefects,
    refreshQualityRuns,
    handleDefectsUpdated,
    stopQualityPolling,
    clearQualityRun,
    refreshQualityRun,
    startDocumentQuality,
    resetForDocument
  }
}
