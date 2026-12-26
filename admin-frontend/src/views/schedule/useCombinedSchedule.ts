import { computed, reactive, ref } from 'vue'
import type {
  CombinedSchedulePlan,
  CombinedScheduleSlot,
  ScheduleSlot,
  SchedulePreference,
} from '@/api/scheduling'
import {
  combinedAssignmentSignature,
  combinedSlotKey,
  planLocks,
} from './scheduleModel'
import type { ScheduleBase } from './useScheduleBase'
import type { ScheduleView } from './useScheduleView'

export type CombinedSchedule = ReturnType<typeof useCombinedSchedule>

export function useCombinedSchedule(base: ScheduleBase, view: ScheduleView) {
  const { directory, departments, loadFailed, combinedMode, weekStart } = base
  const combinedDepartments = ref<string[]>([])
  const combinedCandidates = reactive<Record<string, string[]>>({})
  const combinedRuleText = ref('')
  const maxConsecutiveWorkDays = ref<number>()
  const minRestDaysPerWeek = ref<number>()
  const balanceWeight = ref<number>(0)
  const consecutiveWeight = ref<number>(0)
  const historyAware = ref(true)
  const historyWeeks = ref(4)
  const combinedPlan = ref<CombinedSchedulePlan | null>(null)
  const combinedLockedAssignments = ref<CombinedScheduleSlot[]>([])
  const combinedCanManage = computed(() => combinedMode.value && !loadFailed.value
    && combinedPlan.value?.status === 'DRAFT' && combinedPlan.value.week_start === weekStart.value)
  const combinedDoctorCount = computed(() => combinedDepartments.value.reduce(
    (total, name) => total + (combinedCandidates[name]?.length ?? 0), 0,
  ))
  const combinedPreferences = computed(() => {
    const preferences: SchedulePreference[] = []
    if (balanceWeight.value) preferences.push({ type: 'BALANCE_WORKLOAD', weight: balanceWeight.value })
    if (consecutiveWeight.value) preferences.push({ type: 'AVOID_CONSECUTIVE_DAYS', weight: consecutiveWeight.value })
    return preferences
  })
  const combinedLockConflict = computed(() => combinedLockedAssignments.value.some(slot =>
    !combinedDepartments.value.includes(slot.department) || !combinedCandidates[slot.department]?.includes(slot.doctor_id),
  ))
  const combinedCanGenerate = computed(() => combinedMode.value && !loadFailed.value && !combinedLockConflict.value
    && combinedPlan.value?.status !== 'SPLIT'
    && combinedDepartments.value.length >= 2 && combinedDepartments.value.every(name => combinedCandidates[name]?.length)
    && !!combinedRuleText.value.trim())
  const combinedChanged = computed(() => {
    const plan = combinedPlan.value
    if (!plan) return combinedDepartments.value.length > 0 || !!combinedRuleText.value.trim()
      || maxConsecutiveWorkDays.value !== undefined || minRestDaysPerWeek.value !== undefined
      || combinedPreferences.value.length > 0

    return plan.rule_text !== combinedRuleText.value.trim()
      || plan.schedules.length !== combinedDepartments.value.length
      || plan.schedules.some(schedule => {
        const ids = combinedCandidates[schedule.department] ?? []
        return !combinedDepartments.value.includes(schedule.department) || ids.length !== schedule.doctors.length
          || schedule.doctors.some(doctor => !ids.includes(doctor.doctor_id))
      })
      || (plan.rest_constraints.max_consecutive_work_days ?? undefined) !== maxConsecutiveWorkDays.value
      || (plan.rest_constraints.min_rest_days_per_week ?? undefined) !== minRestDaysPerWeek.value
      || plan.preferences.length !== combinedPreferences.value.length
      || plan.preferences.some(item => !combinedPreferences.value.some(preference =>
        preference.type === item.type && preference.weight === item.weight,
      ))
      || combinedAssignmentSignature(planLocks(plan)) !== combinedAssignmentSignature(combinedLockedAssignments.value)
  })

  function isCombinedSlotLocked(departmentName: string, slot: ScheduleSlot) {
    return combinedLockedAssignments.value.some(item =>
      combinedSlotKey(item.department, item) === combinedSlotKey(departmentName, slot),
    )
  }

  function toggleCombinedSlotLock(departmentName: string, slot: ScheduleSlot) {
    if (isCombinedSlotLocked(departmentName, slot)) {
      const key = combinedSlotKey(departmentName, slot)
      combinedLockedAssignments.value = combinedLockedAssignments.value.filter(item =>
        combinedSlotKey(item.department, item) !== key,
      )
      return
    }
    combinedLockedAssignments.value = [...combinedLockedAssignments.value, { ...slot, department: departmentName }]
  }

  function departmentDoctorsFor(name: string) {
    return directory.value.filter(doctor => doctor.department === name)
  }

  function selectAllDepartments() {
    combinedDepartments.value = departments.value.slice()
    for (const name of departments.value) {
      combinedCandidates[name] = departmentDoctorsFor(name).map(doctor => doctor.doctor_id)
    }
  }

  function applyCombinedPlan(plan: CombinedSchedulePlan | null) {
    combinedPlan.value = plan
    base.schedules.value = plan?.schedules ?? []
    for (const name of Object.keys(combinedCandidates)) delete combinedCandidates[name]
    if (plan) {
      combinedDepartments.value = plan.schedules.map(schedule => schedule.department)
      for (const schedule of plan.schedules) {
        combinedCandidates[schedule.department] = schedule.doctors.map(doctor => doctor.doctor_id)
      }
    } else if (combinedMode.value) {
      selectAllDepartments()
    } else {
      combinedDepartments.value = []
    }
    combinedRuleText.value = plan?.rule_text ?? ''
    maxConsecutiveWorkDays.value = plan?.rest_constraints.max_consecutive_work_days ?? undefined
    minRestDaysPerWeek.value = plan?.rest_constraints.min_rest_days_per_week ?? undefined
    balanceWeight.value = plan?.preferences.find(item => item.type === 'BALANCE_WORKLOAD')?.weight ?? 0
    consecutiveWeight.value = plan?.preferences.find(item => item.type === 'AVOID_CONSECUTIVE_DAYS')?.weight ?? 0
    combinedLockedAssignments.value = plan ? planLocks(plan) : []
    view.ensureDoctorSelection()
  }

  return {
    combinedDepartments, combinedCandidates, combinedRuleText, maxConsecutiveWorkDays,
    minRestDaysPerWeek, balanceWeight, consecutiveWeight, combinedPlan,
    historyAware, historyWeeks,
    combinedLockedAssignments, combinedCanManage, combinedDoctorCount, combinedPreferences,
    combinedLockConflict, combinedCanGenerate, combinedChanged, isCombinedSlotLocked,
    toggleCombinedSlotLock, departmentDoctorsFor, selectAllDepartments, applyCombinedPlan,
  }
}
