import type * as Three from 'three'
// #ifdef MP-WEIXIN
import { createScopedThreejs } from 'threejs-miniprogram'
// #endif
// #ifdef H5
import * as browserThree from 'three'
// #endif
import { areaLabels, roomAtPoint, roomOutline, roomsAt, sectionAt, zones } from './layout'
import type { Position, Room } from './layout'
import type { simulationFrame } from './simulation'

const floorColor = '#f9f8f2'
const wallHeight = 2.4
const roomSurface = .02

type Bounds = [number, number, number, number]
type Box = { x: number; y: number; z: number; width: number; height: number; depth: number; color: string }
type Ring = { x: number; y: number; z: number; radius: number; tube: number; color: string }

// Coordinates use the survey's X/Z plane. Keep furniture to the side of the
// route and leave room entry, transfer and stop anchors accessible.
export function floorFixtures(floor: number) {
  const boxes: Box[] = []
  const rings: Ring[] = []
  const white = '#e8eeec'
  const metal = '#849b9e'
  const upholstery = '#57928a'
  const wood = '#ab8e6f'
  const screen = '#385964'

  function box(x: number, y: number, z: number, width: number, height: number, depth: number, color: string) {
    boxes.push({ x, y, z, width, height, depth, color })
  }

  function bench(x: number, z: number) {
    box(x, .24, z, 1.8, .10, .18, metal)
    for (const offset of [-.64, .64]) box(x + offset, .16, z, .13, .30, .37, metal)
    for (const offset of [-.60, 0, .60]) {
      box(x + offset, .44, z, .55, .16, .55, upholstery)
      box(x + offset, .69, z + .24, .55, .44, .10, upholstery)
    }
  }

  function counter(x: number, z: number, width: number) {
    box(x, .49, z, width - .12, .96, .63, white)
    box(x, .99, z, width, .11, .78, wood)
    box(x, 1.12, z, .32, .15, .20, metal)
    box(x, 1.28, z + .06, .47, .28, .07, screen)
  }

  function bed(x: number, z: number, length: number) {
    box(x, .25, z, .49, .45, .93, metal)
    box(x, .50, z, .66, .10, length, white)
    box(x, .62, z, .62, .16, length - .06, upholstery)
    box(x, .73, z + length / 2 - .28, .49, .09, .36, white)
  }

  if (floor === 1) {
    counter(13.7, 6.6, 2.4)
    bench(7, 11.2)
    bench(14.1, 8.1)
    counter(-3.9, -6.5, 1.65)
    counter(-8.0, 6.8, .95)
  } else if (floor === 2) {
    bench(21, -5.3)
    bench(25.7, -5.3)
    counter(28.7, -13.0, 2)
    bed(40.1, -4.55, 1.75)
    box(39.2, .40, -5.1, .38, .78, .43, metal)
    box(39.2, .87, -5.1, .38, .23, .10, screen)
    // A low-sided gantry and sliding patient table read clearly at map scale.
    rings.push({ x: 41.04, y: 1.17, z: -.66, radius: .57, tube: .19, color: white })
    box(41.04, .23, -.66, 1.35, .42, .45, metal)
    box(41.04, .43, -.35, .38, .27, .75, metal)
    box(41.04, .63, -.55, .42, .13, 1.44, upholstery)
  } else if (floor === 3) {
    bed(24.53, 2.82, 1.85)
  }
  return { boxes, rings }
}

// The longest surveyed edge gives a stable axis for the thin opening footprints.
function opening(outline: number[]) {
  let axisX = 1, axisZ = 0, length = 0
  for (let i = 0; i < outline.length; i += 2) {
    const j = (i + 2) % outline.length
    const dx = outline[j] - outline[i], dz = outline[j + 1] - outline[i + 1]
    const edge = Math.hypot(dx, dz)
    if (edge <= length) continue
    length = edge
    axisX = dx / edge
    axisZ = dz / edge
  }
  let left = Infinity, right = -Infinity, back = Infinity, front = -Infinity
  for (let i = 0; i < outline.length; i += 2) {
    const u = outline[i] * axisX + outline[i + 1] * axisZ
    const v = -outline[i] * axisZ + outline[i + 1] * axisX
    left = Math.min(left, u)
    right = Math.max(right, u)
    back = Math.min(back, v)
    front = Math.max(front, v)
  }
  const u = (left + right) / 2, v = (back + front) / 2
  return {
    x: u * axisX - v * axisZ, z: u * axisZ + v * axisX,
    axisX, axisZ, width: right - left, depth: front - back,
    angle: -Math.atan2(axisZ, axisX),
  }
}

type Part = { geometry: Three.BufferGeometry; color: string; cap?: string; base?: string }

