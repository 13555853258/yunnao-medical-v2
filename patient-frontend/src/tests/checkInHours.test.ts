import { afterEach, describe, expect, it, vi } from 'vitest'
import { examCheckInWindow, outpatientCheckInWindow } from '@/utils/check-in-hours'

afterEach(() => vi.unstubAllEnvs())

const friday = (time: string) => Date.parse(`2026-12-25T${time}:00+08:00`)
describe('北京时间自助报到窗口', () => {
  it.each([
    ['07:59', false, false], ['08:00', true, false], ['11:59', true, false], ['12:00', false, false],
    ['13:29', false, false], ['13:30', false, true], ['16:59', false, true], ['17:00', false, false],
  ])('%s 默认采用正常报到窗口', (time, am, pm) => {
    expect(outpatientCheckInWindow('2026-12-25','AM',friday(time)).allowed).toBe(am)
    expect(outpatientCheckInWindow('2026-12-25','PM',friday(time)).allowed).toBe(pm)
  })
  it('检查不套用门诊午休窗口', () => {
    expect(examCheckInWindow(friday('12:00')).allowed).toBe(true)
    expect(examCheckInWindow(friday('13:29')).allowed).toBe(true)
    expect(examCheckInWindow(friday('07:59')).allowed).toBe(false)
    expect(examCheckInWindow(friday('17:00')).allowed).toBe(false)
  })
  it.each(['2026-12-26', '2026-12-27'])('周末 %s 预约全天可报到，检查仍遵循开放时间', date => {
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

it('temporary all-day access expires without changing appointment date or slot validation', () => {
  const now = friday('23:00')
  vi.stubEnv('VITE_TEMP_24H_CHECK_IN_UNTIL_MS', String(now + 1000))
  expect(examCheckInWindow(now).allowed).toBe(true)
  expect(outpatientCheckInWindow('2026-12-25','AM',now).allowed).toBe(true)
  expect(outpatientCheckInWindow('2026-12-25','PM',now).allowed).toBe(true)
  expect(outpatientCheckInWindow('2026-12-24','AM',now).allowed).toBe(false)
  expect(outpatientCheckInWindow('2026-12-26','AM',now).allowed).toBe(false)
  expect(outpatientCheckInWindow('2026-12-25','INVALID',now).allowed).toBe(false)
  expect(examCheckInWindow(now + 1000).allowed).toBe(false)
  expect(outpatientCheckInWindow('2026-12-25','AM',now + 1000).allowed).toBe(false)
})
