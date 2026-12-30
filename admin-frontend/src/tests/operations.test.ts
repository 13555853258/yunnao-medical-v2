import { describe, it, expect, vi } from 'vitest'
import { attendance, dailyResources, loadLevel } from '@/views/operations/metrics'
import type { Schedule, ScheduleHistoryAnalysis } from '@/api/scheduling'

describe('运营驾驶舱统计', () => {
  it('区分未知、正常、繁忙和拥堵', () => {
    expect([undefined, -1, 0, 2, 3, 7, 8].map(loadLevel))
      .toEqual(['unknown', 'unknown', 'normal', 'normal', 'busy', 'busy', 'tight'])
  })
  it('只统计今日已发布班次，跨时段去重医生', () => {
    const date = '2026-12-28'
    const slots = [
      { date, doctor_id: 'A', capacity: 7, time_slot: 'AM' },
      { date, doctor_id: 'A', capacity: 5, time_slot: 'PM' },
      { date: '2026-12-29', doctor_id: 'B', capacity: 10, time_slot: 'AM' },
    ]
    const draft = { status: 'DRAFT', slots } as Schedule
    expect(dailyResources([draft], date)).toBeUndefined()
    expect(dailyResources([draft, { ...draft, status: 'PUBLISHED' }], date))
      .toEqual({ doctors: 1, capacity: 12, departments: 1 })
  })
  it('按自然日合计上午下午，保留零到诊，排除未来日期', () => {
    const report = {
      from: '2026-12-28',
      departments: [
        { department: '内科', periods: [{ weekday: 1, attended: 3 }, { weekday: 1, attended: 1 }] },
        { department: '外科', periods: [{ weekday: 1, attended: 5 }, { weekday: 4, attended: 20 }] },
      ],
    } as ScheduleHistoryAnalysis
    const result = attendance(report, '2026-12-29')
    expect(result.today).toBe(0)
    expect(result.trend).toEqual([{ name: '12-28', value: 9 }, { name: '12-29', value: 0 }])
    expect(result.ranking.map(row => row.value)).toEqual([5, 4])
    expect(attendance(report, '2027-01-04').today).toBeUndefined()
  })
})

// Exercise the real router without loading WebGL, charts and Element Plus in happy-dom.
vi.mock('@/layouts/AdminLayout.vue', () => ({ default: { name: 'Layout' } }))
vi.mock('@/views/operations/OperationsView.vue', () => ({ default: { name: 'Operations' } }))
vi.mock('@/views/QaQualityView.vue', () => ({ default: { name: 'Quality' } }))

describe('管理首页与问答质量独立导航', () => {
  it('首页进入运营驾驶舱，问答质量保留独立路由和组件', async () => {
    const { default: router } = await import('@/router')
    const { schedulingTokenKey } = await import('@/api/scheduling')
    localStorage.setItem(schedulingTokenKey, 'test-session')
    try {
      await router.push('/')
      expect(router.currentRoute.value.path).toBe('/operations')
      const home = router.currentRoute.value.matched.at(-1)!
      const quality = router.resolve('/qa-quality').matched.at(-1)!
      expect(home.meta.title).toBe('智慧医院运营驾驶舱')
      expect(quality.meta.title).toBe('问答质量')
      expect(home.components!.default).toMatchObject({ name: 'Operations' })
      await router.push('/qa-quality')
      expect(router.currentRoute.value.path).toBe('/qa-quality')
      expect(quality.components!.default).toMatchObject({ name: 'Quality' })
    } finally {
      localStorage.removeItem(schedulingTokenKey)
    }
  })
})
