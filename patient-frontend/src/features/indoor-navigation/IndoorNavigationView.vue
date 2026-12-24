<template>
  <view class="navigation-page">
    <view class="navigation-heading">
      <view><text class="title">院内导航</text><view class="wing"><text>北区</text><text>门诊楼</text></view></view>
    </view>

    <view class="navigation-layout">
      <view v-if="!embedded" class="planner">
        <button class="place-field" @tap="openPicker('start')">
          <text class="dot start-dot" />
          <text class="field-label">起点</text>
          <text class="field-value" :class="{ placeholder: !start }">{{ start ? placeName(start) : '确认我的位置' }}</text>
          <image class="chevron-icon" src="/static/icons/nav/chevron-right.svg" mode="aspectFit" />
        </button>
        <button class="place-field" @tap="openPicker('end')">
          <text class="dot end-dot" />
          <text class="field-label">目的地</text>
          <text class="field-value" :class="{ placeholder: !stops.length }">{{ destinationLabel || '搜索科室或地点' }}</text>
          <image class="chevron-icon" src="/static/icons/nav/chevron-right.svg" mode="aspectFit" />
        </button>

        <LocationPicker v-if="picker" :key="picker" :locations="catalog"
          :title="picker === 'start' ? '选择您附近的地标' : '选择要前往的地点'"
          :hint="picker === 'start' ? '请对照身边的科室或地标确认起点。' : undefined"
          :selected-id="picker === 'start' ? start?.id : stops[0]?.id"
          @select="chooseLocation" @close="closePicker" />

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
          <button v-if="!flat" class="floor-button drag-mode"
            @tap="panMode = !panMode">{{ panMode ? '切换旋转' : '切换平移' }}</button>
        </view>
        <view id="indoor-map-surface" class="map-surface" @tap.stop="tapMap" @touchstart.stop="beginDrag"
          @touchmove.stop="dragMap" @touchend.stop="endMapTouch" @touchcancel.stop="cancelDrag">
          <template v-if="!overlayOpen">
          <!-- #ifdef MP-WEIXIN -->
          <canvas v-if="flat" id="indoor-map" type="2d" class="map-canvas native-map-canvas" :disable-scroll="true"
            @touchstart.stop="beginDrag" @touchmove.stop="dragMap" @touchend.stop="endMapTouch" @touchcancel.stop="cancelDrag" />
          <canvas v-else id="indoor-webgl" type="webgl" class="map-canvas native-map-canvas" :disable-scroll="true"
            @touchstart.stop="beginDrag" @touchmove.stop="dragMap" @touchend.stop="endMapTouch" @touchcancel.stop="cancelDrag" />
          <!-- #endif -->
          <!-- #ifndef MP-WEIXIN -->
          <canvas v-if="flat" canvas-id="indoor-map" class="map-canvas" :disable-scroll="true" />
          <view v-else id="indoor-webgl" class="map-canvas" />
          <!-- #endif -->
          </template>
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
            <text class="map-hint">{{ flat || panMode ? '拖动平移，双指缩放' : '单指旋转/俯仰，双指平移/缩放' }}</text>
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
          <text class="sim-title">{{ feedback || '从 ' + (start ? placeName(start) : '请选择起点') + ' 到 ' + (destinationLabel || '请选择目的地') }}</text>
          <button v-if="!feedback" class="play" @tap="buildRoute">规划路线</button>
        </view>
        <view v-else-if="route && !selected" class="simulation">
          <view class="sim-info">
            <text class="sim-title">{{ simulationTitle }}</text>
            <view class="track" role="progressbar" aria-label="导航进度" :aria-valuenow="Math.round(displayProgress * 100)" aria-valuemin="0" aria-valuemax="100"><view class="progress" :style="{ width: displayProgress * 100 + '%' }" /></view>
          </view>
          <button v-if="embedded" class="play" :disabled="simulationDisabled" @tap="restartExamSimulation">{{ simulationStarted ? '重新模拟' : '开始模拟' }}</button>
          <template v-else>
            <button v-if="progress > 0 && progress < 1" class="restart" @tap="rewind">重置</button>
            <button class="play" :disabled="!running && !flat && modelState !== 'ready'"
              @tap="playPause">{{ running ? '暂停' : progress >= 1 ? '重新模拟' : progress ? '继续' : '模拟导航' }}</button>
          </template>
        </view>
        <view v-if="selected && !embedded" class="map-selection">
          <button class="close-selection" aria-label="关闭" @tap="selected = undefined"><image class="icon-close" src="/static/icons/nav/close.svg" mode="aspectFit" /></button><text class="selection-name">{{ placeName(selected) }}</text>
          <text v-if="selected.navigable === false" class="selection-zone">{{ zones[selected.zone].name }}，仅显示位置</text>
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
            <view class="step-marker origin-marker"><image class="step-icon" src="/static/icons/nav/flag-start.svg" mode="aspectFit" aria-label="起点" /></view>
            <text class="step-text">{{ placeName(start) }}出发</text>
            <view class="step-floor"><text>{{ start.floor }}F</text><image class="step-chevron" src="/static/icons/nav/chevron-right.svg" mode="aspectFit" /></view>
          </button>
          <button v-for="(step, index) in route.steps" :key="index" class="direction-step"
            @tap="showFloor(step.to)"
          >
            <view class="step-marker" :class="{ transfer: step.kind !== 'walk' }"><text v-if="step.kind === 'walk'">{{ index + 1 }}</text><image v-else class="step-icon" src="/static/icons/nav/transfer.svg" mode="aspectFit" aria-label="换层" /></view>
            <view class="step-text">
              <text>{{ step.kind === 'walk' ? '步行至' + step.name : (step.kind === 'elevator' ? '乘电梯' : '走楼梯') + '至 ' + step.to + 'F' }}</text>
              <text class="step-note">{{ step.kind === 'walk' ? '约 ' + Math.round(step.distance) + ' 米' : step.from + 'F 至 ' + step.to + 'F' }}</text>
            </view>
            <view class="step-floor"><text>{{ step.to }}F</text><image class="step-chevron" src="/static/icons/nav/chevron-right.svg" mode="aspectFit" /></view>
          </button>
        </template>
        <text v-else class="empty-directions">确认你所在的位置，再选择要去的地点。</text>
      </view>
    </view>
    <view class="source">
      <button class="source-toggle" :aria-expanded="sourceExpanded" @tap="sourceExpanded = !sourceExpanded">
        <text>地图说明</text><view class="source-toggle-state" aria-hidden="true"><text>{{ sourceExpanded ? '收起' : '展开' }}</text><image class="source-chevron" :src="sourceExpanded ? '/static/icons/nav/chevron-up.svg' : '/static/icons/nav/chevron-down.svg'" mode="aspectFit" /></view>
      </button>
      <view v-if="sourceExpanded" class="source-details">
        <text>浅棕色短线为门洞，蓝色标记为换层点。功能分区与房间标注用于演示，以现场标识为准。</text>
        <text>West Riverside Hospital IFC Models，由 W. Solihin 提供，收录于奥克兰大学 OpenIFC Model Repository。本项目作了楼层裁切与导航标注。</text>
        <text selectable>模型来源：https://openifcmodel.cs.auckland.ac.nz/</text>
        <text selectable>许可：CC BY 3.0</text>
        <text selectable>https://creativecommons.org/licenses/by/3.0/</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import LocationPicker from './LocationPicker.vue'
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onReady, onResize, onUnload, onHide, onShow } from '@dcloudio/uni-app'
import { simulationFrame } from '@/features/indoor-navigation/simulation'
import { clampZoom, createMapGesture, maxMapZoom } from '@/features/indoor-navigation/map-gesture'
import { areaLabels, floors, roomById, zones } from '@/features/indoor-navigation/layout'
import type { Position, Room } from '@/features/indoor-navigation/layout'
import { getNavigationLocations, getNavigationPath } from './api'
import type { Route, TravelMode } from '@/features/indoor-navigation/types'
import { cameraBounds, drawFloor, hitRoom, planPan } from '@/features/indoor-navigation/map-view'
import type { Camera } from '@/features/indoor-navigation/map-view'
// #ifdef H5 || MP-WEIXIN
import { createWebglView } from '@/features/indoor-navigation/map-view'
// #endif
import type { createWebglView as CreateWebglView } from '@/features/indoor-navigation/map-view'

