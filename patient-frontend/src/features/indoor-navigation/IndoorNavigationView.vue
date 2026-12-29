<template>
  <view class="navigation-page">
    <view class="navigation-heading">
      <view><text class="title">院内导航</text><view class="wing"><text>北区</text><text>门诊楼</text></view></view>
    </view>

    <view class="navigation-layout">
      <view v-if="!embedded" class="planner">
        <button class="nav-control place-field" @tap="openPicker('start')">
          <text class="dot start-dot" />
          <text class="field-label">起点</text>
          <text class="field-value" :class="{ placeholder: !start }">{{ start ? placeName(start) : '确认我的位置' }}</text>
          <image class="chevron-icon" src="/static/icons/nav/chevron-right.svg" mode="aspectFit" />
        </button>
        <button class="nav-control place-field" @tap="openPicker('end')">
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
            <button v-for="option in modes" :key="option.id" class="nav-control mode"
              :class="{ active: mode === option.id }" :aria-pressed="mode === option.id"
              @tap="mode = option.id"
            >{{ option.label }}</button>
          </view>
          <button class="nav-control plan-button" :disabled="!start || !stops.length" @tap="buildRoute" :class="{ 'is-disabled': !start || !stops.length }">规划路线</button>
        </view>
        <text v-if="feedback" class="feedback" role="status">{{ feedback }}</text>
      </view>

      <view class="map-card" :class="{ expanded, 'wide-layout': landscape }">
        <view class="map-header">
          <view class="map-title">
            <text class="floor-number">{{ floor }}F</text>
            <text class="floor-name">{{ floorName }}</text>
          </view>
          <button class="nav-control view-toggle expand-button" @tap="toggleFullscreen">{{ expanded ? '退出全屏' : '全屏' }}</button>
          <button class="nav-control view-toggle" @tap="flat = !flat">{{ flat ? '切换 3D' : '切换平面' }}</button>
        </view>
        <view class="floor-switch" aria-label="切换楼层">
          <button
            v-for="item in floors" :key="item.id" class="nav-control floor-button"
            :class="{ active: floor === item.id }" :aria-pressed="floor === item.id" @tap="showFloor(item.id)"
          >
            {{ item.id }}F<text v-if="routeFloors.has(item.id)" class="floor-route-dot" />
          </button>
          <button class="nav-control floor-button" :aria-pressed="full" @tap="toggleExtent">{{ full ? '路线区' : '全楼层' }}</button>
          <button v-if="!flat" class="nav-control floor-button drag-mode"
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
            <button v-if="modelState === 'error'" class="nav-control view-toggle" @tap.stop="switchToPlan">查看平面</button>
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
            <button aria-label="缩小地图" class="nav-control zoom-button" :disabled="zoom <= 1" @tap="changeZoom(-1)" :class="{ 'is-disabled': zoom <= 1 }">−</button>
            <button aria-label="放大地图" class="nav-control zoom-button" :disabled="zoom >= maxMapZoom" @tap="changeZoom(1)" :class="{ 'is-disabled': zoom >= maxMapZoom }">＋</button>
            <text class="zoom-value">{{ Math.round(zoom * 100) }}%</text>
            <button class="nav-control zoom-reset" @tap="resetView">复位</button>
          </view>
        </view>
        <view v-if="expanded && !route && !selected" class="simulation">
          <text class="sim-title">{{ feedback || '从 ' + (start ? placeName(start) : '请选择起点') + ' 到 ' + (destinationLabel || '请选择目的地') }}</text>
          <button v-if="!feedback" class="nav-control play" @tap="buildRoute">规划路线</button>
        </view>
        <view v-else-if="route && !selected" class="simulation">
          <view class="sim-info">
            <text class="sim-title">{{ simulationTitle }}</text>
            <view class="track" role="progressbar" aria-label="导航进度" :aria-valuenow="Math.round(displayProgress * 100)" aria-valuemin="0" aria-valuemax="100"><view class="progress" :style="{ width: displayProgress * 100 + '%' }" /></view>
          </view>
          <button v-if="embedded" class="nav-control play" :disabled="simulationDisabled" @tap="restartExamSimulation" :class="{ 'is-disabled': simulationDisabled }">{{ simulationStarted ? '重新模拟' : '开始模拟' }}</button>
          <template v-else>
            <button v-if="progress > 0 && progress < 1" class="nav-control restart" @tap="rewind">重置</button>
            <button class="nav-control play" :disabled="!running && !flat && modelState !== 'ready'"
              @tap="playPause" :class="{ 'is-disabled': !running && !flat && modelState !== 'ready' }">{{ running ? '暂停' : progress >= 1 ? '重新模拟' : progress ? '继续' : '模拟导航' }}</button>
          </template>
        </view>
        <view v-if="selected" class="map-selection" aria-label="地点信息">
          <view class="selection-heading">
            <text class="selection-name">{{ selected.name }}</text>
            <text class="selection-floor">{{ selected.floor }}楼</text>
            <button class="nav-control close-selection" aria-label="关闭地点信息" @tap="selected = undefined"><image class="icon-close" src="/static/icons/nav/close.svg" mode="aspectFit" /></button>
          </view>
          <text class="selection-description">{{ selectedDescription }}</text>
          <text v-if="knowledgeLoading" class="selection-zone">正在加载服务信息…</text>
          <view v-for="article in selectedKnowledge" :key="article.id" class="selection-knowledge">
            <text class="selection-knowledge-label">{{ article.category === 'SERVICE_HOURS' ? '服务时间' : '地点指引' }}</text>
            <text class="selection-description">{{ article.answer }}</text>
            <text class="selection-zone">{{ article.demo ? '演示资料 · ' : '' }}来源：{{ article.source_title }}{{ article.campus ? '（' + article.campus + '）' : '' }}</text>
          </view>
          <text v-if="knowledgeUnavailable" class="selection-zone">服务信息暂不可用，请以现场公示为准。</text>
          <text v-if="embedded" class="selection-zone">检查目的地由检查安排确定。</text>
          <text v-else-if="selected.navigable === false" class="selection-zone">{{ zones[selected.zone].name }}，仅显示位置</text>
          <view v-else class="selection-actions">
            <button class="nav-control chip" @tap="useSelected('start')">设为起点</button>
            <button class="nav-control selection-destination" @tap="useSelected('end')">设为目的地</button>
          </view>
        </view>
      </view>

      <view class="directions">
        <view class="directions-heading">
          <text class="directions-title">路线指引</text>
          <text v-if="route" class="summary">步行约 {{ Math.round(route.walking) }} 米</text>
        </view>
        <template v-if="route && start">
          <button class="nav-control direction-step" @tap="showFloor(start.floor)">
            <view class="step-marker origin-marker"><image class="step-icon" src="/static/icons/nav/flag-start.svg" mode="aspectFit" aria-label="起点" /></view>
            <text class="step-text">{{ placeName(start) }}出发</text>
            <view class="step-floor"><text>{{ start.floor }}F</text><image class="step-chevron" src="/static/icons/nav/chevron-right.svg" mode="aspectFit" /></view>
          </button>
          <button v-for="(step, index) in route.steps" :key="index" class="nav-control direction-step"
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
      <button class="nav-control source-toggle" :aria-expanded="sourceExpanded" @tap="sourceExpanded = !sourceExpanded">
        <text class="source-text">地图说明</text><view class="source-toggle-state" aria-hidden="true"><text class="source-text">{{ sourceExpanded ? '收起' : '展开' }}</text><image class="source-chevron" :src="sourceExpanded ? '/static/icons/nav/chevron-up.svg' : '/static/icons/nav/chevron-down.svg'" mode="aspectFit" /></view>
      </button>
      <view v-if="sourceExpanded" class="source-details">
        <text class="source-text">红点仅表示路线演示进度，不是真实位置，不作为报到条件。地图失败时仍可独立扫码。</text>
        <text class="source-text">浅棕色短线为门洞，蓝色标记为换层点。功能分区与房间标注用于演示，以现场标识为准。</text>
        <text class="source-text">West Riverside Hospital IFC Models，由 W. Solihin 提供，收录于奥克兰大学 OpenIFC Model Repository。本项目作了楼层裁切与导航标注。</text>
        <text class="source-text" selectable>模型来源：https://openifcmodel.cs.auckland.ac.nz/</text>
        <text class="source-text" selectable>许可：CC BY 3.0</text>
        <text class="source-text" selectable>https://creativecommons.org/licenses/by/3.0/</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import LocationPicker from './LocationPicker.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onReady, onResize, onUnload, onHide, onShow } from '@dcloudio/uni-app'
