<template>
  <view class="page">
    <view v-if="loading" class="page-state">正在加载预约信息</view>

    <view v-else-if="doctor" class="booking-page">
      <view class="doctor-card">
        <image v-if="avatarUrl" class="doctor-avatar" :src="avatarUrl" mode="aspectFill" />
        <view v-else class="doctor-avatar avatar-fallback">{{ doctor.name.slice(0, 1) }}</view>
        <view class="doctor-info">
          <view class="doctor-name-row">
            <text class="doctor-name">{{ doctor.name }}</text>
            <text v-if="doctor.title" class="doctor-title">{{ doctor.title }}</text>
          </view>
          <text class="doctor-department">{{ doctor.departmentName || departmentName }}</text>
          <text v-if="doctor.specialty" class="doctor-specialty">{{ doctor.specialty }}</text>
        </view>
        <text class="doctor-link" @tap="openDoctor">医生主页 ›</text>
      </view>

      <view v-if="selectionWarning" class="selection-warning">{{ selectionWarning }}</view>

      <view v-if="selectedAvailability && selectedAvailability.remaining > 0 && !showSchedule" class="appointment-card">
        <view class="section-heading">
          <text class="section-title">预约信息</text>
          <text class="change-link" @tap="changeTime">修改 ›</text>
        </view>
        <view class="appointment-date">
          <text class="appointment-day">{{ week(selectedDate) }}</text>
          <text class="appointment-date-value">{{ formatDate(selectedDate) }}</text>
        </view>
        <view class="appointment-row">
          <text class="row-label">就诊科室</text>
          <text class="row-value">{{ doctor.departmentName || departmentName }}</text>
        </view>
        <view class="appointment-row">
          <text class="row-label">就诊医生</text>
          <text class="row-value">{{ doctor.name }} {{ doctor.title || '' }}</text>
        </view>
        <view class="appointment-row">
          <text class="row-label">就诊时段</text>
          <text class="row-value">{{ selectedSlot }}门诊</text>
        </view>
        <view class="appointment-row">
          <text class="row-label">当前号源</text>
          <text class="row-value available">剩余 {{ selectedAvailability.remaining }} 个</text>
        </view>
        <view class="appointment-row">
          <text class="row-label">挂号费用</text>
          <text class="row-value fee-value">{{ registrationFeeText(selectedAvailability.registrationFeeCents, doctor.fee) || "暂未提供" }}</text>
        </view>
      </view>

      <view v-else class="schedule-panel">
        <view class="section-heading">
          <text class="section-title">选择就诊时间</text>
          <text class="section-note">号源实时更新</text>
        </view>
        <scroll-view v-if="dates.length" class="date-scroll" scroll-x :show-scrollbar="false">
          <view class="date-list">
            <view
              v-for="item in dates"
              :key="item"
              class="date-card"
              :class="{ selected: selectedDate === item }"
              @tap="selectDate(item)"
            >
              <text class="date-week">{{ week(item) }}</text>
              <text class="date-value">{{ formatDate(item) }}</text>
              <text class="date-status">{{ dateStatus(item) }}</text>
            </view>
          </view>
        </scroll-view>
        <view v-else class="empty-state">该医生暂无出诊排班</view>

        <view v-if="dates.length" class="period-filters">
          <view
            v-for="period in periods"
            :key="period"
            class="period-filter"
            :class="{ active: activePeriod === period }"
            @tap="activePeriod = period"
          >{{ period }}</view>
        </view>

        <view v-if="dates.length" class="slot-list">
          <view
            v-for="item in visibleAvailability"
            :key="item.slotId || item.date + item.timeSlot"
            class="slot-row"
            :class="{ selected: selectedAvailability === item }"
            @tap="chooseSlot(item)"
          >
            <view class="slot-main">
              <text class="slot-name">{{ item.timeSlot }}门诊</text>
              <text class="slot-availability" :class="{ available: item.remaining > 0 }">
                {{ item.remaining > 0 ? '剩余 ' + item.remaining + ' 个号源' : '已约满' }}
              </text>
            </view>
            <text v-if="item.registrationFeeCents != null || doctor.fee != null" class="slot-fee">{{ registrationFeeText(item.registrationFeeCents, doctor.fee) }}</text>
            <text class="slot-action">{{ item.remaining > 0 ? (selectedAvailability === item ? '已选择' : '选择') : '约满' }}</text>
          </view>
          <view v-if="!visibleAvailability.length" class="empty-state">
            当前日期暂无出诊时段，请查看其他日期。
          </view>
        </view>
      </view>

      <view class="patient-card">
        <view class="section-heading">
          <text class="section-title">就诊人信息</text>
          <text class="change-link" @tap="editPatientInfo">完善资料 ›</text>
        </view>
        <view class="patient-row">
          <view class="patient-avatar">{{ patientName.slice(0, 1) }}</view>
          <view class="patient-info">
            <text class="patient-name">{{ patientName }}</text>
            <text v-if="patientMeta" class="patient-meta">{{ patientMeta }}</text>
            <text v-if="patientPhone" class="patient-phone">{{ patientPhone }}</text>
          </view>
        </view>
        <view class="health-info-row">
          <text class="health-info-label">{{ USE_UNIFIED_GATEWAY ? '慢性病史' : '既往病史' }}</text>
          <text class="health-info-value">{{ patientHealthInfo.pastHistory || '未填写' }}</text>
        </view>
        <view class="health-info-row">
          <text class="health-info-label">过敏史</text>
          <text class="health-info-value">{{ patientHealthInfo.allergyHistory || '未填写' }}</text>
        </view>
      </view>

      <view class="notice">
        <text class="notice-title">预约须知</text>
        <text>请核对就诊人、医生和就诊时间。提交后可在挂号记录中查看预约信息。</text>
      </view>

      <view class="bottom-bar">
        <button
          class="submit-button"
          :disabled="!selectedAvailability || selectedAvailability.remaining <= 0 || showSchedule || submitting || booked"
          :loading="submitting"
          @tap="submit"
        >确认预约</button>
      </view>
    </view>

    <view v-else class="page-state">
      <text>暂时无法获取医生信息</text>
      <text class="back-link" @tap="goBack">返回医生列表</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { appointmentDetailUrl, createGatewayBooking, getGatewayDoctorBooking, hospitalDate, newBookingRequestId } from '@/api/gateway-triage'
