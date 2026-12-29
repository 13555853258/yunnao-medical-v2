<template>
  <view class="page">
    <view v-if="loading" class="page-state">正在加载医生信息</view>
    <view v-else-if="doctor" class="doctor-page">
      <view class="doctor-profile">
        <view class="doctor-heading">
          <image v-if="avatarUrl" class="doctor-avatar" :src="avatarUrl" mode="aspectFill" />
          <view v-else class="doctor-avatar avatar-fallback">{{ doctor.name.slice(0, 1) }}</view>
          <view class="doctor-heading-info">
            <view class="name-row">
              <text class="doctor-name">{{ doctor.name }}</text>
              <text v-if="doctor.title" class="doctor-title">{{ doctor.title }}</text>
            </view>
            <text v-if="doctor.departmentName || !USE_UNIFIED_GATEWAY" class="department-name">{{ doctor.departmentName || '门诊' }}</text>
          </view>
        </view>
        <view v-if="doctor.specialty" class="profile-section">
          <text class="section-label">擅长领域</text>
          <text class="profile-copy">{{ doctor.specialty }}</text>
        </view>
        <view v-if="doctor.introduction" class="profile-section">
          <text class="section-label">医生简介</text>
          <text class="profile-copy">{{ doctor.introduction }}</text>
        </view>
      </view>

      <view class="schedule-section">
        <view class="section-heading">
          <text class="section-title">门诊出诊表</text>
          <text class="section-note">以当前号源为准</text>
        </view>
        <scroll-view v-if="dates.length" class="date-scroll" scroll-x :show-scrollbar="false">
          <view class="date-list">
            <view
              v-for="item in dates"
              :key="item"
              class="date-card"
              :class="{ selected: selectedDate === item }"
              @tap="selectedDate = item"
            >
              <text class="date-week">{{ week(item) }}</text>
              <text class="date-value">{{ item.slice(5).replace('-', '/') }}</text>
              <text class="date-status" :class="{ available: hasAvailableSlot(item) }">{{ dateStatus(item) }}</text>
            </view>
          </view>
        </scroll-view>
        <view v-else class="empty-schedule">
          <text>{{ scheduleError || (USE_UNIFIED_GATEWAY ? '未来一周暂无可预约号源' : '暂无出诊排班') }}</text>
          <text v-if="scheduleError" class="back-link" @tap="load">重新加载</text>
        </view>

        <view v-if="dates.length" class="slot-list">
          <view
            v-for="item in selectedAvailability"
            :key="item.slotId || item.date + item.timeSlot"
            class="slot-row"
          >
            <view class="slot-period">
              <text class="period-name">{{ item.timeSlot }}门诊</text>
              <text class="slot-status" :class="{ available: canBook(item) }">
                {{ expired(item) ? '已结束' : item.remaining > 0 ? '剩余 ' + item.remaining + ' 个号源' : '已约满' }}
              </text>
            </view>
            <text v-if="item.registrationFeeCents != null || doctor.fee != null" class="slot-fee">{{ registrationFeeText(item.registrationFeeCents, doctor.fee) }}</text>
            <button
              class="book-button"
              :disabled="!canBook(item)"
              @tap="book(item)"
            >{{ expired(item) ? '已结束' : item.remaining > 0 ? '预约' : '已约满' }}</button>
          </view>
          <view v-if="!selectedAvailability.length" class="empty-schedule">
            该日期暂无出诊时段，请选择其他日期。
          </view>
        </view>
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
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import type { DirectoryDoctor } from '@/api/gateway-doctors'
import { bookingConfirmationUrl, getGatewayDoctorBooking } from '@/api/gateway-triage'
import type { BookingAvailability } from '@/api/gateway-triage'
import { getDoctorDetail, getDoctorSchedule } from '@/api/patient'
import { API_BASE_URL, showError } from '@/utils/request'
import { doctorAvatarUrl } from '@/utils/doctor-avatar'
import { registrationFeeText } from '@/utils/registration-fee'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { bookingSlotExpired } from '@/utils/booking-hours'

