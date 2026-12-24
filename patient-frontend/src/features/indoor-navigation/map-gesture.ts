type Touch = {
  identifier?: number
  clientX?: number
  clientY?: number
  x?: number
  y?: number
}

type Contact = { id: number; x: number; y: number; local: boolean }
type View = { zoom: number; panX: number; panY: number; angle: number; tilt: number }
type Pan = (dx: number, dy: number) => [number, number]

export const maxMapZoom = 24
export const clampZoom = (zoom: number) => Math.max(1, Math.min(maxMapZoom, zoom))

function contacts(touches?: ArrayLike<Touch>): Contact[] {
  return Array.from(touches ?? []).flatMap((touch, index) => {
    const local = touch.clientX === undefined || touch.clientY === undefined
    const x = local ? touch.x : touch.clientX
    const y = local ? touch.y : touch.clientY
    return x === undefined || y === undefined ? [] : [{ id: touch.identifier ?? index, x, y, local }]
  }).sort((a, b) => a.id - b.id).slice(0, 2)
}

export function createMapGesture() {
  let last: Contact[] = []
  let moved = false
  let pinching = false
  let twoFingerGesture = false
  let initialSpan = 0

  function rebase(next: Contact[]) {
    last = next
    pinching = false
    initialSpan = next.length === 2 ? Math.hypot(next[0].x - next[1].x, next[0].y - next[1].y) : 0
  }

  return {
    start(touches?: ArrayLike<Touch>) {
      const next = contacts(touches)
      moved = (last.length > 0 && moved) || next.length > 1
      twoFingerGesture = (last.length > 0 && twoFingerGesture) || next.length > 1
      rebase(next)
    },
    move(touches: ArrayLike<Touch> | undefined, view: View, panOnly: boolean, pan: Pan) {
      const next = contacts(touches)
      twoFingerGesture ||= next.length > 1
      if (next.length !== last.length || next.some((point, index) =>
        point.id !== last[index].id || point.local !== last[index].local)) {
        moved = true
        rebase(next)
        return
      }
      if (!next.length) return
      let dx = next[0].x - last[0].x
      let dy = next[0].y - last[0].y
      let zoom = view.zoom
      if (next.length === 2) {
        const previousSpan = Math.hypot(last[0].x - last[1].x, last[0].y - last[1].y)
        const span = Math.hypot(next[0].x - next[1].x, next[0].y - next[1].y)
        // Ignore coincident contacts reported while a finger is being lifted.
        if (span < 12 || previousSpan < 12) {
          rebase(next)
          return
        }
        dx = (dx + next[1].x - last[1].x) / 2
        dy = (dy + next[1].y - last[1].y) / 2
        const baseSpan = pinching ? previousSpan : initialSpan
        pinching ||= Math.abs(span - initialSpan) >= 4
        if (pinching) zoom = clampZoom(zoom * span / baseSpan)
      } else if (!moved && Math.hypot(dx, dy) < 6) {
        return
      }
      moved = true
      last = next
      if (panOnly || twoFingerGesture) {
        const [x, z] = pan(dx, dy)
        return { ...view, zoom, panX: view.panX + x, panY: view.panY + z }
      }
      return {
        ...view,
        angle: (view.angle + dx * .012) % (2 * Math.PI),
        tilt: Math.max(.24, Math.min(1.54, view.tilt - dy * .007)),
      }
    },
    end(touches?: ArrayLike<Touch>) {
      const next = contacts(touches)
      const tap = last.length === 1 && !next.length && !moved
      moved ||= next.length > 0
      rebase(next)
      return tap
    },
    cancel() {
      moved = true
      twoFingerGesture = false
      rebase([])
    },
  }
}
