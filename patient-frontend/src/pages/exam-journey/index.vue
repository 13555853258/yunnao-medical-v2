<template>
  <view class="journey-page">
    <view class="page-header">
      <button class="header-action" @tap="home"><image class="header-icon" src="/static/teammate/icons/line-icon-014.svg" mode="aspectFit" /><text>返回首页</text></button>
      <button class="header-action" :disabled="busy || !loggedIn" @tap="refreshCurrent">{{ navigationMode === 'exam' ? '刷新进度' : '刷新地点' }}</button>
    </view>
    <view class="navigation-tabs" :class="{ 'normal-active': navigationMode === 'normal' }">
      <button class="navigation-tab" :aria-pressed="navigationMode === 'exam'"
        :class="{ 'current-navigation': navigationMode === 'exam' }" @tap="setNavigationMode('exam')">检查导航</button>
      <button class="navigation-tab" :aria-pressed="navigationMode === 'normal'"
        :class="{ 'current-navigation': navigationMode === 'normal' }" @tap="setNavigationMode('normal')">常规导航</button>
    </view>
    <text v-if="demoMode" class="hint demo-mode-note" role="status">演示模式：报到与下一站导航仅在当前页面模拟，不会写入后端候检队列。</text>
    <!-- #ifdef MP-WEIXIN -->
    <VoiceDestinationInput :context="navigationMode" :start-id="voiceStartId" :target-id="voiceTargetId" :disabled="busy || normalBusy || !loggedIn" @start="voiceNavigationNotice = ''" @select="applyVoiceDestination" @origin="applyVoiceOrigin" @route="applyVoiceRoute" @manual="openManualDestination" @auth-expired="loggedIn = false" />
    <text v-if="voiceNavigationNotice" class="voice-navigation-notice" role="status">{{ voiceNavigationNotice }}</text>
    <!-- #endif -->
    <LocationPicker v-if="navigationMode === 'exam' && originPickerOpen && journey?.status !== 'EMPTY'" :locations="locations" title="选择您附近的地标" hint="检查目的地沿用已有检查安排。" :selected-id="selectedLocationId" @select="applyExamOrigin" @close="originPickerOpen = false" />
    <view v-if="!loggedIn" class="panel"><text>登录后查看您的检查安排与导航地点</text><button @tap="login">前往小程序登录</button></view>
    <view v-if="normalTargetId" id="normal-target-panel" v-show="navigationMode === 'normal'" class="panel normal-target-panel">
      <view class="section-title"><text class="heading">{{ outpatientAppointmentId ? '就诊导航' : '回诊导航' }}</text><text class="hint">前往诊室</text></view>
      <text v-if="normalTargetError" class="error" role="alert">{{ normalTargetError }}</text>
      <template v-if="normalTarget">
        <view class="destination-row"><text class="destination">{{ normalTarget.name }}</text><text class="destination-floor">{{ normalTarget.floor }}楼</text></view>
        <text class="hint">{{ outpatientAppointmentId ? '路线模拟默认从门诊大厅出发。' : '请选择您当前所在位置，再规划前往回诊诊室的路线。' }}</text>
        <button class="location" :disabled="normalBusy" @tap="normalPickerOpen = !normalPickerOpen"><text v-if="normalStart" class="location-text">{{ outpatientAppointmentId ? '路线起点：' : '当前位置：' }}{{ normalStart.name }}<text class="location-floor">{{ normalStart.floor }}楼</text></text><text v-else class="location-text">选择您当前所在的位置</text><image class="location-arrow" src="/static/icons/nav/chevron-down.svg" mode="aspectFit" /></button>
        <LocationPicker v-if="normalPickerOpen" :locations="normalLocations" title="选择您当前的位置" hint="请对照身边的科室或地标确认位置。" :selected-id="normalStartId" @select="selectNormalStart" @close="normalPickerOpen = false" />
        <button :disabled="normalBusy || !normalStart" @tap="planNormalRouteAndReveal">{{ outpatientAppointmentId ? '规划就诊路线' : normalRoute ? '重新规划回诊路线' : '规划回诊路线' }}</button>
      </template>
      <text v-else-if="normalTargetLoading" class="hint">正在加载诊室位置…</text>
    </view>
    <view v-show="navigationMode === 'exam'">
    <view v-if="examDetailError && !examWaiting" class="error" role="alert">{{ examDetailError }}</view>
    <view v-if="error" class="error" role="alert">{{ error }}</view>
    <view v-if="busy && !journey" class="panel">正在读取您的检查安排…</view>
    <template v-if="journey">
      <view class="panel">
        <view class="section-title"><text class="heading">{{ stageTitle }}</text><text class="hint">已完成 {{ completedCount }} / {{ journey.tasks.length }} 项</text></view>
        <template v-if="journey.status === 'EMPTY'">
          <text v-if="!hasPending" class="hint">暂时没有待检查项目；如已缴费，检查安排同步中，请稍后刷新。</text>
          <template v-else><text class="hint">请选择您实际所在的位置，开始安排检查。</text>
            <button class="location" :disabled="busy" @tap="originPickerOpen = !originPickerOpen"><text v-if="selectedLocation" class="location-text">当前位置：{{ selectedLocation.name }}<text class="location-floor">{{ selectedLocation.floor }}楼</text></text><text v-else class="location-text">选择您附近的地点</text><image class="location-arrow" src="/static/icons/nav/chevron-down.svg" mode="aspectFit" /></button>
            <LocationPicker v-if="originPickerOpen" :locations="locations" title="选择您附近的地标" hint="请对照身边的科室或地标确认位置。" :selected-id="selectedLocationId" @select="selectOrigin" @close="originPickerOpen = false" />
            <button :disabled="busy || !selectedLocation" @tap="start">安排检查路线</button>
          </template>
        </template>
        <template v-else-if="journey.status === 'COMPLETED'"><text>{{ showReturnToClinic ? '本次检查采样已完成，请按医嘱返回诊室复诊。' : '本次检查已全部完成，您可以返回首页查看后续服务。' }}</text><button v-if="showReturnToClinic && returnLocationId" @tap="returnToClinic">回诊导航</button><text v-else-if="showReturnToClinic && returnTargetLoading" class="hint">正在读取回诊诊室…</text><text v-else-if="showReturnToClinic && returnTargetError" class="hint">{{ returnTargetError }}</text><button @tap="home">返回首页</button></template>
        <template v-else-if="journey.status === 'REPLAN_REQUIRED'"><text>检查进度已保存，正在等待新的路线。</text><button :disabled="busy" @tap="replan">重新获取下一段路线</button></template>
        <template v-else-if="journey.current_task">
          <text class="destination">{{ destinationTitle }}</text>
          <text v-if="destinationHint" class="hint">{{ destinationHint }}</text>
          <view v-if="examCalled" class="called-card" role="status"><text class="called-title">检验科已叫号</text><text>可以检查了，请按{{ currentDestinationName }}的现场指引进行检查。</text></view>
          <text v-if="examInProgress" class="hint">科室已受理，请按现场工作人员指引完成检查。</text>
          <template v-else-if="!journey.current_task.arrived_at_ms">
            <text role="status">{{ simulationEnded ? '路线演示已结束，如已实际到达检查区域，请扫码报到。' : '请前往当前检查区域，扫描现场地点码报到；无需先播放路线。' }}</text>
            <button :disabled="busy" @tap="originPickerOpen = !originPickerOpen">选择或确认检查路线起点</button>
            <button v-if="!selectedLocation && locations.some(location => location.id === journey?.current_location)" class="header-action" :disabled="busy" @tap="applyExamOrigin(journey.current_location)">确认从{{ journey.current_location_name || '上次记录地点' }}出发</button>
            <text v-if="!demoMode && !checkWindow.allowed" class="hint">{{ checkWindow.message }}</text>
            <!-- #ifdef MP-WEIXIN -->
            <button v-if="demoMode" :disabled="busy || scanPromptOpen" @tap="scanArrival()">{{ busy ? '正在扫码…' : '扫码报到（演示）' }}</button>
            <button v-else-if="canSimulateArrival" :disabled="busy || scanPromptOpen" @tap="simulateArrival()">{{ busy ? '正在处理…' : '我已到达，扫码报到' }}</button>
            <button v-else :disabled="!canScan" @tap="scanArrival()">{{ busy ? '正在提交报到…' : '我已到达，扫码报到' }}</button>
            <!-- #endif -->
            <!-- #ifndef MP-WEIXIN -->
            <button v-if="demoMode || canSimulateArrival" :disabled="busy || scanPromptOpen" @tap="simulateArrival()">{{ busy ? '正在处理…' : demoMode ? '演示报到' : '我已到达，扫码报到' }}</button>
            <text v-else class="hint">请在微信小程序中扫描现场地点码报到。</text>
            <!-- #endif -->
          </template>
          <view v-else-if="!examCalled"><text v-if="demoMode" role="status">演示报到成功，当前地点状态仅保存在本页。{{ nextNavigationTask ? `下一站导航：${nextNavigationTask.exam_name || nextNavigationTask.room_name || '检查地点'}` : '演示路线已完成。' }}</text><text v-else>{{ nextNavigationTask ? `报到成功，已加入${currentDestinationName}候检队列。下一站导航：${nextNavigationTask.exam_name || nextNavigationTask.room_name || '检查地点'}` : '报到成功，已加入候检队列，请等待科室叫号与检查结果。' }}</text><button v-if="demoMode && nextNavigationTask" :disabled="busy" @tap="advanceDemo">模拟到达下一站</button></view>
        </template>
        <template v-else><text>暂未读取到当前检查任务，请刷新进度；如已完成全部检查，可按医嘱回诊。</text><button v-if="showReturnToClinic" :disabled="busy" @tap="returnToClinic">回诊导航</button></template>
      </view>
      <AppointmentQueueCard v-if="examWaiting && !demoMode" :queue="examWaiting" kind="exam" :error="examDetailError" />
      <view v-if="journey.tasks.length" class="panel"><text class="heading">我的检查项目</text>
        <view v-for="task in journey.tasks" :key="task.task_id" class="task"><text>{{ task.exam_name }}</text><text :class="{ mine: task.task_id === journey.current_task?.task_id }">{{ taskState(task) }}</text></view>
        <text v-if="journey.status === 'ACTIVE' && nextNavigationTask" class="hint">{{ demoMode ? '下一站导航已切换；此演示状态不代表科室叫号或检查完成。' : '当前检查室候检状态以现场叫号为准；导航已切换到下一检查地点。' }}</text>
        <text v-else-if="journey.status === 'ACTIVE'" class="hint">当前候检或检查状态以检查室叫号为准。</text>
      </view>
    </template>
    </view>
    <view id="journey-navigation-map" class="map-panel">
      <IndoorNavigation ref="navigationView" @selection-change="ordinarySelection = $event" :embedded="mapEmbedded" :exam-route="mapRoute" :exam-position="patientPosition" :exam-progress="progress" :simulation-started="simulationStarted" :simulation-disabled="busy || overlayOpen" :overlay-open="overlayOpen" :exam-start="mapStartId" :exam-target="mapTargetId" :exam-locations="mapLocations" :exam-start-name="mapStartName" :exam-target-name="mapTargetName" @restart-simulation="restartSimulation" />
    </view>
    <view v-if="navigationMode === 'exam' && journey?.can_restart && journey.plan?.exam_sequence.length && !hasFormalTasks && !showReturnToClinic" class="restart-row"><button class="restart-link" :disabled="busy" @tap="confirmRestart">重新开始</button></view>
    <OutpatientQueueDialog
      v-if="pageVisible && outpatientAppointmentId"
      :appointment-id="outpatientAppointmentId"
      :queue="outpatientQueue"
      :arrived="outpatientSimulationFinished"
      :error="outpatientQueueError"
      @visibility-change="outpatientDialogOpen = $event"
    />
    <ExamCallDialog :calls="examCalls" :blocked="scanPromptOpen || outpatientDialogOpen" @visibility-change="examDialogOpen = $event" />
  </view>