const doctor = ref<DirectoryDoctor>()
const dates = ref<string[]>([])
const availability = ref<BookingAvailability[]>([])
const selectedDate = ref('')
const loading = ref(true)
const scheduleError = ref('')
let selectedId = ''
const now = ref(Date.now())
let clockTimer: ReturnType<typeof setInterval> | undefined

function expired(slot: BookingAvailability) {
  return bookingSlotExpired(slot.date, slot.timeSlot, now.value)
}

function canBook(slot: BookingAvailability) {
  return slot.remaining > 0 && !expired(slot)
}

function stopClock() {
  clearInterval(clockTimer)
  clockTimer = undefined
}

onShow(() => {
  stopClock()
  now.value = Date.now()
  clockTimer = setInterval(() => { now.value = Date.now() }, 1000)
})
onHide(stopClock)
onUnload(stopClock)

const avatarUrl = computed(() => {
  return doctor.value ? doctorAvatarUrl(doctor.value.id, doctor.value.avatar, API_BASE_URL) : ''
})
const selectedAvailability = computed(() =>
  availability.value.filter(item => item.date === selectedDate.value)
)

function week(date: string) {
  const day = new Date(date + 'T00:00:00').getDay()
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][day]
}

function dateStatus(date: string) {
  const daySlots = availability.value.filter(item => item.date === date)
  if (!daySlots.length) return '无号'
  if (daySlots.every(expired)) return '已结束'
  return daySlots.some(canBook) ? '有号' : '约满'
}

function hasAvailableSlot(date: string) {
  return availability.value.some(item => item.date === date && canBook(item))
}

function book(slot: BookingAvailability) {
  now.value = Date.now()
  if (doctor.value && canBook(slot)) uni.navigateTo({ url: bookingConfirmationUrl(doctor.value.id, slot) })
}

function goBack() {
  if (getCurrentPages().length > 1) uni.navigateBack()
  else uni.redirectTo({ url: '/pages/doctors/list' })
}

async function load() {
  loading.value = true
  scheduleError.value = ''
  try {
    if (USE_UNIFIED_GATEWAY) {
      const result = await getGatewayDoctorBooking(selectedId)
      doctor.value = result.doctor
      availability.value = result.slots
      dates.value = [...new Set(result.slots.map(slot => slot.date))]
      scheduleError.value = result.scheduleError
    } else {
      const id = Number(selectedId)
      if (!Number.isSafeInteger(id) || id <= 0) return
      const [profile, schedule] = await Promise.all([getDoctorDetail(id), getDoctorSchedule(id)])
      doctor.value = profile
      dates.value = schedule.dates || []
      availability.value = schedule.availability || []
    }
    selectedDate.value = dates.value[0] || ''
  } catch (error) {
    showError(error)
  } finally {
    loading.value = false
  }
}

onLoad(query => {
  selectedId = String(query?.id || '')
  if (selectedId) void load()
  else loading.value = false
})
</script>

