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

import { buildFloorModel, floorColor, wallHeight, roomSurface, type Bounds } from './floor-model'
export { buildFloorModel, floorFixtures } from './floor-model'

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
  worldX: number; z: number; room?: Room; preview?: Room; ink: string; color: string; active: boolean; selectable: boolean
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
  // Model annotations can be previewed; only API catalog locations can be navigation targets.
  const annotations = onFloor ? roomsAt(floor).filter(room => !occupied.has(room) && !names.has(room.name)) : []
  const candidates = [
    ...areaLabels(floor).map(zone => {
      const preview: Room = { id: `area:${floor}:${zone.id}`, name: zone.name, floor, x: zone.x, z: zone.z,
        code: '', aliases: [], bounds: [zone.x, zone.z, zone.x, zone.z], zone: zone.id, navigable: false }
      const active = activeRooms.some(item => item.id === preview.id)
      return { ...zone, room: undefined, preview, priority: active ? 0 : overview ? 1 : 3, active, selectable: false }
    }),
    ...(onFloor ?? roomsAt(floor)).map(room => {
      const [left, back, right, front] = room.bounds
      const active = activeRooms.some(item => item.id === room.id)
      return { ...zones[room.zone], room, active, name: room.name,
        x: locations || room.id.startsWith('demo-') ? room.x : (left + right) / 2,
        z: locations || room.id.startsWith('demo-') ? room.z : (back + front) / 2,
        preview: undefined, priority: active ? 0 : 1, selectable: true }
    }),
    ...annotations.map(room => {
      const preview: Room = { ...room, id: `model:${room.id}`, navigable: false }
      const active = activeRooms.some(item => item.id === preview.id)
      return { ...zones[room.zone], room, preview, name: room.name, x: room.x, z: room.z,
        active, priority: active ? 0 : 2, selectable: false }
    }),
  ].sort((a, b) => a.priority - b.priority)
  const placed: MapLabel[] = []
  for (const { name, x: worldX, z, room, preview, active, ink, color, selectable } of candidates) {
    if (!room && !showAreas && !active) continue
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
      placed.push({ room, preview, x, y, worldX, z, name, width, height, active, color, ink, selectable })
      break
    }
  }
  return placed
}

function activeLabels(start?: Room, stops: Room[] = [], selected?: Room) {
  return [selected, start, ...stops].filter((room): room is Room => !!room)
}

function labelAt(labels: MapLabel[], x: number, y: number) {
  const label = labels.find(label => (label.preview || label.room && label.selectable) &&
    Math.abs(label.x - x) <= label.width / 2 && Math.abs(label.y - y) <= label.height / 2)
  return label?.preview ?? label?.room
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