</template>
<script setup lang="ts">
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { onLoad, onHide, onShow } from '@dcloudio/uni-app'
import AppointmentQueueCard from '@/components/AppointmentQueueCard.vue'
import ExamCallDialog from '@/components/ExamCallDialog.vue'
import OutpatientQueueDialog from '@/components/OutpatientQueueDialog.vue'
import { useOutpatientQueue } from '@/features/visit-guidance/useOutpatientQueue'
import { examCheckInWindow } from '@/utils/check-in-hours'
import LocationPicker from '@/features/indoor-navigation/LocationPicker.vue'
import IndoorNavigation from '@/features/indoor-navigation/IndoorNavigationView.vue'
import VoiceDestinationInput from '@/features/indoor-navigation/VoiceDestinationInput.vue'
import type { Route } from '@/features/indoor-navigation/types'
import type { Position } from '@/features/indoor-navigation/layout'
import { locationProgress, SimulatedLocationProvider } from '@/features/indoor-navigation/location-provider'
import type { LocationProvider } from '@/features/indoor-navigation/location-provider'
import {
  getAppointmentQueue,
  getExamOrder,
  getJourney,
  getExamPath,
  isExamCalled,
  isExamPerformed,
  isFormalTask,
  replanJourney,
  startJourney,
} from '@/features/exam-journey/api'
import type { ExamOrderDetail, Journey } from '@/features/exam-journey/api'
import { useNormalNavigation } from './useNormalNavigation'
import { useVoiceNavigation } from './useVoiceNavigation'
import { useExamArrivalFlow, type NextNavigationTask } from './useExamArrivalFlow'
import { examTaskDisplayName } from '@/features/exam-journey/task-display'
const formalTask = isFormalTask
const navigationMode = ref<'exam'|'normal'>('exam')
const outpatientAppointmentId = ref('')
const outpatientSimulationFinished = ref(false)
const outpatientDialogOpen = ref(false)
let outpatientAutostart = false
const normalNavigation = useNormalNavigation()
const {
  normalTargetId, normalLocations, normalTargetLoading,
  normalTargetError, normalStartId, normalPickerOpen, normalRoute, normalBusy,
  normalTarget, normalStart, selectNormalStart, loadNormalTarget, planNormalRoute,
} = normalNavigation
onLoad(options=>{
  navigationMode.value=options?.mode === 'normal' ? 'normal' : 'exam'
  normalTargetId.value = String(options?.target || '')
  outpatientAppointmentId.value = navigationMode.value === 'normal' ? String(options?.appointmentId || '') : ''
  outpatientAutostart = Boolean(outpatientAppointmentId.value && normalTargetId.value)
  uni.setNavigationBarTitle?.({title:'院内导航'})
})
onHide(()=>{demoMode.value=false;nextNavigationTask.value=undefined;scanPromptOpen.value=false;if(!desktopPickerOpen.value)pageEpoch++;voiceNavigationSequence.value++;voiceNavigationNotice.value='';pageVisible.value=false;simulator.pause();navigationView.value?.pause?.();stopPolling()})
const loggedIn = ref(Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY)))
const error = ref(''), busy = ref(false), simulationEnded = ref(false)
const journey = ref<Journey>(), route = ref<Route>(), demoMode = ref(false), desktopPickerOpen = ref(false)
const nextNavigationTask = ref<NextNavigationTask>()
const sawFormalTask = ref(false)
const examDetail = ref<ExamOrderDetail>()
const examDetailError = ref('')
const scanPromptOpen = ref(false)
const examDialogOpen = ref(false)
let supportsArrivalScan = false
// #ifdef MP-WEIXIN
supportsArrivalScan = true
// #endif
const clock = ref(Date.now())
const checkWindow = computed(() => examCheckInWindow(clock.value, journey.value?.current_task?.task_id))
const examAppointmentId = ref('')
const returnLocationId = ref('')
const returnLocationName = ref('')
const returnTargetLoading = ref(false)
const returnTargetError = ref('')
const locations = computed(() => journey.value?.locations || [])
const selectedLocationId = ref<string>()
const originPickerOpen = ref(false)
const selectedLocation = computed(() => locations.value.find(location => location.id === selectedLocationId.value))
function selectOrigin(id: string) { selectedLocationId.value = id; originPickerOpen.value = false }
const mapStart = ref(''), mapTarget = ref('')
let routeKey = ''
let sessionToken = uni.getStorageSync(PATIENT_TOKEN_KEY)
let pollTimer: ReturnType<typeof setInterval> | undefined
let polling = false
let pageEpoch = 0
const simulator = new SimulatedLocationProvider()
const locationProvider: LocationProvider = simulator
const patientPosition = ref<Position>()
const unsubscribe = locationProvider.subscribe(position => { patientPosition.value = position })
const simulationStarted = ref(false)
const pageVisible = ref(true)
const { queue: outpatientQueue, error: outpatientQueueError } = useOutpatientQueue(outpatientAppointmentId, pageVisible)
watch(outpatientAppointmentId, id => { if (!id) outpatientDialogOpen.value = false })
const completedCount = computed(() => journey.value?.tasks.filter(t => t.status === 'COMPLETED').length || 0)
const hasPending = computed(() => journey.value?.tasks.some(t => !['COMPLETED','CANCELLED'].includes(t.status || '')))
const hasFormalTasks = computed(() => sawFormalTask.value || Boolean(journey.value?.tasks.some(formalTask) || formalTask(journey.value?.current_task)))
// A completed formal journey may come back without a task list; keep return navigation available.
const showReturnToClinic = computed(() => hasFormalTasks.value || Boolean(journey.value?.return_location_id || examAppointmentId.value))
const currentIsFormal = computed(() => formalTask(journey.value?.current_task))
const isExamInProgress = (exam?: ExamOrderDetail | null) => exam?.status === 'ACCEPTED' && !isExamPerformed(exam)
const examInProgress = computed(() => isExamInProgress(examDetail.value))
const examCalled = computed(() => examDetail.value?.status === 'PAID' && isExamCalled(examDetail.value))
const stageTitle = computed(() => {
  if (demoMode.value) return '演示导航中'
  if (journey.value?.status === 'EMPTY') return '检查安排'
  if (journey.value?.status === 'COMPLETED') return '检查已完成'
  if (journey.value?.current_task?.arrived_at_ms && nextNavigationTask.value && !examInProgress.value && !examCalled.value) return `${currentDestinationName.value}候检中`
  if (currentIsFormal.value) return examInProgress.value ? '科室已受理' : examCalled.value ? '已叫号' : journey.value?.current_task?.arrived_at_ms ? '等待检验科叫号' : '前往检查室'
  if (journey.value?.current_task?.arrived_at_ms) return '已到达 / 候诊中'
  return '前往检查室'
})
const currentTargetId = computed(() => journey.value?.current_task?.room_id || journey.value?.queue?.location_id || '')
const currentDestinationName = computed(() => journey.value?.current_task?.room_name
  || journey.value?.queue?.location_name
  || roomName(currentTargetId.value)
  || '检查室')
