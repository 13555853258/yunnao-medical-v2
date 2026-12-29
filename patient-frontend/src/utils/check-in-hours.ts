const chinaOffset = 8 * 60 * 60 * 1000
const opening = 8 * 60
const closing = 17 * 60

function hospitalClock(now: number) {
  const date = new Date(now + chinaOffset)
  return { date: date.toISOString().slice(0, 10), minute: date.getUTCHours() * 60 + date.getUTCMinutes() }
}

export function examCheckInWindow(now = Date.now(), taskId?: string) {
  if (taskId && taskId === import.meta.env.VITE_DEMO_ALL_DAY_EXAM_TASK_ID) {
    return { allowed: true, message: '' }
  }
  const clock = hospitalClock(now)
  const allowed = clock.minute >= opening && clock.minute < closing
  return { allowed, message: allowed ? '' : '检查自助报到开放时间为 08:00—17:00，请联系工作人员。' }
}

export function outpatientCheckInWindow(date: string, period: string, now = Date.now(), appointmentId?: number | string) {
  const clock = hospitalClock(now)
  const am = period === 'AM' || period === '上午'
  const pm = period === 'PM' || period === '下午'
  const parsed = new Date(date + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || (!am && !pm)) {
    return { allowed: false, message: '无法识别预约日期或上午/下午时段，请刷新或联系分诊台。' }
  }
  if (date > clock.date) return { allowed: false, message: `请于预约日期 ${date} 全天办理报到。` }
  if (date < clock.date) return { allowed: false, message: '已过预约日期，请联系分诊台。' }
  return { allowed: true, message: '本地演示医院全天开放，可在预约当日任意时间报到。' }
}
