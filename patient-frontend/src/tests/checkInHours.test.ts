import { describe, expect, it } from 'vitest'
import { examCheckInWindow, outpatientCheckInWindow } from '@/utils/check-in-hours'

const friday = (time: string) => Date.parse(`2026-12-25T${time}:00+08:00`)
describe('北京时间自助报到窗口', () => {
  it.each([
    ['07:59', false, false], ['08:00', true, false], ['11:59', true, false], ['12:00', false, false],
    ['13:29', false, false], ['13:30', false, true], ['13:59', false, true], ['14:00', false, true],
    ['16:59', false, true], ['17:00', false, false],
  ])('%s 分别核对上午下午预约', (time, am, pm) => {
    for (const date of ['2026-12-25', '2026-12-26', '2026-12-27']) {
      const now = Date.parse(`${date}T${time}:00+08:00`)
      expect(outpatientCheckInWindow(date, 'AM', now).allowed).toBe(am)
      expect(outpatientCheckInWindow(date, 'PM', now).allowed).toBe(pm)
    }
  })
  it('检查不套用门诊午休窗口', () => {
    expect(examCheckInWindow(friday('12:00')).allowed).toBe(true)
    expect(examCheckInWindow(friday('13:29')).allowed).toBe(true)
    expect(examCheckInWindow(friday('07:59')).allowed).toBe(false)
    expect(examCheckInWindow(friday('17:00')).allowed).toBe(false)
  })
  it.each(['2026-12-26', '2026-12-27'])('周末 %s 沿用预约时段和检查窗口，不一律停诊', date => {
    const at = (time: string) => Date.parse(`${date}T${time}:00+08:00`)
    expect(outpatientCheckInWindow(date, 'AM', at('09:00')).allowed).toBe(true)
    expect(outpatientCheckInWindow(date, 'PM', at('13:30')).allowed).toBe(true)
    expect(outpatientCheckInWindow(date, 'AM', at('12:00')).allowed).toBe(false)
    expect(outpatientCheckInWindow(date, 'PM', at('13:29')).allowed).toBe(false)
    expect(examCheckInWindow(at('08:00')).allowed).toBe(true)
    expect(examCheckInWindow(at('12:00')).allowed).toBe(true)
    expect(examCheckInWindow(at('16:59')).allowed).toBe(true)
    expect(examCheckInWindow(at('17:00')).allowed).toBe(false)
  })
  it.each([['2026-12-26', 'AM'], ['2026-12-24', 'PM'], ['bad', 'AM'], ['2026-02-30', 'AM'], ['2026-12-25', 'UNKNOWN']])('拒绝不符合本次预约窗口 %s %s', (date, slot) => {
    expect(outpatientCheckInWindow(date, slot, friday('09:00')).allowed).toBe(false)
  })
})
