import type { Route } from './routing'
import { heightBetween } from './layout'

export function simulationFrame(route: Route, progress: number) {
  const points = route.points
  const arrival = { position: points[points.length - 1], step: route.steps[route.steps.length - 1], segment: points.length }
  if (progress >= 1) return arrival
  const total = route.steps.reduce((sum, step) => sum + step.distance, 0)
  let remaining = progress * total
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1]
    const b = points[index]
    const length = Math.hypot(b.x - a.x, b.z - a.z, heightBetween(a.floor, b.floor))
    if (remaining >= length) {
      remaining -= length
      continue
    }
    const fraction = remaining / length
    const step = route.steps.find(item => item.endIndex >= index)!
    const position = a.floor === b.floor
      ? { floor: a.floor, x: a.x + fraction * (b.x - a.x), z: a.z + fraction * (b.z - a.z) }
      : fraction < .5 ? a : b
    return { position, step, segment: index }
  }
  return arrival
}
