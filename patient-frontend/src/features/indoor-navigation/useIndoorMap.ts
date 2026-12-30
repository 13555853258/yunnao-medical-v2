import { getCurrentInstance, nextTick, ref, watch, type Ref } from 'vue'
import { clampZoom, createMapGesture, maxMapZoom } from './map-gesture'
import { cameraBounds, drawFloor, hitRoom, planPan } from './map-view'
import type { Camera } from './map-view'
// #ifdef H5 || MP-WEIXIN
import { createWebglView } from './map-view'
// #endif
import type { createWebglView as CreateWebglView } from './map-view'
import type { Position, Room } from './layout'
import type { Route, RouteStep } from './types'

type Picker = 'start' | 'end'
type MapFrame = { position: Position; step: RouteStep; segment: number }

interface IndoorMapProps {
  readonly embedded?: boolean
  readonly overlayOpen?: boolean
}

interface IndoorMapOptions {
  props: IndoorMapProps
  route: Ref<Route | null | undefined>
  floor: Ref<number>
  start: Ref<Room | undefined>
  stops: Ref<Room[]>
  selected: Ref<Room | undefined>
  frame: Ref<MapFrame | undefined>
  catalog: Ref<Room[]>
  picker: Ref<Picker | undefined>
  pause: () => void
}