import { simulationFrame } from '@/features/indoor-navigation/simulation'
import { maxMapZoom } from '@/features/indoor-navigation/map-gesture'
import { areaLabels, floors, zones } from '@/features/indoor-navigation/layout'
import type { Position, Room } from '@/features/indoor-navigation/layout'
import { getNavigationLocations, getNavigationPath } from './api'
import type { NavigationDirectory, NavigationLocation } from './api'
import type { Route, TravelMode } from '@/features/indoor-navigation/types'
import { useIndoorMap } from './useIndoorMap'
import { usePlaceKnowledge } from './usePlaceKnowledge'

const sourceExpanded = ref(false)
const props = defineProps<{ embedded?: boolean; examRoute?: Route; examPosition?: Position; examProgress?: number; simulationStarted?: boolean; overlayOpen?: boolean; simulationDisabled?: boolean; examStart?: string; examTarget?: string; examStartName?: string; examTargetName?: string; examLocations?: {id:string;name:string;floor:number;x:number;z:number}[] }>()
const emit = defineEmits<{
  (event: 'restart-simulation'): void
  (event: 'selection-change', selection: { startId: string; targetId: string }): void
}>()

type Picker = 'start' | 'end'
const modes: { id: TravelMode; label: string }[] = [
  { id: 'auto', label: '推荐' }, { id: 'elevator', label: '电梯' }, { id: 'stairs', label: '楼梯' },
]
const floor = ref(1)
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
const { selectedDescription, selectedKnowledge, knowledgeLoading, knowledgeUnavailable } = usePlaceKnowledge(selected)
const planning = ref(props.embedded === true)
const notice = ref('')

