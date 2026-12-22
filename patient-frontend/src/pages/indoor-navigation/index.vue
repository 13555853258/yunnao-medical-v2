<template>
  <view class="navigation-page">
    <view class="navigation-heading">
      <view><text class="title">West Riverside</text><text class="wing">北区 · 门诊楼</text></view>
      <text class="demo-tag">科室为演示标注</text>
    </view>

    <view class="navigation-layout">
      <view class="planner">
        <button class="place-field" @tap="openPicker('start')">
          <text class="dot start-dot" />
          <text class="field-label">起点</text>
          <text class="field-value" :class="{ placeholder: !start }">{{ start ? placeName(start) : '确认我的位置' }}</text>
          <text class="chevron">›</text>
        </button>
        <button class="place-field" @tap="openPicker('end')">
          <text class="dot end-dot" />
          <text class="field-label">目的地</text>
          <text class="field-value" :class="{ placeholder: !stops.length }">{{ destinationLabel || '搜索科室或地点' }}</text>
          <text class="chevron">›</text>
        </button>

        <view v-if="picker" class="picker-panel">
          <view class="picker-header">
            <text>{{ picker === 'start' ? '选择你所在的地标' : '选择要前往的地点' }}</text>
            <button class="text-button" @tap="closePicker">关闭</button>
          </view>
          <input
            v-model="query" class="search-input" :focus="picker === 'end'" maxlength="80"
            :placeholder="picker === 'start' ? '搜索地标或房间号' : '例如 CT，或「先抽血，再做 CT」'"
            confirm-type="search"
          />
          <view v-if="!query.trim()" class="picker-floors">
            <button
              v-for="item in floors" :key="item.id" class="chip"
              :class="{ active: pickerFloor === item.id }" @tap="browsePicker(item.id)"
            >{{ item.id }}F</button>
          </view>
          <button v-if="ordered.length" class="ordered-option" @tap="choose(ordered)">
            <text>按此顺序前往</text>
            <text class="ordered-names">{{ ordered.map(placeName).join(' → ') }}</text>
          </button>
          <text v-else class="result-count">{{ results.length }} 个可导航地点</text>
          <scroll-view v-if="!ordered.length" scroll-y class="results">
            <button v-for="room in results" :key="room.id" class="result" @tap="choose([room])">
              <text>{{ room.name }}</text><text class="room-code">{{ room.floor }}F · {{ room.code }}</text>
            </button>
            <view v-if="!results.length" class="empty">未匹配到地点，请试试科室名称或房间号。</view>
          </scroll-view>
        </view>

        <view class="planner-actions">
          <view class="modes" aria-label="跨楼层方式">
            <button v-for="option in modes" :key="option.id" class="mode"
              :class="{ active: mode === option.id }" :aria-pressed="mode === option.id"
              @tap="mode = option.id"
            >{{ option.label }}</button>
          </view>
          <button class="plan-button" :disabled="!start || !stops.length" @tap="buildRoute">规划路线</button>
        </view>
        <text v-if="feedback" class="feedback" role="status">{{ feedback }}</text>
      </view>

      <view class="map-card" :class="{ expanded, 'wide-layout': landscape }">
        <view class="map-header">
          <view class="map-title">
            <text class="floor-number">{{ floor }}F</text>
            <text class="floor-name">{{ floorName }}</text>
          </view>
          <button class="view-toggle expand-button" @tap="toggleFullscreen">{{ expanded ? '退出全屏' : '全屏' }}</button>
          <button class="view-toggle" @tap="flat = !flat">{{ flat ? '切换 3D' : '切换平面' }}</button>
        </view>
        <view class="floor-switch" aria-label="切换楼层">
          <button
            v-for="item in floors" :key="item.id" class="floor-button"
            :class="{ active: floor === item.id }" :aria-pressed="floor === item.id" @tap="showFloor(item.id)"
          >
            {{ item.id }}F<text v-if="routeFloors.has(item.id)" class="floor-route-dot" />
          </button>
          <button class="floor-button" :aria-pressed="full" @tap="toggleExtent">{{ full ? '路线区' : '全楼层' }}</button>
          <button v-if="!flat" class="floor-button drag-mode" :class="{ active: panMode }"
            :aria-pressed="panMode" aria-label="切换拖动模式" @tap="panMode = !panMode">{{ panMode ? '平移模式' : '旋转模式' }}</button>
        </view>
        <view id="indoor-map-surface" class="map-surface" @tap.stop="tapMap" @touchstart.stop="beginDrag"
          @touchmove.stop="dragMap" @touchend.stop="endMapTouch" @touchcancel.stop="cancelDrag">
          <!-- #ifdef MP-WEIXIN -->
          <canvas v-if="flat" id="indoor-map" type="2d" class="map-canvas" :disable-scroll="true"
            @touchstart.stop="beginDrag" @touchmove.stop="dragMap" @touchend.stop="endMapTouch" @touchcancel.stop="cancelDrag" />
          <canvas v-else id="indoor-webgl" type="webgl" class="map-canvas" :disable-scroll="true"
            @touchstart.stop="beginDrag" @touchmove.stop="dragMap" @touchend.stop="endMapTouch" @touchcancel.stop="cancelDrag" />
          <!-- #endif -->
          <!-- #ifndef MP-WEIXIN -->
          <canvas v-if="flat" canvas-id="indoor-map" class="map-canvas" :disable-scroll="true" />
          <view v-else id="indoor-webgl" class="map-canvas" />
          <!-- #endif -->
          <view v-if="!flat && modelState !== 'ready'" class="model-message" @tap.stop>
            <text>{{ modelState === 'loading' ? '正在生成楼层立体图…' : '无法绘制 3D 楼层，可切换平面查看。' }}</text>
            <button v-if="modelState === 'error'" class="view-toggle" @tap.stop="switchToPlan">查看平面</button>
          </view>
          <view v-if="flat && mapUnavailable" class="map-error">地图暂不可用，可按楼层选点并查看文字路线。</view>
        </view>
        <view class="zone-legend" aria-label="楼层功能区图例">
          <view v-for="zone in floorLegend" :key="zone.id" class="zone-key">
            <view class="zone-swatch" :style="{ backgroundColor: zone.color, borderColor: zone.ink }" />
            <text>{{ zone.name }}</text>
          </view>
        </view>
        <view class="map-footer">
          <view class="map-hints">
            <text class="map-hint">{{ flat || panMode ? '拖动平移 · 双指缩放' : '单指旋转/俯仰 · 双指平移/缩放' }}</text>
            <!-- #ifdef MP-WEIXIN -->
            <text v-if="expanded && !landscape" class="map-hint">旋转手机可切到横屏</text>
            <!-- #endif -->
          </view>
          <view class="zoom-controls">
            <button aria-label="缩小地图" class="zoom-button" :disabled="zoom <= 1" @tap="changeZoom(-1)">−</button>
            <button aria-label="放大地图" class="zoom-button" :disabled="zoom >= maxMapZoom" @tap="changeZoom(1)">＋</button>
            <text class="zoom-value">{{ Math.round(zoom * 100) }}%</text>
            <button class="zoom-reset" @tap="resetView">复位</button>
          </view>
        </view>
        <view v-if="expanded && !route && !selected" class="simulation">
          <text class="sim-title">{{ feedback || placeName(start) + ' → ' + destinationLabel }}</text>
          <button v-if="!feedback" class="play" @tap="buildRoute">规划路线</button>
        </view>
        <view v-else-if="route && !selected" class="simulation">
          <view class="sim-info">
            <text class="sim-title">{{ simulationTitle }}</text>
            <view class="track"><view class="progress" :style="{ width: progress * 100 + '%' }" /></view>
          </view>
          <button v-if="progress > 0 && progress < 1" class="restart" @tap="rewind">重置</button>
          <button class="play" :disabled="!running && !flat && modelState !== 'ready'"
            @tap="playPause">{{ running ? '暂停' : progress >= 1 ? '重新模拟' : progress ? '继续' : '模拟导航' }}</button>
        </view>
        <view v-if="selected" class="map-selection">
          <button class="close-selection" aria-label="关闭" @tap="selected = undefined">×</button><text class="selection-name">{{ placeName(selected) }}</text>
          <text v-if="selected.navigable === false" class="selection-zone">{{ zones[selected.zone].name }} · 仅显示位置</text>
          <template v-else>
            <button class="chip" @tap="useSelected('start')">设为起点</button>
            <button class="chip active" @tap="useSelected('end')">设为目的地</button>
          </template>
        </view>
      </view>

      <view class="directions">
        <view class="directions-heading">
          <text class="directions-title">路线指引</text>
          <text v-if="route" class="summary">步行约 {{ Math.round(route.walking) }} 米</text>
        </view>
        <template v-if="route && start">
          <button class="direction-step" @tap="showFloor(start.floor)">
            <text class="step-marker origin-marker">起</text>
            <text class="step-text">{{ placeName(start) }}出发</text>
            <text class="step-floor">{{ start.floor }}F ›</text>
          </button>
          <button v-for="(step, index) in route.steps" :key="index" class="direction-step"
            @tap="showFloor(step.to)"
          >
            <text class="step-marker" :class="{ transfer: step.kind !== 'walk' }">{{ step.kind === 'walk' ? index + 1 : '⇅' }}</text>
            <view class="step-text">
              <text>{{ step.kind === 'walk' ? '步行至' + step.name : (step.kind === 'elevator' ? '乘电梯' : '走楼梯') + '至 ' + step.to + 'F' }}</text>
              <text class="step-note">{{ step.kind === 'walk' ? '约 ' + Math.round(step.distance) + ' 米' : step.from + 'F → ' + step.to + 'F' }}</text>
            </view>
            <text class="step-floor">{{ step.to }}F ›</text>
          </button>
        </template>
        <text v-else class="empty-directions">确认你所在的位置，再选择要去的地点。</text>
      </view>
    </view>
    <view class="source">
      <text>浅棕色短线为门洞 · 蓝色标记为换层点</text>
      <text>功能分区和房间名称为演示布局，以现场标识为准。原模型由 W. Solihin 提供，收录于奥克兰大学 OpenIFC Model Repository。</text>
      <text selectable>https://openifcmodel.cs.auckland.ac.nz/ · CC BY 3.0</text>
      <text selectable>https://creativecommons.org/licenses/by/3.0/</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { onReady, onResize, onUnload, onHide } from '@dcloudio/uni-app'