const examCalls = computed(() => {
  const task = journey.value?.current_task
  const calledAt = examDetail.value?.called_at_ms
  if (!pageVisible.value || navigationMode.value !== 'exam' || !examCalled.value || !task || calledAt == null) return []
  return [{ examId: task.task_id, calledAt, name: examTaskDisplayName(task) || '检查项目', location: currentDestinationName.value }]
})
const overlayOpen = computed(() => scanPromptOpen.value || outpatientDialogOpen.value || examDialogOpen.value)
const { navigationView, ordinarySelection, voiceStartId, voiceTargetId, voiceNavigationNotice,
  voiceNavigationSequence, applyVoiceDestination, applyVoiceOrigin, applyExamOrigin, applyVoiceRoute,
  openManualDestination, revealExamMap } = useVoiceNavigation({
  navigationMode, selectedLocationId, pageVisible, busy, loggedIn, journey, locations, originPickerOpen,
  examInProgress, simulator, simulationStarted, simulationEnded,
  mapStart, mapTarget, route, currentDestinationName, normalNavigation, selectOrigin, setNavigationMode, run,
})
const target = computed(() => locations.value.find(location => location.id === journey.value?.current_task?.room_id) ||
  (mapTarget.value === journey.value?.current_task?.room_id ? route.value?.points[route.value.points.length - 1] : undefined))
