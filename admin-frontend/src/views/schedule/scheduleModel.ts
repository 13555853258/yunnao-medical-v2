import type {
  CombinedSchedulePlan,
  CombinedScheduleSlot,
  Schedule,
  ScheduleRevision,
  ScheduleSlot,
} from '@/api/scheduling'

export const slotLabels = { AM: '上午', PM: '下午' }
export const timeSlots = ['AM', 'PM'] as const
export const weekdayLabels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
export const combinedWeekKey = 'schedule_combined_week'

export type ScheduleViewMode = 'week' | 'day' | 'doctor'

export const departmentColorIndexes: Record<string, number> = {
  '全科/呼吸内科': 0,
  '皮肤科': 1,
  '消化内科': 2,
  '心内科门诊': 3,
  '肾内科门诊': 4,
  '血液科门诊': 5,
  '神经内科': 6,
  '普外科': 7,
  '骨科': 8,
  '妇科': 9,
}

export const departmentPalette = [
  { accent: '#176b48', fill: '#e8f3ed', alternate: '#f3f8f5', border: '#bdd4c5' },
  { accent: '#286996', fill: '#eaf1f8', alternate: '#f4f8fb', border: '#c2d2e1' },
  { accent: '#96620f', fill: '#faf2df', alternate: '#fdf9f0', border: '#e1d2ab' },
  { accent: '#9a3d3d', fill: '#f8e9e8', alternate: '#fcf5f4', border: '#e1c2bf' },
  { accent: '#286f6c', fill: '#e7f3f1', alternate: '#f3f8f7', border: '#bdd5d1' },
  { accent: '#644b8c', fill: '#f0ebf6', alternate: '#f8f5fb', border: '#d0c5df' },
  { accent: '#8d3f67', fill: '#f8eaf0', alternate: '#fcf6f8', border: '#dfc1cf' },
  { accent: '#9a5425', fill: '#f8eee5', alternate: '#fcf8f4', border: '#dfc8b5' },
  { accent: '#465d82', fill: '#e9eef5', alternate: '#f5f7fa', border: '#c3cddb' },
  { accent: '#62702b', fill: '#eff1e4', alternate: '#f7f8f2', border: '#cfd4b8' },
]

export function departmentStyleFor(name: string, departments: string[]) {
  const knownIndex = departmentColorIndexes[name]
  const index = knownIndex ?? Math.max(0, departments.indexOf(name))
  const color = departmentPalette[index % departmentPalette.length]!
  return {
    '--department-accent': color.accent,
    '--department-fill': color.fill,
    '--department-fill-alternate': color.alternate,
    '--department-border': color.border,
  }
}

export function scopeRuleToDepartment(text: string, departmentName: string) {
  if (!text || !departmentName) return text
  return text.replace(/每个科室|各个科室|所有科室|科室/g, departmentName)
}

export function slotKey(slot: Pick<ScheduleSlot, 'doctor_id' | 'date' | 'time_slot'>) {
  return JSON.stringify([slot.doctor_id, slot.date, slot.time_slot])
}

export function assignmentSignature(slots: ScheduleSlot[]) {
  return slots.map(slot => `${slotKey(slot)}:${slot.capacity}`).sort().join('|')
}

export function combinedSlotKey(departmentName: string, slot: ScheduleSlot) {
  return JSON.stringify([departmentName, slot.doctor_id, slot.date, slot.time_slot])
}

export function combinedAssignmentSignature(slots: CombinedScheduleSlot[]) {
  return slots.map(slot => `${combinedSlotKey(slot.department, slot)}:${slot.capacity}`).sort().join('|')
}

export function planLocks(plan: CombinedSchedulePlan) {
  return plan.schedules.flatMap(schedule => (schedule.locked_assignments ?? []).map(slot => ({
    ...slot, department: schedule.department,
  })))
}

export function buildGroups(
  schedules: Schedule[],
  view: ScheduleViewMode,
  selectedDoctor: string,
  selectedDate: string,
  visibleDates: string[],
  canEdit: boolean,
  draftSlots: ScheduleSlot[],
) {
  return schedules
    .filter(schedule => view !== 'doctor' || schedule.doctors.some(doctor => doctor.doctor_id === selectedDoctor))
    .map(schedule => {
      const slots = canEdit ? draftSlots : schedule.slots
      const visibleSlots = view === 'doctor' ? slots.filter(slot => slot.doctor_id === selectedDoctor) : slots
      return {
        department: schedule.department,
        status: schedule.status,
        dayTotals: {
          allDay: visibleSlots.filter(slot => slot.date === selectedDate)
            .reduce((total, slot) => total + slot.capacity, 0),
        },
        rows: timeSlots.map(timeSlot => ({
          timeSlot,
          cells: visibleDates.map(date => ({
            date,
            slots: visibleSlots.filter(slot => slot.date === date && slot.time_slot === timeSlot),
            capacityTotal: visibleSlots.filter(slot => slot.date === date && slot.time_slot === timeSlot)
              .reduce((total, slot) => total + slot.capacity, 0),
          })),
        })),
      }
    })
}

export function revisionLabel(item: ScheduleRevision) {
  const createdAt = item.created_at_ms ? new Date(item.created_at_ms).toLocaleString('zh-CN') : '时间未知'
  const status = item.status === 'PUBLISHED' ? '已发布' : '草稿'
  return `第 ${item.revision} 版，${status}，${createdAt}，创建人：${item.created_by || '管理员未知'}`
}

export function revisionMetaLabel(item: ScheduleRevision) {
  const createdAt = item.created_at_ms ? new Date(item.created_at_ms).toLocaleString('zh-CN') : '时间未知'
  return `${createdAt}，创建人：${item.created_by || '管理员未知'}`
}
