import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  completeBedCleaningTask,
  listBedCleaningTasks,
  listBedOccupancyHistory,
  listBedWaitlist
} from '@/api/caseAssistant'

export function useBedOperations({ onCleaningCompleted } = {}) {
  // 等待队列
  const waitStatus = ref('')
  const waitWard = ref('')
  const waitPage = ref(1)
  const waitLimit = ref(20)
  const waitEntries = ref([])
  const waitLoading = ref(false)
  const waitError = ref('')

  let waitSeq = 0
  async function loadWaitlist() {
    const seq = ++waitSeq
    waitLoading.value = true
    waitError.value = ''
    try {
      const data = await listBedWaitlist({
        ward_id: waitWard.value || undefined,
        status: waitStatus.value || undefined,
        limit: waitLimit.value,
        offset: (waitPage.value - 1) * waitLimit.value
      })
      if (seq !== waitSeq) return
      waitEntries.value = Array.isArray(data?.entries) ? data.entries : []
    } catch (failure) {
      if (seq !== waitSeq) return
      waitEntries.value = []
      waitError.value = failure?.message || '加载等待队列失败'
    } finally {
      if (seq === waitSeq) waitLoading.value = false
    }
  }
  watch(waitPage, loadWaitlist)
  watch(waitLimit, () => (waitPage.value === 1 ? loadWaitlist() : (waitPage.value = 1)))
  function searchWaitlist() {
    if (waitPage.value === 1) loadWaitlist()
    else waitPage.value = 1
  }

  // 床位清洁任务
  const cleanStatus = ref('')
  const cleanWard = ref('')
  const cleanPage = ref(1)
  const cleanLimit = ref(20)
  const cleanTasks = ref([])
  const cleanLoading = ref(false)
  const cleanError = ref('')
  const completeVisible = ref(false)
  const completing = ref(false)
  const completeError = ref('')
  const completeTarget = ref(null)
  const completeForm = reactive({ reason: '床位清洁完成，恢复可用' })

  let cleanSeq = 0
  async function loadCleaningTasks() {
    const seq = ++cleanSeq
    cleanLoading.value = true
    cleanError.value = ''
    try {
      const data = await listBedCleaningTasks({
        ward_id: cleanWard.value || undefined,
        status: cleanStatus.value || undefined,
        limit: cleanLimit.value,
        offset: (cleanPage.value - 1) * cleanLimit.value
      })
      if (seq !== cleanSeq) return
      cleanTasks.value = Array.isArray(data?.tasks) ? data.tasks : []
    } catch (failure) {
      if (seq !== cleanSeq) return
      cleanTasks.value = []
      cleanError.value = failure?.message || '加载床位清洁任务失败'
    } finally {
      if (seq === cleanSeq) cleanLoading.value = false
    }
  }
  watch(cleanPage, loadCleaningTasks)
  watch(cleanLimit, () => (cleanPage.value === 1 ? loadCleaningTasks() : (cleanPage.value = 1)))
  function searchCleaning() {
    if (cleanPage.value === 1) loadCleaningTasks()
    else cleanPage.value = 1
  }

  function openComplete(task) {
    completeTarget.value = task
    completeForm.reason = '床位清洁完成，恢复可用'
    completeError.value = ''
    completeVisible.value = true
  }

  async function submitComplete() {
    if (completing.value || !completeTarget.value) return null
    completeError.value = ''
    if (!completeForm.reason.trim()) {
      completeError.value = '请填写完成说明'
      return null
    }
    completing.value = true
    const taskId = completeTarget.value.task_id
    try {
      const data = await completeBedCleaningTask(taskId, {
        expected_version: completeTarget.value.version,
        reason: completeForm.reason.trim()
      })
      completeVisible.value = false
      ElMessage.success('床位清洁已完成，床位恢复可用')
      await loadCleaningTasks()
      if (typeof onCleaningCompleted === 'function') await onCleaningCompleted()
      return data || null
    } catch (failure) {
      const baseMessage = failure?.message || '完成床位清洁失败'
      completeError.value = baseMessage
      if (failure?.code === 40901 || failure?.code === 40902) {
        await loadCleaningTasks()
        const fresh = cleanTasks.value.find((task) => task?.task_id === taskId) || null
        if (fresh && (!fresh.status || ['PENDING', 'IN_PROGRESS'].includes(fresh.status))) {
          completeTarget.value = { ...(completeTarget.value || {}), ...fresh }
          completeError.value = `${baseMessage}；已刷新床位清洁任务并按最新版本回填，请核对后重试`
        } else {
          completeVisible.value = false
          const message = fresh
            ? `${baseMessage}；床位清洁任务当前状态已变化，已关闭弹窗，请刷新列表后重新操作`
            : `${baseMessage}；床位清洁任务已不在当前列表，已关闭弹窗，请刷新列表后重新打开`
          completeError.value = message
          ElMessage.warning(message)
        }
      }
      return null
    } finally {
      completing.value = false
    }
  }

  // 床位占用历史
  const historyBedId = ref('')
  const historyEncounterNo = ref('')
  const historyLimit = ref(20)
  const historyPage = ref(1)
  const occupancies = ref([])
  const historyLoading = ref(false)
  const historyError = ref('')
  const historySearched = ref(false)

  let historySeq = 0
  async function loadOccupancyHistory() {
    historyError.value = ''
    if (!historyBedId.value && !historyEncounterNo.value.trim()) {
      historyError.value = '请选择床位或填写住院号后再查询'
      return
    }
    const seq = ++historySeq
    historySearched.value = true
    historyLoading.value = true
    try {
      const data = await listBedOccupancyHistory({
        bed_id: historyBedId.value || undefined,
        encounter_no: historyEncounterNo.value.trim() || undefined,
        limit: historyLimit.value,
        offset: (historyPage.value - 1) * historyLimit.value
      })
      if (seq !== historySeq) return
      occupancies.value = Array.isArray(data?.occupancies) ? data.occupancies : []
    } catch (failure) {
      if (seq !== historySeq) return
      occupancies.value = []
      historyError.value = failure?.message || '查询床位占用历史失败'
    } finally {
      if (seq === historySeq) historyLoading.value = false
    }
  }

  function searchHistory() {
    if (historyPage.value === 1) loadOccupancyHistory()
    else historyPage.value = 1
  }
  watch(historyPage, () => {
    if (historySearched.value) loadOccupancyHistory()
  })
  watch(historyLimit, () => {
    if (!historySearched.value) return
    if (historyPage.value === 1) loadOccupancyHistory()
    else historyPage.value = 1
  })

  async function refreshAll() {
    await Promise.all([loadWaitlist(), loadCleaningTasks()])
    if (historySearched.value) await loadOccupancyHistory()
  }

  return {
    waitStatus,
    waitWard,
    waitPage,
    waitLimit,
    waitEntries,
    waitLoading,
    waitError,
    loadWaitlist,
    searchWaitlist,
    cleanStatus,
    cleanWard,
    cleanPage,
    cleanLimit,
    cleanTasks,
    cleanLoading,
    cleanError,
    loadCleaningTasks,
    searchCleaning,
    completeVisible,
    completing,
    completeError,
    completeTarget,
    completeForm,
    openComplete,
    submitComplete,
    historyBedId,
    historyEncounterNo,
    historyLimit,
    historyPage,
    occupancies,
    historyLoading,
    historyError,
    historySearched,
    searchHistory,
    refreshAll
  }
}
