import { describe, expect, it, vi } from 'vitest'
import { bookingSlotExpired } from '@/utils/booking-hours'

describe('门诊预约截止时间（北京时间）', () => {
  it.each([
    ['11:59:59', false, false],
    ['12:00:00', true, false],
    ['16:59:59', true, false],
    ['17:00:00', true, true],
  ])('%s 按各时段结束时间截止', (time, am, pm) => {
    const now = Date.parse(`2026-12-29T${time}+08:00`)
    for (const period of ['AM', '上午']) expect(bookingSlotExpired('2026-12-29', period, now)).toBe(am)
    for (const period of ['PM', '下午']) expect(bookingSlotExpired('2026-12-29', period, now)).toBe(pm)
  })

  it('下午仍可预约未来日期的上午号，过去日期全部截止', () => {
    const now = Date.parse('2026-12-29T08:58:00Z')
    expect(bookingSlotExpired('2026-12-29', '上午', now)).toBe(true)
    expect(bookingSlotExpired('2026-12-29', '下午', now)).toBe(false)
    expect(bookingSlotExpired('2026-12-30', '上午', now)).toBe(false)
    expect(bookingSlotExpired('2026-12-28', '下午', now)).toBe(true)
  })

  it('临时 24 小时开放时保留当天上午和下午号源', () => {
    const now = Date.parse('2026-12-29T17:20:00+08:00')
    vi.stubEnv('VITE_TEMP_24H_CHECK_IN_UNTIL_MS', String(Date.parse('2026-12-30T01:00:00+08:00')))
    expect(bookingSlotExpired('2026-12-29', '上午', now)).toBe(false)
    expect(bookingSlotExpired('2026-12-29', '下午', now)).toBe(false)
    expect(bookingSlotExpired('2026-12-30', '上午', now)).toBe(false)
    vi.unstubAllEnvs()
  })
})
