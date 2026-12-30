const chinaOffset = 8 * 60 * 60 * 1000
const opening = 8 * 60
const closing = 17 * 60

function hospitalClock(now: number) {
  const date = new Date(now + chinaOffset)
  return { date: date.toISOString().slice(0, 10), minute: date.getUTCHours() * 60 + date.getUTCMinutes() }
}

export function temporary24HourCheckIn(now = Date.now()) {
  const until = Number(import.meta.env.VITE_TEMP_24H_CHECK_IN_UNTIL_MS || 0)
  return Number.isFinite(until) && now < until
}

export function examCheckInWindow(now = Date.now(), taskId?: string) {
  if (temporary24HourCheckIn(now)) return { allowed: true, message: '临时 24 小时开放，可办理检查报到。' }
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
  const window = am ? '08:00—12:00' : '13:30—17:00'
  if (date > clock.date) return { allowed: false, message: `请于预约日期 ${date} ${window} 办理报到。` }
  if (date < clock.date) return { allowed: false, message: '已过预约日期，请联系分诊台。' }
  if (temporary24HourCheckIn(now)) return { allowed: true, message: '临时 24 小时开放，本日预约可随时报到。' }
  if (clock.minute < opening) return { allowed: false, message: `尚未到本次预约的报到时间。本次报到窗口为 ${window}。` }
  if (clock.minute >= closing) return { allowed: false, message: '已结束新增自助报到，请联系分诊台确认能否接诊。' }
  if (am && clock.minute >= 12 * 60) return { allowed: false, message: '已过上午报到窗口，请联系分诊台，不会自动改报下午。' }
  if (pm && clock.minute < 13 * 60 + 30) return { allowed: false, message: '本次预约为下午就诊，13:30 起可报到。' }
  return { allowed: true, message: pm && clock.minute < 14 * 60 ? '尚未开诊，报到后请前往候诊区等待。' : `本次报到窗口为 ${window}，请确认本人已到院。` }
}
