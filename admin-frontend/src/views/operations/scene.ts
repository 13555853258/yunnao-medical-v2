import * as T from 'three'
import { buildFloorModel } from '../../../../patient-frontend/src/features/indoor-navigation/floor-model'
import { floors, roomsAt, sectionAt } from '../../../../patient-frontend/src/features/indoor-navigation/layout'

export { floors }
export const examRooms = floors.flatMap(f => roomsAt(f.id))
  .filter(r => /检查室$|心电图室$/.test(r.name) || ['blood', 'ct', 'ultrasound'].includes(r.id))

export const labels = { normal: '正常', busy: '繁忙', tight: '拥堵', unknown: '未知' }
export const colors = { unknown: '#83999f', normal: '#0b956c', busy: '#da901d', tight: '#d25347' }
export type Loads = Partial<Record<string, keyof typeof colors>>

// Bake contact shadows per floor so upper storeys never shade the entire level below.
function contactShadow(id: number) {
  const { bounds: [x, z, right, front], walls, columns } = sectionAt(id, true)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  ctx.scale(1024 / (right - x), 1024 / (front - z))
  ctx.translate(-x, -z)
  ctx.fillStyle = '#24405a'
  ctx.shadowColor = '#183a52'
  ctx.shadowBlur = 10
  ctx.shadowOffsetX = 6
  ctx.shadowOffsetY = 5
  ctx.beginPath()
  for (const outline of [...walls, ...columns]) {
    ctx.moveTo(outline[0], outline[1])
    for (let i = 2; i < outline.length; i += 2) ctx.lineTo(outline[i], outline[i + 1])
    ctx.closePath()
  }
  ctx.fill()
  const shadow = new T.Mesh(new T.PlaneBufferGeometry(right - x, front - z),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, opacity: .47, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set((x + right) / 2, .085, (z + front) / 2)
  return shadow
}

export function hospitalScene(host: HTMLElement) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  host.appendChild(renderer.domElement)
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 700)
  const sun = new T.DirectionalLight(0xfff3dd, .84)
  sun.position.set(-40, 80, 30)
  scene.add(sun, new T.HemisphereLight(0xffffff, 0xc3d4e1, .78))
  const markers = new Map<string, T.Mesh>()
  const layers = floors.map(({ id }) => {
    const [x, z, right, front] = sectionAt(id, true).bounds
    const model = buildFloorModel(T, id, [x, z, right, front])
    model.add(contactShadow(id))
    for (const [height, y, color] of [[.32, -.4, '#fafbff'], [.82, -.97, '#5798b4'], [.22, -1.49, '#c5dce3']] as const) {
      const slab = new T.Mesh(new T.BoxBufferGeometry(right - x, height, front - z),
        new T.MeshLambertMaterial({ color }))
      slab.position.set((x + right) / 2, y, (z + front) / 2)
      model.add(slab)
    }
    for (const room of examRooms.filter(r => r.floor === id)) {
      const marker = new T.Mesh(new T.SphereBufferGeometry(1.05, 20, 12),
        new T.MeshBasicMaterial({ color: colors.unknown }))
      marker.position.set(room.x, 4, room.z)
      marker.add(new T.Mesh(new T.CylinderBufferGeometry(.65, .05, 2.6, 12).translate(0, -1.7, 0), marker.material))
      marker.add(new T.Mesh(new T.SphereBufferGeometry(1.3, 20, 12),
        new T.MeshBasicMaterial({ color: '#ffffff', side: T.BackSide })))
      model.add(marker)
      markers.set(room.id, marker)
    }
    model.position.set(-(x + right) / 2, 0, -(z + front) / 2)
    const layer = new T.Group()
    layer.add(model)
    scene.add(layer)
    return { id, model: layer, width: right - x, depth: front - z }
  })

  function draw(floor: number, angle: number, zoom: number, selected: string, loads: Loads, busyOnly = false) {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    const size = renderer.getSize(new T.Vector2())
    if (size.x !== w || size.y !== h) renderer.setSize(w, h)
    const tilt = floor ? .84 : .32
    const sin = Math.abs(Math.sin(angle)), cos = Math.abs(Math.cos(angle))
    let width = 0, height = 0
    for (const layer of layers) {
      const { id, model } = layer
      model.visible = !floor || floor === id
      // Stagger along the camera's horizontal axis only where the viewport allows it.
      const offset = floor ? 0 : (id - 2) * Math.min(22, Math.max(0, (w / h - 1.28) * 31))
      model.position.set(offset * Math.cos(angle), floor ? 0 : (id - 2) * 27, -offset * Math.sin(angle))
      if (!model.visible) continue
      width = Math.max(width, layer.width * cos + layer.depth * sin + 2 * Math.abs(offset))
      height = Math.max(height, (layer.depth * cos + layer.width * sin) * Math.sin(tilt)
        + (2 * Math.abs(model.position.y) + 9) * Math.cos(tilt))
    }
    markers.forEach((marker, id) => {
      marker.visible = !busyOnly || loads[id] === 'busy' || loads[id] === 'tight';
      (marker.material as T.MeshBasicMaterial).color.set(colors[loads[id] ?? 'unknown'])
      marker.scale.setScalar(selected === id ? 1.15 : selected ? .38 : loads[id] === 'unknown' ? .62 : 1)
    })
    const span = Math.max(width / w, height / h) * .523 / zoom
    camera.left = -span * w
    camera.right = span * w
    camera.top = span * h
    camera.bottom = -span * h
    camera.updateProjectionMatrix()
    const target = new T.Vector3()
    const marker = markers.get(selected)
    if (marker && floor) marker.getWorldPosition(target)
    camera.position.set(Math.sin(angle) * Math.cos(tilt), Math.sin(tilt), Math.cos(angle) * Math.cos(tilt))
      .multiplyScalar(300).add(target)
    camera.lookAt(target)
    renderer.render(scene, camera)
  }

  function dispose() {
    scene.traverse(obj => {
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose()
        for (const mat of [obj.material].flat()) {
          if (mat instanceof T.MeshBasicMaterial) mat.map?.dispose()
          mat.dispose()
        }
      }
    })
    renderer.dispose()
    renderer.domElement.remove()
  }
  function project(id: string) {
    const marker = markers.get(id)
    if (!marker) return
    const point = marker.getWorldPosition(new T.Vector3()).project(camera)
    if (Math.abs(point.x) > .95 || Math.abs(point.y) > .94 || Math.abs(point.z) > 1) return
    return { x: (point.x + 1) * host.clientWidth / 2, y: (1 - point.y) * host.clientHeight / 2 }
  }
  return { draw, project, dispose }
}