import { simulationFrame } from '@/features/indoor-navigation/simulation'
import { clampZoom, createMapGesture, maxMapZoom } from '@/features/indoor-navigation/map-gesture'
import { areaLabels, destinationsAt, floors, roomById, zones } from '@/features/indoor-navigation/layout'
import type { Room } from '@/features/indoor-navigation/layout'
import { orderedStops, planRoute, searchRooms } from '@/features/indoor-navigation/routing'
import type { TravelMode } from '@/features/indoor-navigation/routing'
import { cameraBounds, drawFloor, hitRoom, planPan } from '@/features/indoor-navigation/map-view'
import type { Camera } from '@/features/indoor-navigation/map-view'
// #ifdef H5 || MP-WEIXIN
import { createWebglView } from '@/features/indoor-navigation/map-view'
// #endif
import type { createWebglView as CreateWebglView } from '@/features/indoor-navigation/map-view'

type Picker = 'start' | 'end'
const modes: { id: TravelMode; label: string }[] = [
  { id: 'auto', label: '推荐' }, { id: 'elevator', label: '电梯' }, { id: 'stairs', label: '楼梯' },
]
const defaultAngle = 0.21
const floor = ref(1)
const flat = ref(false)
const panMode = ref(false)
const full = ref(true)
const angle = ref(defaultAngle)
const tilt = ref(.8)
const zoom = ref(1)
const picker = ref<Picker>()
const pickerFloor = ref(1)
const query = ref('')
const mode = ref<TravelMode>('auto')
const start = ref<Room>(roomById.get('lobby')!)
const stops = ref<Room[]>([roomById.get('ct')!])
const selected = ref<Room>()
const planning = ref(true)
const notice = ref('')
const mapUnavailable = ref(false)
const modelState = ref<'loading' | 'ready' | 'error'>('loading')