import type { BookingAvailability } from '@/api/gateway-triage'
import type { DirectoryDoctor } from '@/api/gateway-doctors'
import { createRegistration, getDoctorDetail, getDoctorSchedule } from '@/api/patient'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { API_BASE_URL, showError } from '@/utils/request'
import { doctorAvatarUrl } from '@/utils/doctor-avatar'
import { registrationFeeText } from '@/utils/registration-fee'
import { getPatientHealthInfo } from '@/utils/patient-health-profile'
import { useAuthStore } from '@/stores/auth'

const doctor = ref<DirectoryDoctor>()
const dates = ref<string[]>([])
const availability = ref<BookingAvailability[]>([])
const selectedDate = ref('')
const selectedAvailability = ref<BookingAvailability>()
const selectedSlot = computed(() => selectedAvailability.value?.timeSlot)
const activePeriod = ref('全部时段')
const periods = ['全部时段', '上午', '下午']
const loading = ref(true)
const submitting = ref(false)
const booked = ref(false)
const showSchedule = ref(false)
const selectionWarning = ref('')
const requestIds = new Map<string, string>()
const departmentName = ref('门诊')
const auth = useAuthStore()
const localHealthInfo = ref(getPatientHealthInfo(auth.patient?.id, auth.patient))
const patientHealthInfo = computed(() => {
  if (!USE_UNIFIED_GATEWAY) return localHealthInfo.value
  const profile = auth.gatewayProfile
  return {
    age: profile?.is_initialized && profile.age > 0 ? profile.age : null,
    gender: profile?.gender === 'MALE' ? '男' : profile?.gender === 'FEMALE' ? '女' : profile?.gender === 'UNKNOWN' ? '' : profile?.gender || '',
    pastHistory: profile?.chronic_diseases?.join('、') || '',
    allergyHistory: profile?.allergies?.join('、') || '',
  }
})

const patientName = computed(() => (USE_UNIFIED_GATEWAY
  ? auth.gatewayContact?.display_name || auth.gatewayUsername
  : auth.patient?.name) || '当前就诊人')
const patientPhone = computed(() => USE_UNIFIED_GATEWAY ? auth.gatewayContact?.phone : auth.patient?.phone)
const patientMeta = computed(() => {
  const details = []
  if (patientHealthInfo.value.gender) details.push(patientHealthInfo.value.gender)
  if (patientHealthInfo.value.age !== null) details.push(String(patientHealthInfo.value.age) + '岁')
  return details.join('　')
})
const avatarUrl = computed(() => {
  return doctor.value ? doctorAvatarUrl(doctor.value.id, doctor.value.avatar, API_BASE_URL) : ''
})
const visibleAvailability = computed(() =>
  availability.value.filter(item =>
    item.date === selectedDate.value &&
    (activePeriod.value === '全部时段' || item.timeSlot === activePeriod.value)
  )
)
function week(date: string) {
  if (date === todayDate()) return '当日'
  const day = new Date(date + 'T00:00:00').getDay()
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][day]
}