<style scoped>
.page { min-height: 100vh; padding: 20rpx 22rpx 40rpx; background: var(--patient-page); color: var(--patient-ink); }
.doctor-profile, .schedule-section { background: #fff; border: 1rpx solid var(--patient-line); }
.doctor-profile { padding: 25rpx 22rpx; }
.doctor-heading { display: flex; align-items: center; min-width: 0; }
.doctor-avatar { width: 112rpx; height: 112rpx; flex: none; border-radius: 50%; background: #E8F1EC; }
.avatar-fallback { display: flex; align-items: center; justify-content: center; color: var(--patient-primary); font-size: 41rpx; font-weight: 700; }
.doctor-heading-info { min-width: 0; margin-left: 20rpx; }
.name-row { display: flex; align-items: baseline; flex-wrap: wrap; gap: 12rpx; }
.doctor-name { color: var(--patient-ink); font-size: 34rpx; font-weight: 750; }
.doctor-title { color: var(--patient-primary); font-size: 23rpx; }
.department-name { display: block; margin-top: 9rpx; color: var(--patient-muted); font-size: 23rpx; }
.profile-section { margin-top: 22rpx; padding-top: 18rpx; border-top: 1rpx solid var(--patient-line); }
.section-label { display: block; margin-bottom: 9rpx; color: var(--patient-primary); font-size: 24rpx; font-weight: 700; }
.profile-copy { display: block; color: var(--patient-ink); font-size: 24rpx; line-height: 1.7; }
.schedule-section { margin-top: 16rpx; padding: 23rpx 18rpx 18rpx; }
.section-heading { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 19rpx; }
.section-title { padding-left: 12rpx; border-left: 6rpx solid var(--patient-primary); color: var(--patient-ink); font-size: 28rpx; font-weight: 750; }
.section-note { color: var(--patient-muted); font-size: 19rpx; }
.date-scroll { width: 100%; white-space: nowrap; }
.date-list { display: flex; gap: 12rpx; padding-bottom: 4rpx; }
.date-card { width: 128rpx; min-height: 138rpx; flex: none; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7rpx; border: 1rpx solid var(--patient-line); background: #fff; color: var(--patient-ink); }
.date-card.selected { border-color: var(--patient-primary); background: var(--patient-primary); color: #fff; }
.date-week { font-size: 20rpx; }
.date-value { font-size: 27rpx; font-weight: 700; }
.date-status { color: #8A928E; font-size: 18rpx; }
.date-card.selected .date-status { color: rgba(255,255,255,.88); }
.date-status.available { color: var(--patient-primary); }
.date-card.selected .date-status.available { color: #fff; }
.slot-list { margin-top: 21rpx; border-top: 1rpx solid var(--patient-line); }
.slot-row { display: flex; align-items: center; justify-content: space-between; min-height: 91rpx; border-bottom: 1rpx solid var(--patient-line); }
.slot-period { display: flex; align-items: center; gap: 17rpx; }
.period-name { color: var(--patient-ink); font-size: 25rpx; font-weight: 650; }
.slot-status { color: #7A827E; font-size: 21rpx; }
.slot-fee { flex: none; color: #B17A3B; font-size: 24rpx; font-weight: 700; }
.slot-status.available { color: var(--patient-primary); }
.book-button { width: 128rpx; height: 56rpx; margin: 0; padding: 0; border-radius: 5rpx; background: var(--patient-primary); color: #fff; font-size: 22rpx; line-height: 56rpx; }
.book-button[disabled] { background: #ECEFEC; color: #8A928E; }
.empty-schedule, .page-state { padding: 60rpx 18rpx; color: var(--patient-muted); text-align: center; font-size: 23rpx; line-height: 1.7; }
.page-state { display: flex; flex-direction: column; align-items: center; padding-top: 180rpx; }
.back-link { margin-top: 20rpx; color: var(--patient-primary); }

.page { background: #fff; color: #202621; }
.doctor-profile, .schedule-section { border-color: #D5DAD6; background: #fff; }
.doctor-avatar { background: #E7F2EC; }
.avatar-fallback { color: #477F6B; }
.doctor-name { color: #202621; font-size: 36rpx; font-weight: 800; }
.doctor-title, .section-label, .back-link { color: #477F6B; }
.department-name, .section-note, .empty-schedule, .page-state { color: #4D5751; }
.profile-section { border-top-color: #D5DAD6; }
.profile-copy { color: #202621; font-size: 26rpx; }
.section-title { border-left-color: #477F6B; color: #202621; font-size: 30rpx; }
.date-card { border-color: #D5DAD6; background: #fff; color: #202621; }
.date-card.selected { border-color: #477F6B; background: #477F6B; color: #fff; }
.date-status { color: #4D5751; }
.date-status.available, .slot-status.available { color: #477F6B; }
.slot-list { border-top-color: #D5DAD6; }
.slot-row { border-bottom-color: #D5DAD6; }
.period-name { color: #202621; font-size: 27rpx; }
.slot-status { color: #4D5751; }
.book-button { border-radius: 4rpx; background: #477F6B; font-size: 24rpx; }
.book-button[disabled] { background: #E5E8E6; color: #4D5751; }
</style>