const catalog=ref<Room[]>([])
const catalogVersion=ref<string|null>(null)
const ordinaryRoute=ref<Route>()
let routeRequest=0
let catalogRequest=0
function displayRoom(location:NavigationLocation):Room {
  return {...location,code:location.id,aliases:location.aliases || [],zone:'service',bounds:[location.x,location.z,location.x,location.z]}
}
function useCatalog(locations:{id:string;name:string;floor:number;x:number;z:number}[]) {
  catalog.value=locations.map(displayRoom)
  redraw()
}
watch(()=>props.examLocations, locations=>{if(props.embedded && locations)useCatalog(locations)})
async function loadCatalog(){
  if(props.embedded)return
  const request=++catalogRequest
  try {
    const data=await getNavigationLocations()
    if(request!==catalogRequest || props.embedded)return
    catalogVersion.value=data.navigation_cost_version;useCatalog(data.locations);notice.value=''
  }
  catch(error){if(request===catalogRequest)notice.value=error instanceof Error?error.message:'地点加载失败，请稍后重试'}
}
async function loadServerRoute(revealMap = false){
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
    if(revealMap) await revealRouteMap(() => request === routeRequest)
  }catch(error){if(request===routeRequest)notice.value=error instanceof Error?error.message:'路线加载失败，请重试'}
}
const floorName = computed(() => floors.find(item => item.id === floor.value)?.name)
const floorLegend = computed(() => areaLabels(floor.value))
const destinationLabel = computed(() => stops.value.map(placeName).join('、'))
const route = computed(() => props.embedded ? props.examRoute ?? null : (planning.value ? ordinaryRoute.value ?? null : null))
const routeFloors = computed(() => new Set(route.value?.points.map(point => point.floor)))
const feedback = computed(() => notice.value || (planning.value && !route.value ? '所选方式无法到达，请更换跨楼层方式。' : ''))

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
  if (props.embedded) return displayProgress.value >= 1 ? '已到达路线终点' : '模拟患者位置 ' + Math.round(displayProgress.value * 100) + '%'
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