const ordered = computed(() => picker.value === 'end' ? orderedStops(query.value) ?? [] : [])
const results = computed(() => query.value.trim() ? searchRooms(query.value) : destinationsAt(pickerFloor.value))
const floorName = computed(() => floors.find(item => item.id === floor.value)?.name)
const floorLegend = computed(() => areaLabels(floor.value))
const destinationLabel = computed(() => stops.value.map(placeName).join(' → '))
const route = computed(() => planning.value && start.value ? planRoute(start.value, stops.value, mode.value) : null)
const routeFloors = computed(() => new Set(route.value?.points.map(point => point.floor)))
const feedback = computed(() => notice.value || (planning.value && !route.value ? '所选方式无法到达，请更换跨楼层方式。' : ''))

const expanded = ref(false)
const landscape = ref(false)
const panX = ref(0)
const panY = ref(0)
const running = ref(false)
const progress = ref(0)
const frame = computed(() => route.value && progress.value ? simulationFrame(route.value, progress.value) : undefined)
const simulationTitle = computed(() => {
  if (progress.value >= 1) return '已到达' + stops.value[stops.value.length - 1].name
  const step = frame.value?.step
  if (!step) return '步行约 ' + Math.round(route.value?.walking ?? 0) + ' 米'
  if (step.kind === 'walk') return '前往' + step.name
  return (step.kind === 'stairs' ? '走楼梯' : '乘电梯') + '至 ' + step.to + 'F'
})
let timer: ReturnType<typeof setInterval> | undefined

