<template>
  <view class="journey-page">
    <view class="page-header">
      <button class="header-action" @tap="home"><image class="header-icon" src="/static/teammate/icons/line-icon-014.svg" mode="aspectFit" /><text>返回首页</text></button>
      <button class="header-action" :disabled="busy || !loggedIn" @tap="refreshCurrent">{{ navigationMode === 'exam' ? '刷新进度' : '刷新地点' }}</button>
    </view>
    <view class="navigation-tabs">
      <button class="nav-pill" :class="{ 'current-navigation': navigationMode === 'exam' }" @tap="setNavigationMode('exam')">检查导航</button>
      <button class="nav-pill" :class="{ 'current-navigation': navigationMode === 'normal' }" @tap="setNavigationMode('normal')">常规导航</button>
    </view>
    <view v-if="!loggedIn" class="panel"><text>登录后查看您的检查安排与导航地点</text><button @tap="login">前往小程序登录</button></view>
    <view v-if="normalTargetId" v-show="navigationMode === 'normal'" class="panel normal-target-panel">
      <view class="section-title"><text class="heading">回诊导航</text><text class="hint">前往诊室</text></view>
      <text v-if="normalTargetError" class="error" role="alert">{{ normalTargetError }}</text>
      <template v-if="normalTarget">
        <view class="destination-row"><text class="destination">{{ normalTarget.name }}</text><text class="destination-floor">{{ normalTarget.floor }}楼</text></view>
        <text class="hint">请选择您当前所在位置，再规划前往回诊诊室的路线。</text>
        <button class="location" :disabled="normalBusy" @tap="normalPickerOpen = !normalPickerOpen"><text v-if="normalStart" class="location-text">当前位置：{{ normalStart.name }}<text class="location-floor">{{ normalStart.floor }}楼</text></text><text v-else class="location-text">选择您当前所在的位置</text><image class="location-arrow" src="/static/icons/nav/chevron-down.svg" mode="aspectFit" /></button>
        <LocationPicker v-if="normalPickerOpen" :locations="normalLocations" title="选择您当前的位置" hint="请对照身边的科室或地标确认位置。" :selected-id="normalStartId" @select="selectNormalStart" @close="normalPickerOpen = false" />
        <button :disabled="normalBusy || !normalStart" @tap="planNormalRoute">{{ normalRoute ? '重新规划回诊路线' : '规划回诊路线' }}</button>
      </template>
      <text v-else-if="normalTargetLoading" class="hint">正在加载回诊目的地…</text>
    </view>
    <view v-show="navigationMode === 'exam'">
    <view v-if="error" class="error" role="alert">{{ error }}</view>
    <view v-if="busy && !journey" class="panel">正在读取您的检查安排…</view>
    <template v-if="journey">
      <view class="panel">
        <view class="section-title"><text class="heading">{{ stageTitle }}</text><text class="hint">已完成 {{ completedCount }} / {{ journey.tasks.length }} 项</text></view>
        <template v-if="journey.status === 'EMPTY'">
          <text v-if="!hasPending" class="hint">暂时没有待检查项目，医生开单后会显示在这里。</text>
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
          <template v-if="currentIsFormal">
            <view v-if="examCalled" class="called-card" role="status"><text class="called-title">检验科已叫号</text><text>请立即前往 {{ currentDestinationName }}，并留意现场工作人员指引。</text></view>
            <view v-else-if="examInProgress" class="called-card in-progress-card" role="status"><text class="called-title">检查中</text><text>检验科已受理，请按现场工作人员指引完成检查。采样完成后会自动安排下一项或提示回诊。</text></view>
            <template v-if="!journey.current_task.arrived_at_ms && !examInProgress">
              <text v-if="!examCalled">请先前往 {{ currentDestinationName }}，到达后点击下方按钮登记到达。检验科受理后才会显示候检信息。</text>
              <button :disabled="busy" @tap="confirmArrival">我已到达检查室</button>
            </template>
            <text v-else-if="!examCalled && !examInProgress">{{ examDetailLoading ? '正在读取检验叫号信息…' : '已到达检查区域，请等待检验科叫号与采样。采样完成后会自动安排下一项或提示回诊。' }}</text>
          </template>
          <template v-else-if="!journey.current_task.arrived_at_ms">
            <text role="status">{{ simulationEnded ? '路线演示已结束。请在实际到达检查室后确认。' : inTarget ? '已进入检查室范围，可以签到入队。' : simulationStarted ? '尚未到达：请跟随红点前往目标检查室。' : '尚未到达：点击“开始模拟”前往检查室。' }}</text>
            <button :disabled="!canCheckIn" @tap="checkIn">{{ busy ? '处理中…' : '我已到达检查室' }}</button>
            <button v-if="inTarget || simulatedAway" class="header-action" :disabled="busy" @tap="toggleSimulatedAway">{{ simulatedAway ? '返回检查室' : '模拟离开' }}</button>
          </template>
          <template v-else><text>已登记到达，请等待叫号并完成检查。</text><button :disabled="busy" @tap="confirmComplete">我已完成这项检查</button></template>
          <text v-if="!currentIsFormal && !route && !journey.current_task.arrived_at_ms" class="hint">路线暂未加载，可点击右上角刷新重试。</text>
        </template>
        <template v-else><text>暂未读取到当前检查任务，请刷新进度；如已完成全部检查，可按医嘱回诊。</text><button v-if="showReturnToClinic" :disabled="busy" @tap="returnToClinic">回诊导航</button></template>
      </view>
      <view v-if="journey.queue && journey.status === 'ACTIVE' && !examInProgress" class="panel">
        <view class="section-title"><text class="heading">{{ journey.queue.location_name }}候检情况</text><text class="hint">{{ queueTime }}</text></view>
        <view v-if="!currentIsFormal && legacyQueueCalled" class="called-card" role="status"><text class="called-title">已叫号</text><text>请立即前往 {{ journey.queue.location_name }}，并留意现场工作人员指引。</text></view>
        <view v-if="hasQueueDetail" class="queue-detail">
          <text>我的号码　{{ journey.queue.queue_no || '—' }}</text>
          <text>当前叫号　{{ journey.queue.current_no || '—' }}</text>
          <text v-if="journey.queue.ahead_count != null">前方候检　{{ journey.queue.ahead_count }} 人</text>
          <text v-if="journey.queue.estimated_minutes != null">预计等待　{{ journey.queue.estimated_minutes }} 分钟</text>
          <text v-if="journey.queue.queue_status">排队状态　{{ queueStatusText }}</text>
        </view>
        <view v-if="journey.queue.waiting_count != null || journey.queue.in_service_count != null" class="queue-summary"><view v-if="journey.queue.waiting_count != null"><text class="number">{{ journey.queue.waiting_count }}</text><text>候检人数</text></view><view v-if="journey.queue.in_service_count != null"><text class="number">{{ journey.queue.in_service_count }}</text><text>检查中</text></view></view>
        <text v-if="journey.queue.my_position != null" class="mine">我的候检位置：第 {{ journey.queue.my_position }} 位，前方约 {{ Math.max(0, journey.queue.my_position - 1) }} 人候检</text>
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
      <IndoorNavigation ref="navigationView" :embedded="mapEmbedded" :exam-route="mapRoute" :exam-position="patientPosition" :exam-progress="progress" :simulation-started="simulationStarted" :overlay-open="arrivalReminderOpen" :simulation-disabled="busy" :exam-start="mapStartId" :exam-target="mapTargetId" :exam-locations="mapLocations" :exam-start-name="mapStartName" :exam-target-name="mapTargetName" @simulation-ended="simulationEnded = true" @restart-simulation="restartSimulation" />
      <text class="map-note">红点为模拟患者位置，不会代替正式到达确认；普通检查进入目标范围后可签到入队。地图与路线仅供参考。</text>
    </view>
    <view v-if="navigationMode === 'exam' && journey?.can_restart && !hasFormalTasks && !showReturnToClinic" class="restart-row"><button class="restart-link" :disabled="busy" @tap="confirmRestart">重新开始</button></view>
    <view v-if="arrivalReminderOpen && !currentIsFormal" class="arrival-overlay">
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
import { getNavigationLocations, getNavigationPath } from '@/features/indoor-navigation/api'
import {
  getAppointmentQueue,
  getExamOrder,
  getJourney,
  getExamPath,
  isExamCalled,
  isExamPerformed,
  isFormalTask,
  isQueueCalled,
  replanJourney,
  restartJourney,
  shouldNotifyExamCall,
  startJourney,
  taskAction,
} from '@/features/exam-journey/api'
import type { ExamOrderDetail, Journey, JourneyQueue } from '@/features/exam-journey/api'

