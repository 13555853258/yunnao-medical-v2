<template>
  <view v-if="item" class="page">
    <view class="state">
      <text class="status">{{ bookingStatus(item) }}</text>
      <text v-if="item.status === '待就诊'" class="status-tip">{{ item.checkedInAtMs != null ? '请在预约科室候诊，等待医生接诊。' : '请按预约时间提前到院报到。' }}</text>
      <text v-else-if="USE_UNIFIED_GATEWAY && item.status === '就诊中'" class="status-tip">医生签署后，您可以在这里查看本次门诊病历。</text>
      <text v-else-if="USE_UNIFIED_GATEWAY && item.status === '已就诊' && !item.signedRecordId" class="status-tip">本次就诊暂无门诊病历。</text>
      <text v-if="USE_UNIFIED_GATEWAY && item.status === '待就诊' && item.checkedInAtMs == null" class="status-tip">{{ checkWindow.message }}</text>
      <text v-if="errorText" class="sync-error">{{ errorText }}</text>
      <button v-if="tracking" class="refresh" size="mini" :disabled="loading" @tap="refreshProgress">刷新进度</button>
    </view>

    <AppointmentQueueCard
      v-if="showQueuePanel"
      :queue="queue"
      :loading="queueLoading || (!queue && !queueError)"
      :error="queueError"
    />

    <PrevisitForm v-if="USE_UNIFIED_GATEWAY && item.status === '待就诊' && item.checkedInAtMs != null"
      :key="item.id" :appointment-id="String(item.id)" />
    <view class="visit-time">
      <view class="time-icon"><image class="icon-svg" src="/static/icons/portal/visit.svg" mode="aspectFit" aria-hidden="true" /></view>
      <view class="time-content">
        <text class="time-label">就诊时间</text>
        <text class="time-date">{{ item.registrationDate }}</text>
      </view>
      <view class="period">{{ item.timeSlot }}</view>
    </view>

    <view class="card">
      <view><text>就诊科室</text><b>{{ item.departmentName }}</b></view>
      <view><text>接诊医生</text><b>{{ item.doctorName }}</b></view>
      <view v-if="item.patientName"><text>患者姓名</text><b>{{ item.patientName }}</b></view>
      <view><text>预约编号</text><b class="appointment-id">{{ typeof item.id === 'number' ? 'YN' + String(item.id).padStart(6, '0') : item.id }}</b></view>
    </view>

    <button v-if="USE_UNIFIED_GATEWAY && item.status === '待就诊' && item.checkedInAtMs == null" class="finish-button" :disabled="busy || loading || !checkWindow.allowed" :loading="busy" @tap="checkIn">就诊报到</button>
    <navigator v-if="item.encounterId" class="home-button" :url="examListUrl(item.encounterId)">本次检查缴费与报告</navigator>
    <navigator v-if="item.signedRecordId" class="finish-button" :url="recordDetailUrl(item.signedRecordId, 'outpatient')">查看本次门诊病历</navigator>
    <navigator
      :class="item.signedRecordId || (USE_UNIFIED_GATEWAY && canCheckIn(item)) ? 'home-button' : 'finish-button'"
      url="/pages/index/index"
      open-type="reLaunch"
      hover-class="finish-button-hover"
    >返回首页</navigator>
    <button v-if="item.status === '待就诊' && item.checkedInAtMs == null" class="cancel-button" :disabled="busy || loading" @tap="cancel">取消预约</button>
  </view>
  <view v-else class="page">
    <view class="state">
      <text class="status">{{ errorText || '正在加载预约详情' }}</text>
      <button v-if="errorText && id" class="finish-button" @tap="load">重新加载</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import AppointmentQueueCard from '@/components/AppointmentQueueCard.vue'