const sourceExpanded = ref(false)
const props = defineProps<{ embedded?: boolean; examRoute?: Route; examPosition?: Position; examProgress?: number; simulationStarted?: boolean; overlayOpen?: boolean; simulationDisabled?: boolean; examStart?: string; examTarget?: string; examStartName?: string; examTargetName?: string; examLocations?: {id:string;name:string;floor:number;x:number;z:number}[] }>()
const emit = defineEmits<{ (event: 'restart-simulation'): void }>()
const mapOwner = getCurrentInstance()?.proxy
function mapQuery() {
  const query = uni.createSelectorQuery()
  return mapOwner ? query.in(mapOwner) : query
}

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
const mode = ref<TravelMode>('auto')
const start = ref<Room>()
const stops = ref<Room[]>([])
// Embedded task markers come from server path coordinates and display metadata.
function updateExamMarkers() {
  if (!props.embedded) return
  if (!props.examRoute?.points.length) { start.value=undefined;stops.value=[];return }
  const points = props.examRoute.points
  function marker(id:string|undefined,name:string|undefined,point:typeof points[number]):Room {
    return { ...point,id:id || '',name:name || '',code:'',aliases:[],bounds:[point.x,point.z,point.x,point.z],zone:'service' }
  }
  start.value=marker(props.examStart,props.examStartName,points[0])
  stops.value=[marker(props.examTarget,props.examTargetName,points[points.length-1])]
}
watch(() => [props.examRoute, props.examStart, props.examTarget, props.examStartName, props.examTargetName], updateExamMarkers, { immediate:true })
const selected = ref<Room>()
const planning = ref(props.embedded === true)
const notice = ref('')
const mapUnavailable = ref(false)
const modelState = ref<'loading' | 'ready' | 'error'>('loading')

