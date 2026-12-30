import { describe, expect, it } from 'vitest'
import * as three from 'three'
import { areaLabels, demoConnections, destinationsAt, doorCenter, roomAtPoint, roomById, rooms, roomsAt, sectionAt, sections, storeyHeight } from '@/features/indoor-navigation/layout'
import type { Position } from '@/features/indoor-navigation/layout'
import { buildFloorModel, cameraBounds, floorFixtures, hitRoom, mapLabels } from '@/features/indoor-navigation/map-view'
import { createMapGesture, maxMapZoom } from '@/features/indoor-navigation/map-gesture'
import { orderedStops, planRoute, searchRooms } from '@/features/indoor-navigation/mock/routing'
import { simulationFrame } from '@/features/indoor-navigation/simulation'
import navigationGraph from '@/features/indoor-navigation/mock/navigation-graph.json'

const lobby = roomById.get('lobby')!
const ct = roomById.get('ct')!
const pan = (x: number, y: number): [number, number] => [x, y]

function crossesWall(a: Position, b: Position, poly: number[]) {
  for (let i = 0; i < poly.length; i += 2) {
    const j = (i + 2) % poly.length
    const dx = poly[j] - poly[i]
    const dz = poly[j + 1] - poly[i + 1]
    const determinant = (b.x - a.x) * dz - (b.z - a.z) * dx
    if (Math.abs(determinant) < 1e-8) continue
    const t = ((poly[i] - a.x) * dz - (poly[i + 1] - a.z) * dx) / determinant
    const u = ((poly[i] - a.x) * (b.z - a.z) - (poly[i + 1] - a.z) * (b.x - a.x)) / determinant
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true
  }
  return false
}