const canScan = computed(() => uni.getStorageSync(PATIENT_TOKEN_KEY) === sessionToken && loggedIn.value && pageVisible.value && navigationMode.value === 'exam' && !busy.value && !scanPromptOpen.value && (demoMode.value || checkWindow.value.allowed) && journey.value?.status === 'ACTIVE' && Boolean(journey.value.plan && journey.value.current_task?.room_id && journey.value.current_task.arrived_at_ms == null) && !examInProgress.value)
const canSimulateArrival = computed(() => ['devtools', 'windows', 'mac'].includes(String(uni.getSystemInfoSync?.().platform || '').toLowerCase()))
const { confirmScanAfterSimulation, scanArrival, simulateArrival, nextPlannedLocation, startDemo, advanceDemo } = useExamArrivalFlow({ journey, pageVisible, pageEpoch: () => pageEpoch, sessionToken: () => sessionToken, navigationMode, demoMode, desktopPickerOpen, busy, scanPromptOpen, simulationEnded, error, clock, canScan, canSimulateArrival, checkWindow, currentDestinationName, examInProgress, mapTarget, nextNavigationTask, supportsArrivalScan: () => supportsArrivalScan, run, apply })
const progress = computed(() => {
  const activeRoute = navigationMode.value === 'exam' ? route.value : normalRoute.value
  return activeRoute ? locationProgress(activeRoute, patientPosition.value) : 0
})
watch([progress, examDialogOpen, simulationStarted], ([value, examOpen, started]) => {
  if (value >= 1 && !examOpen && started && !simulationEnded.value) confirmScanAfterSimulation()
})
const examWaiting = computed(() => {
  const current = journey.value
  if (current?.status !== 'ACTIVE' || !current.current_task || (current.current_task.arrived_at_ms == null && !examCalled.value && !examInProgress.value)) return undefined
  const queue = current.queue
  const mine = queue?.entries?.find(entry => entry.is_me)
  return {
    queue_status: examInProgress.value ? 'IN_PROGRESS' as const : examCalled.value ? 'CALLED' as const : 'WAITING' as const,
    location_id: current.current_task.room_id,
    location_name: current.current_task.room_name || queue?.location_name,
    queue_no: mine?.ticket,
    my_position: queue?.my_position,
    waiting_count: queue?.waiting_count,
    in_service_count: queue?.in_service_count,
  }
})
const destinationTitle = computed(() => {
  if (nextNavigationTask.value) return [...new Set([examTaskDisplayName(nextNavigationTask.value), nextNavigationTask.value.room_name].filter(Boolean))].join('，') || '下一检查地点'
  const task = journey.value?.current_task
  return [...new Set([examTaskDisplayName(task)?.trim(), task?.room_name?.trim(), journey.value?.queue?.location_name?.trim()].filter(Boolean))].join('，')
    || currentDestinationName.value
})
const destinationFloor = computed(() => journey.value?.current_task?.floor != null ? `${journey.value.current_task.floor}楼` : '请核对现场位置')
const destinationHint = computed(() => {
  if (demoMode.value) return nextNavigationTask.value ? `演示路线下一站：${nextNavigationTask.value.exam_name || nextNavigationTask.value.room_name || '检查地点'}` : '演示路线已完成。'
  if (nextNavigationTask.value) return nextNavigationTask.value.floor != null
    ? `已报到候检，按导航前往${nextNavigationTask.value.floor}楼下一检查地点。`
    : '已报到候检，按导航前往下一检查地点。'
  const task = journey.value?.current_task
  if (!task) return ''
  if (typeof task.estimated_wait_s === 'number') {
    return `${destinationFloor.value}，预计等待约 ${Math.max(0, Math.ceil(task.estimated_wait_s / 60))} 分钟，实际以现场叫号为准`
  }
  if (currentIsFormal.value) return '检验叫号信息以检验科最新状态为准'
  return destinationFloor.value
})
const mapEmbedded = computed(() => navigationMode.value === 'exam' || Boolean(normalTarget.value))
const mapRoute = computed(() => navigationMode.value === 'exam' ? route.value : normalRoute.value)
const mapStartId = computed(() => navigationMode.value === 'exam' ? mapStart.value : normalStartId.value)
const mapTargetId = computed(() => navigationMode.value === 'exam' ? mapTarget.value : normalTargetId.value)
const mapLocations = computed(() => navigationMode.value === 'exam' ? locations.value : normalLocations.value)
const mapStartName = computed(() => mapLocations.value.find(location => location.id === mapStartId.value)?.name || (navigationMode.value === 'exam' ? '检查室' : '当前位置'))
const mapTargetName = computed(() => mapLocations.value.find(location => location.id === mapTargetId.value)?.name || (navigationMode.value === 'exam' ? '检查室' : '回诊诊室'))
function roomName(id?:string){ return locations.value.find(room=>room.id===id)?.name || '检查室' }
function taskState(task: Journey['tasks'][number]) {
  if (demoMode.value && journey.value?.current_task?.task_id === task.task_id && journey.value.current_task.arrived_at_ms) return '演示报到完成'
  if (task.status === 'COMPLETED') return '已完成'
  if (task.status === 'CANCELLED') return '已取消'
  if (nextNavigationTask.value?.task_id === task.task_id) return '下一站导航'
  if (task.is_demo && task.exam_name === '未配置检查项目') return '演示任务'
  if (journey.value?.current_task?.task_id === task.task_id) {
    if (currentIsFormal.value) return examInProgress.value ? '科室已受理' : examCalled.value ? '已叫号' : journey.value.current_task.arrived_at_ms ? '候检中' : '当前前往'
    if (!journey.value.current_task.arrived_at_ms) return '当前前往'
    return '候检中'
  }
  return ({ PAID: '待受理', ACCEPTED: '检验中', PERFORMED: '已采样' } as Record<string,string>)[task.status || ''] || '待安排'
}
function setNavigationMode(mode:'exam'|'normal') {
  if(mode === navigationMode.value)return
  scanPromptOpen.value = false
  voiceNavigationSequence.value++
  voiceNavigationNotice.value = ''
  navigationView.value?.pause?.()
  if (mode === 'normal') { simulator.pause(); simulationStarted.value = false; simulationEnded.value = false }
  else if (simulationStarted.value) simulator.resume()
  stopPolling()
  navigationMode.value=mode
  if(mode === 'exam' && loggedIn.value){void refresh();ensurePolling()}
  if(mode === 'normal' && normalTargetId.value)void loadNormalTarget()
}
async function planNormalRouteAndReveal() {
  if (normalBusy.value) return
  simulator.prepare()
  simulationStarted.value = false
  simulationEnded.value = false
  await planNormalRoute()
  if (normalRoute.value) {
    if (outpatientAppointmentId.value && pageVisible.value && navigationMode.value === 'normal') {
      outpatientAutostart = false
      restartSimulation()
    }
    await nextTick()
    if (pageVisible.value && navigationMode.value === 'normal') {
      uni.pageScrollTo({ selector: '#journey-navigation-map', duration: 300 })
    }
  }
}
async function openOutpatientNavigation() {
  const token = sessionToken
  const epoch = pageEpoch
  const isCurrent = () => pageVisible.value && navigationMode.value === 'normal'
    && token === uni.getStorageSync(PATIENT_TOKEN_KEY) && epoch === pageEpoch
  await loadNormalTarget()
  if (!outpatientAutostart || !isCurrent() || !normalTarget.value || normalBusy.value) return
  const lobby = normalLocations.value.find(location => location.id === 'lobby')
  if (!lobby) return
  selectNormalStart(lobby.id)
  await planNormalRouteAndReveal()
}
function refreshCurrent(){
  if(navigationMode.value === 'exam')return refresh()
  if(outpatientAutostart)return openOutpatientNavigation()
  if(normalTargetId.value)return loadNormalTarget().then(() => { if (normalTarget.value && normalStart.value && normalRoute.value) return planNormalRoute() })
  return navigationView.value?.refresh?.()
}
function home() { uni.reLaunch({ url: '/pages/index/index' }) }
function login() { uni.navigateTo({ url: '/pages/auth/index' }) }
async function returnToClinic() {
  if (!returnLocationId.value && examAppointmentId.value) await loadReturnTarget()
  const target = returnLocationId.value || journey.value?.return_location_id || ''
  if (!target) {
    returnTargetError.value = '暂未读取到原诊室，请稍后刷新重试。'
    return
  }
  normalTargetId.value = target
  normalStartId.value = ''
  normalRoute.value = undefined
  normalPickerOpen.value = false
  setNavigationMode('normal')
  await nextTick()
  uni.pageScrollTo({ selector: '#normal-target-panel', duration: 300 })
}
async function loadExamDetail(task: NonNullable<Journey['current_task']>) {
  const examId = task.task_id
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  try {
    const detail = await getExamOrder(examId)
    if (journey.value?.current_task?.task_id !== examId) return
    if (!pageVisible.value || uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) return
    examDetail.value = detail
    examDetailError.value = ''
    if (detail.appointment_id) examAppointmentId.value = detail.appointment_id
  } catch {
    if (pageVisible.value && uni.getStorageSync(PATIENT_TOKEN_KEY) === token) examDetailError.value = '检查科室状态刷新失败，请关注现场叫号。'
  }
}
async function loadReturnTarget() {
  if (returnTargetLoading.value) return
  returnTargetLoading.value = true
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  returnTargetError.value = ''
  try {
    if (!examAppointmentId.value) {
      const completedFormalTask = [...(journey.value?.tasks || [])].reverse().find(task => formalTask(task))
      if (completedFormalTask) {
        const detail = await getExamOrder(completedFormalTask.task_id)
        if (!pageVisible.value || uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) return
        if (detail.appointment_id) examAppointmentId.value = detail.appointment_id
      }
    }
    if (!examAppointmentId.value) {
      returnTargetError.value = '暂未读取到原诊室，可继续使用常规导航选择地点。'
      return
    }
    const queue = await getAppointmentQueue(examAppointmentId.value)
    if (!pageVisible.value || uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) return
    if (!queue.location_id || !queue.location_name) {
      returnTargetError.value = '暂未读取到原诊室，可继续使用常规导航选择地点。'
      return
    }
    returnLocationId.value = queue.location_id
    returnLocationName.value = queue.location_name
  } catch {
    returnTargetError.value = '原诊室导航暂不可用，可继续使用常规导航选择地点。'
  } finally {
    returnTargetLoading.value = false
  }
}
async function apply(next: Journey) {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  const epoch = pageEpoch
  const changed = journey.value?.current_task?.task_id !== next.current_task?.task_id || journey.value?.plan?.plan_id !== next.plan?.plan_id || journey.value?.plan?.revision !== next.plan?.revision
  if (changed) nextNavigationTask.value = undefined
  if (!nextNavigationTask.value && next.current_task?.arrived_at_ms != null) nextNavigationTask.value = nextPlannedLocation(next)
  journey.value = next
  if (next.tasks.some(formalTask) || formalTask(next.current_task)) sawFormalTask.value = true
  else if (next.status !== 'COMPLETED') sawFormalTask.value = false
  if (changed) {
    simulator.prepare()
    simulationStarted.value = false
    simulationEnded.value = false
    selectedLocationId.value = undefined
    route.value = undefined
    routeKey = ''
    examDetail.value = undefined
    examDetailError.value = ''
    scanPromptOpen.value = false
  }
  if (next.status !== 'ACTIVE') { simulator.prepare(); simulationStarted.value = false }
  if (!selectedLocation.value) selectedLocationId.value = undefined
  if (next.status === 'ACTIVE' && next.current_task && formalTask(next.current_task)) {
    await loadExamDetail(next.current_task)
  } else if (next.status !== 'ACTIVE') {
    examDetail.value = undefined
  }
  if (!pageVisible.value || epoch !== pageEpoch || token !== uni.getStorageSync(PATIENT_TOKEN_KEY)) return
  if (next.status === 'COMPLETED' && showReturnToClinic.value) {
    if (next.return_location_id) {
      returnLocationId.value = next.return_location_id
      returnLocationName.value = next.return_location_name || ''
    } else {
      await loadReturnTarget()
    }
  } else if (next.status !== 'COMPLETED') {
    returnLocationId.value = ''
    returnLocationName.value = ''
    returnTargetError.value = ''
  }
  ensurePolling()
  // A route failure must not prevent independent arrival scanning.
  const queuedNext = nextNavigationTask.value?.current_task_id === next.current_task?.task_id && next.current_task?.arrived_at_ms != null
    ? nextNavigationTask.value : undefined
  const navigationTarget = queuedNext?.room_id || next.current_task?.room_id
  const navigationStart = queuedNext ? next.current_task?.room_id : next.current_location
  const nextRouteKey = queuedNext
    ? `${next.plan?.plan_id || ''}:${next.plan?.revision ?? ''}:${queuedNext.current_task_id}:next:${queuedNext.task_id}`
    : `${next.plan?.plan_id || ''}:${next.plan?.revision ?? ''}:${next.current_task?.task_id || ''}`
  if (next.status === 'ACTIVE' && next.plan && navigationStart && navigationTarget && (!route.value || routeKey !== nextRouteKey)) {
    try {
      const nextRoute = await getExamPath(navigationStart, navigationTarget, next.plan?.navigation_cost_version ?? next.navigation_cost_version)
      if (!pageVisible.value || uni.getStorageSync(PATIENT_TOKEN_KEY) !== token || journey.value?.plan?.plan_id !== next.plan.plan_id || journey.value?.plan?.revision !== next.plan.revision || journey.value?.current_task?.task_id !== next.current_task?.task_id) return
      routeKey = nextRouteKey
      mapStart.value = navigationStart; mapTarget.value = navigationTarget; route.value = nextRoute
      simulationStarted.value = false
      if (next.current_task?.arrived_at_ms && !queuedNext && target.value) simulator.moveTo(target.value)
      else simulator.prepare(nextRoute)
    } catch { if (pageVisible.value && uni.getStorageSync(PATIENT_TOKEN_KEY) === token) error.value = '地图路线暂不可用，请按现场指引前往；仍可扫码报到。' }
  }
}
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; error.value = ''
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  const epoch = pageEpoch
  try { await action() } catch (e) { if ((pageVisible.value || desktopPickerOpen.value) && epoch === pageEpoch && token === uni.getStorageSync(PATIENT_TOKEN_KEY)) { const message = e instanceof Error ? e.message : '操作失败，请稍后重试'; error.value = message; uni.showToast?.({ title: message.slice(0, 32), icon: 'none', duration: 3000 }) } }
  finally { busy.value = false; loggedIn.value = Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY)) }
}
function refresh() { if (demoMode.value) return; const token = uni.getStorageSync(PATIENT_TOKEN_KEY); return run(async () => { const next = await getJourney(); if (pageVisible.value && token === uni.getStorageSync(PATIENT_TOKEN_KEY)) await apply(next) }) }
function start() { const origin = selectedLocation.value; if (!origin) return; const sequence = voiceNavigationSequence.value; const token = uni.getStorageSync(PATIENT_TOKEN_KEY); return run(async () => { const next = await startJourney(origin.id); if (!pageVisible.value || token !== uni.getStorageSync(PATIENT_TOKEN_KEY)) return; await apply(next); selectOrigin(origin.id); revealExamMap(sequence) }) }
function replan() { const token = uni.getStorageSync(PATIENT_TOKEN_KEY); return run(async () => { const next = await replanJourney(); if (pageVisible.value && token === uni.getStorageSync(PATIENT_TOKEN_KEY)) await apply(next) }) }
function restartSimulation() {
  if (navigationMode.value === 'normal') {
    if (!normalRoute.value || normalBusy.value) return
    simulationEnded.value = false
    simulationStarted.value = true
    const finishOutpatientRoute = outpatientAppointmentId.value ? () => {
      simulationEnded.value = true
      outpatientSimulationFinished.value = true
    } : undefined
    simulator.follow(normalRoute.value, finishOutpatientRoute)
    return
  }
  if (busy.value || overlayOpen.value || journey.value?.status !== 'ACTIVE' || !route.value?.points.length || !mapStart.value) return
  const current = journey.value?.current_task, nextTask = nextNavigationTask.value
  const targetId = current && current.arrived_at_ms != null && nextTask?.current_task_id === current.task_id ? nextTask.room_id : current?.room_id
  if (mapTarget.value !== targetId) return
  simulationEnded.value = false
  simulationStarted.value = true
  simulator.follow(route.value)
}
function confirmRestart(){
  if(busy.value || hasFormalTasks.value || showReturnToClinic.value)return
  uni.showModal({title:'重新开始演示',content:'仅重置当前页面的演示状态，不会重置后端检查或候检队列。确定继续吗？',confirmText:'开始演示',success:result=>{
    if(!result.confirm)return
    const snapshot=journey.value
    if(!snapshot)return
    run(async()=>{stopPolling();navigationView.value?.pause?.();simulator.prepare();simulationStarted.value=false;route.value=undefined;mapStart.value='';mapTarget.value='';routeKey='';simulationEnded.value=false;selectedLocationId.value=undefined;originPickerOpen.value=false;await startDemo(snapshot)})
  }})
}
function shouldPoll() { return navigationMode.value === 'exam' && loggedIn.value && journey.value?.status === 'ACTIVE' }
function ensurePolling() {
  if (demoMode.value || pollTimer || !pageVisible.value || navigationMode.value !== 'exam' || !loggedIn.value) return
  pollTimer = setInterval(() => { clock.value = Date.now(); if (shouldPoll()) void pollJourney() }, 5000)
}
function stopPolling() { clearInterval(pollTimer); pollTimer = undefined }
async function pollJourney() {
  if (polling || busy.value || !loggedIn.value) return
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (!token || token !== sessionToken) { stopPolling(); journey.value = undefined; route.value = undefined; examDetail.value = undefined; scanPromptOpen.value = false; loggedIn.value = false; return }
  polling = true
  try {
    const next = await getJourney()
    error.value = ''
    if (!pageVisible.value || uni.getStorageSync(PATIENT_TOKEN_KEY) !== token || navigationMode.value !== 'exam') return
    await apply(next)
    // A performed laboratory order can advance the journey between two reads.
    // Re-read once after observing it so the next task, or the completed state,
    // is reflected without waiting for the following polling interval.
    if (currentIsFormal.value && isExamPerformed(examDetail.value)) {
      const progressed = await getJourney()
      if (pageVisible.value && uni.getStorageSync(PATIENT_TOKEN_KEY) === token && navigationMode.value === 'exam') await apply(progressed)
    }
  } catch {
    if (pageVisible.value && uni.getStorageSync(PATIENT_TOKEN_KEY) === token) error.value = '检查安排刷新失败，当前显示上次查询结果，请刷新或关注现场叫号。'
  } finally {
    polling = false
  }
}
onShow(() => {
  pageVisible.value = true
  clock.value = Date.now()
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (token !== sessionToken) { pageEpoch++; ordinarySelection.value={startId:'',targetId:''}; voiceNavigationSequence.value++; voiceNavigationNotice.value=''; simulator.prepare(); simulationStarted.value=false; journey.value = undefined; route.value = undefined; routeKey='';   simulationEnded.value=false; sawFormalTask.value=false; examDetail.value=undefined;  examAppointmentId.value=''; returnLocationId.value=''; returnLocationName.value=''; returnTargetError.value=''; examDetailError.value=''; scanPromptOpen.value=false; normalNavigation.clearNormalTarget(); outpatientAppointmentId.value = ''; outpatientSimulationFinished.value = false; outpatientAutostart = false; sessionToken = token; selectedLocationId.value = undefined; originPickerOpen.value = false }
  loggedIn.value = Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY))
  if (navigationMode.value === 'normal') {
    if (loggedIn.value && outpatientAutostart) void openOutpatientNavigation()
    else if (normalTargetId.value) void loadNormalTarget()
    if (simulationStarted.value) simulator.resume()
  }
  if (loggedIn.value && navigationMode.value === 'exam') { if(simulationStarted.value) simulator.resume(); refresh(); ensurePolling() }
  else if(!loggedIn.value) { simulator.prepare(); simulationStarted.value=false; journey.value = undefined; route.value = undefined; routeKey='';   simulationEnded.value=false; sawFormalTask.value=false; examDetail.value=undefined;  examAppointmentId.value=''; returnLocationId.value=''; returnLocationName.value=''; mapStart.value = ''; mapTarget.value = ''; stopPolling() }
})
onUnmounted(() => { scanPromptOpen.value=false; pageEpoch++; voiceNavigationSequence.value++; stopPolling(); pageVisible.value = false; simulator.pause(); unsubscribe() })
</script>
<style scoped src="./exam-journey.css"></style>