import PrevisitForm from '@/components/PrevisitForm.vue'
import { bookingStatus, canCheckIn, getGatewayBooking, newBookingRequestId, updateGatewayBooking } from '@/api/gateway-triage'
import { outpatientCheckInWindow } from '@/utils/check-in-hours'
import { examListUrl } from '@/api/gateway-exams'
import { recordDetailUrl } from '@/api/gateway-visit-records'
import type { BookingRecord } from '@/api/gateway-triage'
import { examJourneyUrl, getAppointmentQueue, shouldNotifyQueueCall } from '@/api/patient-visit-guidance'
import type { AppointmentQueue } from '@/api/patient-visit-guidance'
import { cancelRegistration, getRegistrationDetail } from '@/api/patient'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'
import { subscribeToQueueCalls } from '@/utils/queue-events'

const item = ref<BookingRecord>()
const id = ref<string | number>()
const busy = ref(false)
const errorText = ref('')
const queue = ref<AppointmentQueue>()
const queueLoading = ref(false)
const queueError = ref('')
const clock = ref(Date.now())
const checkWindow = computed(() => item.value
  ? outpatientCheckInWindow(item.value.registrationDate, item.value.rawTimeSlot ?? item.value.timeSlot, clock.value)
  : { allowed: false, message: '' })
let visible = false
let pageEpoch = 0
let requestId = ''

const loading = ref(false)
const tracking = computed(() => USE_UNIFIED_GATEWAY && (
  item.value?.status === '就诊中'
  || (item.value?.status === '待就诊' && item.value.checkedInAtMs != null)
))
const showQueuePanel = computed(() => USE_UNIFIED_GATEWAY
  && item.value?.status === '待就诊'
  && item.value.checkedInAtMs != null)
let timer: ReturnType<typeof setInterval> | undefined
let stopQueueEvents: (() => void) | undefined
let queueRequest = false
let lastQueueAttemptAt = 0
let sessionToken = String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')

async function loadQueue(booking: BookingRecord, requestToken: string): Promise<AppointmentQueue | undefined> {
  if (queueRequest || typeof booking.id !== 'string' || booking.status !== '待就诊' || booking.checkedInAtMs == null) return
  queueRequest = true
  queueLoading.value = true
  lastQueueAttemptAt = Date.now()
  try {
    const next = await getAppointmentQueue(booking.id)
    if (!visible || requestToken !== uni.getStorageSync(PATIENT_TOKEN_KEY) || id.value !== booking.id) return
    queue.value = next
    queueError.value = ''
    if (shouldNotifyQueueCall(next)) {
      uni.showToast({ title: '医生正在叫号，请前往诊室', icon: 'none', duration: 5000 })
    }
    return next
  } catch (error) {
    if (!visible || requestToken !== uni.getStorageSync(PATIENT_TOKEN_KEY) || id.value !== booking.id) return
    queueError.value = error instanceof Error ? error.message : '叫号信息暂时无法更新，请稍后重试。'
  } finally {
    queueRequest = false
    queueLoading.value = false
  }
}

async function load(forceQueue = false) {
  const key = id.value
  if (loading.value || !key) return
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  let accountChanged = false
  if (String(token || '') !== sessionToken) {
    sessionToken = String(token || '')
    accountChanged = true
    requestId = ''
    item.value = undefined
    queue.value = undefined
    queueError.value = ''
    lastQueueAttemptAt = 0
  }
  loading.value = true
  try {
    const booking = typeof key === 'string' ? await getGatewayBooking(key) : await getRegistrationDetail(key)
    if (!visible || token !== uni.getStorageSync(PATIENT_TOKEN_KEY)) {
      item.value = undefined
      queue.value = undefined
      queueError.value = ''
      errorText.value = '登录信息已变化，请重新打开挂号记录。'
      return
    }
    item.value = booking
    errorText.value = ''
    const checkedInAtMs = 'checkedInAtMs' in booking ? booking.checkedInAtMs : null
    if (!USE_UNIFIED_GATEWAY || typeof key !== 'string' || booking.status !== '待就诊' || checkedInAtMs == null) {
      stopQueueEvents?.()
      stopQueueEvents = undefined
      queue.value = undefined
      queueError.value = ''
      return
    }
    if (!stopQueueEvents) {
      stopQueueEvents = subscribeToQueueCalls(key, () => {
        if (visible && token === uni.getStorageSync(PATIENT_TOKEN_KEY)) {
          if (queueRequest) {
            setTimeout(() => {
              if (visible && token === uni.getStorageSync(PATIENT_TOKEN_KEY)) {
                void loadQueue(booking as BookingRecord, token)
              }
            }, 300)
          } else {
            void loadQueue(booking as BookingRecord, token)
          }
        }
      })
    }
    const queueDue = forceQueue || accountChanged || queue.value == null || Date.now() - lastQueueAttemptAt >= 5000
    if (queueDue) await loadQueue(booking as BookingRecord, token)
  } catch (error) {
    if (token !== uni.getStorageSync(PATIENT_TOKEN_KEY)) {
      item.value = undefined
      queue.value = undefined
      queueError.value = ''
    }
    errorText.value = error instanceof Error ? error.message : '暂时无法加载预约详情'
  } finally {
    loading.value = false
  }
}