// The static floor is submitted as one lit batch plus one flat colour batch.
// Vertex colours keep the palette without per-room or per-opening draw calls.
function batch(three: typeof Three, parts: Part[], material: Three.Material) {
  const vertexCount = parts.reduce((count, part) => count + part.geometry.getAttribute('position').count, 0)
  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const colors = new Float32Array(vertexCount * 3)
  const shade = new three.Color()
  let offset = 0
  for (const { geometry, color, cap, base } of parts) {
    const position = geometry.getAttribute('position') as Three.BufferAttribute
    const normal = geometry.getAttribute('normal') as Three.BufferAttribute
    positions.set(position.array, offset)
    normals.set(normal.array, offset)
    const surface = new three.Color(color)
    const top = new three.Color(cap ?? color)
    const bottom = new three.Color(base ?? color)
    for (let i = 0; i < position.count; i++) {
      if (cap && normal.getY(i) > .9) shade.copy(top)
      else shade.copy(bottom).lerp(surface, Math.min(1, Math.max(0, position.getY(i) / .65)))
      const index = offset + i * 3
      colors[index] = shade.r
      colors[index + 1] = shade.g
      colors[index + 2] = shade.b
    }
    offset += position.count * 3
    geometry.dispose()
  }
  const merged = new three.BufferGeometry()
  merged.addAttribute('position', new three.BufferAttribute(positions, 3))
  merged.addAttribute('normal', new three.BufferAttribute(normals, 3))
  merged.addAttribute('color', new three.BufferAttribute(colors, 3))
  return new three.Mesh(merged, material)
}

export function buildFloorModel(three: typeof Three, floor: number, [left, back, right, front]: Bounds) {
  const group = new three.Group()
  const section = sectionAt(floor, true)
  const solids: Part[] = []
  const surfaces: Part[] = []
  function add(parts: Part[], geometry: Three.BufferGeometry, color: string, cap?: string, base?: string) {
    const vertices = geometry.index ? geometry.toNonIndexed() : geometry
    if (vertices !== geometry) geometry.dispose()
    parts.push({ geometry: vertices, color, cap, base })
  }
  function footprint(outline: number[]) {
    const shape = new three.Shape()
    shape.moveTo(outline[0], -outline[1])
    for (let i = 2; i < outline.length; i += 2) shape.lineTo(outline[i], -outline[i + 1])
    return shape
  }
  function extrude(outlines: number[][], depth: number, color: string, cap?: string, base?: string) {
    if (!outlines.length) return
    const geometry = new three.ExtrudeBufferGeometry(outlines.map(footprint), { depth, bevelEnabled: false })
    geometry.rotateX(-Math.PI / 2)
    add(solids, geometry, color, cap, base)
  }
  function box(parts: Part[], x: number, y: number, z: number, width: number, height: number, depth: number,
    color: string, angle = 0, cap?: string) {
    const geometry = new three.BoxBufferGeometry(width, height, depth)
    if (angle) geometry.rotateY(angle)
    geometry.translate(x, y, z)
    add(parts, geometry, color, cap)
  }

  box(surfaces, (left + right) / 2, -.13, (back + front) / 2, right - left, .25, front - back,
    '#a5b7b6', 0, floorColor)
  for (const [index, room] of [...roomsAt(floor)].reverse().entries()) {
    const outline = roomOutline(room)
    if (!outline) continue
    const geometry = new three.ShapeBufferGeometry(footprint(outline))
    geometry.rotateX(-Math.PI / 2).translate(0, roomSurface + index * .0004, 0)
    add(surfaces, geometry, zones[room.zone].color)
  }
  extrude(section.walls, wallHeight, '#d1dbd8', '#77918e', '#9aafab')
  extrude(section.columns, 2.7, '#bccdc9', '#728a88', '#8fa5a3')
  extrude(section.stairs, .60, '#a4b5c1', '#d9e3e8')
  extrude(section.doors, .035, '#cfab7e', '#d7b88e')

  function frame(outline: number[], glazed: boolean) {
    const { x, z, axisX, axisZ, width, depth, angle } = opening(outline)
    const lower = glazed ? .83 : .035
    const upper = glazed ? 2.04 : 2.15
    const trim = glazed ? .055 : .075
    const color = glazed ? '#728e96' : '#9caa9e'
    const thickness = Math.min(.29, depth + .045)
    const middle = (lower + upper) / 2
    function bar(offset: number, y: number, w: number, h: number, d: number, paint = color) {
      box(solids, x + offset * axisX, y, z + offset * axisZ, w, h, d, paint, angle)
    }
    bar(0, upper, width, trim, thickness)
    for (const offset of [-1, 1]) bar(offset * (width - trim) / 2, middle, trim, upper - lower, thickness)
    if (glazed) {
      bar(0, lower, width, .11, thickness + .06, '#9cb4b9')
      bar(0, middle, width - trim * 2, upper - lower - .12, .038, '#a9cdd6')
      if (width > 2.2) bar(0, middle, trim, upper - lower, .075)
    }
  }
  section.doors.forEach(outline => frame(outline, false))
  section.windows.forEach(outline => frame(outline, true))

  const fixtures = floorFixtures(floor)
  for (const item of fixtures.boxes) box(solids, item.x, item.y, item.z, item.width, item.height, item.depth, item.color)
  for (const { x, y, z, radius, tube, color } of fixtures.rings) {
    const geometry = new three.TorusBufferGeometry(radius, tube, 6, 16)
    geometry.translate(x, y, z)
    add(solids, geometry, color)
  }
  group.add(
    batch(three, surfaces, new three.MeshBasicMaterial({ vertexColors: three.VertexColors })),
    batch(three, solids, new three.MeshLambertMaterial({ vertexColors: three.VertexColors })),
  )
  return group
}

