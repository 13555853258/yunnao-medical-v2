import {
  getCombinedSchedule,
  getDepartmentSchedule,
  getScheduleDoctors,
  getScheduleWeek,
  type ScheduleSlot,
} from '@/api/scheduling'
import { mondayOf } from '@/utils/scheduleDates'
import { combinedWeekKey } from './scheduleModel'
import type { ScheduleBase } from './useScheduleBase'
import type { ScheduleDraft } from './useScheduleDraft'
import type { ScheduleView } from './useScheduleView'
import type { CombinedSchedule } from './useCombinedSchedule'
import type { ScheduleGuard } from './useScheduleGuard'
import type { useScheduleDraftActions } from './useScheduleDraftActions'
import type { useCombinedScheduleActions } from './useCombinedScheduleActions'
import type { useScheduleRevisions } from './useScheduleRevisions'

interface NavigationDependencies {
  base: ScheduleBase
  draft: ScheduleDraft
  view: ScheduleView
  combined: CombinedSchedule
  guard: ScheduleGuard
  draftActions: ReturnType<typeof useScheduleDraftActions>
  combinedActions: ReturnType<typeof useCombinedScheduleActions>
  revisions: ReturnType<typeof useScheduleRevisions>
}

export function useScheduleNavigation(dependencies: NavigationDependencies) {
  const { base, draft, view, combined, guard, draftActions, combinedActions, revisions } = dependencies

  async function loadSchedule(refresh = false) {
    if (base.busy.value || (refresh && !await guard.confirmDiscard())) return
    await base.perform('正在加载排班…', async () => {
      if (!base.directory.value.length) {
        const result = await getScheduleDoctors()
        base.directory.value = result.doctors
      }
      if (base.combinedMode.value) {
        const result = await getCombinedSchedule(base.weekStart.value)
        base.issues.value = result.issues
        base.agentSummary.value = result.agent_summary || ''
        combined.applyCombinedPlan(result.plan)
      } else if (base.department.value) {
        const result = await getDepartmentSchedule({
          week_start: base.weekStart.value,
          department: base.department.value,
        })
        base.schedules.value = result.schedule ? [result.schedule] : []
        base.issues.value = result.issues
      } else {
        const result = await getScheduleWeek(base.weekStart.value)
        base.schedules.value = result.schedules
        base.issues.value = result.issues
      }
      draft.resetEditor(base.current.value)
      view.ensureDoctorSelection()
      base.loadFailed.value = false
    }, () => { base.loadFailed.value = true })
  }

  async function selectWeek(value: string | null) {
    if (!value || base.busy.value) return
    const monday = mondayOf(value)
    if (monday === base.weekStart.value || !await guard.confirmDiscard()) return
    base.weekStart.value = monday
    if (base.combinedMode.value) sessionStorage.setItem(combinedWeekKey, monday)
    revisions.resetHistory()
    view.selectedDate.value = monday
    base.schedules.value = []
    combined.applyCombinedPlan(null)
    draft.resetEditor()
    await loadSchedule()
  }

  async function selectDepartment(value: string) {
    if (base.combinedMode.value || base.busy.value || base.department.value === value
      || !await guard.confirmDiscard()) return
    base.department.value = value
    revisions.resetHistory()
    base.schedules.value = []
    draft.resetEditor()
    await loadSchedule()
  }

  async function selectScheduleMode(value: boolean, includeRules = true) {
    if (base.busy.value || base.combinedMode.value === value || !await guard.confirmDiscard(includeRules)) return
    const splitPlan = combined.combinedPlan.value?.status === 'SPLIT'
    base.combinedMode.value = value
    if (value) sessionStorage.setItem(combinedWeekKey, base.weekStart.value)
    else sessionStorage.removeItem(combinedWeekKey)
    revisions.resetHistory()
    draft.slotDialog.value = false
    base.department.value = ''
    view.view.value = 'week'
    if (value) combined.selectAllDepartments()
    if (!splitPlan || value) combined.applyCombinedPlan(null)
    draft.resetEditor()
    await loadSchedule()
  }

  async function splitCombinedDraft() {
    if (await combinedActions.splitCombinedPlan()) await selectScheduleMode(false)
  }

  async function openDepartmentFromOverview(name: string) {
    if (base.busy.value) return
    if (base.combinedMode.value) {
      if (combined.combinedPlan.value?.status === 'DRAFT') await splitCombinedDraft()
      else await selectScheduleMode(false)
    }
    if (!base.combinedMode.value) await selectDepartment(name)
  }

  async function editCombinedSlot(departmentName: string, slot: ScheduleSlot) {
    const selected = combined.combinedPlan.value
    if (!selected || selected.status !== 'DRAFT' || base.busy.value || !combined.combinedCanManage.value) return
    const splitSucceeded = await combinedActions.splitCombinedPlan({
      label: '正在准备科室草稿…',
      announce: false,
      requireUnchanged: false,
    })
    if (!splitSucceeded) return
    await selectScheduleMode(false)
    await selectDepartment(departmentName)
    draft.openSlot(slot, slot.date, slot.time_slot)
  }

  async function returnToHospitalOverview() {
    if (base.busy.value) return
    if (draft.dirty.value) {
      await draftActions.saveDraft()
      if (draft.dirty.value) return
    }
    await selectScheduleMode(true, false)
  }

  return {
    loadSchedule, selectWeek, selectDepartment, selectScheduleMode, splitCombinedDraft,
    openDepartmentFromOverview, editCombinedSlot, returnToHospitalOverview,
  }
}