interface JourneyLocation { id: string; name: string; floor: number; x: number; z: number }
const formalTask = isFormalTask
const queueIsCalled = isQueueCalled

const navigationMode = ref<'exam'|'normal'>('exam')
const navigationView = ref<{pause?:()=>void;refresh?:()=>Promise<void>}>()
const normalTargetId = ref('')
const normalLocations = ref<JourneyLocation[]>([])
const normalCatalogVersion = ref<string | null>(null)
const normalTargetLoading = ref(false)
const normalTargetError = ref('')
const normalStartId = ref('')
const normalPickerOpen = ref(false)
const normalRoute = ref<Route>()
const normalBusy = ref(false)
let normalLoadSequence = 0

const normalTarget = computed(() => normalLocations.value.find(location => location.id === normalTargetId.value))
const normalStart = computed(() => normalLocations.value.find(location => location.id === normalStartId.value))

function selectNormalStart(id: string) {
  normalStartId.value = id
  normalRoute.value = undefined
  normalPickerOpen.value = false
}

async function loadNormalTarget() {
  if (!normalTargetId.value) return
  const sequence = ++normalLoadSequence
  normalTargetLoading.value = true
  normalTargetError.value = ''
  try {
    const data = await getNavigationLocations()
    if (sequence !== normalLoadSequence) return
    normalLocations.value = data.locations
    normalCatalogVersion.value = data.navigation_cost_version
    if (!data.locations.some(location => location.id === normalTargetId.value)) {
      normalTargetError.value = '暂未找到回诊目的地，可继续使用常规导航选择地点。'
    }
  } catch (e) {
    if (sequence !== normalLoadSequence) return
    normalLocations.value = []
    normalTargetError.value = '回诊导航服务暂不可用，可继续使用常规导航选择地点。'
  } finally {
    if (sequence === normalLoadSequence) normalTargetLoading.value = false
  }
}