type Point = [number, number]
type Frame = ReturnType<typeof simulationFrame>
export interface Camera {
  width: number
  height: number
  angle: number
  zoom: number
  flat: boolean
  full?: boolean
  panX?: number
  panY?: number
  tilt?: number
  focus?: Position
}

function buildingBounds(floor: number): [number, number, number, number] {
  const [left, back, right, front] = sectionAt(floor, true).bounds
  return [left, Math.min(back, sectionAt(floor).bounds[1]), right, front]
}

export function cameraBounds(camera: Camera, floor: number) {
  if (!camera.full && camera.focus?.floor === floor) {
    const { x, z } = camera.focus
    return [x - 10, z - 7, x + 10, z + 7]
  }
  return camera.full ? buildingBounds(floor) : sectionAt(floor).bounds
}

function planProjection(camera: Camera, floor: number) {
  const [left, back, right, front] = cameraBounds(camera, floor)
  const center = (left + right) / 2 + (camera.panX ?? 0)
  const centerZ = (back + front) / 2 + (camera.panY ?? 0)
  const { width, height, zoom } = camera
  const scale = Math.min((width - 20) / Math.ceil(right - left), (height - 22) / (front - back + 1)) * zoom
  return {
    scale,
    point: (x: number, z: number): Point => [width / 2 + (x - center) * scale, height / 2 + (z - centerZ) * scale],
    ground: (x: number, y: number): Point => [center + (x - width / 2) / scale, centerZ + (y - height / 2) / scale],
  }
}

export function planPan(camera: Camera, floor: number, dx: number, dy: number): Point {
  const { scale } = planProjection(camera, floor)
  return [-dx / scale, -dy / scale]
}

type MapLabel = {
  name: string; x: number; y: number; width: number; height: number
  worldX: number; z: number; room?: Room; ink: string; color: string; active: boolean; selectable: boolean
}
type Project = (x: number, z: number, room?: Room) => Point | undefined
type LabelMetrics = (name: string, prominent: boolean) => number