function refreshProgress() {
  void load(true)
}

function stopTracking() {
  visible = false
  pageEpoch++
  clearInterval(timer)
  stopQueueEvents?.()
  stopQueueEvents = undefined
  timer = undefined
  queue.value = undefined
  queueError.value = ''
  lastQueueAttemptAt = 0
}

onLoad((query) => {
  if (USE_UNIFIED_GATEWAY) {
    const value = String(query?.id || '')
    if (value) id.value = value
  } else {
    const value = Number(query?.id)
    if (Number.isSafeInteger(value) && value > 0) id.value = value
  }
  if (!id.value) errorText.value = '预约编号无效，请返回重试。'
})

onShow(() => {
  stopTracking()
  visible = true
  clock.value = Date.now()
  void load()
  if (USE_UNIFIED_GATEWAY) {
    timer = setInterval(() => {
      clock.value = Date.now()
      if (tracking.value && !busy.value) void load()
    }, 5000)
  }
})
onHide(stopTracking)
onUnload(stopTracking)
onUnmounted(stopTracking)

async function checkIn() {
  const key = id.value
  if (busy.value || typeof key !== 'string' || !item.value || !canCheckIn(item.value)) return
  busy.value = true
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  const epoch = pageEpoch
  const current = () => Boolean(token) && visible && epoch === pageEpoch && token === uni.getStorageSync(PATIENT_TOKEN_KEY) && key === id.value
  try {
    const confirmed = await new Promise<boolean>(resolve => uni.showModal({
      title: '确认已到达医院',
      content: '请确认您本人已到达医院。报到后请前往对应候诊区域，留意叫号。',
      confirmText: '确认到院',
      success: result => resolve(result.confirm), fail: () => resolve(false),
    }))
    if (!confirmed || !current()) return
    const latest = await getGatewayBooking(key)
    if (!current()) return
    item.value = latest
    if (latest.checkedInAtMs != null) { await loadQueue(latest, token); return }
    if (!canCheckIn(latest)) throw new Error(outpatientCheckInWindow(latest.registrationDate, latest.rawTimeSlot ?? latest.timeSlot).message || '该预约当前不可报到，请刷新。')
    if (!requestId) requestId = newBookingRequestId()
    let checkedIn: BookingRecord
    try {
      checkedIn = await updateGatewayBooking(key, 'check-in', requestId)
    } catch (error) {
      if (!current()) return
      checkedIn = await getGatewayBooking(key)
      if (current()) item.value = checkedIn
      if (checkedIn.checkedInAtMs == null) throw error
    }
    if (!current()) return
    if (checkedIn.checkedInAtMs == null) throw new Error('报到结果尚未确认，请刷新预约状态后重试。')
    item.value = checkedIn
    requestId = ''
    queue.value = undefined
    queueError.value = ''
    lastQueueAttemptAt = 0
    uni.showToast({ title: '报到成功' })
    if (USE_UNIFIED_GATEWAY) {
      const nextQueue = await loadQueue(checkedIn, token)
      if (current() && nextQueue?.location_id) {
        const wantsNavigation = await new Promise<boolean>(resolve => uni.showModal({
          title: '报到成功',
          content: `是否需要导航前往${nextQueue.location_name || '预约科室'}？`,
          confirmText: '跳转导航',
          cancelText: '暂不需要',
          success: result => resolve(result.confirm),
          fail: () => resolve(false),
        }))
        if (wantsNavigation && current()) uni.navigateTo({ url: examJourneyUrl(nextQueue.location_id) })
      }
    }
  } catch (error) {
    if (current()) showError(error)
  } finally {
    busy.value = false
  }
}