function todayDate() {
  if (USE_UNIFIED_GATEWAY) return hospitalDate()
  const today = new Date()
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-')
}

function formatDate(date: string) {
  return date.slice(5).replace('-', '/')
}

function dateStatus(date: string) {
  const daySlots = availability.value.filter(item => item.date === date)
  if (!daySlots.length) return '无号'
  return daySlots.some(item => item.remaining > 0) ? '有号' : '约满'
}

function changeTime() {
  if (submitting.value || booked.value) return
  selectedAvailability.value = undefined
  selectionWarning.value = ''
  showSchedule.value = true
}

function selectDate(date: string) {
  selectedDate.value = date
  selectedAvailability.value = undefined
  selectionWarning.value = ''
}

function chooseSlot(slot: BookingAvailability) {
  if (slot.remaining <= 0) {
    uni.showToast({ title: '该时段已约满', icon: 'none' })
    return
  }
  selectedAvailability.value = slot
  selectionWarning.value = ''
  showSchedule.value = false
}

async function submit() {
  if (submitting.value || booked.value || !doctor.value || !selectedDate.value) return
  const slot = selectedAvailability.value
  if (!slot || slot.remaining <= 0 || (USE_UNIFIED_GATEWAY && !slot.slotId)) {
    selectionWarning.value = '当前号源已变化，请重新选择就诊时间。'
    showSchedule.value = true
    return
  }
  if (!auth.isLoggedIn()) {
    uni.showModal({
      title: '请先登录',
      content: '登录后才能提交预约。',
      confirmText: '去登录',
      success: result => {
        if (result.confirm) uni.navigateTo({ url: '/pages/auth/index' })
      },
    })
    return
  }

  submitting.value = true
  try {
    let id: string | number
    if (slot.slotId) {
      const requestId = requestIds.get(slot.slotId) ?? newBookingRequestId()
      requestIds.set(slot.slotId, requestId)
      id = (await createGatewayBooking(slot.slotId, requestId)).id
    } else {
      if (typeof doctor.value.id !== 'number') return
      id = (await createRegistration({
        doctorId: doctor.value.id,
        registrationDate: slot.date,
        timeSlot: slot.timeSlot,
      })).id
    }
    booked.value = true
    uni.showToast({ title: '预约并缴费成功', icon: 'success', duration: 1600 })
    setTimeout(() => uni.redirectTo({ url: appointmentDetailUrl(id) }), 1200)
  } catch (error) {
    const code = (error as { code?: number } | null)?.code
    if (slot.slotId && (code === 50001 || code === 40901)) requestIds.delete(slot.slotId)
    showError(error)
  } finally {
    submitting.value = false
  }
}

function openDoctor() {
  if (doctor.value) uni.navigateTo({ url: '/pages/doctors/detail?id=' + encodeURIComponent(doctor.value.id) })
}

function editPatientInfo() {
  uni.navigateTo({ url: '/pages/profile/edit' })
}

function goBack() {
  uni.navigateBack()
}

onLoad(async query => {
  const doctorId = USE_UNIFIED_GATEWAY ? String(query?.doctorId ?? '') : Number(query?.doctorId)
  if (!doctorId || (typeof doctorId === 'number' && (!Number.isSafeInteger(doctorId) || doctorId < 1))) {
    loading.value = false
    return
  }

  const requestedDate = String(query?.registrationDate || '')
  const requestedSlot = String(query?.timeSlot || '')
  const requestedSlotId = query?.slotId ? String(query.slotId) : ''
  const hasRequestedSlot = Boolean(requestedSlotId || (requestedDate && (requestedSlot === '上午' || requestedSlot === '下午')))
  try {
    if (typeof doctorId === 'string') {
      const result = await getGatewayDoctorBooking(doctorId)
      doctor.value = result.doctor
      availability.value = result.slots
      dates.value = [...new Set(result.slots.map(slot => slot.date))]
      selectionWarning.value = result.scheduleError
    } else {
      const [profile, schedule] = await Promise.all([getDoctorDetail(doctorId), getDoctorSchedule(doctorId)])
      doctor.value = profile
      dates.value = schedule.dates || []
      availability.value = schedule.availability || []
    }
    departmentName.value = doctor.value.departmentName || '门诊'

    if (requestedDate && dates.value.includes(requestedDate)) {
      selectedDate.value = requestedDate
    } else {
      selectedDate.value = dates.value[0] || ''
    }

    const requested = availability.value.find(slot => slot.remaining > 0 && (
      USE_UNIFIED_GATEWAY ? slot.slotId === requestedSlotId : slot.date === selectedDate.value && slot.timeSlot === requestedSlot
    ))
    if (requested) {
      selectedAvailability.value = requested
      selectedDate.value = requested.date
    } else if (hasRequestedSlot) {
      selectionWarning.value ||= '您选择的号源已变化，请重新选择。'
      showSchedule.value = true
    }
  } catch (error) {
    showError(error)
  } finally {
    loading.value = false
  }
})

