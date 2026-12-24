<template>
  <view class="journey-page">
    <view class="page-header">
      <button class="header-action" @tap="home">‹ 返回首页</button>
      <button class="header-action" :disabled="busy || !loggedIn" @tap="refreshCurrent">{{ navigationMode === 'exam' ? '刷新进度' : '刷新地点' }}</button>
    </view>
    <view class="navigation-tabs">
      <button class="nav-pill" :class="{ 'current-navigation': navigationMode === 'exam' }" @tap="setNavigationMode('exam')">检查导航</button>
      <button class="nav-pill" :class="{ 'current-navigation': navigationMode === 'normal' }" @tap="setNavigationMode('normal')">常规导航</button>
    </view>
    <view v-if="!loggedIn" class="panel"><text>登录后查看您的检查安排与导航地点</text><button @tap="login">前往小程序登录</button></view>
    <view v-show="navigationMode === 'exam'">
    <view v-if="error" class="error" role="alert">{{ error }}</view>
    <view v-if="busy && !journey" class="panel">正在读取您的检查安排…</view>
    <template v-if="journey">
      <view class="panel">
        <view class="section-title"><text class="heading">{{ stageTitle }}</text><text class="hint">已完成 {{ completedCount }} / {{ journey.tasks.length }} 项</text></view>
        <template v-if="journey.status === 'EMPTY'">
          <text v-if="!hasPending" class="hint">暂时没有待检查项目，医生开单后会显示在这里。</text>
          <template v-else><text class="hint">请选择您实际所在的位置，开始安排检查。</text>
            <button class="location" :disabled="busy" @tap="originPickerOpen = !originPickerOpen">{{ selectedLocation ? '当前位置：' + selectedLocation.name + ' · ' + selectedLocation.floor + '楼' : '选择您附近的地点' }} ›</button>
            <LocationPicker v-if="originPickerOpen" :locations="locations" title="选择您附近的地标" hint="请对照身边的科室或地标确认位置。" :selected-id="selectedLocationId" @select="selectOrigin" @close="originPickerOpen = false" />
            <button :disabled="busy || !selectedLocation" @tap="start">安排检查路线</button>
          </template>
        </template>
        <template v-else-if="journey.status === 'COMPLETED'"><text>本次检查已全部完成，您可以返回首页查看后续服务。</text><button @tap="home">返回首页</button></template>
        <template v-else-if="journey.status === 'REPLAN_REQUIRED'"><text>检查进度已保存，正在等待新的路线。</text><button :disabled="busy" @tap="replan">重新获取下一段路线</button></template>
        <template v-else-if="journey.current_task">
          <text class="destination">{{ destinationTitle }}</text>
          <text class="hint">{{ destinationFloor }} · 预计等待约 {{ Math.ceil(journey.current_task.estimated_wait_s / 60) }} 分钟，实际以现场叫号为准</text>
          <template v-if="!journey.current_task.arrived_at_ms">
            <text role="status">{{ inTarget ? '已进入检查室范围，可以签到入队。' : simulationStarted ? '尚未到达：请跟随红点前往目标检查室。' : '尚未到达：点击“开始模拟”前往检查室。' }}</text>
            <button :disabled="!canCheckIn" @tap="checkIn">{{ busy ? '处理中…' : '我已到达检查室' }}</button>
            <button v-if="inTarget || simulatedAway" class="header-action" :disabled="busy" @tap="toggleSimulatedAway">{{ simulatedAway ? '返回检查室' : '模拟离开' }}</button>
          </template>
          <template v-else><text>已到达 / 候诊中，请等待叫号并完成检查。</text><button :disabled="busy" @tap="confirmComplete">我已完成这项检查</button></template>
          <text v-if="!route && !journey.current_task.arrived_at_ms" class="hint">路线暂未加载，可点击右上角刷新重试。</text>
        </template>
      </view>
      <view v-if="journey.queue && journey.status === 'ACTIVE'" class="panel">
        <view class="section-title"><text class="heading">{{ journey.queue.location_name }}候检情况</text><text class="hint">{{ queueTime }}</text></view>
        <view class="queue-summary"><view><text class="number">{{ journey.queue.waiting_count }}</text><text>候检人数</text></view><view><text class="number">{{ journey.queue.in_service_count }}</text><text>检查中</text></view></view>
        <text v-if="journey.queue.my_position != null" class="mine">我的候检位置：第 {{ journey.queue.my_position }} 位 · 前方约 {{ Math.max(0, journey.queue.my_position - 1) }} 人候检</text>
        <text v-else class="hint">{{ journey.current_task?.arrived_at_ms ? '候检位置更新中，请关注现场叫号。' : '您尚未登记到达，确认到达后查看自己的候检位置。' }}</text>
        <text class="hint">这里只展示人数与您的位置，不展示其他患者名单。现场叫号可能按检查优先级调整。</text>
      </view>
      <view v-if="journey.tasks.length" class="panel"><text class="heading">我的检查项目</text>
        <view v-for="task in journey.tasks" :key="task.task_id" class="task"><text>{{ task.exam_name }}</text><text :class="{ mine: task.task_id === journey.current_task?.task_id }">{{ taskState(task) }}</text></view>
        <text v-if="journey.status === 'ACTIVE'" class="hint">完成当前检查后，将根据最新候检情况安排下一项。</text>
      </view>
    </template>
    </view>
    <view class="map-panel">
      <IndoorNavigation ref="navigationView" :embedded="navigationMode === 'exam'" :exam-route="route" :exam-position="patientPosition" :exam-progress="progress" :simulation-started="simulationStarted" :overlay-open="arrivalReminderOpen" :simulation-disabled="busy" :exam-start="mapStart" :exam-target="mapTarget" :exam-locations="locations" :exam-start-name="roomName(mapStart)" :exam-target-name="roomName(mapTarget)" @restart-simulation="restartSimulation" />
      <text class="map-note">红点为模拟患者位置；进入目标检查室范围后可签到入队。地图与路线仅供参考。</text>
    </view>
    <view v-if="navigationMode === 'exam' && journey?.can_restart" class="restart-row"><button class="restart-link" :disabled="busy" @tap="confirmRestart">重新开始</button></view>
    <view v-if="arrivalReminderOpen" class="arrival-overlay">
      <view class="arrival-dialog panel" role="dialog" aria-modal="true" aria-label="到达签到提醒">
        <text class="heading">已到达{{ roomName(journey?.current_task?.room_id) }}</text>
        <text role="status">{{ inTarget ? '您已进入检查室范围，现在签到加入候诊队列吗？' : '尚未到达，请返回目标检查室范围后签到。' }}</text>
        <view class="arrival-actions"><button class="header-action" @tap="arrivalReminderOpen = false">稍后再说</button><button :disabled="!canCheckIn" @tap="checkIn">{{ busy ? '签到中…' : '签到入队' }}</button></view>
      </view>
    </view>
  </view>