const catalog=ref<Room[]>([])
const catalogVersion=ref<string|null>(null)
const ordinaryRoute=ref<Route>()
let routeRequest=0
function displayRoom(location:{id:string;name:string;floor:number;x:number;z:number}):Room {
  return {...location,code:location.id,aliases:[],zone:'service',bounds:[location.x,location.z,location.x,location.z]}
}
function useCatalog(locations:{id:string;name:string;floor:number;x:number;z:number}[]) {
  catalog.value=locations.map(displayRoom)
  // Static objects supply building geometry only. All visible business labels come from the API.
  const names=new Map(locations.map(location=>[location.id,location.name]))
  for(const room of roomById.values()) room.name=names.get(room.id) || ''
  redraw()
}
watch(()=>props.examLocations, locations=>{if(props.embedded && locations)useCatalog(locations)})
async function loadCatalog(){
  if(props.embedded)return
  try { const data=await getNavigationLocations();catalogVersion.value=data.navigation_cost_version;useCatalog(data.locations);notice.value='' }
  catch(error){notice.value=error instanceof Error?error.message:'地点加载失败，请稍后重试'}
}
async function loadServerRoute(){
  const request=++routeRequest
  if(props.embedded || !start.value || !stops.value.length)return
  notice.value='正在获取路线…';ordinaryRoute.value=undefined
  try {
    const combined:Route={points:[],steps:[],walking:0}
    let origin=start.value.id
    for(const target of stops.value){
      const leg=await getNavigationPath(origin,target.id,catalogVersion.value,mode.value)
      const offset=Math.max(0,combined.points.length-1)
      combined.points.push(...(combined.points.length?leg.points.slice(1):leg.points))
      combined.steps.push(...leg.steps.map(step=>({...step,endIndex:step.endIndex+offset})))
      combined.walking+=leg.walking;origin=target.id
    }
    if(request!==routeRequest)return
    ordinaryRoute.value=combined;notice.value=''
  }catch(error){if(request===routeRequest)notice.value=error instanceof Error?error.message:'路线加载失败，请重试'}
}
const floorName = computed(() => floors.find(item => item.id === floor.value)?.name)
const floorLegend = computed(() => areaLabels(floor.value))
const destinationLabel = computed(() => stops.value.map(placeName).join('、'))
const route = computed(() => props.embedded ? props.examRoute ?? null : (planning.value ? ordinaryRoute.value ?? null : null))
const routeFloors = computed(() => new Set(route.value?.points.map(point => point.floor)))
const feedback = computed(() => notice.value || (planning.value && !route.value ? '所选方式无法到达，请更换跨楼层方式。' : ''))