describe('West Riverside navigation', () => {
  it('keeps the pinch zoom when the remaining finger starts to pan', () => {
    const gesture = createMapGesture()
    const left = { identifier: 1, clientX: 100, clientY: 150 }
    const right = { identifier: 2, clientX: 200, clientY: 150 }
    const view = { zoom: 1, panX: 0, panY: 0, angle: .21, tilt: .8 }
    gesture.start([left, right])
    const zoomed = gesture.move([left, { ...right, clientX: 280 }], view, false, pan)!
    expect(zoomed.zoom).toBeCloseTo(1.8)
    expect(gesture.end([left])).toBe(false)
    const panned = gesture.move([{ ...left, clientX: 107, clientY: 155 }], zoomed, false, pan)!
    expect(panned.zoom).toBe(zoomed.zoom)
    expect(panned.angle).toBe(zoomed.angle)
    expect(panned.panX).toBe(zoomed.panX + 7)
    expect(panned.panY).toBe(zoomed.panY + 5)
    expect(gesture.end([])).toBe(false)
  })

  it('rebases a contact change and preserves zoom during a new drag after using the zoom button', () => {
    const gesture = createMapGesture()
    const first = { identifier: 1, x: 100, y: 150 }
    const second = { identifier: 2, x: 200, y: 150 }
    const view = { zoom: 2, panX: 40, panY: 0, angle: .21, tilt: .8 }
    gesture.start([first, second])
    expect(gesture.move([first, { ...second, x: 101 }], view, false, pan)).toBeUndefined()
    expect(gesture.move([second], view, false, pan)).toBeUndefined()
    expect(gesture.move([{ ...second, x: 208 }], view, false, pan)).toMatchObject({ zoom: 2, panX: 48 })
    gesture.cancel()
    gesture.start([first])
    expect(gesture.move([{ ...first, x: 108 }], view, true, pan)).toMatchObject({ zoom: 2, panX: 48 })
  })

  it('orbits and tilts at maximum zoom, then pans without changing the angle', () => {
    const gesture = createMapGesture()
    const first = { identifier: 1, x: 120, y: 150 }
    const second = { identifier: 2, x: 180, y: 150 }
    const view = { zoom: maxMapZoom - 1, panX: 0, panY: 0, angle: 6, tilt: .8 }
    gesture.start([first, second])
    const closeup = gesture.move([first, { ...second, x: 300 }], view, false, pan)!
    expect(closeup.zoom).toBe(maxMapZoom)
    gesture.end([])
    gesture.start([first])
    const rotated = gesture.move([{ ...first, x: 170, y: 170 }], closeup, false, pan)!
    expect(rotated.angle).toBeCloseTo(6.6 - 2 * Math.PI)
    expect(rotated.tilt).toBeCloseTo(.66)
    expect(rotated.zoom).toBe(maxMapZoom)
    gesture.end([])
    gesture.start([first])
    expect(gesture.move([{ ...first, x: 130 }], rotated, true, pan)).toMatchObject({
      angle: rotated.angle, tilt: rotated.tilt, zoom: maxMapZoom, panX: rotated.panX + 10,
    })
  })

  it('lists and routes to the connected demo places on every floor', () => {
    for (const floor of [1, 2, 3]) {
      expect(destinationsAt(floor).length).toBeGreaterThan(rooms.filter(room => room.floor === floor).length)
    }
    for (const { room } of demoConnections) {
      expect(searchRooms(room.code)).toContain(room)
      const endpointId = (navigationGraph.locations as Record<string, string>)[room.id]
      const endpoint = navigationGraph.nodes.find(([id]) => id === endpointId)!
      expect(planRoute(lobby, [room], 'auto')?.points.at(-1)).toMatchObject({
        id: endpointId, floor: endpoint[1], x: endpoint[2], z: endpoint[3],
      })
    }
  })

  it('tracks the route position in detail view and fits the whole floor in overview', () => {
    const camera = { width: 700, height: 300, angle: 0, zoom: 1, flat: false }
    const focus = { floor: 3, x: 24, z: 5 }
    expect(cameraBounds({ ...camera, focus }, 3)).toEqual([14, -2, 34, 12])
    expect(cameraBounds({ ...camera, focus: { ...focus, x: 27 } }, 3)).toEqual([17, -2, 37, 12])
    expect(cameraBounds({ ...camera, focus }, 2)).toEqual(sectionAt(2).bounds)
    const bounds = cameraBounds({ ...camera, focus, full: true }, 3)
    expect(bounds[1]).toBeLessThanOrEqual(sectionAt(3, true).bounds[1])
    for (const floor of [1, 2, 3]) expect(areaLabels(floor).length).toBeGreaterThan(0)
  })

  it('uses named zones and distinguishes map-only utility rooms from destinations', () => {
    for (const floor of [1, 2, 3]) {
      const zoneIds = new Set(areaLabels(floor).map(zone => zone.id))
      for (const room of roomsAt(floor)) {
        expect(zoneIds.has(room.zone)).toBe(true)
        expect(room.name).not.toMatch(/^(诊区|检查区|门位)\d+$/)
      }
    }
    const utility = roomsAt(3).find(room => room.name === '骨科布草间')!
    expect(roomAtPoint(3, utility.x, utility.z)).toBe(utility)
    expect(utility.navigable).toBe(false)
    expect(destinationsAt(3)).not.toContain(utility)
    expect(searchRooms('2F 医学影像区')).toContain(ct)
  })

  it('batches each static floor and keeps the new fixtures clear of the navigation paths', () => {
    const walkByFloor = new Map<number, Map<string, [Position, Position]>>()
    for (const mode of ['elevator', 'stairs'] as const) {
      for (const stop of [1, 2, 3].flatMap(destinationsAt)) {
        const route = planRoute(lobby, [stop], mode)!
        expect(route, stop.id).not.toBeNull()
        for (let i = 1; i < route.points.length; i++) {
          const a = route.points[i - 1], b = route.points[i]
          if (a.floor !== b.floor) continue
          if (!walkByFloor.has(a.floor)) walkByFloor.set(a.floor, new Map())
          walkByFloor.get(a.floor)!.set(`${a.x},${a.z}:${b.x},${b.z}`, [a, b])
        }
      }
    }
    const obstructions: string[] = []
    for (const floor of [1, 2, 3]) {
      const section = sectionAt(floor, true)
      const [left, back, right, front] = section.bounds
      const model = buildFloorModel(three, floor, [left, back, right, front])
      expect(model.children).toHaveLength(2)
      let vertices = 0
      for (const child of model.children) {
        const { geometry, material } = child as three.Mesh
        const mesh = geometry as three.BufferGeometry
        const points = mesh.getAttribute('position')
        expect(mesh.getAttribute('color').count).toBe(points.count)
        expect(Array.from((points as three.BufferAttribute).array).every(Number.isFinite)).toBe(true)
        vertices += points.count
        geometry.dispose()
        ;(material as three.Material).dispose()
      }
      expect(vertices / 3).toBeLessThan(30_000)

      const { boxes, rings } = floorFixtures(floor)
      const footprints = [...boxes, ...rings.map(item => ({ ...item,
        width: 2 * (item.radius + item.tube), depth: 2 * item.tube,
      }))]
      for (const { x, z, width, depth, color } of footprints) {
        const corners = [[x - width / 2, z - depth / 2], [x + width / 2, z - depth / 2],
          [x + width / 2, z + depth / 2], [x - width / 2, z + depth / 2]].map(([x, z]) => ({ x, z, floor }))
        for (const wall of [...section.walls, ...section.columns, ...section.doors, ...section.windows]) {
          if (corners.some((a, i) => crossesWall(a, corners[(i + 1) % 4], wall))) {
            obstructions.push(`${floor}F fixture at ${x}, ${z} (${color}) intersects an opening or wall`)
          }
        }
        const dx = width / 2 + .12, dz = depth / 2 + .12
        const polygon = [x - dx, z - dz, x + dx, z - dz, x + dx, z + dz, x - dx, z + dz]
        const contains = (p: Position) => Math.abs(p.x - x) < dx && Math.abs(p.z - z) < dz
        for (const [a, b] of walkByFloor.get(floor)!.values()) {
          if (contains(a) || contains(b) || crossesWall(a, b, polygon)) {
            obstructions.push(`${floor}F fixture at ${x}, ${z} (${color}) intersects ${a.x},${a.z} → ${b.x},${b.z}`)
          }
        }
      }
    }
    expect(obstructions).toEqual([])
  })

  it('shows overview zones, then reveals room labels without overlaps at close range', () => {
    const view = { width: 420, height: 380, angle: 0, zoom: 1, flat: true, full: true }
    const measure = (name: string) => name.length * 12
    const overview = mapLabels(view, 1, (x, z) => [170 + 3 * x, 76 + 3 * z], measure, [lobby])
    expect(overview.some(label => !label.room)).toBe(true)
    expect(overview.filter(label => label.room).map(label => label.room)).toEqual([lobby])
    const labels = mapLabels({ ...view, zoom: maxMapZoom }, 1,
      (x, z) => [210 + (x + 8) * 35, 190 + z * 35], measure)
    expect(labels.some(label => label.name === '门诊耗材间')).toBe(true)
    for (const [i, a] of labels.entries()) {
      for (const b of labels.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 ||
          Math.abs(a.y - b.y) >= (a.height + b.height) / 2).toBe(true)
      }
    }
  })

  it('routes through actual door centres and respects visit order', () => {
    const stops = orderedStops('医生让我先去抽血，再去做 CT')!
    expect(stops.map(room => room.name)).toEqual(['采血处', 'CT检查'])
    const route = planRoute(lobby, stops, 'elevator')!
    expect(route.steps.map(step => step.name)).toEqual(['采血处', '电梯厅', '电梯厅', 'CT检查'])
    for (const door of [doorCenter(1, 866343), doorCenter(2, 883254)]) {
      expect(route.points).toContainEqual(expect.objectContaining(door))
    }
    expect(searchRooms('ct')).toEqual([ct])
    expect(searchRooms('2F 电梯').map(room => room.id)).toEqual(['lift2'])
    expect(orderedStops('先去电梯，再做 CT')).toBeNull()
    expect(orderedStops('先去抽血，再去未知地点')).toBeNull()
  })

  it.each(['auto', 'elevator', 'stairs'] as const)('keeps all %s walking segments clear of walls and columns', mode => {
    const checked = new Set<string>()
    for (const start of rooms) {
      for (const end of rooms) {
        const route = planRoute(start, [end], mode)!
        expect(route.points.at(-1)).toMatchObject({ x: end.x, z: end.z, floor: end.floor })
        for (let i = 1; i < route.points.length; i++) {
          const a = route.points[i - 1]
          const b = route.points[i]
          if (a.floor !== b.floor) continue
          const key = JSON.stringify([a, b])
          if (checked.has(key)) continue
          checked.add(key)
          const { walls, columns } = sections[a.floor]
          expect([...walls, ...columns].filter(poly => crossesWall(a, b, poly)), key).toEqual([])
        }
      }
    }
  })

  it.each(['elevator', 'stairs'] as const)('simulates both directions of the %s transfer', mode => {
    for (const [from, to] of [[lobby, ct], [ct, lobby]]) {
      const route = planRoute(from, [to], mode)!
      expect(route.steps.map(s => s.kind)).toEqual(['walk', mode, 'walk'])
      expect(route.steps[1].distance).toBeGreaterThanOrEqual(storeyHeight)
      const frames = Array.from({ length: 101 }, (_, i) => simulationFrame(route, i / 100))
      expect(frames[0].position).toMatchObject({ x: from.x, z: from.z })
      expect(frames[100].position.x).toBeCloseTo(to.x)
      expect(frames[100].position.z).toBeCloseTo(to.z)
      expect([...new Set(frames.map(f => f.position.floor))]).toEqual([from.floor, to.floor])
      expect(frames.some(f => f.step.kind === mode)).toBe(true)
    }
  })

  it('picks a lobby on the flat view', () => {
    const camera = { width: 320, height: 320, angle: 0, zoom: 1, flat: true }
    const scale = 300 / 34
    expect(hitRoom(camera, 1, 160 + (lobby.x - 1.75) * scale, 160 + (lobby.z + 2) * scale)).toBe(lobby)
  })

  it('renders catalog locations whose business IDs do not exist in the static model', () => {
    const location = { ...lobby, id: 'server-new-id', name: '接口新地点', x: 4, z: 7, bounds: [4, 7, 4, 7] as [number, number, number, number] }
    const camera = { width: 420, height: 380, angle: 0, zoom: 4, flat: true, full: false }
    const project = (x: number, z: number): [number, number] => [210 + x, 190 + z]
    const labels = mapLabels(camera, 1, project, name => name.length * 12, [], [], [location])
    expect(labels.filter(label => label.room && label.selectable).map(label => label.room)).toEqual([location])
    const label = labels.find(label => label.selectable)!
    expect(label.worldX).toBe(4)
    expect(label.z).toBe(7)
    expect(mapLabels(camera, 1, project, name => name.length * 12, [], [], []).some(label => label.selectable)).toBe(false)
  })

  it('opens a read-only preview for model room labels without inventing a navigation target', () => {
    const room = roomsAt(2).find(room => room.name === '临床检验室')!
    const before = { x: room.x, z: room.z, name: room.name }
    const camera = { width: 420, height: 380, angle: 0, zoom: 2.74, flat: true, full: true }
    const project = (x: number, z: number): [number, number] => [210 + (x - room.x) * 35, 190 + (z - room.z) * 35]
    const labels = mapLabels(camera, 2, project, name => name.length * 12, [], [], [])
    const label = labels.find(label => label.name === '临床检验室')!
    expect(label).toBeDefined()
    expect(label.selectable).toBe(false)
    expect(hitRoom(camera, 2, label.x, label.y, labels, [])).toMatchObject({
      name: '临床检验室', floor: 2, navigable: false,
    })
    expect(room).toMatchObject(before)
    for (const [index, a] of labels.entries()) {
      for (const b of labels.slice(index + 1)) {
        expect(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= (a.height + b.height) / 2).toBe(true)
      }
    }
  })

  it('allows previewing the zone labels visible in the initial overview', () => {
    const camera = { width: 600, height: 500, angle: 0, zoom: 1, flat: true, full: true }
    const labels = mapLabels(camera, 1, (x, z) => [300 + x * 3, 150 + z * 3], name => name.length * 12, [], [], [])
    const zone = labels.find(label => label.name === '公共服务区')!
    expect(zone).toBeDefined()
    expect(hitRoom(camera, 1, zone.x, zone.y, labels, [])).toMatchObject({
      name: '公共服务区', floor: 1, navigable: false,
    })
  })

  it('picks catalog IDs by coordinates and never falls back to a static business ID', () => {
    const camera = { width: 320, height: 320, angle: 0, zoom: 1, flat: true }
    const scale = 300 / 34
    const x = 160 + (lobby.x - 1.75) * scale, y = 160 + (lobby.z + 2) * scale
    const location = { ...lobby, id: 'server-new-id', name: '接口新地点' }
    expect(hitRoom(camera, 1, x, y, [], [location])).toBe(location)
    expect(hitRoom(camera, 1, x, y, [], [])).toBeUndefined()
    expect(hitRoom(camera, 1, x, y, [], [{ ...location, floor: 2 }])).toBeUndefined()
    const other = { ...location, id: 'another-id' }
    expect(hitRoom(camera, 1, x, y, [], [location, other])).toBeUndefined()
  })

  it.each(['elevator', 'stairs'] as const)('visits all three model floors by %s', mode => {
    const clinic = roomById.get('clinic3')!
    const route = planRoute(lobby, [clinic], mode)!
    const frames = Array.from({ length: 201 }, (_, i) => simulationFrame(route, i / 200))
    expect([...new Set(frames.map(frame => frame.position.floor))]).toEqual([1, 2, 3])
    expect(frames.at(-1)?.position).toMatchObject({ floor: 3, x: clinic.x, z: clinic.z })
  })
})
