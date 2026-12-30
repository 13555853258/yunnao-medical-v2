// 门诊预约按北京时间在对应时段结束时截止。
export function bookingSlotExpired(date: string, timeSlot: string, now = Date.now()): boolean {
  const temporaryUntil = Number(import.meta.env.VITE_TEMP_24H_CHECK_IN_UNTIL_MS || 0)
  const today = new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
  if (date === today && Number.isFinite(temporaryUntil) && now < temporaryUntil) return false
  const end = timeSlot === 'AM' || timeSlot === '上午' ? '12:00:00' : '17:00:00'
  return now >= Date.parse(`${date}T${end}+08:00`)
}