</template>
<script setup lang="ts">
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { computed, onUnmounted, ref, watch } from 'vue'
import { onLoad, onHide, onShow } from '@dcloudio/uni-app'
import LocationPicker from '@/features/indoor-navigation/LocationPicker.vue'
import IndoorNavigation from '@/features/indoor-navigation/IndoorNavigationView.vue'
import type { Route } from '@/features/indoor-navigation/types'
import type { Position } from '@/features/indoor-navigation/layout'
import { isWithinTarget, locationProgress, SimulatedLocationProvider } from '@/features/indoor-navigation/location-provider'
import type { LocationProvider } from '@/features/indoor-navigation/location-provider'
import { getJourney, startJourney, getExamPath, taskAction, replanJourney, restartJourney } from '@/features/exam-journey/api'
import type { Journey } from '@/features/exam-journey/api'
const navigationMode = ref<'exam'|'normal'>('exam')
const navigationView = ref<{pause?:()=>void;refresh?:()=>Promise<void>}>()
onLoad(options=>{navigationMode.value=options?.mode === 'normal' ? 'normal' : 'exam';uni.setNavigationBarTitle?.({title:'院内导航'})})
const pageVisible = ref(true)
onHide(()=>{pageVisible.value=false;arrivalReminderOpen.value=false;simulator.pause();navigationView.value?.pause?.()})
const loggedIn = ref(Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY)))
const error = ref(''), busy = ref(false)
const journey = ref<Journey>(), route = ref<Route>()
const locations = computed(() => journey.value?.locations || [])
const selectedLocationId = ref<string>()
const originPickerOpen = ref(false)
const selectedLocation = computed(() => locations.value.find(location => location.id === selectedLocationId.value))
function selectOrigin(id: string) { selectedLocationId.value = id; originPickerOpen.value = false }
const mapStart = ref(''), mapTarget = ref('')
let completionKey = ''
let arrivalKey = ''
let routeKey = ''
let sessionToken = uni.getStorageSync(PATIENT_TOKEN_KEY)
const simulator = new SimulatedLocationProvider()
const locationProvider: LocationProvider = simulator
const patientPosition = ref<Position>()
const unsubscribe = locationProvider.subscribe(position => { patientPosition.value = position })
const simulatedAway = ref(false), arrivalReminderOpen = ref(false)
const simulationStarted = ref(false)
const remindedTasks = new Set<string>()
const currentTaskKey = computed(() => journey.value?.plan && journey.value.current_task ? journey.value.plan.plan_id + ':' + journey.value.current_task.task_id : '')
const target = computed(() => locations.value.find(location => location.id === journey.value?.current_task?.room_id) ||
  (mapTarget.value === journey.value?.current_task?.room_id ? route.value?.points[route.value.points.length - 1] : undefined))