function cancel() {
  const key = id.value
  if (busy.value || !key) return
  uni.showModal({
    confirmColor: '#D25D5D',
    title: '确认取消预约？',
    content: '取消后如需就诊，请重新预约。',
    success: async (result) => {
      if (!result.confirm || busy.value) return
      busy.value = true
      try {
        if (typeof key === 'string') {
          item.value = await updateGatewayBooking(key, 'cancel')
        } else {
          await cancelRegistration(key)
          await load()
        }
        uni.showToast({ title: '已取消' })
      } catch (error) {
        showError(error)
      } finally {
        busy.value = false
      }
    },
  })
}
</script>

<style scoped>
.page { min-height: 100vh; padding: 24rpx 24rpx 48rpx; background: var(--yn-canvas); color: var(--yn-ink); }
.state { padding: 32rpx 20rpx 26rpx; text-align: center; }
.state text { display: block; }
.status { margin: 17rpx 0 8rpx; color: var(--yn-ink); font-size: 34rpx; font-weight: 700; }
.status-tip { color: var(--yn-muted); font-size: 24rpx; }
.sync-error { color: #B7413A; font-size: 24rpx; }
.refresh { margin-top: 18rpx; background: #fff; color: #477F6B; }
.visit-time { display: flex; align-items: center; margin-bottom: 18rpx; padding: 24rpx; border: 1rpx solid var(--yn-line); border-left: 6rpx solid var(--yn-teal-mark); background: var(--yn-paper); color: var(--yn-ink); }
.time-icon { display: flex; align-items: center; justify-content: center; width: 68rpx; height: 68rpx; flex: none; margin-right: 19rpx; border-radius: 50%; background: #EAF3ED; }
.time-icon .icon-svg { width: 32rpx; height: 32rpx; }
.time-content { flex: 1; }
.time-content text { display: block; }
.time-label { margin-bottom: 7rpx; color: var(--yn-muted); font-size: 22rpx; }
.time-date { color: var(--yn-ink); font-size: 33rpx; font-weight: 700; }
.period { min-width: 94rpx; padding: 12rpx 17rpx; background: var(--yn-teal-mark); color: #fff; text-align: center; font-size: 28rpx; font-weight: 700; }
.card { padding: 8rpx 24rpx; border: 1rpx solid var(--yn-line); background: var(--yn-paper); }
.card view { display: flex; align-items: center; justify-content: space-between; gap: 20rpx; padding: 24rpx 0; border-bottom: 1rpx solid var(--yn-line); font-size: 24rpx; }
.card view:last-child { border: 0; }
.card text { color: var(--yn-muted); }
.card b { color: var(--yn-ink); font-weight: 650; text-align: right; }
.appointment-id { overflow-wrap: anywhere; }
.finish-button { display: flex; align-items: center; justify-content: center; height: 78rpx; margin-top: 28rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-size: 27rpx; font-weight: 700; }
.finish-button-hover { opacity: .82; transform: scale(.99); }
.home-button { text-align: center; padding: 24rpx 0; color: #477F6B; font-size: 26rpx; }
.cancel-button { margin-top: 16rpx; border: 1rpx solid #D8A7A4; border-radius: 4rpx; background: var(--yn-paper); color: #B7413A; font-size: 24rpx; }
/* PUMCH visual treatment */
.page { background: #F7F8F7; color: #202621; }
.status, .time-date, .card b { color: #202621; }
.status-tip, .time-label, .card text { color: #4D5751; }
.visit-time, .card { border-color: #D5DAD6; background: #fff; }
.visit-time { border-left-color: #477F6B; }
.time-icon { background: #E6F0EA; color: #477F6B; }
.period { background: #477F6B; }
.card view { border-bottom-color: #D5DAD6; }
.finish-button { border-radius: 8rpx; background: #477F6B; }
.cancel-button { border-radius: 8rpx; }
</style>