export function mapLabels(camera: Camera, floor: number, project: Project, measure: LabelMetrics,
  activeRooms: Room[] = [], markers: Point[] = [], locations?: Room[]) {
  const overview = camera.full && camera.zoom < 2.1
  const showAreas = overview || camera.zoom < 3
  const onFloor = locations?.filter(room => room.floor === floor)
  const occupied = new Set(onFloor?.map(room => roomAtPoint(floor, room.x, room.z)))
  const names = new Set(onFloor?.map(room => room.name))
  // Model annotations describe rooms; only API catalog locations can be navigation targets.
  const annotations = onFloor ? roomsAt(floor).filter(room => !occupied.has(room) && !names.has(room.name)) : []
  const candidates = [
    ...areaLabels(floor).map(zone => ({ ...zone, room: undefined, priority: overview ? 1 : 3, active: false, selectable: false })),
    ...(onFloor ?? roomsAt(floor)).map(room => {
      const [left, back, right, front] = room.bounds
      const active = activeRooms.some(item => item.id === room.id)
      return { ...zones[room.zone], room, active, name: room.name,
        x: locations || room.id.startsWith('demo-') ? room.x : (left + right) / 2,
        z: locations || room.id.startsWith('demo-') ? room.z : (back + front) / 2,
        priority: active ? 0 : 1, selectable: true }
    }),
    ...annotations.map(room => ({ ...zones[room.zone], room, name: room.name, x: room.x, z: room.z,
      active: false, priority: 2, selectable: false })),
  ].sort((a, b) => a.priority - b.priority)
  const placed: MapLabel[] = []
  for (const { name, x: worldX, z, room, active, ink, color, selectable } of candidates) {
    if (!room && !showAreas) continue
    if (room && !active) {
      if (overview) continue
      const [left, back, right, front] = room.bounds
      const a = project(left, back, room)
      const b = project(right, back, room)
      const c = project(left, front, room)
      if (!locations && (!a || !b || !c || Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]),
        Math.hypot(c[0] - a[0], c[1] - a[1])) < 14)) continue
    }
    const anchor = project(worldX, z, room)
    if (!anchor) continue
    const [x, anchorY] = anchor
    const width = Math.ceil(measure(name, !room || active)) + 12
    const height = room && !active ? 19 : 22
    if (x - width / 2 < 3 || x + width / 2 > camera.width - 3) continue
    for (const y of active ? [anchorY - 18, anchorY + 18, anchorY - 36, anchorY + 36] : [anchorY]) {
      if (y - height / 2 < 2 || y + height / 2 > camera.height - 2) continue
      if (markers.some(([a, b]) => Math.abs(x - a) < width / 2 + 10 && Math.abs(y - b) < height / 2 + 10)) continue
      if (placed.some(label => Math.abs(x - label.x) < (width + label.width) / 2 + 3 &&
        Math.abs(y - label.y) < (height + label.height) / 2 + 2)) continue
      placed.push({ room, x, y, worldX, z, name, width, height, active, color, ink, selectable })
      break
    }
  }
  return placed
}

function activeLabels(start?: Room, stops: Room[] = [], selected?: Room) {
  return [selected, start, ...stops].filter((room): room is Room => !!room)
}

function labelAt(labels: MapLabel[], x: number, y: number) {
  return labels.find(label => label.room && label.selectable &&
    Math.abs(label.x - x) <= label.width / 2 && Math.abs(label.y - y) <= label.height / 2)?.room
}

function locationAtPoint(floor: number, x: number, z: number, locations?: Room[]) {
  if (!locations) return roomAtPoint(floor, x, z)
  const nearby = locations.filter(room => room.floor === floor && Math.hypot(x - room.x, z - room.z) <= .8)
  if (nearby.length) return nearby.length === 1 ? nearby[0] : undefined
  const footprint = roomAtPoint(floor, x, z)
  if (!footprint) return undefined
  // Geometry identifies a footprint, never a business ID. Shared rooms require label selection.
  const inside = locations.filter(room => room.floor === floor && roomAtPoint(floor, room.x, room.z) === footprint)
  return inside.length === 1 ? inside[0] : undefined
}

export function hitRoom(camera: Camera, floor: number, x: number, y: number, labels: MapLabel[] = [], locations?: Room[]) {
  const [u, v] = planProjection(camera, floor).ground(x, y)
  return labelAt(labels, x, y) ?? locationAtPoint(floor, u, v, locations)
}

function rect(x: number, z: number, w: number, d: number) {
  return [x, z, x + w, z, x + w, z + d, x, z + d]
}