function setDestination(id: string, directory: NavigationDirectory, originId?: string) {
  if (props.embedded || !directory.locations.some(location => location.id === id)) return false
  catalogRequest++
  catalogVersion.value = directory.navigation_cost_version
  useCatalog(directory.locations)
  start.value = catalog.value.find(location => location.id === (originId || start.value?.id))
  const destination = catalog.value.find(location => location.id === id)!
  setPlaces('end', [destination])
  ordinaryRoute.value = undefined
  notice.value = start.value ? '目的地已设置，请点击规划路线。' : '目的地已设置，请先确认您当前的位置。'
  return true
}

function openDestinationPicker() {
  if (!props.embedded) openPicker('end')
}

function openOriginPicker() {
  if (!props.embedded) openPicker('start')
}

function setOrigin(id: string, directory: NavigationDirectory) {
  if (props.embedded || !directory.locations.some(location => location.id === id)) return false
  catalogRequest++
  catalogVersion.value = directory.navigation_cost_version
  useCatalog(directory.locations)
  stops.value = stops.value.map(stop => catalog.value.find(location => location.id === stop.id)).filter((room): room is Room => Boolean(room))
  setPlaces('start', [catalog.value.find(location => location.id === id)!])
  ordinaryRoute.value = undefined
  notice.value = stops.value.length ? '当前位置已设置，请核对目的地后规划路线。' : '当前位置已设置，请说出或选择目的地。'
  return true
}

function chooseLocation(id: string) {
  const room = catalog.value.find(location => location.id === id)
  if (picker.value && room) setPlaces(picker.value, [room])
}

function useSelected(kind: Picker) {
  if (props.embedded || !selected.value || selected.value.navigable === false) return
  const room = selected.value
  setPlaces(kind, [room])
  notice.value = kind === 'start' ? '当前位置已设置，请核对目的地后规划路线。'
    : start.value ? '目的地已设置，请点击规划路线。' : '目的地已设置，请先确认您当前的位置。'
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
  void loadServerRoute(true)
}

const {
  expanded, landscape, flat, panMode, full, angle, tilt, zoom, panX, panY,
  mapUnavailable, modelState, changeZoom, toggleExtent, resetView, redraw, loadModel,
  switchToPlan, mountMap, beginDrag, dragMap, cancelDrag, endMapTouch, tapMap,
  fitScreen, releaseMap, deactivate, revealRouteMap,
} = useIndoorMap({
  props, route, floor, start, stops, selected, frame, catalog, picker, pause,
})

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
let ordinarySelection: { start: Room | undefined; stops: Room[]; planning: boolean; floor: number; progress: number } | undefined
watch(() => props.embedded, embedded => {
  pause(); routeRequest++; catalogRequest++; selected.value=undefined; closePicker()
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
watch([start, stops, () => props.embedded], () => {
  if (!props.embedded) emit('selection-change', { startId: start.value?.id || '', targetId: stops.value[0]?.id || '' })
}, { immediate: true })
defineExpose({ pause, refresh: loadCatalog, setDestination, setOrigin, openDestinationPicker, openOriginPicker, planRoute: buildRoute })
onMounted(() => {
  if(props.embedded){if(props.examLocations)useCatalog(props.examLocations);followPatient()}else void loadCatalog()
  nextTick(()=>fitScreen())
})
onUnmounted(() => { pause(); routeRequest++; catalogRequest++; deactivate() })
onShow(() => {if(!props.embedded)void loadCatalog()})
onReady(() => fitScreen())
onResize(fitScreen)
onHide(pause)
onUnload(() => {
  pause()
  deactivate()
})
</script>

<style scoped src="./indoor-navigation.css"></style>