async function planNormalRoute() {
  if (normalBusy.value || !normalStart.value || !normalTarget.value) return
  normalBusy.value = true
  normalTargetError.value = ''
  try {
    normalRoute.value = await getNavigationPath(normalStartId.value, normalTargetId.value, normalCatalogVersion.value)
  } catch (e) {
    normalTargetError.value = e instanceof Error ? e.message : '回诊路线暂不可用，请稍后重试。'
  } finally {
    normalBusy.value = false
  }
}

onLoad(options=>{
  navigationMode.value=options?.mode === 'normal' ? 'normal' : 'exam'
  normalTargetId.value = String(options?.target || '')
  uni.setNavigationBarTitle?.({title:'院内导航'})
})
onHide(()=>{pageVisible.value=false;arrivalReminderOpen.value=false;simulator.pause();navigationView.value?.pause?.();stopPolling()})
const loggedIn = ref(Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY)))
const error = ref(''), busy = ref(false), simulationEnded = ref(false)
const journey = ref<Journey>(), route = ref<Route>()
const sawFormalTask = ref(false)
const examDetail = ref<ExamOrderDetail>()
const examDetailLoading = ref(false)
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
let completionKey = ''
let arrivalKey = ''
let routeKey = ''
let sessionToken = uni.getStorageSync(PATIENT_TOKEN_KEY)
let pollTimer: ReturnType<typeof setInterval> | undefined
let polling = false
const simulator = new SimulatedLocationProvider()
const locationProvider: LocationProvider = simulator
const patientPosition = ref<Position>()
const unsubscribe = locationProvider.subscribe(position => { patientPosition.value = position })
const simulatedAway = ref(false), arrivalReminderOpen = ref(false)
const simulationStarted = ref(false)
const pageVisible = ref(true)
const remindedTasks = new Set<string>()
const completedCount = computed(() => journey.value?.tasks.filter(t => t.status === 'COMPLETED').length || 0)
const hasPending = computed(() => journey.value?.tasks.some(t => !['COMPLETED','CANCELLED'].includes(t.status || '')))
const hasFormalTasks = computed(() => sawFormalTask.value || Boolean(journey.value?.tasks.some(formalTask) || formalTask(journey.value?.current_task)))
// A completed formal journey may come back without a task list; keep return navigation available.
const showReturnToClinic = computed(() => hasFormalTasks.value || Boolean(journey.value?.return_location_id || examAppointmentId.value))
const currentIsFormal = computed(() => formalTask(journey.value?.current_task))
const isExamInProgress = (exam?: ExamOrderDetail | null) => exam?.status === 'ACCEPTED' && !isExamPerformed(exam)
const examInProgress = computed(() => isExamInProgress(examDetail.value))
const examCalled = computed(() => isExamCalled(examDetail.value) && !examInProgress.value)
const legacyQueueCalled = computed(() => {
  if (currentIsFormal.value) return false
  const queue = journey.value?.queue
  return queueIsCalled(queue) || Boolean(queue?.called_at_ms && !queue.queue_status)
})
const hasQueueDetail = computed(() => {
  const queue = journey.value?.queue
  if (currentIsFormal.value) return false
  return Boolean(queue && (queue.queue_no || queue.current_no || queue.ahead_count != null || queue.estimated_minutes != null || queue.queue_status))
})
const queueStatusText = computed(() => (({
  WAITING: '候检中', CALLED: '已叫号', SKIPPED: '已过号', IN_PROGRESS: '检查中', COMPLETED: '已完成',
} as Record<string,string>)[journey.value?.queue?.queue_status || ''] || journey.value?.queue?.queue_status || ''))
const stageTitle = computed(() => {
  if (journey.value?.status === 'EMPTY') return '检查安排'
  if (journey.value?.status === 'COMPLETED') return '检查已完成'
  if (currentIsFormal.value) return examInProgress.value ? '检查中' : examCalled.value ? '已叫号' : journey.value?.current_task?.arrived_at_ms ? '等待检验科叫号' : '前往检查室'
  if (journey.value?.current_task?.arrived_at_ms) return '已到达 / 候诊中'
  return '前往检查室'
})
const currentTargetId = computed(() => journey.value?.current_task?.room_id || journey.value?.queue?.location_id || '')
const currentDestinationName = computed(() => journey.value?.current_task?.room_name
  || journey.value?.queue?.location_name
  || roomName(currentTargetId.value)
  || '检查室')
