import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  compareScheduleRevisions,
  getScheduleRevision,
  getScheduleRevisions,
  restoreScheduleRevision,
  type Schedule,
  type ScheduleDiff,
  type ScheduleRevision,
  type ScheduleSlot,
} from '@/api/scheduling'
import type { ScheduleBase } from './useScheduleBase'
import type { ScheduleDraft } from './useScheduleDraft'
import type { ScheduleView } from './useScheduleView'
import type { ScheduleGuard } from './useScheduleGuard'

export function useScheduleRevisions(
  base: ScheduleBase,
  draft: ScheduleDraft,
  view: ScheduleView,
  guard: ScheduleGuard,
) {
  const historyOpen = ref(false)
  const historyLoading = ref(false)
  const previewLoading = ref(false)
  const historyError = ref('')
  const revisions = ref<ScheduleRevision[]>([])
  const selectedRevision = ref<number>()
  const selectedRevisionMeta = computed(() => revisions.value.find(item => item.revision === selectedRevision.value))
  const revisionPreview = ref<Schedule | null>(null)
  const revisionDiff = ref<ScheduleDiff | null>(null)

  function resetHistory() {
    historyOpen.value = false
    revisions.value = []
    revisionPreview.value = null
    revisionDiff.value = null
  }

  function slotSummary(slot: ScheduleSlot) {
    const period = slot.time_slot === 'AM' ? '上午' : '下午'
    return `${slot.date} ${period}，${view.doctorName(slot.doctor_id)}，共 ${slot.capacity} 个号`
  }

  function toggleHistory() {
    historyOpen.value = !historyOpen.value
    if (historyOpen.value) void refreshHistory()
  }

  async function refreshHistory() {
    const selected = base.current.value
    if (!selected || !base.department.value || historyLoading.value) return
    historyLoading.value = true
    historyError.value = ''
    revisionDiff.value = null
    try {
      const result = await getScheduleRevisions({
        week_start: base.weekStart.value,
        department: base.department.value,
      })
      revisions.value = result.revisions.slice().sort((first, second) => second.revision - first.revision)
      const previous = revisions.value.find(item => item.revision < selected.revision)
      selectedRevision.value = previous?.revision ?? selected.revision
      if (selectedRevision.value !== undefined) await loadRevisionPreview(selectedRevision.value)
    } catch (problem) {
      historyError.value = problem instanceof Error ? problem.message : '无法加载排班版本历史，请重试'
    } finally {
      historyLoading.value = false
    }
  }

  async function loadRevisionPreview(revision: number) {
    if (!base.department.value || !Number.isInteger(revision) || previewLoading.value) return
    previewLoading.value = true
    revisionDiff.value = null
    historyError.value = ''
    try {
      revisionPreview.value = await getScheduleRevision({
        week_start: base.weekStart.value,
        department: base.department.value,
        revision,
      })
    } catch (problem) {
      revisionPreview.value = null
      historyError.value = problem instanceof Error ? problem.message : '无法加载所选排班版本，请重试'
    } finally {
      previewLoading.value = false
    }
  }

  async function compareWithCurrent() {
    const selected = base.current.value
    const fromRevision = selectedRevision.value
    if (!selected || fromRevision === undefined || fromRevision === selected.revision
      || historyLoading.value || previewLoading.value) return
    historyLoading.value = true
    historyError.value = ''
    revisionDiff.value = null
    try {
      revisionDiff.value = await compareScheduleRevisions({
        week_start: selected.week_start,
        department: selected.department,
        from_revision: fromRevision,
        to_revision: selected.revision,
      })
    } catch (problem) {
      historyError.value = problem instanceof Error ? problem.message : '无法比较排班版本，请重试'
    } finally {
      historyLoading.value = false
    }
  }

  async function confirmRestoreRevision() {
    const selected = base.current.value
    const sourceRevision = selectedRevision.value
    if (!selected || sourceRevision === undefined || sourceRevision === selected.revision
      || selected.status === 'PUBLISHED' || base.busy.value) return
    if (!await guard.confirmDiscard()) return
    const confirmed = await ElMessageBox.confirm(
      `将第 ${sourceRevision} 版恢复为新的草稿版本。当前版本仍保留在历史记录中。`,
      '恢复排班版本',
      { type: 'warning', confirmButtonText: '恢复为新草稿', cancelButtonText: '取消' },
    ).then(() => true, () => false)
    if (!confirmed) return
    await base.perform('正在恢复排班版本…', async () => {
      const result = await restoreScheduleRevision({
        week_start: selected.week_start,
        department: selected.department,
        source_revision: sourceRevision,
        revision: selected.revision,
      })
      base.issues.value = result.issues
      if (result.issues.length || !result.schedule) return
      base.schedules.value = [result.schedule]
      draft.resetEditor(result.schedule)
      view.ensureDoctorSelection()
      await refreshHistory()
      ElMessage.success(`已恢复为第 ${result.schedule.revision} 版草稿`)
    })
  }

  return {
    historyOpen, historyLoading, previewLoading, historyError, revisions,
    selectedRevision, selectedRevisionMeta, revisionPreview, revisionDiff,
    resetHistory, slotSummary, toggleHistory, refreshHistory, loadRevisionPreview,
    compareWithCurrent, confirmRestoreRevision,
  }
}
