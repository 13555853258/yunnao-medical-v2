import type { Schedule, ScheduleHistoryAnalysis } from '@/api/scheduling'
import { addDays } from '@/utils/scheduleDates'

export function loadLevel(count?: number): 'normal' | 'busy' | 'tight' | 'unknown' {
  if (count == null || !Number.isInteger(count) || count < 0) return 'unknown'
  return count >= 8 ? 'tight' : count >= 3 ? 'busy' : 'normal'
}

export function dailyResources(schedules: Schedule[], date: string) {
  const published = schedules.filter(s => s.status === 'PUBLISHED')
  if (!published.length) return
  const slots = published.flatMap(s => s.slots).filter(s => s.date === date)
  return {
    doctors: new Set(slots.map(s => s.doctor_id)).size,
    capacity: slots.reduce((n, s) => n + s.capacity, 0),
    departments: published.filter(s => s.slots.some(slot => slot.date === date)).length,
  }
}

// Only one week per request. The API groups visits by ISO weekday and half day.
export function attendance(report: ScheduleHistoryAnalysis, today: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(report.from, i)).filter(d => d <= today)
  const rows = report.departments.map(dept => ({
    name: dept.department,
    values: days.map((_, i) => dept.periods.filter(p => p.weekday === i + 1)
      .reduce((sum, p) => sum + p.attended, 0)),
  }))
  const totals = days.map((_, i) => rows.reduce((sum, row) => sum + row.values[i], 0))
  return {
    today: totals[days.indexOf(today)],
    trend: days.map((day, i) => ({ name: day.slice(5), value: totals[i] })),
    ranking: rows.map(r => ({ name: r.name, value: r.values.reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.value - a.value).slice(0, 6),
  }
}