export function useIndoorMap(options: IndoorMapOptions) {
  const { props, route, floor, start, stops, selected, frame, catalog, picker, pause } = options
  const defaultAngle = 0.21
  const expanded = ref(false)
  const landscape = ref(false)
  const flat = ref(false)
  const panMode = ref(false)
  const full = ref(true)
  const angle = ref(defaultAngle)
  const tilt = ref(.8)
  const zoom = ref(1)
  const panX = ref(0)
  const panY = ref(0)
  const mapUnavailable = ref(false)
  const modelState = ref<'loading' | 'ready' | 'error'>('loading')
  const mapOwner = getCurrentInstance()?.proxy

  function mapQuery() {
    const query = uni.createSelectorQuery()
    return mapOwner ? query.in(mapOwner) : query
  }

  function changeZoom(delta: number) {
    stopFocus()
    pause()
    if (delta > 0 && selected.value && zoom.value < maxMapZoom) {
      const [left, back, right, front] = cameraBounds(getCamera(), floor.value)
      panX.value = selected.value.x - (left + right) / 2
      panY.value = selected.value.z - (back + front) / 2
    }
    zoom.value = clampZoom(zoom.value * (delta > 0 ? 1.4 : 1 / 1.4))
  }

  function toggleExtent() {
    full.value = !full.value
    resetView()
  }

  function resetView() {
    stopFocus()
    gesture.cancel()
    panX.value = 0
    panY.value = 0
    zoom.value = 1
    angle.value = defaultAngle
    tilt.value = .8
  }

  let context: CanvasRenderingContext2D | undefined
  let planLabels: ReturnType<typeof drawFloor> = []
  let webglView: ReturnType<typeof CreateWebglView> | undefined
  let mountedCanvas: HTMLCanvasElement | undefined
  let measuredGeneration = 0
  let releaseMouse: (() => void) | undefined
  const emptyRoute: [] = []
  let width = 0
  let height = 0
  let active = true
  const gesture = createMapGesture()
  let focusTimer: ReturnType<typeof setTimeout> | undefined

  function stopFocus() {
    clearTimeout(focusTimer)
    focusTimer = undefined
  }

  function focusRoom(room: Room) {
    if (room.floor !== floor.value || !width || !height) return
    const [left, back, right, front] = cameraBounds(getCamera(), floor.value)
    const from = { x: panX.value, y: panY.value, zoom: zoom.value }
    const to = { x: room.x - (left + right) / 2, y: room.z - (back + front) / 2,
      zoom: Math.max(zoom.value, full.value ? 3 : 1.6) }
    let duration = 300
    // #ifdef H5
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) duration = 0
    // #endif
    const began = Date.now()
    function step() {
      const progress = duration ? Math.min(1, (Date.now() - began) / duration) : 1
      const eased = 1 - (1 - progress) ** 3
      panX.value = from.x + (to.x - from.x) * eased
      panY.value = from.y + (to.y - from.y) * eased
      zoom.value = from.zoom + (to.zoom - from.zoom) * eased
      if (progress < 1) focusTimer = setTimeout(step, 16)
      else focusTimer = undefined
    }
    step()
  }

  watch(selected, room => {
    stopFocus()
    if (room) focusRoom(room)
  }, { flush: 'post' })
  watch([floor, flat, full, () => props.embedded], stopFocus, { flush: 'sync' })

  function getCamera(): Camera {
    return { width, height, angle: angle.value, zoom: zoom.value, flat: flat.value, full: full.value, panX: panX.value, panY: panY.value, tilt: tilt.value, focus: frame.value?.position }
  }

  function redraw() {
    const points = route.value?.points ?? emptyRoute
    if (flat.value && context) {
      planLabels = drawFloor(context, getCamera(), floor.value, points, start.value, stops.value, selected.value, frame.value, catalog.value)
    } else if (webglView && modelState.value === 'ready') {
      webglView.draw(getCamera(), points, start.value, stops.value, selected.value, frame.value?.position, catalog.value)
    }
  }

  function releaseMap() {
    stopFocus()
    measuredGeneration++
    webglView?.dispose()
    webglView = undefined
    mountedCanvas = undefined
    context = undefined
    planLabels = []
    releaseMouse?.()
    releaseMouse = undefined
  }

  function loadModel() {
    const viewer = webglView
    if (!viewer || flat.value) return
    modelState.value = 'loading'
    try {
      viewer.loadFloor(floor.value)
      modelState.value = 'ready'
    } catch (error) {
      console.warn('Hospital cutaway creation failed', error)
      modelState.value = 'error'
      pause()
    }
  }

  function switchToPlan() {
    flat.value = true
  }

  function mountMap() {
    if (props.overlayOpen || !active) return
    const generation = ++measuredGeneration
    const plan = flat.value
    function mount(canvas: HTMLCanvasElement | undefined, w: number, h: number, ratio: number) {
      if (!active || generation !== measuredGeneration || flat.value !== plan) return
      width = w
      height = h
      if (!canvas || !width || !height) {
        if (plan) mapUnavailable.value = true
        else modelState.value = 'error'
        return
      }
      if (plan) {
        canvas.width = Math.floor(width * ratio)
        canvas.height = Math.floor(height * ratio)
        context = canvas.getContext('2d') ?? undefined
        mapUnavailable.value = !context
        context?.scale(ratio, ratio)
      } else if (mountedCanvas !== canvas) {
        // #ifdef H5 || MP-WEIXIN
        try {
          webglView?.dispose()
          webglView = createWebglView(canvas, ratio)
          mountedCanvas = canvas
          loadModel()
        } catch (error) {
          console.warn('Hospital WebGL initialization failed', error)
          modelState.value = 'error'
        }
        // #endif
      }
      redraw()
    }
    // #ifdef MP-WEIXIN
    mapQuery().select(plan ? '#indoor-map' : '#indoor-webgl').fields({ node: true, size: true }, (result) => {
      const surface = result as unknown as { node?: HTMLCanvasElement; width?: number; height?: number } | null
      mount(surface?.node, surface?.width ?? 0, surface?.height ?? 0, uni.getWindowInfo().pixelRatio)
    }).exec()
    // #endif
    // #ifdef H5
    requestAnimationFrame(() => {
      if (!active || generation !== measuredGeneration) return
      const host = document.getElementById(plan ? 'indoor-map-surface' : 'indoor-webgl')
      let canvas = host?.querySelector('canvas')
      if (host && !plan && !canvas) {
        canvas = document.createElement('canvas')
        canvas.style.cssText = 'display:block;width:100%;height:100%'
        host.appendChild(canvas)
      }
      mount(canvas ?? undefined, host?.clientWidth ?? 0, host?.clientHeight ?? 0, Math.min(window.devicePixelRatio, 2))
      const surface = document.getElementById('indoor-map-surface')
      if (surface && !releaseMouse) releaseMouse = bindMouse(surface)
    })
    // #endif
    // #ifndef H5 || MP-WEIXIN
    mapUnavailable.value = true
    // #endif
  }

  type MapTouch = { identifier?: number; clientX?: number; clientY?: number; x?: number; y?: number }
  type MapEvent = {
    touches?: ArrayLike<MapTouch>
    changedTouches?: ArrayLike<MapTouch>
    detail?: number | { x?: number; y?: number }
    clientX?: number
    clientY?: number
  }

  function beginDrag(event: MapEvent) {
    stopFocus()
    gesture.start(event.touches)
  }

  function dragMap(event: MapEvent, forcePan = false) {
    const next = gesture.move(event.touches, {
      zoom: zoom.value, panX: panX.value, panY: panY.value, angle: angle.value, tilt: tilt.value,
    }, flat.value || panMode.value || forcePan, (dx, dy) =>
      flat.value ? planPan(getCamera(), floor.value, dx, dy) : webglView?.pan(dx, dy) ?? [0, 0])
    if (!next) return
    pause()
    zoom.value = next.zoom
    panX.value = next.panX
    panY.value = next.panY
    angle.value = next.angle
    tilt.value = next.tilt
  }

  function cancelDrag() {
    gesture.cancel()
    lastTouchTime = Date.now()
  }

  function selectMapPoint(x: number, y: number) {
    selectRoom(flat.value ? hitRoom(getCamera(), floor.value, x, y, planLabels, catalog.value) : webglView?.pick(x, y))
  }

  function selectRoom(room: Room | undefined) {
    room = catalog.value.find(item => item.id === room?.id) ?? (room?.navigable === false ? room : undefined)
    pause()
    picker.value = undefined
    selected.value = room
  }

  function endMapTouch(event: MapEvent) {
    const touchTime = Date.now()
    lastTouchTime = touchTime
    if (!gesture.end(event.touches)) return
    const touch = event.changedTouches?.[0]
    if (!touch) return
    // #ifdef H5
    const rect = document.getElementById('indoor-map-surface')?.getBoundingClientRect()
    if (rect && touch.clientX !== undefined && touch.clientY !== undefined) {
      selectMapPoint(touch.clientX - rect.left, touch.clientY - rect.top)
    }
    // #endif
    // #ifdef MP-WEIXIN
    if (touch.x !== undefined && touch.y !== undefined) {
      selectMapPoint(touch.x, touch.y)
    } else if (touch.clientX !== undefined && touch.clientY !== undefined) {
      const { clientX, clientY } = touch
      mapQuery().select('#indoor-map-surface').boundingClientRect(result => {
        const rect = Array.isArray(result) ? result[0] : result
        if (rect?.left !== undefined && rect.top !== undefined && active && lastTouchTime === touchTime) {
          selectMapPoint(clientX - rect.left, clientY - rect.top)
        }
      }).exec()
    }
    // #endif
  }

  let lastTouchTime = 0
  // #ifdef H5
  function bindMouse(surface: HTMLElement) {
    let pressed: number | undefined
    const contact = (e: PointerEvent) => ({ identifier: e.pointerId, clientX: e.clientX, clientY: e.clientY })
    function down(e: PointerEvent) {
      if (e.pointerType !== 'mouse' || e.button !== 0 || (e.target as Element).closest('button')) return
      pressed = e.pointerId
      surface.setPointerCapture(pressed)
      beginDrag({ touches: [contact(e)] })
    }
    function move(e: PointerEvent) {
      if (e.pointerId === pressed) dragMap({ touches: [contact(e)] }, e.shiftKey)
    }
    function end(e: PointerEvent) {
      if (e.pointerId !== pressed) return
      pressed = undefined
      if (e.type === 'pointercancel') cancelDrag()
      else endMapTouch({ touches: [], changedTouches: [contact(e)] })
    }
    function wheel(e: WheelEvent) {
      if (!e.deltaY) return
      e.preventDefault()
      changeZoom(e.deltaY < 0 ? 1 : -1)
    }
    surface.addEventListener('pointerdown', down)
    surface.addEventListener('pointermove', move)
    surface.addEventListener('pointerup', end)
    surface.addEventListener('pointercancel', end)
    surface.addEventListener('wheel', wheel, { passive: false })
    return () => {
      surface.removeEventListener('pointerdown', down)
      surface.removeEventListener('pointermove', move)
      surface.removeEventListener('pointerup', end)
      surface.removeEventListener('pointercancel', end)
      surface.removeEventListener('wheel', wheel)
    }
  }
  // #endif

  function tapMap(event: MapEvent) {
    // #ifdef H5
    if (Date.now() - lastTouchTime < 500) return
    const rect = document.getElementById('indoor-map-surface')?.getBoundingClientRect()
    if (!rect) return
    const detail = typeof event.detail === 'object' ? event.detail : undefined
    const x = event.clientX ?? (detail?.x === undefined ? undefined : detail.x - window.scrollX)
    const y = event.clientY ?? (detail?.y === undefined ? undefined : detail.y - window.scrollY)
    if (x === undefined || y === undefined) return
    selectMapPoint(x - rect.left, y - rect.top)
    // #endif
  }

  function fitScreen(size?: { size?: { windowWidth: number; windowHeight: number } }) {
    const info = size?.size?.windowWidth && size.size.windowHeight ? size.size : uni.getWindowInfo()
    const wide = info.windowWidth > info.windowHeight
    if (wide !== landscape.value && !picker.value) expanded.value = wide
    landscape.value = wide
    nextTick(mountMap)
  }

  function deactivate() {
    active = false
    releaseMap()
  }

  async function revealRouteMap(isCurrent: () => boolean) {
    await nextTick()
    if (!active || !isCurrent() || props.embedded || expanded.value) return
    const query = mapQuery()
    query.select('.map-card').boundingClientRect(() => {})
    query.selectViewport().scrollOffset(() => {})
    query.exec(([rect, viewport]: UniApp.NodeInfo[]) => {
      if (active && isCurrent() && !props.embedded && !expanded.value && rect?.top !== undefined && viewport?.scrollTop !== undefined) {
        uni.pageScrollTo({ scrollTop: Math.max(0, viewport.scrollTop + rect.top - 12), duration: 300 })
      }
    })
  }

  return {
    expanded, landscape, flat, panMode, full, angle, tilt, zoom, panX, panY,
    mapUnavailable, modelState, changeZoom, toggleExtent, resetView, redraw, loadModel,
    switchToPlan, mountMap, beginDrag, dragMap, cancelDrag, endMapTouch, tapMap,
    fitScreen, releaseMap, deactivate, revealRouteMap,
  }
}
