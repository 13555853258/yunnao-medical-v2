import { computed, ref } from 'vue'
import type { Schedule, ScheduleDirectoryDoctor } from '@/api/scheduling'
import { addDays, mondayOf, shanghaiDate } from '@/utils/scheduleDates'
import { combinedWeekKey, departmentStyleFor, weekdayLabels } from './scheduleModel'

export type ScheduleBase = ReturnType<typeof useScheduleBase>

export function useScheduleBase() {
  const savedCombinedWeek = sessionStorage.getItem(combinedWeekKey)

  const weekStart = ref(savedCombinedWeek || addDays(mondayOf(shanghaiDate()), 7))
  const weekEnd = computed(() => addDays(weekStart.value, 6))
  const dates = computed(() => weekdayLabels.map((_, index) => addDays(weekStart.value, index)))
  const department = ref('')
  const combinedMode = ref(!!savedCombinedWeek)
  const directory = ref<ScheduleDirectoryDoctor[]>([])
  const schedules = ref<Schedule[]>([])
  const current = computed(() => !combinedMode.value && department.value ? schedules.value[0] : undefined)
  const departments = computed(() => Array.from(new Set(directory.value.map(doctor => doctor.department))).sort(
    (first, second) => first.localeCompare(second, 'zh-CN'),
  ))
  const departmentDoctors = computed(() => directory.value.filter(doctor => doctor.department === department.value))
  const homeDepartments = computed(() => new Map(directory.value.map(doctor => [doctor.doctor_id, doctor.department])))

  const busy = ref('')
  const error = ref('')
  const issues = ref<string[]>([])
  const agentSummary = ref('')
  const loadFailed = ref(false)

  function departmentStyle(name: string) {
    return departmentStyleFor(name, departments.value)
  }

  async function perform(label: string, action: () => Promise<void>, onFailure?: () => void) {
    busy.value = label
    error.value = ''
    issues.value = []
    agentSummary.value = ''
    try {
      await action()
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : '排班操作失败，请重试'
      onFailure?.()
    } finally {
      busy.value = ''
    }
  }

  return {
    savedCombinedWeek, weekStart, weekEnd, dates, department, combinedMode,
    directory, schedules, current, departments, departmentDoctors, homeDepartments,
    busy, error, issues, agentSummary, loadFailed, departmentStyle, perform,
  }
}
