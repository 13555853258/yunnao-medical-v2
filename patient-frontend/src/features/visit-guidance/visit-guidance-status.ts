import type { AppointmentQueue, VisitAppointment } from '@/api/patient-visit-guidance'

export function periodLabelOf(appointment?: VisitAppointment) {
  return appointment?.time_slot === 'PM' ? '下午' : '上午'
}

export function visitTitleOf(appointment?: VisitAppointment, queue?: AppointmentQueue, today = '') {
  if (!appointment) return ''
  if (queue?.queue_status === 'CALLED') return '请立即前往诊室'
  if (appointment.status === 'IN_PROGRESS') return '医生正在接诊'
  if (appointment.status === 'COMPLETED') return '本次就诊后续'
  if (appointment.date === today && appointment.checked_in_at_ms == null) return '今日就诊待报到'
  if (appointment.date > today) return '下次就诊安排'
  return '今日就诊'
}

export function statusLabelOf(appointment?: VisitAppointment, queue?: AppointmentQueue, today = '') {
  switch (queue?.queue_status) {
    case 'CALLED': return '已叫号'
    case 'WAITING': return '候诊中'
    case 'SKIPPED': return '已过号'
    case 'IN_PROGRESS': return '接诊中'
    case 'COMPLETED': return '已完成'
    default: break
  }
  if (appointment?.status === 'IN_PROGRESS') return '就诊中'
  if (appointment?.status === 'COMPLETED') return '已完成'
  if (appointment?.checked_in_at_ms != null) return '已报到'
  if (appointment?.date === today) return '待报到'
  return '已预约'
}

export function primaryTipOf(
  appointment: VisitAppointment | undefined,
  queue: AppointmentQueue | undefined,
  today: string,
  actionCount: number,
) {
  const item = appointment
  if (!item || queue) return ''
  if (item.status === 'BOOKED' && item.checked_in_at_ms == null && item.date === today) return '已到就诊日，请先完成报到，报到后可查看实时叫号。'
  if (item.status === 'BOOKED' && item.date > today) return '请按预约时间提前到院报到。'
  if (item.status === 'IN_PROGRESS') return '请按医生安排完成本次接诊。'
  if (item.status === 'COMPLETED' && !actionCount) return '本次就诊已完成，暂无需处理事项。'
  return ''
}

export function primaryUrgentOf(appointment?: VisitAppointment, today = '') {
  return appointment?.status === 'BOOKED'
    && appointment.checked_in_at_ms == null
    && appointment.date === today
}
