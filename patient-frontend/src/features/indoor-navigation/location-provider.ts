import type { Position } from './layout'
import { heightBetween } from './layout'
import type { Route } from './types'
import { simulationFrame } from './simulation'

// Providers publish map coordinates. Rendering and check-in use the same fix.
export interface LocationProvider {
  subscribe(listener: (position: Position | undefined) => void): () => void
}

export const arrivalRadius = 2
export function isWithinTarget(position?: Position, target?: Position) {
  return Boolean(position && target && position.floor === target.floor &&
    Math.hypot(position.x - target.x, position.z - target.z) <= arrivalRadius)
}

// Project the position onto the route; progress never determines check-in eligibility.
export function locationProgress(route: Route, position?: Position) {
  if (!position || !route.points.length) return 0
  if (route.points.length === 1) return isWithinTarget(position, route.points[0]) ? 1 : 0
  let total = 0, travelled = 0, nearest = Infinity, progress = 0
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i]
    const dx = b.x - a.x, dz = b.z - a.z, dy = heightBetween(a.floor, b.floor)
    const length = Math.hypot(dx, dz, dy)
    const py = heightBetween(a.floor, position.floor)
    const fraction = length ? Math.max(0, Math.min(1,
      ((position.x - a.x) * dx + (position.z - a.z) * dz + py * dy) / (length * length))) : 0
    const distance = Math.hypot(position.x - a.x - fraction * dx, position.z - a.z - fraction * dz, py - fraction * dy)
    if (distance < nearest) { nearest = distance; progress = travelled + fraction * length }
    travelled += length
    total += length
  }
  return total ? progress / total : 1
}

export class SimulatedLocationProvider implements LocationProvider {
  private listeners = new Set<(position: Position | undefined) => void>()
  private position?: Position
  private timer?: ReturnType<typeof setInterval>
  private route?: Route
  private progress = 0
  private onComplete?: () => void

  subscribe(listener: (position: Position | undefined) => void) {
    this.listeners.add(listener)
    listener(this.position)
    return () => { this.listeners.delete(listener) }
  }

  prepare(route?: Route) {
    this.pause()
    this.route = route?.points.length ? route : undefined
    this.progress = 0
    this.onComplete = undefined
    this.publish(this.route?.points[0])
  }

  follow(route: Route, onComplete?: () => void) {
    this.prepare(route)
    this.onComplete = onComplete
    this.resume()
  }

  moveTo(position: Position) {
    this.pause()
    this.route = undefined
    this.onComplete = undefined
    this.publish(position)
  }

  pause() {
    clearInterval(this.timer)
    this.timer = undefined
  }

  resume() {
    const route = this.route
    if (this.timer || !route || this.progress >= 1) return
    if (route.points.length === 1) { this.complete(); return }
    const duration = Math.max(5000, Math.min(20000, route.walking * 300))
    let previous = Date.now()
    this.timer = setInterval(() => {
      const now = Date.now()
      this.progress = Math.min(1, this.progress + Math.min(250, now - previous) / duration)
      previous = now
      this.publish(simulationFrame(route, this.progress).position)
      if (this.progress >= 1) this.complete()
    }, 50)
  }

  private complete() {
    this.progress = 1
    this.pause()
    const notify = this.onComplete
    this.onComplete = undefined
    notify?.()
  }

  private publish(position?: Position) {
    this.position = position
    this.listeners.forEach(listener => listener(position))
  }
}
