import { computed, reactive, ref } from 'vue'
import type { Schedule, ScheduleSlot, TimeSlot } from '@/api/scheduling'
import { assignmentSignature, scopeRuleToDepartment, slotKey } from './scheduleModel'
import type { ScheduleBase } from './useScheduleBase'

export type ScheduleDraft = ReturnType<typeof useScheduleDraft>

export function useScheduleDraft(base: ScheduleBase) {
  const { current, department, dates } = base
  const candidateIds = ref<string[]>([])
  const ruleText = ref('')
  const draftSlots = ref<ScheduleSlot[]>([])
  const lockedAssignments = ref<ScheduleSlot[]>([])
  const canEdit = computed(() => current.value?.status === 'DRAFT')
  const dirty = computed(() => canEdit.value && JSON.stringify(draftSlots.value) !== JSON.stringify(current.value?.slots))
  const locksChanged = computed(() => canEdit.value
    && assignmentSignature(lockedAssignments.value) !== assignmentSignature(current.value?.locked_assignments ?? []))
  const rulesChanged = computed(() => {
    if (current.value?.status === 'PUBLISHED') return false
    const savedIds = current.value?.doctors.map(doctor => doctor.doctor_id) ?? []
    return ruleText.value.trim() !== (current.value?.rule_text ?? '')
      || savedIds.length !== candidateIds.value.length
      || savedIds.some(id => !candidateIds.value.includes(id))
  })

  const slotDialog = ref(false)
  const editingSlot = ref('')
  const slotError = ref('')
  const slotForm = reactive<{ doctor_id: string; date: string; time_slot: TimeSlot; capacity?: number }>(
    { doctor_id: '', date: base.weekStart.value, time_slot: 'AM', capacity: 10 },
  )

  function resetRules(schedule?: Schedule) {
    candidateIds.value = schedule?.doctors.map(doctor => doctor.doctor_id) ?? []
    ruleText.value = scopeRuleToDepartment(schedule?.rule_text ?? '', department.value)
  }

  function resetEditor(schedule?: Schedule) {
    draftSlots.value = schedule?.slots.map(slot => ({ ...slot })) ?? []
    lockedAssignments.value = []
    resetRules(schedule)
  }

  function isLocked(slot: ScheduleSlot) {
    return lockedAssignments.value.some(item => slotKey(item) === slotKey(slot))
  }

  function toggleSlotLock(slot: ScheduleSlot) {
    if (isLocked(slot)) {
      lockedAssignments.value = lockedAssignments.value.filter(item => slotKey(item) !== slotKey(slot))
      return
    }
    lockedAssignments.value = [...lockedAssignments.value, { ...slot }]
  }

  function openSlot(slot: ScheduleSlot | undefined, date: string, timeSlot: TimeSlot) {
    editingSlot.value = slot ? slotKey(slot) : ''
    slotError.value = ''
    Object.assign(slotForm, slot ?? { doctor_id: '', date, time_slot: timeSlot, capacity: 10 })
    slotDialog.value = true
  }

  function applySlot() {
    const { doctor_id, date, time_slot, capacity } = slotForm
    if (!doctor_id || !dates.value.includes(date) || capacity === undefined
      || !Number.isInteger(capacity) || capacity < 1 || capacity > 10000) {
      slotError.value = '请选择医生和出诊日期，并填写 1 至 10000 的整数号数。'
      return
    }
    const slot = { doctor_id, date, time_slot, capacity }
    if (draftSlots.value.some(item => slotKey(item) === slotKey(slot) && slotKey(item) !== editingSlot.value)) {
      slotError.value = '这名医生在所选时段已有班次。'
      return
    }
    if (editingSlot.value) {
      draftSlots.value = draftSlots.value.map(item => slotKey(item) === editingSlot.value ? slot : item)
    } else {
      draftSlots.value = [...draftSlots.value, slot]
    }
    slotDialog.value = false
  }

  function removeSlot() {
    draftSlots.value = draftSlots.value.filter(slot => slotKey(slot) !== editingSlot.value)
    slotDialog.value = false
  }

  return {
    candidateIds, ruleText, draftSlots, lockedAssignments, canEdit, dirty, locksChanged, rulesChanged,
    slotDialog, editingSlot, slotError, slotForm, resetRules, resetEditor,
    isLocked, toggleSlotLock, openSlot, applySlot, removeSlot,
  }
}