const currentTaskKey = computed(() => journey.value?.plan && journey.value.current_task ? journey.value.plan.plan_id + ':' + journey.value.current_task.task_id : '')
const target = computed(() => locations.value.find(location => location.id === journey.value?.current_task?.room_id) ||
  (mapTarget.value === journey.value?.current_task?.room_id ? route.value?.points[route.value.points.length - 1] : undefined))
const inTarget = computed(() => isWithinTarget(patientPosition.value, target.value))
const canCheckIn = computed(() => loggedIn.value && pageVisible.value && navigationMode.value === 'exam' && !busy.value &&
  !currentIsFormal.value && journey.value?.status === 'ACTIVE' && Boolean(journey.value?.plan && journey.value.current_task && !journey.value.current_task.arrived_at_ms) && inTarget.value)
const progress = computed(() => route.value ? locationProgress(route.value, patientPosition.value) : 0)
watch([canCheckIn, currentTaskKey], () => {
  const key = currentTaskKey.value
  if (!canCheckIn.value || !key || remindedTasks.has(key) || uni.getStorageSync('exam-arrival-reminder:' + key) === true) return
  remindedTasks.add(key)
  uni.setStorageSync('exam-arrival-reminder:' + key, true)
  arrivalReminderOpen.value = true
})
const destinationTitle = computed(() => {
  const task = journey.value?.current_task
  return [...new Set([task?.exam_name?.trim(), task?.room_name?.trim(), journey.value?.queue?.location_name?.trim()].filter(Boolean))].join('，')
    || currentDestinationName.value
})
const destinationFloor = computed(() => journey.value?.current_task?.floor != null ? `${journey.value.current_task.floor}楼` : '请核对现场位置')
const destinationHint = computed(() => {
  const task = journey.value?.current_task
  if (!task) return ''
  if (typeof task.estimated_wait_s === 'number') {
    return `${destinationFloor.value}，预计等待约 ${Math.max(0, Math.ceil(task.estimated_wait_s / 60))} 分钟，实际以现场叫号为准`
  }
  if (currentIsFormal.value) return '检验叫号信息以检验科最新状态为准'
  return destinationFloor.value
})
const queueTime = computed(() => journey.value?.queue?.updated_at_ms ? new Date(journey.value.queue.updated_at_ms).toLocaleTimeString() + ' 更新' : '')
const mapEmbedded = computed(() => navigationMode.value === 'exam' || Boolean(normalTarget.value))
const mapRoute = computed(() => navigationMode.value === 'exam' ? route.value : normalRoute.value)
const mapStartId = computed(() => navigationMode.value === 'exam' ? mapStart.value : normalStartId.value)
const mapTargetId = computed(() => navigationMode.value === 'exam' ? mapTarget.value : normalTargetId.value)
const mapLocations = computed(() => navigationMode.value === 'exam' ? locations.value : normalLocations.value)
const mapStartName = computed(() => mapLocations.value.find(location => location.id === mapStartId.value)?.name || (navigationMode.value === 'exam' ? '检查室' : '当前位置'))
const mapTargetName = computed(() => mapLocations.value.find(location => location.id === mapTargetId.value)?.name || (navigationMode.value === 'exam' ? '检查室' : '回诊诊室'))
function roomName(id?:string){ return locations.value.find(room=>room.id===id)?.name || '检查室' }
function taskState(task: Journey['tasks'][number]) {
  if (task.status === 'COMPLETED') return '已完成'
  if (task.status === 'CANCELLED') return '已取消'
  if (journey.value?.current_task?.task_id === task.task_id) {
    if (currentIsFormal.value) return examInProgress.value ? '检查中' : examCalled.value ? '已叫号' : journey.value.current_task.arrived_at_ms ? '候检中' : '当前前往'
    if (!journey.value.current_task.arrived_at_ms) return '当前前往'
    return '候检中'
  }
  return ({ PAID: '待受理', ACCEPTED: '检验中', PERFORMED: '已采样' } as Record<string,string>)[task.status || ''] || '待安排'
}
function queueCallKey(queue?: JourneyQueue | null) {
  if (!queue || !(queueIsCalled(queue) || (queue.called_at_ms && !queue.queue_status))) return ''
  return `${queue.location_id || ''}|${queue.queue_no || ''}|${queue.called_at_ms || ''}`
}
function setNavigationMode(mode:'exam'|'normal') {
  if(mode === navigationMode.value)return
  navigationView.value?.pause?.()
  arrivalReminderOpen.value = false
  if (mode === 'normal') simulator.pause()
  else if (simulationStarted.value) simulator.resume()
  stopPolling()
  navigationMode.value=mode
  if(mode === 'exam' && loggedIn.value){void refresh();ensurePolling()}
  if(mode === 'normal' && normalTargetId.value)void loadNormalTarget()
}
function refreshCurrent(){
  if(navigationMode.value === 'exam')return refresh()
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
}