const inTarget = computed(() => isWithinTarget(patientPosition.value, target.value))
const canCheckIn = computed(() => loggedIn.value && pageVisible.value && navigationMode.value === 'exam' && !busy.value &&
  journey.value?.status === 'ACTIVE' && Boolean(journey.value.current_task && !journey.value.current_task.arrived_at_ms) && inTarget.value)
const progress = computed(() => route.value ? locationProgress(route.value, patientPosition.value) : 0)
watch([canCheckIn, currentTaskKey], () => {
  const key = currentTaskKey.value
  if (!canCheckIn.value || !key || remindedTasks.has(key) || uni.getStorageSync('exam-arrival-reminder:' + key) === true) return
  remindedTasks.add(key)
  uni.setStorageSync('exam-arrival-reminder:' + key, true)
  arrivalReminderOpen.value = true
})
onUnmounted(() => { pageVisible.value = false; simulator.pause(); unsubscribe() })
const completedCount = computed(() => journey.value?.tasks.filter(t => t.status === 'COMPLETED').length || 0)
const hasPending = computed(() => journey.value?.tasks.some(t => t.status === 'PENDING'))
const stageTitle = computed(() => journey.value?.status === 'EMPTY' ? '检查安排' : journey.value?.status === 'COMPLETED' ? '检查已完成' : journey.value?.current_task?.arrived_at_ms ? '已到达 / 候诊中' : '前往检查室')
const destinationTitle = computed(() => {
  const task = journey.value?.current_task
  return [...new Set([task?.exam_name?.trim(), task?.room_name?.trim()].filter(Boolean))].join(' · ')
})
const destinationFloor = computed(() => journey.value?.current_task?.floor != null ? `${journey.value.current_task.floor}楼` : '请核对现场位置')
const queueTime = computed(() => journey.value?.queue ? new Date(journey.value.queue.updated_at_ms).toLocaleTimeString() + ' 更新' : '')
function roomName(id?:string){ return locations.value.find(room=>room.id===id)?.name || '检查室' }
function taskState(task: Journey['tasks'][number]) { return task.status === 'COMPLETED' ? '已完成' : task.status === 'CANCELLED' ? '已取消' : journey.value?.current_task?.task_id === task.task_id ? journey.value.current_task.arrived_at_ms ? '候诊中' : '当前前往' : '待安排' }
function setNavigationMode(mode:'exam'|'normal') {
  if(mode === navigationMode.value)return
  navigationView.value?.pause?.()
  arrivalReminderOpen.value=false
  if(mode === 'normal')simulator.pause();else if(simulationStarted.value)simulator.resume()
  navigationMode.value=mode
  if(mode === 'exam' && loggedIn.value)void refresh()
}
function refreshCurrent(){if(navigationMode.value === 'exam')return refresh();return navigationView.value?.refresh?.()}
function home() { uni.reLaunch({ url: '/pages/index/index' }) }
function login() { uni.navigateTo({ url: '/pages/auth/index' }) }
async function apply(next: Journey) {
  const changed = journey.value?.current_task?.task_id !== next.current_task?.task_id || journey.value?.plan?.plan_id !== next.plan?.plan_id || journey.value?.plan?.revision !== next.plan?.revision
  journey.value = next
  if (changed) { simulator.prepare(); simulationStarted.value = false; simulatedAway.value = false; arrivalReminderOpen.value = false; completionKey = ''; arrivalKey = '' }
  if (next.current_task?.arrived_at_ms || next.status !== 'ACTIVE') arrivalReminderOpen.value = false
  if (next.status !== 'ACTIVE') { simulator.prepare(); simulationStarted.value = false }
  if (!selectedLocation.value) selectedLocationId.value = undefined
  // Keep the previous route visible while waiting, completing, or retrying a request.
  const nextRouteKey = next.plan?.plan_id + ':' + next.plan?.revision + ':' + next.current_task?.task_id
  if (next.status === 'ACTIVE' && next.current_task && (!route.value || routeKey !== nextRouteKey)) {
    const nextRoute = await getExamPath(next.current_location, next.current_task.room_id, next.plan?.navigation_cost_version ?? next.navigation_cost_version)
    routeKey = nextRouteKey
    mapStart.value = next.current_location; mapTarget.value = next.current_task.room_id; route.value = nextRoute
    simulationStarted.value = false
    if (next.current_task.arrived_at_ms && target.value) simulator.moveTo(target.value)
    else simulator.prepare(nextRoute)
  }
}
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { await action() } catch (e) { error.value = e instanceof Error ? e.message : '操作失败，请稍后重试' }
  finally { busy.value = false; loggedIn.value = Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY)) }
}
function refresh() { return run(async () => { await apply(await getJourney()) }) }
function start() { const origin = selectedLocation.value; if (!origin) return; return run(async () => { await apply(await startJourney(origin.id)) }) }
function replan() { return run(async () => { await apply(await replanJourney()) }) }
function restartSimulation() {
  if (!route.value || busy.value || navigationMode.value !== 'exam' || mapTarget.value !== journey.value?.current_task?.room_id) return
  simulatedAway.value = false
  simulationStarted.value = true
  simulator.follow(route.value)
}
function toggleSimulatedAway() {
  if (busy.value || !target.value || journey.value?.current_task?.arrived_at_ms) return
  if (simulatedAway.value) { simulator.moveTo(target.value); simulatedAway.value = false; return }
  const away = locations.value.find(location => /卫生间|厕所/.test(location.name) && !isWithinTarget(location, target.value)) ||
    route.value?.points.find(point => !isWithinTarget(point, target.value)) || { ...target.value, x: target.value.x + 6 }
  simulatedAway.value = true
  simulator.moveTo(away)
}
function checkIn() {
  if (!canCheckIn.value || !journey.value) return
  const current = journey.value
  return run(async () => {
    if (!arrivalKey) arrivalKey = 'exam-' + Date.now() + '-' + Math.random().toString(36).slice(2)
    await apply(await taskAction(current, 'arrivals', arrivalKey))
    arrivalReminderOpen.value = false
  })
}
function confirmComplete() { uni.showModal({ title: '确认检查完成', content: '仅在本项检查实际结束后确认。确认后将安排下一项检查。', success: result => { if (result.confirm) complete() } }) }
function confirmRestart(){
  if(busy.value)return
  uni.showModal({title:'重新开始',content:'本轮检查将回到待开始状态，之后可重新选择起点安排检查。确定继续吗？',confirmText:'重新开始',success:result=>{
    if(!result.confirm)return
    run(async()=>{const next=await restartJourney();navigationView.value?.pause?.();simulator.prepare();simulationStarted.value=false;route.value=undefined;mapStart.value='';mapTarget.value='';completionKey='';arrivalKey='';arrivalReminderOpen.value=false;simulatedAway.value=false;selectedLocationId.value=undefined;originPickerOpen.value=false;await apply(next)})
  }})
}
function complete() { return run(async () => { if (!journey.value) return; if (!completionKey) completionKey = 'exam-' + Date.now() + '-' + Math.random().toString(36).slice(2); const next = await taskAction(journey.value, 'completions', completionKey); await apply(next); completionKey = '' }) }
onShow(() => {
  pageVisible.value = true
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (token !== sessionToken) { simulator.prepare();simulationStarted.value=false;journey.value = undefined; route.value = undefined; completionKey = '';arrivalKey='';arrivalReminderOpen.value=false;simulatedAway.value=false;remindedTasks.clear(); sessionToken = token; selectedLocationId.value = undefined; originPickerOpen.value = false }
  loggedIn.value = Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY))
  if (loggedIn.value && navigationMode.value === 'exam') { if(simulationStarted.value)simulator.resume();refresh() }
  else if(!loggedIn.value) { simulator.prepare();simulationStarted.value=false;journey.value = undefined; route.value = undefined; completionKey = ''; mapStart.value = ''; mapTarget.value = '' }
})
</script>
<style scoped>
.journey-page{max-width:1140px;margin:auto;padding:12px 16px 32px;color:var(--yn-ink,#233d35);background:var(--yn-neutral,#f4f8f5)}
.section-title{display:flex;align-items:center;justify-content:space-between;gap:12px}.panel{display:flex;flex-direction:column;gap:14px;padding:18px;margin:14px 0;background:white;border:1px solid #dde7e1;border-radius:12px}.map-panel{border-radius:12px;overflow:hidden;background:white}.map-note{display:block;padding:0 18px 14px;font-size:12px;color:#60746a}.heading{font-size:18px;font-weight:700}.destination{font-size:20px;font-weight:700}.hint{font-size:12px;color:#60746a;line-height:1.6}.error{padding:12px;background:#fff1ec;color:#a83131;margin-bottom:12px;border-radius:8px}.task{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #e6ede8}.mine{color:#277056;font-weight:700}.location{width:100%;padding:12px;border:1px solid #cbdcd2;border-radius:8px;background:white;color:#233d35;text-align:left;line-height:1.6}.location::after{border:0}button{margin:0;background:#477f6b;color:white;font-size:14px}.queue-summary{display:flex;gap:40px}.queue-summary>view{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#60746a}.number{font-size:28px;color:#233d35;font-weight:700}

/* Navigation controls retain separate destinations; the active segment is a page label. */
.page-header{display:flex;align-items:center;justify-content:space-between;padding:2px 0 12px;gap:12px}
.header-action{display:flex;align-items:center;justify-content:center;min-height:36px;padding:0 12px;border:1px solid #dbe5df;border-radius:18px;background:#fff;color:#496557;font-size:13px;line-height:1.4}
.header-action::after,.nav-pill::after{border:0}
.navigation-tabs{display:flex;align-items:stretch;gap:5px;padding:5px;margin:0 0 18px;border:1px solid #d8e3dc;border-radius:14px;background:#e9efeb}
.nav-pill{box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:8px;flex:1;min-width:0;min-height:44px;padding:10px 12px;border:0;border-radius:10px;font-size:15px;font-weight:500;line-height:1.4}
.current-navigation{background:#fff;color:#2d5d47;font-weight:700;box-shadow:0 1px 4px rgba(39,74,54,.08)}
.current-navigation::before{content:'';width:6px;height:6px;border-radius:50%;background:#477f6b}
.nav-pill{margin:0;background:transparent;color:#607469}.nav-pill.current-navigation{background:#fff;color:#2d5d47}
.map-panel{margin-top:20px;border:1px solid #dde7e1}
.restart-row{display:flex;justify-content:flex-end;margin:4px 0 0;padding:0 2px}.restart-link{margin:0;padding:2px 6px;min-height:0;background:transparent;color:#7c8982;font-size:11px;line-height:1.6;font-weight:400}.restart-link::after{border:0}
.arrival-overlay{position:fixed;top:0;right:0;bottom:0;left:0;z-index:110;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(25,46,37,.4)}
.arrival-dialog{box-sizing:border-box;width:100%;max-width:380px;margin:0;line-height:1.6}.arrival-actions{display:flex;justify-content:flex-end;gap:12px}.arrival-actions button{padding:8px 14px;line-height:1.5}
button[disabled]{background:#e5ebe7;color:#7c8982}
</style>