const expanded = ref(false)
const landscape = ref(false)
const panX = ref(0)
const panY = ref(0)
const running = ref(false)
const progress = ref(0)
const displayProgress = computed(() => props.embedded ? props.examProgress ?? 0 : progress.value)
const frame = computed(() => {
  if (!route.value?.points.length) return undefined
  if (props.embedded) return props.examPosition ? { ...simulationFrame(route.value, displayProgress.value), position: props.examPosition } : undefined
  return progress.value ? simulationFrame(route.value, progress.value) : undefined
})
watch(() => props.examPosition, position => { if (props.embedded && position) floor.value = position.floor })
const simulationTitle = computed(() => {
  if (props.embedded && !props.simulationStarted) return '点击开始模拟'
  if (props.embedded) return displayProgress.value >= 1 ? '已到达路线终点' : '模拟患者位置 · ' + Math.round(displayProgress.value * 100) + '%'
  if (progress.value >= 1) return '路线演示结束，请确认实际位置'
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
}

function followPatient() {
  full.value = false
  selected.value = undefined
  resetView()
  floor.value = props.examPosition?.floor ?? start.value?.floor ?? 1
}

function restartExamSimulation() {
  if (props.simulationDisabled) return
  followPatient()
  emit('restart-simulation')
}

function placeName(room: Room) {
  return `${room.floor}F ${room.name}`
}

function openPicker(kind: Picker) {
  pause()
  picker.value = kind
}

function closePicker() {
  picker.value = undefined
}

function setPlaces(kind: Picker, places: Room[]) {
  routeRequest++
  notice.value = ''
  rewind()
  planning.value = false
  if (kind === 'start') start.value = places[0]
  else stops.value = places
  closePicker()
  showFloor(places[0].floor)
}

function chooseLocation(id: string) {
  const room = catalog.value.find(location => location.id === id)
  if (picker.value && room) setPlaces(picker.value, [room])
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
  void loadServerRoute()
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
  if (props.embedded) return
  room=catalog.value.find(item=>item.id===room?.id)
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
  if (props.embedded) return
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

watch(() => props.examRoute, () => { if (props.embedded) { rewind(); followPatient() } })
watch(mode, () => {rewind();if(planning.value)void loadServerRoute()})
watch(floor, () => { if (!flat.value) loadModel() })
// Native canvases must be removed while a page dialog is open. Layout-only
// changes resize the existing renderer: a native canvas cannot be scoped twice.
watch([expanded, landscape], () => nextTick(mountMap))
watch([flat, () => props.overlayOpen], () => {
  releaseMap()
  modelState.value = 'loading'
  if (!props.overlayOpen) nextTick(mountMap)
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

let ordinarySelection: { start: Room | undefined; stops: Room[]; planning: boolean; floor: number; progress: number } | undefined
watch(() => props.embedded, embedded => {
  pause(); routeRequest++; selected.value=undefined; closePicker()
  let restoredProgress=0, restoredFloor=1
  if(embedded){
    ordinarySelection={start:start.value,stops:stops.value,planning:planning.value,floor:floor.value,progress:progress.value}
    updateExamMarkers()
    restoredFloor=props.examPosition?.floor ?? start.value?.floor ?? 1
    followPatient()
  }else{
    start.value=ordinarySelection?.start; stops.value=ordinarySelection?.stops || []
    planning.value=ordinarySelection?.planning || false
    restoredProgress=ordinarySelection?.progress || 0;restoredFloor=ordinarySelection?.floor || 1
    if(!catalog.value.length)void loadCatalog()
  }
  rewind();progress.value=restoredProgress;floor.value=restoredFloor
  nextTick(()=>fitScreen())
})
defineExpose({ pause, refresh: loadCatalog })
onMounted(() => {
  if(props.embedded){if(props.examLocations)useCatalog(props.examLocations);followPatient()}else void loadCatalog()
  nextTick(()=>fitScreen())
})
onUnmounted(() => { pause(); routeRequest++; active=false; releaseMap() })
onShow(() => {if(!props.embedded)void loadCatalog()})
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
.navigation-page{box-sizing:border-box;max-width:1140px;margin:0 auto;padding:20px 16px calc(24px + env(safe-area-inset-bottom));color:var(--yn-ink);font-size:14px;line-height:1.45}
.navigation-heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
.title{font-size:21px;line-height:1.3;font-weight:800}
.navigation-layout{display:grid;gap:12px;align-items:start}
.planner,.map-card,.directions{min-width:0;border:1px solid var(--yn-line);background:var(--yn-paper)}
.planner{padding:8px 12px 12px;border-radius:var(--yn-radius-card)}
.navigation-page button{box-sizing:border-box;display:flex;align-items:center;min-width:0;margin:0;padding:0;border:0;background:none;color:inherit;font:inherit;line-height:1.25;text-align:left}
.navigation-page button::after{border:0}
.navigation-page button:focus-visible{outline:2px solid var(--patient-primary);outline-offset:2px}
.navigation-page .place-field{width:100%;min-height:45px;gap:9px;padding:0 6px;font-size:14px}
.place-field+.place-field{border-top:1px solid var(--yn-line)}
.dot{flex:0 0 9px;height:9px;border-radius:50%}
.start-dot{background:#cc4449}.end-dot{background:var(--patient-primary)}
.field-label{width:44px;flex-shrink:0;color:var(--yn-muted);font-size:13px}
.field-value{flex:1;font-size:15px;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:600}
.field-value.placeholder{color:var(--yn-muted);font-weight:400}
.chevron-icon{width:16px;height:16px;flex-shrink:0}
.planner-actions{display:flex;flex-wrap:wrap;align-items:stretch;gap:8px;margin-top:8px}
.modes{display:flex;flex:1;align-items:stretch;min-height:42px;background:var(--yn-neutral);border-radius:6px;padding:3px}
.navigation-page .mode{justify-content:center;flex:1;padding:0 7px;white-space:nowrap;font-size:13px;color:var(--yn-muted);border-radius:6px}
.navigation-page .mode.active{background:var(--yn-paper);color:var(--patient-primary-dark);font-weight:700;box-shadow:var(--yn-edge)}
.navigation-page .plan-button{justify-content:center;min-height:42px;padding:0 13px;border-radius:6px;background:var(--patient-primary);color:var(--yn-paper);font-size:15px;font-weight:700;white-space:nowrap}
.navigation-page .plan-button[disabled]{background:var(--yn-neutral);color:var(--yn-muted)}
.navigation-page .chip{justify-content:center;min-height:36px;padding:0 9px;border-radius:6px;background:var(--yn-neutral);color:var(--patient-primary-dark);font-size:12px;white-space:nowrap}
.navigation-page .chip.active{background:var(--yn-teal-light);color:var(--patient-primary-dark);font-weight:700}
.empty-directions{color:var(--yn-muted);font-size:13px}
.feedback{display:block;margin-top:8px;color:#96413c;font-size:13px}
.map-card{overflow:hidden;border-radius:var(--yn-radius-card);background:var(--yn-neutral);border-color:var(--yn-line)}
.map-header,.map-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px}
.map-title{display:flex;align-items:baseline;gap:8px;min-width:0}
.floor-number{font-size:22px;font-weight:750;line-height:1}
.floor-name{font-size:12px;color:var(--yn-muted)}
.navigation-page .view-toggle{min-height:36px;padding:0 10px;border:1px solid var(--yn-line);border-radius:6px;background:var(--yn-paper);font-size:12px;color:var(--patient-primary-dark);white-space:nowrap}
.floor-switch{display:flex;flex-wrap:wrap;gap:5px;padding:0 12px 8px}
.navigation-page .drag-mode{margin-left:auto;padding:0 6px;font-size:12px}
.navigation-page .floor-button{justify-content:center;gap:4px;min-width:43px;min-height:36px;border-radius:8px;background:var(--yn-paper);color:var(--yn-muted);font-size:13px}
.navigation-page .floor-button.active{background:var(--patient-primary);color:white;font-weight:700}
.floor-route-dot{width:5px;height:5px;border-radius:50%;background:var(--patient-primary)}
.floor-button.active .floor-route-dot{background:#fff}
.map-surface{position:relative;overflow:hidden;height:296px;height:clamp(258px,77vw,410px);background:var(--yn-neutral);touch-action:none}
.zone-legend{display:flex;flex-wrap:wrap;gap:5px 11px;padding:5px 12px 9px}
.zone-key{display:flex;align-items:center;gap:4px;color:var(--yn-muted);font-size:12px;white-space:nowrap}
.zone-swatch{box-sizing:border-box;width:10px;height:10px;border:1px solid;border-radius:2px}
.selection-zone{font-size:12px;color:var(--yn-muted)}
.map-canvas{position:absolute;top:0;right:0;bottom:0;left:0;display:block;width:100%;height:100%;touch-action:none}
.native-map-canvas{position:relative;top:auto;right:auto;bottom:auto;left:auto}
.map-error{position:absolute;top:50%;left:10px;right:10px;text-align:center;color:var(--yn-muted);font-size:13px}
.model-message{position:absolute;top:0;right:0;bottom:0;left:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;padding:16px;text-align:center;font-size:13px;color:var(--yn-muted);background:var(--yn-neutral)}
.result-count{display:block;padding:4px 0;color:var(--yn-muted);font-size:12px}
.zoom-value{align-self:center;color:var(--yn-muted);font-size:12px;font-variant-numeric:tabular-nums}
.map-footer{padding-top:0}
.map-hint{color:var(--yn-muted);font-size:12px}
.zoom-controls{display:flex;flex-shrink:0;gap:4px}
.navigation-page .zoom-button,.navigation-page .zoom-reset{justify-content:center;min-width:34px;height:36px;border-radius:6px;background:var(--yn-paper);font-size:17px;color:var(--patient-primary-dark)}
.navigation-page .zoom-button[disabled]{color:#7c9289}
.navigation-page .zoom-reset{padding:0 5px;font-size:12px}
.map-selection{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 12px 11px;border-top:1px solid var(--yn-line);background:var(--yn-neutral)}
.selection-name{flex:1;min-width:76px;font-size:14px;font-weight:700}
.directions{padding:13px 13px 10px;border-radius:var(--yn-radius-card)}
.directions-heading{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:6px}
.directions-title{font-size:18px;font-weight:750}
.summary{font-size:12px;color:var(--patient-primary);font-weight:700}
.empty-directions{display:block;padding:5px 0 3px;line-height:1.6}
.navigation-page .direction-step{width:100%;min-height:46px;gap:8px;padding:5px 1px;border-top:1px solid var(--yn-line)}
.step-marker{display:flex;justify-content:center;align-items:center;flex:0 0 23px;height:23px;border-radius:50%;background:var(--yn-teal-light);color:var(--patient-primary-dark);font-size:12px;font-weight:700}.step-icon{width:13px;height:13px}
.step-marker.origin-marker{background:#fae8e7;color:#9f383a}
.step-marker.transfer{background:#e1edf5;color:#2c5b77}
.step-text{flex:1;min-width:0;font-size:15px;font-weight:600}
.step-note{display:block;margin-top:2px;color:var(--yn-muted);font-size:12px;font-weight:400}
.step-floor{display:flex;align-items:center;gap:2px;color:var(--patient-primary-dark);font-size:12px;white-space:nowrap}.step-chevron{width:12px;height:12px;flex-shrink:0}
@media (min-width: 760px){
  .navigation-page{padding:24px}
  .navigation-layout{grid-template-columns:minmax(265px,0.85fr) minmax(0,1.6fr)}
  .map-card{grid-column:2;grid-row:1 / span 2}
  .directions{grid-column:1}
  .map-surface{height:370px}
}
.wing{display:flex;gap:6px;font-size:13px;color:var(--yn-muted);margin-top:3px}
.source{margin:16px 4px 0;color:var(--yn-muted);font-size:12px;line-height:1.65;overflow-wrap:anywhere}
.source text{display:block}
.map-title{flex:1}
.navigation-page .expand-button{color:var(--patient-primary-dark);background:var(--yn-teal-light)}
.simulation{display:flex;align-items:center;gap:10px;border-top:1px solid var(--yn-line);background:var(--yn-teal-light);color:var(--yn-ink);padding:11px 14px}
.sim-info{flex:1;min-width:0}
.sim-title{font-weight:600;font-size:14px}
.track{height:4px;border-radius:3px;background:var(--yn-teal-border);margin-top:8px;overflow:hidden}
.progress{height:100%;background:var(--patient-primary)}
.navigation-page .play{flex-shrink:0;background:var(--patient-primary);color:#fff;padding:0 15px;min-height:40px;border-radius:6px;font-size:14px;font-weight:700}
.navigation-page .play[disabled]{background:var(--yn-neutral);color:var(--yn-muted)}
.navigation-page .restart{color:var(--patient-primary-dark);font-size:13px;min-height:40px}
.navigation-page .close-selection{justify-content:center;width:36px;height:36px;padding:0}.icon-close{width:18px;height:18px}
.map-card.expanded{display:flex;flex-direction:column;position:fixed;left:0;right:0;bottom:0;top:var(--window-top,0px);z-index:99;border:0;border-radius:0;padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.expanded .map-surface{flex:1;min-width:0;min-height:0;height:auto;touch-action:none}
.map-card.expanded.wide-layout{display:grid;grid-template-columns:84px minmax(0,1fr) 70px;grid-template-rows:minmax(0,1fr) auto auto}
.wide-layout.expanded .map-surface{grid-area:1 / 2}
.wide-layout.expanded .zone-legend{grid-area:2 / 1 / 3 / 4;justify-content:center}
.wide-layout.expanded .map-header{grid-area:1 / 1;flex-direction:column;justify-content:flex-start;align-items:flex-start;padding:12px 8px;gap:6px}
.wide-layout.expanded .view-toggle{padding:0 5px}
.wide-layout.expanded .map-title{flex:none;flex-direction:column;gap:2px}
.wide-layout.expanded .floor-switch{grid-area:1 / 3;flex-direction:column;padding:8px;align-self:start}
.wide-layout.expanded .drag-mode{margin-left:0;padding:0}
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
.source-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:36px;padding:6px 0;background:transparent;color:var(--yn-muted);font-size:12px;line-height:1.5;text-align:left}
.source-toggle::after{border:0}.source-toggle-state{display:flex;align-items:center;gap:3px;flex-shrink:0}.source-chevron{width:14px;height:14px;flex-shrink:0}
.source-details{display:flex;flex-direction:column;gap:6px;padding:6px 0 4px;font-size:12px;line-height:1.7;overflow-wrap:anywhere}
</style>
