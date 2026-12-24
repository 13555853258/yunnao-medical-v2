import { afterEach, describe, expect, it, vi } from 'vitest'
import { isWithinTarget, locationProgress, SimulatedLocationProvider } from '@/features/indoor-navigation/location-provider'
import type { Position } from '@/features/indoor-navigation/layout'
import type { Route } from '@/features/indoor-navigation/types'

const route: Route = {
  points: [{ floor: 1, x: 0, z: 0 }, { floor: 1, x: 10, z: 0 }],
  steps: [{ kind: 'walk', from: 1, to: 1, name: 'CT室', distance: 10, endIndex: 1 }], walking: 10,
}
afterEach(() => { vi.useRealTimers() })

describe('patient location provider', () => {
  it('keeps a prepared route stationary until simulation is explicitly started', async () => {
    vi.useFakeTimers()
    const provider = new SimulatedLocationProvider(), listener = vi.fn()
    provider.subscribe(listener)
    provider.prepare(route)
    await vi.advanceTimersByTimeAsync(20000)
    expect(listener.mock.lastCall?.[0]).toEqual(route.points[0])
    expect(vi.getTimerCount()).toBe(0)
    provider.resume()
    await vi.advanceTimersByTimeAsync(2500)
    expect(listener.mock.lastCall?.[0].x).toBeCloseTo(5)
    provider.pause()
  })

  it('automatically publishes positions along the route and stops at the target', async () => {
    vi.useFakeTimers()
    const provider = new SimulatedLocationProvider(), positions: (Position | undefined)[] = []
    provider.subscribe(position => positions.push(position))
    provider.follow(route)
    expect(positions.at(-1)).toEqual(route.points[0])
    await vi.advanceTimersByTimeAsync(2500)
    expect(positions.at(-1)).toMatchObject({ floor: 1, z: 0 })
    expect(positions.at(-1)?.x).toBeCloseTo(5)
    expect(locationProgress(route, positions.at(-1))).toBeCloseTo(.5)
    expect(isWithinTarget(positions.at(-1), route.points[1])).toBe(false)
    await vi.advanceTimersByTimeAsync(2500)
    expect(positions.at(-1)).toEqual(route.points[1])
    expect(locationProgress(route, positions.at(-1))).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('validates the floor and the two metre boundary, including leaving and returning', () => {
    const target = route.points[1]
    expect(isWithinTarget(undefined, target)).toBe(false)
    expect(isWithinTarget(target, undefined)).toBe(false)
    expect(isWithinTarget({ ...target, floor: 2 }, target)).toBe(false)
    expect(isWithinTarget({ ...target, x: 12 }, target)).toBe(true)
    expect(isWithinTarget({ ...target, x: 12.01 }, target)).toBe(false)
    const provider = new SimulatedLocationProvider(), listener = vi.fn()
    provider.subscribe(listener)
    provider.moveTo(target)
    provider.moveTo({ ...target, x: 16 })
    provider.moveTo(target)
    expect(listener.mock.calls.slice(1).map(([position]) => isWithinTarget(position, target))).toEqual([true, false, true])
  })

  it('pauses and resumes, restarts without extra timers, and releases subscriptions', async () => {
    vi.useFakeTimers()
    const provider = new SimulatedLocationProvider(), listener = vi.fn()
    const unsubscribe = provider.subscribe(listener)
    provider.follow(route)
    await vi.advanceTimersByTimeAsync(1000)
    provider.pause()
    const last = listener.mock.lastCall
    await vi.advanceTimersByTimeAsync(1000)
    expect(listener.mock.lastCall).toBe(last)
    provider.resume()
    provider.resume()
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(listener.mock.lastCall?.[0].x).toBeCloseTo(4)
    provider.follow(route)
    expect(vi.getTimerCount()).toBe(1)
    expect(listener.mock.lastCall?.[0]).toEqual(route.points[0])
    unsubscribe()
    const count = listener.mock.calls.length
    provider.prepare()
    expect(listener).toHaveBeenCalledTimes(count)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('supports a one-point route and clears unavailable positions', () => {
    const provider = new SimulatedLocationProvider(), listener = vi.fn()
    provider.subscribe(listener)
    provider.follow({ points: [route.points[1]], steps: [], walking: 0 })
    expect(listener.mock.lastCall?.[0]).toEqual(route.points[1])
    expect(locationProgress({ points: [route.points[1]], steps: [], walking: 0 }, route.points[1])).toBe(1)
    provider.follow({ points: [], steps: [], walking: 0 })
    expect(listener.mock.lastCall?.[0]).toBeUndefined()
  })
})