async function loadExamDetail(task: NonNullable<Journey['current_task']>, notify = true) {
  const examId = task.task_id
  examDetailLoading.value = true
  try {
    const detail = await getExamOrder(examId)
    if (journey.value?.current_task?.task_id !== examId) return
    examDetail.value = detail
    if (detail.appointment_id) examAppointmentId.value = detail.appointment_id
    if (notify && !isExamInProgress(detail) && shouldNotifyExamCall(examId, detail)) {
      uni.showToast?.({ title: `检验科已叫号，请前往${currentDestinationName.value}`, icon: 'none', duration: 5000 })
    }
  } catch {
    // Keep the last known call state on a transient detail refresh failure.
  } finally {
    if (journey.value?.current_task?.task_id === examId) examDetailLoading.value = false
  }
}

async function loadReturnTarget() {
  if (returnTargetLoading.value) return
  returnTargetLoading.value = true
  returnTargetError.value = ''
  try {
    if (!examAppointmentId.value) {
      const completedFormalTask = [...(journey.value?.tasks || [])].reverse().find(task => formalTask(task))
      if (completedFormalTask) {
        const detail = await getExamOrder(completedFormalTask.task_id)
        if (detail.appointment_id) examAppointmentId.value = detail.appointment_id
      }
    }
    if (!examAppointmentId.value) {
      returnTargetError.value = '暂未读取到原诊室，可继续使用常规导航选择地点。'
      return
    }
    const queue = await getAppointmentQueue(examAppointmentId.value)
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
  const previousFormal = Boolean(journey.value?.tasks.some(formalTask) || formalTask(journey.value?.current_task))
  const nextIsFormal = Boolean(next.tasks.some(formalTask) || formalTask(next.current_task))
  const previousCallKey = previousFormal ? '' : queueCallKey(journey.value?.queue)
  const nextCallKey = nextIsFormal ? '' : queueCallKey(next.queue)
  const changed = journey.value?.current_task?.task_id !== next.current_task?.task_id || journey.value?.plan?.plan_id !== next.plan?.plan_id || journey.value?.plan?.revision !== next.plan?.revision
  journey.value = next
  if (nextIsFormal) sawFormalTask.value = true
  else if (next.status !== 'COMPLETED') sawFormalTask.value = false
  if (changed) {
    simulator.prepare()
    simulationStarted.value = false
    simulatedAway.value = false
    arrivalReminderOpen.value = false
    simulationEnded.value = false
    completionKey = ''
    arrivalKey = ''
    examDetail.value = undefined
    examDetailLoading.value = false
  }
  if (next.current_task?.arrived_at_ms || next.status !== 'ACTIVE') arrivalReminderOpen.value = false
  if (next.status !== 'ACTIVE') { simulator.prepare(); simulationStarted.value = false }
  if (!selectedLocation.value) selectedLocationId.value = undefined
  if (nextCallKey && nextCallKey !== previousCallKey) {
    uni.showToast?.({ title: `已叫号，请前往${next.queue?.location_name || '检查室'}`, icon: 'none', duration: 5000 })
  }
  if (next.status === 'ACTIVE' && next.current_task && formalTask(next.current_task)) {
    await loadExamDetail(next.current_task)
  } else if (next.status !== 'ACTIVE') {
    examDetail.value = undefined
  }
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
  // Keep the previous route visible while waiting, completing, or retrying a request.
  const nextRouteKey = `${next.plan?.plan_id || ''}:${next.plan?.revision ?? ''}:${next.current_task?.task_id || ''}`
  if (next.status === 'ACTIVE' && next.plan && next.current_task?.room_id && (!route.value || routeKey !== nextRouteKey)) {
    const nextRoute = await getExamPath(next.current_location, next.current_task.room_id, next.plan?.navigation_cost_version ?? next.navigation_cost_version)
    routeKey = nextRouteKey
    mapStart.value = next.current_location; mapTarget.value = next.current_task.room_id; route.value = nextRoute
    simulationStarted.value = false
    simulatedAway.value = false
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
function confirmArrival() {
  if (busy.value || !journey.value?.plan || !journey.value.current_task || journey.value.current_task.arrived_at_ms || examInProgress.value) return
  uni.showModal({ title: '确认实际到达', content: '请确认您已实际到达' + roomName(currentTargetId.value) + '。模拟播放结束不代表实际到达。', confirmText: '确认到达', cancelText: '取消', success: result => { if (result.confirm) run(async () => { if (journey.value?.plan && journey.value.current_task) await apply(await taskAction(journey.value, 'arrivals')) }) } })
}
function restartSimulation() {
  if (!route.value || busy.value || navigationMode.value !== 'exam' || mapTarget.value !== journey.value?.current_task?.room_id) return
  simulatedAway.value = false
  simulationStarted.value = true
  simulator.follow(route.value)
}
function toggleSimulatedAway() {
  if (busy.value || currentIsFormal.value || !target.value || journey.value?.current_task?.arrived_at_ms) return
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
    arrivalKey = ''
    simulatedAway.value = false
    arrivalReminderOpen.value = false
  })
}
function confirmComplete() {
  if (busy.value || currentIsFormal.value || !journey.value?.plan || !journey.value.current_task) return
  uni.showModal({ title: '确认检查完成', content: '仅在本项检查实际结束后确认。确认后将安排下一项检查。', success: result => { if (result.confirm) complete() } })
}
function confirmRestart(){
  if(busy.value || hasFormalTasks.value || showReturnToClinic.value)return
  uni.showModal({title:'重新开始',content:'本轮检查将回到待开始状态，之后可重新选择起点安排检查。确定继续吗？',confirmText:'重新开始',success:result=>{
    if(!result.confirm)return
    run(async()=>{const next=await restartJourney();navigationView.value?.pause?.();simulator.prepare();simulationStarted.value=false;route.value=undefined;mapStart.value='';mapTarget.value='';routeKey='';completionKey='';arrivalKey='';simulationEnded.value=false;arrivalReminderOpen.value=false;simulatedAway.value=false;sawFormalTask.value=false;selectedLocationId.value=undefined;originPickerOpen.value=false;await apply(next)})
  }})
}
function complete() { return run(async () => { if (!journey.value?.plan || !journey.value.current_task || currentIsFormal.value) return; if (!completionKey) completionKey = 'exam-' + Date.now() + '-' + Math.random().toString(36).slice(2); const next = await taskAction(journey.value, 'completions', completionKey); await apply(next); completionKey = '' }) }
function shouldPoll() { return navigationMode.value === 'exam' && loggedIn.value && journey.value?.status === 'ACTIVE' && hasFormalTasks.value }
function ensurePolling() {
  if (pollTimer || navigationMode.value !== 'exam' || !loggedIn.value || !hasFormalTasks.value) return
  pollTimer = setInterval(() => { if (shouldPoll()) void pollJourney() }, 5000)
}
function stopPolling() { clearInterval(pollTimer); pollTimer = undefined }
async function pollJourney() {
  if (polling || busy.value || !loggedIn.value) return
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (!token) return
  polling = true
  try {
    const next = await getJourney()
    if (uni.getStorageSync(PATIENT_TOKEN_KEY) !== token || navigationMode.value !== 'exam') return
    await apply(next)
    // A performed laboratory order can advance the journey between two reads.
    // Re-read once after observing it so the next task, or the completed state,
    // is reflected without waiting for the following polling interval.
    if (currentIsFormal.value && isExamPerformed(examDetail.value)) {
      const progressed = await getJourney()
      if (uni.getStorageSync(PATIENT_TOKEN_KEY) === token && navigationMode.value === 'exam') await apply(progressed)
    }
  } catch {
    // A transient polling failure must not clear the last known journey.
  } finally {
    polling = false
  }
}
onShow(() => {
  pageVisible.value = true
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (token !== sessionToken) { simulator.prepare(); simulationStarted.value=false; journey.value = undefined; route.value = undefined; routeKey=''; completionKey = ''; arrivalKey=''; arrivalReminderOpen.value=false; simulatedAway.value=false; simulationEnded.value=false; sawFormalTask.value=false; examDetail.value=undefined; examDetailLoading.value=false; examAppointmentId.value=''; returnLocationId.value=''; returnLocationName.value=''; returnTargetError.value=''; remindedTasks.clear(); sessionToken = token; selectedLocationId.value = undefined; originPickerOpen.value = false }
  loggedIn.value = Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY))
  if (navigationMode.value === 'normal' && normalTargetId.value) void loadNormalTarget()
  if (loggedIn.value && navigationMode.value === 'exam') { if(simulationStarted.value) simulator.resume(); refresh(); ensurePolling() }
  else if(!loggedIn.value) { simulator.prepare(); simulationStarted.value=false; journey.value = undefined; route.value = undefined; routeKey=''; completionKey = ''; arrivalKey=''; arrivalReminderOpen.value=false; simulatedAway.value=false; simulationEnded.value=false; sawFormalTask.value=false; examDetail.value=undefined; examDetailLoading.value=false; examAppointmentId.value=''; returnLocationId.value=''; returnLocationName.value=''; mapStart.value = ''; mapTarget.value = ''; stopPolling() }
})
onUnmounted(() => { stopPolling(); pageVisible.value = false; simulator.pause(); unsubscribe() })
</script>
<style scoped>
.journey-page{max-width:1140px;margin:auto;padding:12px 16px 32px;color:var(--yn-ink,#233d35);background:var(--yn-neutral,#f4f8f5)}
.section-title{display:flex;align-items:center;justify-content:space-between;gap:12px}.panel{display:flex;flex-direction:column;gap:14px;padding:18px;margin:14px 0;background:white;border:1px solid #dde7e1;border-radius:12px}.map-panel{border-radius:12px;overflow:hidden;background:white}.map-note{display:block;padding:0 18px 14px;font-size:12px;color:#60746a}.heading{font-size:18px;font-weight:700}.destination-row{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px}.destination{font-size:20px;font-weight:700}.destination-floor{font-size:14px;font-weight:600;color:#60746a}.hint{font-size:12px;color:#60746a;line-height:1.6}.error{padding:12px;background:#fff1ec;color:#a83131;margin-bottom:12px;border-radius:8px}.task{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #e6ede8}.mine{color:#277056;font-weight:700}.location{display:flex;align-items:center;gap:8px;width:100%;padding:12px;border:1px solid #cbdcd2;border-radius:8px;background:white;color:#233d35;text-align:left;line-height:1.6}.location::after{border:0}.location-text{flex:1;min-width:0}.location-floor{margin-left:6px;color:#60746a;font-size:13px}.location-arrow{width:16px;height:16px;flex-shrink:0}button{margin:0;background:#477f6b;color:white;font-size:14px}.queue-summary{display:flex;gap:40px}.queue-summary>view{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#60746a}.number{font-size:28px;color:#233d35;font-weight:700}
.called-card{display:flex;flex-direction:column;gap:4px;padding:14px;border:1px solid #d6b36a;border-radius:10px;background:#fff8e7;color:#7c5212;font-size:14px;line-height:1.6}.called-title{font-size:18px;font-weight:700}.queue-detail{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px;padding:12px 14px;border:1px solid #dce7e1;border-radius:8px;background:#f7faf8;font-size:13px;color:#38574a}.normal-target-panel{margin-top:0}

/* Navigation controls retain separate destinations; the active segment is a page label. */
.page-header{display:flex;align-items:center;justify-content:space-between;padding:2px 0 12px;gap:12px}
.header-action{display:flex;align-items:center;justify-content:center;gap:4px;min-height:36px;padding:0 12px;border:1px solid #dbe5df;border-radius:18px;background:#fff;color:#496557;font-size:13px;line-height:1.4}.header-icon{width:15px;height:15px;flex-shrink:0}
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
