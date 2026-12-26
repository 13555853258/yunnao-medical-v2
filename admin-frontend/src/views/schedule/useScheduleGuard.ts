import { ElMessageBox } from 'element-plus'
import type { ScheduleBase } from './useScheduleBase'
import type { ScheduleDraft } from './useScheduleDraft'
import type { CombinedSchedule } from './useCombinedSchedule'

export type ScheduleGuard = ReturnType<typeof useScheduleGuard>

export function useScheduleGuard(
  base: ScheduleBase,
  draft: ScheduleDraft,
  combined: CombinedSchedule,
) {
  async function confirmDiscard(includeRules = true) {
    const changed = base.combinedMode.value
      ? combined.combinedChanged.value
      : draft.dirty.value || (includeRules && draft.rulesChanged.value)
    if (!changed) return true
    const message = includeRules
      ? '当前排班有未保存的调整，是否放弃？'
      : '重新生成会覆盖未保存的班次调整。'
    return ElMessageBox.confirm(message, '放弃调整', {
      type: 'warning',
      confirmButtonText: '放弃调整',
      cancelButtonText: '继续编辑',
    }).then(() => true, () => false)
  }

  function beforeUnload(event: BeforeUnloadEvent) {
    const changed = base.combinedMode.value
      ? combined.combinedChanged.value
      : draft.dirty.value || draft.rulesChanged.value
    if (!changed) return
    event.preventDefault()
    event.returnValue = true
  }

  return { confirmDiscard, beforeUnload }
}
