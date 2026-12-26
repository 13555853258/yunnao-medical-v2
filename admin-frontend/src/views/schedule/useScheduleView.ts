import { computed, ref } from 'vue'
import { buildGroups, weekdayLabels, type ScheduleViewMode } from './scheduleModel'
import type { ScheduleBase } from './useScheduleBase'
import type { ScheduleDraft } from './useScheduleDraft'

export type ScheduleView = ReturnType<typeof useScheduleView>

export function useScheduleView(base: ScheduleBase, draft: ScheduleDraft) {
  const { dates, schedules, weekStart } = base
  const view = ref<ScheduleViewMode>('week')
  const selectedDate = ref(weekStart.value)
  const selectedDoctor = ref('')
  const visibleDates = computed(() => view.value === 'day' ? [selectedDate.value] : dates.value)
  const visibleDoctors = computed(() => Array.from(new Map(
    schedules.value.flatMap(schedule => schedule.doctors).map(doctor => [doctor.doctor_id, doctor] as const),
  ).values()))
  const groups = computed(() => buildGroups(
    schedules.value, view.value, selectedDoctor.value, selectedDate.value, visibleDates.value,
    draft.canEdit.value, draft.draftSlots.value,
  ))

  function dayLabel(date: string) {
    return `${date.slice(5)} ${weekdayLabels[dates.value.indexOf(date)] || ''}`
  }

  function doctorName(id: string) {
    return visibleDoctors.value.find(doctor => doctor.doctor_id === id)?.name || id
  }

  function viewDate(date: string) {
    selectedDate.value = date
    view.value = 'day'
  }

  function viewDoctor(id: string) {
    selectedDoctor.value = id
    view.value = 'doctor'
  }

  function ensureDoctorSelection() {
    if (visibleDoctors.value.some(doctor => doctor.doctor_id === selectedDoctor.value)) return
    selectedDoctor.value = visibleDoctors.value[0]?.doctor_id ?? ''
  }

  return {
    view, selectedDate, selectedDoctor, visibleDates, visibleDoctors, groups,
    dayLabel, doctorName, viewDate, viewDoctor, ensureDoctorSelection,
  }
}