export function drawFloor(ctx: CanvasRenderingContext2D, camera: Camera, floor: number,
  route: Position[], start?: Room, stops: Room[] = [], selected?: Room, frame?: Frame, locations?: Room[]) {
  const { width, height } = camera
  const { point } = planProjection(camera, floor)
  const section = sectionAt(floor, true)
  ctx.clearRect(0, 0, width, height)

  function fill(points: Point[], color: string, stroke?: string) {
    ctx.beginPath()
    ctx.moveTo(...points[0])
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i])
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    if (stroke) {
      ctx.lineWidth = .55
      ctx.strokeStyle = stroke
      ctx.stroke()
    }
  }

  function surface(poly: number[]) {
    const vertices: Point[] = []
    for (let i = 0; i < poly.length; i += 2) vertices.push(point(poly[i], poly[i + 1]))
    return vertices
  }

  const [left, back, right, front] = buildingBounds(floor)
  fill(surface(rect(left, back, right - left, front - back)), floorColor)
  for (const room of [...roomsAt(floor)].reverse()) {
    const outline = roomOutline(room)
    if (outline) fill(surface(outline), zones[room.zone].color)
  }
  for (const stair of section.stairs) fill(surface(stair), '#c9d7d7')
  for (const wall of section.walls) fill(surface(wall), '#93aeaa', '#779591')
  for (const column of section.columns) fill(surface(column), '#849f9e')
  for (const glass of section.windows) fill(surface(glass), '#bee1e8', '#85b2ba')
  for (const door of section.doors) fill(surface(door), '#b98645', '#b98645')

  function trace(points: Position[], color: string, thickness: number) {
    ctx.beginPath()
    let connected = false
    for (const p of points) {
      if (p.floor !== floor) {
        connected = false
        continue
      }
      const xy = point(p.x, p.z)
      if (connected) ctx.lineTo(...xy)
      else ctx.moveTo(...xy)
      connected = true
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = thickness
    ctx.strokeStyle = color
    ctx.stroke()
  }
  trace(route, '#ffffff', 8)
  trace(route, '#00806e', 5)
  const ahead = frame ? [frame.position, ...route.slice(frame.segment)] : route
  if (frame && frame.segment < route.length) {
    trace([...route.slice(0, frame.segment), frame.position], '#86b9b0', 5)
    // A return leg can retrace the outgoing path after a stop.
    trace(ahead, '#00806e', 5)
  }
  for (let i = 1; i < ahead.length; i++) {
    const a = ahead[i - 1]
    const b = ahead[i]
    if (a.floor !== floor || b.floor !== floor) continue
    const [x, y] = point(a.x, a.z)
    const [endX, endY] = point(b.x, b.z)
    const length = Math.hypot(endX - x, endY - y)
    if (length < 33) continue
    const dx = (endX - x) / length
    const dy = (endY - y) / length
    const midX = (endX + x) / 2
    const midY = (endY + y) / 2
    ctx.beginPath()
    ctx.moveTo(midX - 1.5 * dx - 2 * dy, midY - 1.5 * dy + 2 * dx)
    ctx.lineTo(midX + dx, midY + dy)
    ctx.lineTo(midX - 1.5 * dx + 2 * dy, midY - 1.5 * dy - 2 * dx)
    ctx.lineWidth = 1.4
    ctx.strokeStyle = '#fff'
    ctx.stroke()
  }

  type MarkerIcon = 'start' | 'stop' | 'transfer' | 'position' | number
  function marker(p: Position, color: string, icon: MarkerIcon) {
    if (p.floor !== floor) return
    const [x, y] = point(p.x, p.z)
    ctx.beginPath()
    ctx.arc(x, y, 9, 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#fff'
    ctx.stroke()
    ctx.save()
    ctx.strokeStyle = '#fff'
    ctx.fillStyle = '#fff'
    ctx.lineWidth = 1.6
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (icon === 'start') {
      ctx.beginPath()
      ctx.moveTo(x - 3.5, y + 4)
      ctx.lineTo(x - 3.5, y - 4.5)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x - 3.5, y - 4.5)
      ctx.lineTo(x + 3.5, y - 2.5)
      ctx.lineTo(x - 3.5, y - .5)
      ctx.closePath()
      ctx.fill()
    } else if (icon === 'stop') {
      ctx.beginPath()
      ctx.arc(x, y, 3.2, 0, 2 * Math.PI)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y, 1.2, 0, 2 * Math.PI)
      ctx.fill()
    } else if (icon === 'transfer') {
      ctx.beginPath()
      ctx.moveTo(x - 2.8, y + 4)
      ctx.lineTo(x - 2.8, y - 4)
      ctx.moveTo(x - 5, y - 1.2)
      ctx.lineTo(x - 2.8, y - 4)
      ctx.lineTo(x - .6, y - 1.2)
      ctx.moveTo(x + 2.8, y - 4)
      ctx.lineTo(x + 2.8, y + 4)
      ctx.moveTo(x + .6, y + 1.2)
      ctx.lineTo(x + 2.8, y + 4)
      ctx.lineTo(x + 5, y + 1.2)
      ctx.stroke()
    } else if (icon === 'position') {
      ctx.beginPath()
      ctx.arc(x, y, 3.2, 0, 2 * Math.PI)
      ctx.fill()
    } else {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 10px sans-serif'
      ctx.fillText(String(icon), x, y)
    }
    ctx.restore()
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const markerPositions = navigationMarkers(route, start, stops, frame?.position)
    .filter(item => item.floor === floor).map(item => point(item.x, item.z))
  const labels = mapLabels(camera, floor, point, (name, prominent) => {
    ctx.font = labelFont(prominent)
    return ctx.measureText(name).width
  }, activeLabels(start, stops, selected), markerPositions, locations)
  for (const label of labels) {
    paintLabel(ctx, label)
  }
  for (let i = 1; i < route.length; i++) {
    if (route[i].floor !== route[i - 1].floor) {
      marker(route[i - 1], '#437493', 'transfer')
      marker(route[i], '#437493', 'transfer')
    }
  }
  stops.forEach((room, index) => marker(room, '#00806e', stops.length > 1 ? index + 1 : 'stop'))
  if (start) marker(start, '#d64d4a', 'start')
  if (frame && frame.position.floor === floor) {
    const [x, y] = point(frame.position.x, frame.position.z)
    ctx.beginPath()
    ctx.arc(x, y, 15, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(234,79,56,.24)'
    ctx.fill()
    marker(frame.position, '#eb5039', 'position')
  }
  return labels
}

function navigationMarkers(route: Position[], start?: Room, stops: Room[] = [], progress?: Position) {
  const points: Position[] = [...stops]
  if (start) points.push(start)
  if (progress) points.push(progress)
  for (let i = 1; i < route.length; i++) {
    if (route[i - 1].floor !== route[i].floor) points.push(route[i - 1], route[i])
  }
  return points
}

function labelFont(prominent: boolean) {
  return prominent ? 'bold 13px sans-serif' : '12px sans-serif'
}

function paintLabel(ctx: CanvasRenderingContext2D, label: MapLabel, x = label.x, y = label.y) {
  const prominent = label.active || !label.room
  ctx.fillStyle = label.active ? '#356554' : prominent ? label.color : '#ffffff'
  ctx.fillRect(x - label.width / 2, y - label.height / 2, label.width, label.height)
  ctx.strokeStyle = prominent ? label.ink : '#d5dad6'
  ctx.lineWidth = .8
  ctx.strokeRect(x - label.width / 2 + .5, y - label.height / 2 + .5, label.width - 1, label.height - 1)
  ctx.fillStyle = label.active ? '#fff' : prominent ? label.ink : '#202621'
  ctx.font = labelFont(prominent)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label.name, x, y)
}