onShow(() => {
  if (!USE_UNIFIED_GATEWAY) localHealthInfo.value = getPatientHealthInfo(auth.patient?.id, auth.patient)
  if (!auth.isLoggedIn()) return
  void auth.loadProfile().then(() => {
    if (!USE_UNIFIED_GATEWAY) localHealthInfo.value = getPatientHealthInfo(auth.patient?.id, auth.patient)
  }).catch(showError)
  if (USE_UNIFIED_GATEWAY) void auth.loadGatewayContact().catch(showError)
})
</script>

<style scoped>
.page { min-height: 100vh; padding: 20rpx 22rpx calc(124rpx + env(safe-area-inset-bottom)); background: var(--patient-page); color: var(--patient-ink); }
.doctor-card, .appointment-card, .schedule-panel, .patient-card, .notice { background: #fff; border: 1rpx solid var(--patient-line); }
.doctor-card { display: flex; align-items: center; padding: 22rpx 20rpx; }
.doctor-avatar { width: 96rpx; height: 96rpx; flex: none; border-radius: 50%; background: #E8F1EC; }
.avatar-fallback { display: flex; align-items: center; justify-content: center; color: var(--patient-primary); font-size: 36rpx; font-weight: 700; }
.doctor-info { min-width: 0; margin-left: 18rpx; flex: 1; }
.doctor-name-row { display: flex; align-items: baseline; flex-wrap: wrap; gap: 12rpx; }
.doctor-name { color: var(--patient-ink); font-size: 30rpx; font-weight: 750; }
.doctor-title { color: var(--patient-primary); font-size: 21rpx; }
.doctor-department, .doctor-specialty { display: block; margin-top: 7rpx; color: var(--patient-muted); font-size: 21rpx; }
.doctor-specialty { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.doctor-link, .change-link { flex: none; color: var(--patient-primary); font-size: 21rpx; }
.section-heading { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 17rpx; }
.section-title { padding-left: 12rpx; border-left: 6rpx solid var(--patient-primary); color: var(--patient-ink); font-size: 27rpx; font-weight: 750; }
.appointment-card, .schedule-panel, .patient-card { margin-top: 16rpx; padding: 22rpx 18rpx; }
.appointment-date { display: flex; align-items: baseline; gap: 15rpx; padding: 15rpx 0 19rpx; border-bottom: 1rpx solid var(--patient-line); }
.appointment-day { color: var(--patient-primary); font-size: 22rpx; font-weight: 700; }
.appointment-date-value { color: var(--patient-ink); font-size: 34rpx; font-weight: 750; }
.appointment-row { display: flex; justify-content: space-between; gap: 18rpx; padding: 16rpx 0; border-bottom: 1rpx solid var(--patient-line); font-size: 22rpx; }
.appointment-row:last-child { border-bottom: 0; padding-bottom: 0; }
.fee-value { color: #B17A3B; font-weight: 700; }
.row-label { flex: none; color: var(--patient-muted); }
.row-value { color: var(--patient-ink); text-align: right; }
.row-value.available { color: var(--patient-primary); }
.selection-warning { margin-top: 15rpx; padding: 15rpx 18rpx; background: #FFF4E7; color: #8A5420; font-size: 21rpx; line-height: 1.5; }
.section-note { color: var(--patient-muted); font-size: 19rpx; }
.date-scroll { width: 100%; white-space: nowrap; }
.date-list { display: flex; gap: 11rpx; }
.date-card { width: 126rpx; height: 139rpx; flex: none; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7rpx; border: 1rpx solid var(--patient-line); background: #fff; color: var(--patient-ink); }
.date-card.selected { border-color: var(--patient-primary); background: var(--patient-primary); color: #fff; }
.date-week { font-size: 20rpx; }
.date-value { font-size: 27rpx; font-weight: 700; }
.date-status { color: #858D89; font-size: 18rpx; }
.date-card.selected .date-status { color: rgba(255,255,255,.86); }
.period-filters { display: flex; gap: 11rpx; margin: 18rpx 0 13rpx; }
.period-filter { padding: 11rpx 21rpx; border: 1rpx solid var(--patient-line); color: var(--patient-muted); font-size: 21rpx; }
.period-filter.active { border-color: var(--patient-primary); color: var(--patient-primary); background: #EAF3ED; }
.slot-list { border-top: 1rpx solid var(--patient-line); }
.slot-row { display: flex; align-items: center; justify-content: space-between; min-height: 80rpx; border-bottom: 1rpx solid var(--patient-line); }
.slot-row.selected { background: #F6FAF7; }
.slot-main { display: flex; align-items: center; gap: 17rpx; }
.slot-fee { flex: none; color: #B17A3B; font-size: 23rpx; font-weight: 700; }
.slot-name { color: var(--patient-ink); font-size: 24rpx; font-weight: 650; }
.slot-availability { color: #7A827E; font-size: 20rpx; }
.slot-availability.available { color: var(--patient-primary); }
.slot-action { flex: none; color: var(--patient-primary); font-size: 21rpx; }
.empty-state, .page-state { padding: 58rpx 18rpx; color: var(--patient-muted); text-align: center; font-size: 22rpx; line-height: 1.7; }
.page-state { display: flex; flex-direction: column; align-items: center; padding-top: 180rpx; }
.patient-row { display: flex; align-items: center; padding: 3rpx 0; }
.patient-avatar { width: 66rpx; height: 66rpx; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: #EAF3ED; color: var(--patient-primary); font-size: 28rpx; font-weight: 700; }
.patient-info { flex: 1; min-width: 0; margin-left: 15rpx; }
.patient-name, .patient-meta, .patient-phone { display: block; }
.patient-name { color: var(--patient-ink); font-size: 24rpx; font-weight: 700; }
.patient-meta, .patient-phone { margin-top: 5rpx; color: var(--patient-muted); font-size: 20rpx; }
.health-info-row { display: flex; align-items: flex-start; gap: 18rpx; padding: 15rpx 0; border-top: 1rpx solid var(--patient-line); font-size: 21rpx; line-height: 1.55; }
.health-info-label { flex: none; width: 112rpx; color: var(--patient-muted); }
.health-info-value { min-width: 0; flex: 1; color: var(--patient-ink); white-space: normal; word-break: break-all; }
.notice { display: flex; flex-direction: column; gap: 8rpx; margin-top: 16rpx; padding: 19rpx; color: var(--patient-muted); font-size: 20rpx; line-height: 1.6; }
.notice-title { color: var(--patient-ink); font-size: 21rpx; font-weight: 700; }
.back-link { display: block; margin-top: 18rpx; color: var(--patient-primary); }
.bottom-bar { position: fixed; z-index: 10; right: 0; bottom: 0; left: 0; padding: 14rpx 24rpx calc(18rpx + env(safe-area-inset-bottom)); border-top: 1rpx solid var(--patient-line); background: #fff; }
.submit-button { width: 100%; height: 76rpx; margin: 0; border-radius: 6rpx; background: var(--patient-primary); color: #fff; font-size: 26rpx; line-height: 76rpx; }
.submit-button[disabled] { background: #E9EEEB; color: #87908B; }
/* PUMCH visual treatment */
.page { background: #F7F8F7; color: #202621; }
.doctor-card, .appointment-card, .schedule-panel, .patient-card, .notice { border-color: #D5DAD6; border-radius: 12rpx; box-shadow: none; }
.doctor-name, .appointment-date-value, .row-value, .slot-name, .patient-name, .notice-title { color: #202621; }
.doctor-title, .doctor-link, .change-link, .appointment-day, .row-value.available, .slot-action, .slot-availability.available, .back-link { color: #477F6B; }
.doctor-department, .doctor-specialty, .row-label, .section-note, .slot-availability, .patient-meta, .patient-phone { color: #4D5751; }
.section-title { border-left-color: #477F6B; color: #202621; font-size: 29rpx; }
.appointment-date, .appointment-row, .health-info-row, .bottom-bar { border-color: #D5DAD6; }
.date-card { border-color: #D5DAD6; border-radius: 10rpx; }
.date-card.selected { border-color: #477F6B; background: #477F6B; }
.period-filter { border-color: #D5DAD6; border-radius: 8rpx; color: #202621; }
.period-filter.active { border-color: #477F6B; background: #477F6B; color: #fff; }
.slot-list { border-color: #D5DAD6; }
.slot-row.selected { background: #F1F6F3; }
.patient-avatar { background: #E6F0EA; color: #477F6B; }
.bottom-bar { background: #fff; }
.submit-button { border-radius: 8rpx; background: #477F6B; }
.submit-button[disabled] { background: #E7EBE8; color: #626B66; }
</style>