function pause() {
  clearInterval(timer)
  timer = undefined
  running.value = false
}

function rewind() {
  pause()
  progress.value = 0
  if (start.value) floor.value = start.value.floor
}

function playPause() {
  if (running.value) return pause()
  if (!route.value || (!flat.value && modelState.value !== 'ready')) return
  if (progress.value >= 1) rewind()
  full.value = false
  resetView()
  selected.value = undefined
  floor.value = frame.value?.position.floor ?? route.value.points[0].floor
  const distance = route.value.steps.reduce((sum, step) => sum + step.distance, 0)
  const duration = Math.max(5000, distance * 300)
  let elapsed = progress.value * duration
  let previous = Date.now()
  running.value = true
  timer = setInterval(() => {
    const now = Date.now()
    if (flat.value || modelState.value === 'ready') elapsed += Math.min(250, now - previous)
    previous = now
    progress.value = Math.min(1, elapsed / duration)
    if (frame.value) floor.value = frame.value.position.floor
    if (progress.value >= 1) pause()
  }, 50)
}

function toggleFullscreen() {
  expanded.value = !expanded.value
  nextTick(mountMap)
}

function placeName(room: Room) {
  return `${room.floor}F ${room.name}`
}

function openPicker(kind: Picker) {
  pause()
  pickerFloor.value = (kind === 'start' ? start.value?.floor : stops.value[0]?.floor) ?? floor.value
  query.value = ''
  picker.value = kind
}

function closePicker() {
  picker.value = undefined
  query.value = ''
}

function browsePicker(id: number) {
  pickerFloor.value = id
  showFloor(id)
}

function setPlaces(kind: Picker, places: Room[]) {
  notice.value = ''
  rewind()
  planning.value = false
  if (kind === 'start') start.value = places[0]
  else stops.value = places
  closePicker()
  showFloor(places[0].floor)
}

function choose(places: Room[]) {
  if (picker.value) setPlaces(picker.value, places)
}

function useSelected(kind: Picker) {
  if (selected.value && selected.value.navigable !== false) setPlaces(kind, [selected.value])
}

function showFloor(id: number) {
  pause()
  if (floor.value !== id) resetView()
  floor.value = id
  selected.value = undefined
}

function buildRoute() {
  if (!start.value || !stops.value.length) return
  closePicker()
  if (stops.value.length === 1 && start.value.id === stops.value[0].id) {
    notice.value = '你已在目的地，请选择其他地点。'
    return
  }
  notice.value = ''
  planning.value = true
  rewind()
  showFloor(start.value.floor)
}

