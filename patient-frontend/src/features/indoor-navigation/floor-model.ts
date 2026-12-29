import type * as Three from 'three'
import { roomOutline, roomsAt, sectionAt, zones } from './layout'

export const floorColor = '#f9f8f2'
export const wallHeight = 2.4
export const roomSurface = .02

export type Bounds = [number, number, number, number]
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
    bed(24.3, 3.26, 1.85)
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