type LabelSprite = { sprite: Three.Sprite }

function labelContext(): CanvasRenderingContext2D | undefined {
  // #ifdef MP-WEIXIN
  return uni.createOffscreenCanvas({ type: '2d', width: 384, height: 48 }).getContext('2d')
  // #endif
  // #ifdef H5
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 48
  return canvas.getContext('2d') ?? undefined
  // #endif
}

function disposeModel(root: Three.Object3D) {
  const geometries = new Set<Three.BufferGeometry | Three.Geometry>()
  const materials = new Set<Three.Material>()
  root.traverse(object => {
    const mesh = object as Three.Mesh
    if (!mesh.isMesh) return
    geometries.add(mesh.geometry)
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material)
  })
  geometries.forEach(geometry => geometry.dispose())
  materials.forEach(material => material.dispose())
}

export function createWebglView(canvas: HTMLCanvasElement, ratio: number) {
  let T: typeof Three | undefined
  // #ifdef MP-WEIXIN
  T = createScopedThreejs(canvas)
  // #endif
  // #ifdef H5
  T = browserThree
  // #endif
  if (!T) throw new Error('WebGL model viewer is unavailable on this platform')
  const three = T
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  const scene = new T.Scene()
  scene.add(new T.HemisphereLight('#f7fcff', '#8a9da6', .9))
  const keyLight = new T.DirectionalLight('#fff4e7', .52)
  keyLight.position.set(-36, 56, 22)
  scene.add(keyLight)
  const camera = new T.PerspectiveCamera(42, 1, .1, 1000)
  const ray = new T.Raycaster()
  const ground = new T.Plane(new T.Vector3(0, 1, 0), -roomSurface)
  const target = new T.Vector3()
  const markers = new T.Group()
  const roomLabels = new T.Group()
  const labelSprites = new Map<string, LabelSprite>()
  let labelDrawing: CanvasRenderingContext2D | undefined
  let visibleLabels: MapLabel[] = []
  const dotGeometry = new T.SphereGeometry(.57, 14, 10)
  const runningDot = new T.Mesh(dotGeometry, new T.MeshBasicMaterial({ color: 0xf65737, depthTest: false, depthWrite: false }))
  runningDot.renderOrder = 4
  scene.add(markers, runningDot, roomLabels)
  let model: Three.Group | undefined
  let floor = 0
  let disposed = false
  let latestRoute: Position[] | undefined
  let latestStart: Room | undefined
  let latestStops: Room[] | undefined
  let latestLocations: Room[] | undefined
  let lastWidth = 0
  let lastHeight = 0
  let panScale = 0
  let lastAngle = 0
  let lastTilt = .8

  function clearMarkers() {
    for (const object of [...markers.children]) {
      const mesh = object as Three.Mesh
      if (mesh.geometry !== dotGeometry) mesh.geometry.dispose()
      ;(mesh.material as Three.Material).dispose()
      markers.remove(object)
    }
  }

  function roomLabel(label: MapLabel): LabelSprite | undefined {
    const key = [label.room?.id ?? label.name, label.name, label.width, label.ink, label.active].join(':')
    const cached = labelSprites.get(key)
    if (cached) return cached
    const ctx = labelDrawing ??= labelContext()
    if (!ctx) return
    const { width, height } = label
    ctx.clearRect(0, 0, width * 2, height * 2)
    ctx.save()
    ctx.scale(2, 2)
    paintLabel(ctx, label, width / 2, height / 2)
    ctx.restore()
    const pixels = ctx.getImageData(0, 0, width * 2, height * 2)
    const rgba = new Uint8Array(pixels.data.length)
    const stride = pixels.width * 4
    for (let row = 0; row < pixels.height; row++) {
      rgba.set(pixels.data.subarray(row * stride, (row + 1) * stride), (pixels.height - 1 - row) * stride)
    }
    const texture = new three.DataTexture(rgba, pixels.width, pixels.height, three.RGBAFormat)
    texture.minFilter = three.LinearFilter
    texture.magFilter = three.LinearFilter
    texture.needsUpdate = true
    const sprite = new three.Sprite(new three.SpriteMaterial({
      map: texture, depthTest: false, depthWrite: false, sizeAttenuation: false,
    }))
    sprite.renderOrder = 5
    roomLabels.add(sprite)
    const entry = { sprite }
    labelSprites.set(key, entry)
    return entry
  }

  function loadFloor(id: number) {
    if (model) {
      scene.remove(model)
      disposeModel(model)
    }
    model = buildFloorModel(three, id, buildingBounds(id))
    scene.add(model)
    floor = id
  }

  function draw(view: Camera, route: Position[], start: Room | undefined, stops: Room[], selected?: Room, progress?: Position, locations?: Room[]) {
    latestLocations = locations
    const { width, height, zoom, angle } = view
    if (width < 21 || height < 23 || disposed || !floor) return
    if (lastWidth !== width || lastHeight !== height) {
      lastWidth = width
      lastHeight = height
      // Spend extra pixels on phone-sized views without growing the render
      // buffer with high-density or landscape displays.
      renderer.setPixelRatio(Math.min(ratio, 2, Math.sqrt(800_000 / (width * height))))
      renderer.setSize(width, height, false)
    }
    const [left, back, right, front] = cameraBounds(view, floor)
    camera.aspect = width / height
    const tilt = view.tilt ?? .8
    const basis = new three.Vector3(Math.sin(angle) * Math.cos(tilt), Math.sin(tilt), Math.cos(angle) * Math.cos(tilt))
    const horizontal = new three.Vector3(Math.cos(angle), 0, -Math.sin(angle))
    const vertical = basis.clone().cross(horizontal)
    const halfFov = Math.tan(camera.fov * Math.PI / 360)
    const spanX = (right - left) / 2 + 1
    const spanZ = (front - back) / 2 + 1
    let fit = 0
    for (const x of [-spanX, spanX]) {
      for (const y of [0, wallHeight + 1]) {
        for (const z of [-spanZ, spanZ]) {
          const corner = new three.Vector3(x, y, z)
          fit = Math.max(fit, corner.dot(basis) + Math.max(
            Math.abs(corner.dot(horizontal)) / camera.aspect, Math.abs(corner.dot(vertical)),
          ) / (halfFov * .92))
        }
      }
    }
    target.set((left + right) / 2 + (view.panX ?? 0), 0, (back + front) / 2 + (view.panY ?? 0))
    // Keep the orbit above the walls at close range. Use a narrower field of
    // view for any remaining magnification so rotation stays centred on the room.
    const distance = Math.max(fit / zoom, (wallHeight + .5) / Math.sin(tilt))
    camera.zoom = distance * zoom / fit
    camera.position.copy(target).addScaledVector(basis, distance)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    panScale = 2 * distance * halfFov / (height * camera.zoom)
    lastAngle = angle
    lastTilt = tilt

    if (latestRoute !== route || latestStart !== start || latestStops !== stops) {
      clearMarkers()
      latestRoute = route
      latestStart = start
      latestStops = stops
      function dot(position: Position, color: number) {
        const mesh = new three.Mesh(dotGeometry, new three.MeshBasicMaterial({ color, depthTest: false, depthWrite: false }))
        mesh.position.set(position.x, 0, position.z)
        mesh.userData.floor = position.floor
        mesh.renderOrder = 3
        markers.add(mesh)
      }
      for (let i = 1; i < route.length; i++) {
        const previous = route[i - 1]
        const next = route[i]
        if (previous.floor !== next.floor) {
          dot(previous, 0x216ea1)
          dot(next, 0x216ea1)
          continue
        }
        const vector = new three.Vector3(next.x - previous.x, 0, next.z - previous.z)
        if (vector.lengthSq() === 0) continue
        const geometry = new three.CylinderGeometry(.19, .19, vector.length(), 8)
        const line = new three.Mesh(geometry, new three.MeshBasicMaterial({ color: 0x00ad88, depthTest: false, depthWrite: false }))
        line.position.set((previous.x + next.x) / 2, 0, (previous.z + next.z) / 2)
        line.quaternion.setFromUnitVectors(new three.Vector3(0, 1, 0), vector.normalize())
        line.userData.floor = previous.floor
        line.renderOrder = 2
        markers.add(line)
      }
      if (start) dot(start, 0xe4534b)
      for (const stop of stops) dot(stop, 0x007d68)
    }
    const dotScale = Math.min(1, 7 * panScale / .57)
    const lineScale = Math.min(1, 2.5 * panScale / .19)
    const dotHeight = roomSurface + .06 + .57 * dotScale
    for (const marker of markers.children) {
      marker.visible = floor === marker.userData.floor
      const isDot = (marker as Three.Mesh).geometry === dotGeometry
      marker.scale.set(isDot ? dotScale : lineScale, isDot ? dotScale : 1, isDot ? dotScale : lineScale)
      marker.position.y = isDot ? dotHeight : roomSurface + .04 + .19 * lineScale
    }
    runningDot.visible = !!progress && progress.floor === floor
    runningDot.scale.setScalar(dotScale)
    if (progress) runningDot.position.set(progress.x, dotHeight, progress.z)
    for (const label of labelSprites.values()) label.sprite.visible = false
    const ctx = labelDrawing ??= labelContext()
    const vector = new three.Vector3()
    function project(x: number, z: number, y: number): Point | undefined {
      const clip = vector.set(x, y, z).project(camera)
      if (clip.z <= -1 || clip.z >= 1) return undefined
      return [(clip.x + 1) * width / 2, (1 - clip.y) * height / 2]
    }
    const markerPositions = navigationMarkers(route, start, stops, progress)
      .filter(item => item.floor === floor).flatMap(item => {
        const point = project(item.x, item.z, dotHeight)
        return point ? [point] : []
      })
    const labelY = (room?: Room) => room
      ? Math.min(wallHeight + .18, 16 * panScale)
      : wallHeight + .6
    visibleLabels = ctx ? mapLabels(view, floor, (x, z, room) => project(x, z, labelY(room)), (name, prominent) => {
      ctx.font = labelFont(prominent)
      return ctx.measureText(name).width
    }, activeLabels(start, stops, selected), markerPositions, locations) : []
    const screenScale = 2 * halfFov / (height * camera.zoom)
    for (const label of visibleLabels) {
      const entry = roomLabel(label)
      if (!entry) continue
      const depth = vector.set(label.worldX, labelY(label.room), label.z).applyMatrix4(camera.matrixWorldInverse).z
      entry.sprite.position.copy(vector.set(2 * label.x / width - 1, 1 - 2 * label.y / height, 0)
        .unproject(camera).sub(camera.position).normalize())
      const forward = camera.getWorldDirection(vector.set(0, 0, 0))
      entry.sprite.position.multiplyScalar(-depth / entry.sprite.position.dot(forward)).add(camera.position)
      entry.sprite.scale.set(label.width * screenScale, label.height * screenScale, 1)
      entry.sprite.visible = true
    }
    renderer.render(scene, camera)
  }

  function pick(x: number, y: number) {
    if (!floor || !lastWidth || !lastHeight) return undefined
    const label = labelAt(visibleLabels, x, y)
    if (label) return label
    ray.setFromCamera(new three.Vector2(2 * x / lastWidth - 1, 1 - 2 * y / lastHeight), camera)
    const hit = ray.ray.intersectPlane(ground, new three.Vector3())
    return hit ? locationAtPoint(floor, hit.x, hit.z, latestLocations) : undefined
  }

  return {
    draw, loadFloor, pick,
    pan(dx: number, dy: number): Point {
      const east = -dx * panScale
      const south = -dy * panScale / Math.sin(lastTilt)
      return [east * Math.cos(lastAngle) + south * Math.sin(lastAngle),
        -east * Math.sin(lastAngle) + south * Math.cos(lastAngle)]
    },
    dispose() {
      disposed = true
      if (model) disposeModel(model)
      for (const { sprite } of labelSprites.values()) {
        sprite.material.map?.dispose()
        sprite.material.dispose()
      }
      clearMarkers()
      dotGeometry.dispose()
      ;(runningDot.material as Three.Material).dispose()
      renderer.dispose()
    },
  }
}