function changeZoom(delta: number) {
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

function getCamera(): Camera {
  return { width, height, angle: angle.value, zoom: zoom.value, flat: flat.value, full: full.value, panX: panX.value, panY: panY.value, tilt: tilt.value, focus: frame.value?.position }
}

function redraw() {
  const points = route.value?.points ?? emptyRoute
  if (flat.value && context) {
    planLabels = drawFloor(context, getCamera(), floor.value, points, start.value, stops.value, selected.value, frame.value)
  } else if (webglView && modelState.value === 'ready') {
    webglView.draw(getCamera(), points, start.value, stops.value, selected.value, frame.value?.position)
  }
}

function releaseMap() {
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
  uni.createSelectorQuery().select(plan ? '#indoor-map' : '#indoor-webgl').fields({ node: true, size: true }, (result) => {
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
  selectRoom(flat.value ? hitRoom(getCamera(), floor.value, x, y, planLabels) : webglView?.pick(x, y))
}

function selectRoom(room: Room | undefined) {
  pause()
  if (picker.value && room && room.navigable !== false) setPlaces(picker.value, [room])
  else selected.value = room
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
    uni.createSelectorQuery().select('#indoor-map-surface').boundingClientRect(result => {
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

watch(mode, rewind)
watch(floor, () => { if (!flat.value) loadModel() })
watch(flat, () => {
  releaseMap()
  modelState.value = 'loading'
  nextTick(mountMap)
})
watch([selected, planning], () => {
  if (expanded.value) nextTick(mountMap)
})
watch([floor, flat, full, angle, tilt, zoom, route, start, stops, selected, frame, panX, panY], redraw, { flush: 'post' })
function fitScreen(size?: { size?: { windowWidth: number; windowHeight: number } }) {
  const info = size?.size?.windowWidth && size.size.windowHeight ? size.size : uni.getWindowInfo()
  const wide = info.windowWidth > info.windowHeight
  if (wide !== landscape.value && !picker.value) expanded.value = wide
  landscape.value = wide
  nextTick(mountMap)
}

onReady(() => fitScreen())
onResize(fitScreen)
onHide(pause)
onUnload(() => {
  pause()
  active = false
  releaseMap()
})
</script>

<style scoped>
.navigation-page{box-sizing:border-box;max-width:1140px;margin:0 auto;padding:20px 16px calc(24px + env(safe-area-inset-bottom));color:#193b36;font-family:system-ui,"PingFang SC","Microsoft YaHei",sans-serif}
.navigation-heading{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}
.title{font-size:24px;line-height:1.2;font-weight:750}
.demo-tag{padding:5px 9px;border:1px solid #ded7c4;border-radius:6px;background:#f9f5e9;color:#685b38;font-size:12px}
.navigation-layout{display:grid;gap:14px;align-items:start}
.planner,.map-card,.directions{min-width:0;border:1px solid #dbe9e3;background:#fff}
.planner{padding:8px 12px 12px;border-radius:16px}
.navigation-page button{box-sizing:border-box;display:flex;align-items:center;min-width:0;margin:0;padding:0;border:0;background:none;color:inherit;font:inherit;line-height:1.25;text-align:left}
.navigation-page button::after{border:0}
.navigation-page button:focus-visible,.search-input:focus-visible{outline:2px solid #087c6b;outline-offset:2px}
.navigation-page .place-field{width:100%;min-height:45px;gap:9px;padding:0 6px;font-size:14px}
.place-field+.place-field{border-top:1px solid #e7efeb}
.dot{flex:0 0 9px;height:9px;border-radius:50%}
.start-dot{background:#cc4449}.end-dot{background:#00816e}
.field-label{width:44px;flex-shrink:0;color:#526b63;font-size:13px}
.field-value{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:650}
.field-value.placeholder{color:#57756d;font-weight:450}
.chevron{font-size:22px;color:#52776b}
.planner-actions{display:flex;flex-wrap:wrap;align-items:stretch;gap:8px;margin-top:8px}
.modes{display:flex;flex:1;align-items:stretch;min-height:42px;background:#eef5f1;border-radius:9px;padding:3px}
.navigation-page .mode{justify-content:center;flex:1;padding:0 7px;white-space:nowrap;font-size:13px;color:#4d6860;border-radius:7px}
.navigation-page .mode.active{background:#fff;color:#086754;font-weight:700;box-shadow:0 1px 3px #24473815}
.navigation-page .plan-button{justify-content:center;min-height:42px;padding:0 13px;border-radius:9px;background:#086d5d;color:#fff;font-size:14px;font-weight:700;white-space:nowrap}
.navigation-page .plan-button[disabled]{background:#e5eeea;color:#596f68}
.picker-panel{padding:11px 4px 3px;border-top:1px solid #e7efeb}
.picker-header{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:5px;font-size:14px;font-weight:650}
.navigation-page .text-button{min-height:34px;padding:0 4px;color:#086d5d;font-size:13px}
.search-input{box-sizing:border-box;height:42px;padding:0 10px;background:#f4f8f5;border:1px solid #d7e7df;border-radius:8px;color:#193b36;font-size:14px}
.picker-floors{display:flex;gap:6px;margin:8px 0 2px}
.navigation-page .chip{justify-content:center;min-height:36px;padding:0 9px;border-radius:7px;background:#eef5f1;color:#285d51;font-size:12px;white-space:nowrap}
.navigation-page .chip.active{background:#d9ebe3;color:#075b49;font-weight:700}
.results{max-height:162px;margin:4px 0}
.navigation-page .result{display:flex;justify-content:space-between;width:100%;min-height:39px;padding:0 6px;border-bottom:1px solid #edf2ef;font-size:14px}
.room-code,.empty,.empty-directions{color:#536e66;font-size:13px}
.empty{padding:10px 3px}
.navigation-page .ordered-option{align-items:flex-start;flex-direction:column;gap:4px;width:100%;margin:8px 0;padding:9px;background:#e9f4ee;border-radius:8px;font-size:13px}
.ordered-names{font-weight:700}
.feedback{display:block;margin-top:8px;color:#96413c;font-size:13px}
.map-card{overflow:hidden;border-radius:20px;background:#eef5f0;border-color:#d8e8df}
.map-header,.map-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px}
.map-title{display:flex;align-items:baseline;gap:8px;min-width:0}
.floor-number{font-size:27px;font-weight:750;line-height:1}
.floor-name{font-size:13px;color:#4c6a61}
.navigation-page .view-toggle{min-height:36px;padding:0 10px;border:1px solid #d0e0d8;border-radius:9px;background:#fbfdfb;font-size:12px;color:#245c51;white-space:nowrap}
.floor-switch{display:flex;flex-wrap:wrap;gap:5px;padding:0 12px}
.navigation-page .drag-mode{margin-left:auto;padding:0 6px;font-size:11px}
.navigation-page .floor-button{justify-content:center;gap:4px;min-width:43px;min-height:36px;border-radius:8px;background:#fafcfa;color:#455f56;font-size:13px}
.navigation-page .floor-button.active{background:#205e50;color:white;font-weight:700}
.floor-route-dot{width:5px;height:5px;border-radius:50%;background:#65ba9c}
.map-surface{position:relative;overflow:hidden;height:296px;height:clamp(258px,77vw,410px);background:radial-gradient(ellipse,#fff 0%,#eef5f0 72%);touch-action:none}
.zone-legend{display:flex;flex-wrap:wrap;gap:5px 11px;padding:5px 12px 9px}
.zone-key{display:flex;align-items:center;gap:4px;color:#384f48;font-size:11px;white-space:nowrap}
.zone-swatch{box-sizing:border-box;width:10px;height:10px;border:1px solid;border-radius:2px}
.selection-zone{font-size:11px;color:#4c6a61}
.map-canvas{position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none}
.map-error{position:absolute;top:50%;left:10px;right:10px;text-align:center;color:#536e66;font-size:13px}
.model-message{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;padding:16px;text-align:center;font-size:13px;color:#405f56;background:#eef5f0}
.result-count{display:block;padding:4px 0;color:#426c61;font-size:12px}
.zoom-value{align-self:center;color:#426c61;font-size:11px;font-variant-numeric:tabular-nums}
.map-footer{padding-top:0}
.map-hint{color:#4c6a61;font-size:11px}
.zoom-controls{display:flex;flex-shrink:0;gap:4px}
.navigation-page .zoom-button,.navigation-page .zoom-reset{justify-content:center;min-width:34px;height:36px;border-radius:7px;background:#fff;font-size:17px;color:#245c51}
.navigation-page .zoom-button[disabled]{color:#7c9289}
.navigation-page .zoom-reset{padding:0 5px;font-size:12px}
.map-selection{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 12px 11px;border-top:1px solid #dbe9e3;background:#f9fcf9}
.selection-name{flex:1;min-width:76px;font-size:13px;font-weight:700}
.directions{padding:13px 13px 10px;border-radius:16px}
.directions-heading{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:6px}
.directions-title{font-size:17px;font-weight:750}
.summary{font-size:12px;color:#086d5d;font-weight:700}
.empty-directions{display:block;padding:5px 0 3px;line-height:1.6}
.navigation-page .direction-step{width:100%;min-height:46px;gap:8px;padding:5px 1px;border-top:1px solid #edf2ef}
.step-marker{display:flex;justify-content:center;align-items:center;flex:0 0 23px;height:23px;border-radius:50%;background:#e5f0e9;color:#1b6151;font-size:12px;font-weight:700}
.step-marker.origin-marker{background:#fae8e7;color:#9f383a}
.step-marker.transfer{background:#e1edf5;color:#2c5b77}
.step-text{flex:1;min-width:0;font-size:14px;font-weight:600}
.step-note{display:block;margin-top:2px;color:#536e66;font-size:11px;font-weight:400}
.step-floor{color:#276657;font-size:12px;white-space:nowrap}
@media (min-width: 760px){
  .navigation-page{padding:24px}
  .navigation-layout{grid-template-columns:minmax(265px,0.85fr) minmax(0,1.6fr)}
  .map-card{grid-column:2;grid-row:1 / span 2}
  .directions{grid-column:1}
  .map-surface{height:370px}
}
.wing{display:block;font-size:13px;color:#527169;margin-top:3px}
.source{margin:16px 4px 0;color:#5a736e;font-size:11px;line-height:1.65;overflow-wrap:anywhere}
.source text{display:block}
.map-title{flex:1}
.navigation-page .expand-button{color:#166b61;background:#dfede6}
.simulation{display:flex;align-items:center;gap:10px;background:#134f49;color:white;padding:11px 14px}
.sim-info{flex:1;min-width:0}
.sim-title{font-weight:600;font-size:14px}
.track{height:4px;border-radius:3px;background:#487971;margin-top:8px;overflow:hidden}
.progress{height:100%;background:#a0e7c7}
.navigation-page .play{flex-shrink:0;background:#ecfcf1;color:#15544a;padding:0 15px;min-height:40px;border-radius:10px;font-size:14px;font-weight:700}
.navigation-page .restart{font-size:13px;min-height:40px}
.navigation-page .close-selection{font-size:22px;padding:0 4px}
.map-card.expanded{display:flex;flex-direction:column;position:fixed;left:0;right:0;bottom:0;top:var(--window-top,0px);z-index:99;border:0;border-radius:0;padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.expanded .map-surface{flex:1;min-width:0;min-height:0;height:auto;touch-action:none}
.map-card.expanded.wide-layout{display:grid;grid-template-columns:84px minmax(0,1fr) 70px;grid-template-rows:minmax(0,1fr) auto auto}
.wide-layout.expanded .map-surface{grid-area:1 / 2}
.wide-layout.expanded .zone-legend{grid-area:2 / 1 / 3 / 4;justify-content:center}
.wide-layout.expanded .map-header{grid-area:1 / 1;flex-direction:column;justify-content:flex-start;align-items:flex-start;padding:12px 8px;gap:6px}
.wide-layout.expanded .map-title{flex:none;flex-direction:column;gap:2px}
.wide-layout.expanded .floor-switch{grid-area:1 / 3;flex-direction:column;padding:8px;align-self:start}
.wide-layout.expanded .drag-mode{margin-left:0}
.wide-layout.expanded .map-footer{grid-area:1 / 3;align-self:end;padding:8px}
.wide-layout.expanded .zoom-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px;width:100%}
.wide-layout.expanded .zoom-button,.wide-layout.expanded .zoom-reset{width:100%;min-width:0;padding:0}
.wide-layout.expanded .zoom-value{text-align:center}
.map-hints{display:flex;flex-direction:column;gap:3px}
.wide-layout.expanded .map-hints{display:none}
.wide-layout.expanded .simulation,.wide-layout.expanded .map-selection{grid-area:3 / 1 / 4 / 4;padding:5px 12px}
.expanded .simulation{justify-content:space-between}
.expanded .map-canvas{touch-action:none}
@media (max-height:345px){
  .expanded .zoom-button,.expanded .zoom-reset,.expanded .floor-button{height:30px;min-height:30px}
}
@media (orientation:landscape) and (min-width:550px){
  .navigation-layout{grid-template-columns:minmax(255px,.9fr) minmax(0,1.65fr)}
  .map-card{grid-column:2;grid-row:1 / span 2}
  .directions{grid-column:1}
}
</style>
