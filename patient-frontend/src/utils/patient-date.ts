const chinaOffsetMs = 8 * 60 * 60 * 1000

export function patientTimestamp(value?: number | string): number | undefined {
  if (value == null || value === '') return undefined
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : undefined

  const normalized = value.trim().replace(' ', 'T')
  const hasTimeZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)
  const dateTime = normalized.includes('T') ? normalized : `${normalized}T00:00:00`
  const time = Date.parse(hasTimeZone ? dateTime : `${dateTime}+08:00`)
  return Number.isFinite(time) ? time : undefined
}

export function formatPatientDate(value?: number | string): string {
  const time = patientTimestamp(value)
  if (time === undefined) return '日期未记录'
  const date = new Date(time + chinaOffsetMs)
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '日期未记录'
}
