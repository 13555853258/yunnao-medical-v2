<template>
  <view class="page">
    <view v-if="loading" class="page-state">正在加载门诊排班</view>
    <view v-else-if="loadFailed" class="page-state">
      <text class="empty-title">门诊排班暂时无法加载</text>
      <text class="reset-link" @tap="loadData">重新加载</text>
    </view>
    <template v-else>
      <view class="schedule-intro">
        <text class="intro-note">请以当前页面显示的排班与号源为准</text>
      </view>

      <scroll-view v-if="dateOptions.length" class="date-scroll" scroll-x :show-scrollbar="false">
        <view class="date-list">
          <view
            v-for="item in dateOptions"
            :key="item.value"
            class="date-card"
            :class="{ selected: selectedDate === item.value }"
            @tap="selectedDate = item.value"
          >
            <text class="date-week">{{ item.week }}</text>
            <text class="date-value">{{ item.label }}</text>
            <text class="date-status">{{ item.status }}</text>
          </view>
        </view>
      </scroll-view>

      <view class="filter-row">
        <view
          v-for="filter in filterButtons"
          :key="filter.key"
          class="filter-button"
          @tap="openFilter(filter.key)"
        >
          <text>{{ filter.label }}</text>
          <text class="filter-arrow">⌄</text>
        </view>
      </view>

      <view class="notice">
        号源已约满时，可以查看其他日期或选择有号医生。
      </view>

      <view v-if="partialScheduleFailure" class="partial-warning">
        <text>{{ scheduleWarning }}</text>
        <text class="retry-link" @tap="loadData">重新加载</text>
      </view>

      <view class="doctor-list">
        <view
          v-for="entry in visibleDoctors"
          :key="entry.doctor.id"
          class="doctor-card"
        >
          <view class="doctor-main" @tap="openDoctor(entry.doctor.id)">
            <image
              v-if="doctorAvatar(entry.doctor)"
              class="doctor-avatar"
              :src="doctorAvatar(entry.doctor)"
              mode="aspectFill"
            />
            <view v-else class="doctor-avatar avatar-fallback">{{ entry.doctor.name.slice(0, 1) }}</view>
            <view class="doctor-copy">
              <view class="doctor-heading">
                <text class="doctor-name">{{ entry.doctor.name }}</text>
                <text class="doctor-title">{{ entry.doctor.title || '医师' }}</text>
              </view>
              <text class="doctor-department">{{ entry.doctor.departmentName || departmentName }}</text>
              <text class="doctor-specialty" :class="{ expanded: expandedDoctorIds.includes(entry.doctor.id) }">
                {{ entry.doctor.specialty || '暂无擅长信息' }}
              </text>
              <text class="expand-link" @tap.stop="toggleDoctor(entry.doctor.id)">
                {{ expandedDoctorIds.includes(entry.doctor.id) ? '收起' : '展开' }}⌄
              </text>
            </view>
          </view>

          <view class="slot-list">
            <view v-if="!entry.slots.length" class="slot-empty">
              {{ entry.failed ? '排班信息暂时无法加载' : USE_UNIFIED_GATEWAY ? '暂无可预约号源' : '暂未公布出诊排班' }}
            </view>
            <view
              v-for="slot in entry.slots"
              :key="slot.slotId || slot.date + slot.timeSlot"
              class="slot-row"
            >
              <view class="slot-info">
                <text class="slot-date">{{ dateLabel(slot.date) }}</text>
                <text class="slot-period">{{ slot.timeSlot }}门诊</text>
                <text class="slot-status" :class="{ available: slot.remaining > 0 }">
                  {{ slot.remaining > 0 ? '余 ' + slot.remaining + ' 号' : '已挂满' }}
                </text>
              </view>
              <view class="slot-actions">
                <text class="slot-fee">￥{{ entry.doctor.fee ?? DEMO_REGISTRATION_FEE_CNY }}</text>
                <text v-if="slot.remaining <= 0" class="full-badge">已挂满</text>
                <button
                  v-if="slot.remaining > 0"
                  class="book-button"
                  @tap="book(entry.doctor.id, slot)"
                >预约</button>
                <button
                  v-else
                  class="waitlist-button"
                  @tap="showWaitlistNotice"
                >候补</button>
              </view>
            </view>
          </view>
        </view>

        <view v-if="!visibleDoctors.length" class="empty-state">
          <view class="empty-mark">⌕</view>
          <text class="empty-title">{{ emptyTitle }}</text>
          <text class="empty-copy">{{ emptyCopy }}</text>
          <text v-if="hasActiveFilters" class="reset-link" @tap="resetFilters">清除筛选</text>
          <text
            v-if="doctors.length && failedScheduleIds.length === doctors.length"
            class="reset-link"
            @tap="loadData"
          >重试排班查询</text>
        </view>
      </view>
    </template>

    <view v-if="activeFilter" class="filter-mask" @tap.self="activeFilter = ''">
      <view class="filter-sheet">
        <view class="sheet-handle" />
        <view class="sheet-heading">
          <text class="sheet-title">{{ filterTitle }}</text>
          <text class="sheet-close" @tap="activeFilter = ''">×</text>
        </view>
        <view class="filter-options">
          <view
            v-for="option in filterOptions"
            :key="option"
            class="filter-option"
            :class="{ active: isSelectedFilter(option) }"
            @tap="selectFilter(option)"
          >
            <text>{{ option }}</text>
            <text v-if="isSelectedFilter(option)" class="selected-mark">✓</text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { DEMO_REGISTRATION_FEE_CNY, listGatewayDoctors } from '@/api/gateway-doctors'
import type { DirectoryDoctor } from '@/api/gateway-doctors'
import { bookingConfirmationUrl, getGatewaySlots, hospitalDate } from '@/api/gateway-triage'
import type { BookingAvailability } from '@/api/gateway-triage'
import {
  getDepartments,
  getDoctorSchedule,
  getDoctors,
} from '@/api/patient'
import type { ScheduleAvailability } from '@/api/patient'
import { API_BASE_URL, showError } from '@/utils/request'
import { doctorAvatarUrl } from '@/utils/doctor-avatar'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import type { Doctor } from '@/types/api'

type DateOption = {
  value: string
  week: string
  label: string
  status: string
}

type DoctorSchedule = {
  doctorId: number
  dates: string[]
  availability: ScheduleAvailability[]
  failed: boolean
}

type FilterKey = 'period' | 'title' | 'source'

const departmentId = ref(0)
const departmentName = ref('门诊排班')
const doctors = ref<DirectoryDoctor[]>([])
const doctorSchedules = ref<Record<string | number, BookingAvailability[]>>({})
const scheduleDates = ref<string[]>([])
const failedScheduleIds = ref<(number | string)[]>([])
const loading = ref(true)
const loadFailed = ref(false)
const selectedDate = ref('ALL')
const selectedPeriod = ref('全部时段')
const selectedTitle = ref('全部职称')
const selectedSource = ref('全天号源')
const activeFilter = ref<FilterKey | ''>('')
const expandedDoctorIds = ref<(number | string)[]>([])
let selectedDepartment = ''

const titleOptions = computed(() => [
  '全部职称',
  ...new Set(doctors.value.map(doctor => doctor.title).filter(Boolean) as string[]),
])

const dateOptions = computed<DateOption[]>(() => [
  { value: 'ALL', week: '', label: '全部', status: '号源' },
  ...scheduleDates.value.map(date => ({
    value: date,
    week: weekday(date),
    label: date.slice(5).replace('-', '/'),
    status: dateStatus(date),
  })),
])

const filterButtons = computed(() => [
  { key: 'period' as const, label: selectedPeriod.value },
  { key: 'title' as const, label: selectedTitle.value },
  { key: 'source' as const, label: selectedSource.value },
])

const filterTitle = computed(() => {
  if (activeFilter.value === 'period') return '选择就诊时段'
  if (activeFilter.value === 'title') return '选择医生职称'
  return '筛选号源'
})

const filterOptions = computed(() => {
  if (activeFilter.value === 'period') return ['全部时段', '上午', '下午']
  if (activeFilter.value === 'title') return titleOptions.value
  if (activeFilter.value === 'source') return USE_UNIFIED_GATEWAY ? ['全天号源', '仅看有号'] : ['全天号源', '仅看有号', '仅看已挂满']
  return []
})

const visibleDoctors = computed(() => doctors.value
  .map(doctor => ({
    doctor,
    slots: visibleSlots(doctor.id),
    failed: failedScheduleIds.value.includes(doctor.id),
  }))
  .filter(entry => entry.slots.length > 0 || (
    selectedDate.value === 'ALL' &&
    selectedPeriod.value === '全部时段' &&
    selectedSource.value === '全天号源'
  ))
  .filter(entry => {
    if (selectedTitle.value !== '全部职称' && entry.doctor.title !== selectedTitle.value) return false
    if (selectedSource.value === '仅看有号') return entry.slots.some(slot => slot.remaining > 0)
    if (selectedSource.value === '仅看已挂满') return entry.slots.every(slot => slot.remaining <= 0)
    return true
  })
)

const partialScheduleFailure = computed(() => failedScheduleIds.value.length > 0)
const scheduleWarning = computed(() => failedScheduleIds.value.length === doctors.value.length
  ? '医生排班暂时无法加载，当前结果可能不完整。'
  : '部分医生的排班暂时无法加载，当前结果可能不完整。')
const hasActiveFilters = computed(() =>
  selectedDate.value !== 'ALL' ||
  selectedPeriod.value !== '全部时段' ||
  selectedTitle.value !== '全部职称' ||
  selectedSource.value !== '全天号源'
)
const emptyTitle = computed(() => {
  if (loadFailed.value) return '门诊排班暂时无法加载'
  if (doctors.value.length && failedScheduleIds.value.length === doctors.value.length) return '医生排班暂时无法获取'
  return hasActiveFilters.value ? '没有符合条件的号源' : '暂时没有出诊排班'
})
const emptyCopy = computed(() => {
  if (loadFailed.value || (doctors.value.length && failedScheduleIds.value.length === doctors.value.length)) {
    return '请稍后重试，或返回选择其他科室。'
  }
  return hasActiveFilters.value ? '可以更换日期或筛选条件后再查看。' : '该门诊暂未查询到医生排班。'
})

function todayDate() {
  if (USE_UNIFIED_GATEWAY) return hospitalDate()
  const today = new Date()
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-')
}

function weekday(date: string) {
  if (date === todayDate()) return '当日'
  const day = new Date(date + 'T00:00:00').getDay()
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][day]
}

function dateLabel(date: string) {
  return date === todayDate() ? '当日' : date.slice(5).replace('-', '/')
}

function dateStatus(date: string) {
  const slots = Object.values(doctorSchedules.value)
    .flat()
    .filter(slot => slot.date === date)
  if (!slots.length) return '无号'
  return slots.some(slot => slot.remaining > 0) ? '有号' : '挂满'
}

function visibleSlots(doctorId: number | string) {
  let slots = doctorSchedules.value[doctorId] || []

  if (selectedDate.value !== 'ALL') {
    slots = slots.filter(slot => slot.date === selectedDate.value)
  }
  if (selectedPeriod.value !== '全部时段') {
    slots = slots.filter(slot => slot.timeSlot === selectedPeriod.value)
  }

  if (selectedDate.value === 'ALL' && slots.length) {
    const relevantSlots = slots.filter(slot => {
      if (selectedSource.value === '仅看有号') return slot.remaining > 0
      if (selectedSource.value === '仅看已挂满') return slot.remaining <= 0
      return true
    })
    const dates = [...new Set(relevantSlots.map(slot => slot.date))].sort()
    if (dates.length) slots = slots.filter(slot => slot.date === dates[0])
  }

  if (selectedSource.value === '仅看有号') slots = slots.filter(slot => slot.remaining > 0)
  if (selectedSource.value === '仅看已挂满') slots = slots.filter(slot => slot.remaining <= 0)

  return [...slots].sort((a, b) =>
    a.date.localeCompare(b.date) || periodOrder(a.timeSlot) - periodOrder(b.timeSlot)
  )
}

function periodOrder(period: string) {
  return period === '上午' ? 0 : 1
}

function doctorAvatar(doctor: DirectoryDoctor) {
  return doctorAvatarUrl(doctor.id, doctor.avatar, API_BASE_URL)
}

function openFilter(key: FilterKey) {
  activeFilter.value = key
}

function isSelectedFilter(option: string) {
  if (activeFilter.value === 'period') return option === selectedPeriod.value
  if (activeFilter.value === 'title') return option === selectedTitle.value
  return option === selectedSource.value
}

function selectFilter(option: string) {
  if (activeFilter.value === 'period') selectedPeriod.value = option
  if (activeFilter.value === 'title') selectedTitle.value = option
  if (activeFilter.value === 'source') selectedSource.value = option
  activeFilter.value = ''
}

function resetFilters() {
  selectedDate.value = 'ALL'
  selectedPeriod.value = '全部时段'
  selectedTitle.value = '全部职称'
  selectedSource.value = '全天号源'
}

function toggleDoctor(id: number | string) {
  expandedDoctorIds.value = expandedDoctorIds.value.includes(id)
    ? expandedDoctorIds.value.filter(item => item !== id)
    : [...expandedDoctorIds.value, id]
}

function book(doctorId: number | string, slot: BookingAvailability) {
  if (slot.remaining > 0) uni.navigateTo({ url: bookingConfirmationUrl(doctorId, slot) })
}

function showWaitlistNotice() {
  uni.showModal({
    title: '候补申请',
    content: '当前版本暂未接入候补申请。您可以选择其他日期或查看有号医生。',
    showCancel: false,
  })
}

async function loadScheduleBatch(doctorList: Doctor[]) {
  const results: DoctorSchedule[] = new Array(doctorList.length)
  let nextIndex = 0

  async function worker() {
    while (nextIndex < doctorList.length) {
      const index = nextIndex
      nextIndex += 1
      const doctor = doctorList[index]
      try {
        const schedule = await getDoctorSchedule(doctor.id)
        results[index] = {
          doctorId: doctor.id,
          dates: schedule.dates || [],
          availability: schedule.availability || [],
          failed: false,
        }
      } catch {
        results[index] = {
          doctorId: doctor.id,
          dates: [],
          availability: [],
          failed: true,
        }
      }
    }
  }

  const workerCount = Math.min(4, doctorList.length)
  await Promise.all(Array.from({ length: workerCount }, () => worker()))

  const scheduleMap: Record<number, ScheduleAvailability[]> = {}
  const allDates: string[] = []
  const failedIds: number[] = []

  results.forEach(result => {
    if (!result) return
    scheduleMap[result.doctorId] = result.availability
    allDates.push(...result.dates)
    if (result.failed) failedIds.push(result.doctorId)
  })

  doctorSchedules.value = scheduleMap
  scheduleDates.value = [...new Set(allDates)].sort()
  failedScheduleIds.value = failedIds
}

async function loadData() {
  if (!USE_UNIFIED_GATEWAY && !departmentId.value) {
    loadFailed.value = true
    loading.value = false
    return
  }

  loading.value = true
  loadFailed.value = false
  try {
    if (USE_UNIFIED_GATEWAY) {
      const [profiles, slots] = await Promise.all([
        listGatewayDoctors(),
        getGatewaySlots({ department: selectedDepartment || undefined }),
      ])
      departmentName.value = selectedDepartment || '门诊排班'
      const scheduleMap: Record<string, BookingAvailability[]> = {}
      const departmentDoctors = new Map<string | number, DirectoryDoctor>(profiles
        .filter(doctor => !selectedDepartment || doctor.departmentName === selectedDepartment)
        .map(doctor => [doctor.id, doctor]))
      for (const slot of slots) {
        const schedule = scheduleMap[slot.doctorId] ?? (scheduleMap[slot.doctorId] = [])
        schedule.push(slot)
        if (!departmentDoctors.has(slot.doctorId)) {
          departmentDoctors.set(slot.doctorId, { id: slot.doctorId, name: slot.doctorName, departmentName: slot.department })
        }
      }
      doctors.value = [...departmentDoctors.values()]
      doctorSchedules.value = scheduleMap
      scheduleDates.value = [...new Set(slots.map(slot => slot.date))].sort()
      failedScheduleIds.value = []
      uni.setNavigationBarTitle({ title: departmentName.value })
      return
    }
    const [departmentList, doctorList] = await Promise.all([
      getDepartments(),
      getDoctors(departmentId.value),
    ])
    const department = departmentList.find(item => item.id === departmentId.value)
    departmentName.value = department?.name || '门诊排班'
    uni.setNavigationBarTitle({ title: departmentName.value })
    doctors.value = doctorList || []
    await loadScheduleBatch(doctorList || [])
  } catch (error) {
    loadFailed.value = true
    showError(error)
  } finally {
    loading.value = false
  }
}

function openDoctor(id: number | string) {
  uni.navigateTo({ url: '/pages/doctors/detail?id=' + encodeURIComponent(id) })
}

onLoad(query => {
  if (USE_UNIFIED_GATEWAY) {
    const name = String(query?.deptName || '')
    try { selectedDepartment = decodeURIComponent(name) } catch { selectedDepartment = name }
  }
  else departmentId.value = Number(query?.departmentId)
  void loadData()
})
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding-bottom: 36rpx;
  background: var(--yn-canvas);
  color: var(--yn-ink);
}

.schedule-intro {
  padding: 14rpx 26rpx 12rpx;
  background: var(--yn-paper);
}

.intro-note {
  display: block;
  margin-top: 6rpx;
  color: var(--yn-muted);
  font-size: 19rpx;
}

.date-scroll {
  width: 100%;
  padding: 12rpx 18rpx 16rpx;
  background: var(--yn-paper);
  white-space: nowrap;
}

.date-list {
  display: flex;
  gap: 10rpx;
}

.date-card {
  width: 132rpx;
  height: 138rpx;
  flex: none;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7rpx;
  border: 1rpx solid var(--yn-line);
  border-radius: 10rpx;
  background: var(--yn-paper);
  color: var(--yn-ink);
}

.date-card.selected {
  border-color: var(--yn-teal-mark);
  background: var(--yn-teal-mark);
  color: #fff;
}

.date-week,
.date-status {
  color: var(--yn-muted);
  font-size: 18rpx;
}

.date-card.selected .date-week,
.date-card.selected .date-status {
  color: rgba(255,255,255,.9);
}

.date-value {
  font-size: 25rpx;
  font-weight: 700;
}

.filter-row {
  display: flex;
  justify-content: space-around;
  margin-top: 12rpx;
  padding: 10rpx 18rpx 14rpx;
  background: var(--yn-paper);
  border-bottom: 1rpx solid var(--yn-line);
}

.filter-button {
  display: flex;
  align-items: center;
  gap: 8rpx;
  padding: 8rpx 5rpx;
  color: var(--yn-ink);
  font-size: 22rpx;
}

.filter-arrow {
  color: var(--yn-muted);
  font-size: 23rpx;
}

.notice {
  margin: 12rpx 22rpx;
  color: #D1843B;
  font-size: 20rpx;
  line-height: 1.55;
}

.partial-warning {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin: 0 22rpx 12rpx;
  padding: 14rpx 17rpx;
  background: #FFF4E7;
  color: #8A5420;
  font-size: 20rpx;
  line-height: 1.5;
}

.retry-link {
  flex: none;
  color: var(--yn-teal-mark);
}

.doctor-list {
  padding: 0 20rpx;
}

.doctor-card {
  margin-bottom: 16rpx;
  padding: 20rpx 18rpx 0;
  border: 1rpx solid var(--yn-line);
  border-radius: 12rpx;
  background: var(--yn-paper);
}

.doctor-main {
  display: flex;
  align-items: flex-start;
}

.doctor-avatar {
  width: 88rpx;
  height: 88rpx;
  flex: none;
  border-radius: 50%;
  background: var(--yn-neutral);
}

.avatar-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--yn-teal-mark);
  font-size: 35rpx;
  font-weight: 700;
}

.doctor-copy {
  flex: 1;
  min-width: 0;
  margin-left: 17rpx;
}

.doctor-heading {
  display: flex;
  align-items: baseline;
  gap: 10rpx;
}

.doctor-name {
  color: var(--yn-ink);
  font-size: 29rpx;
  font-weight: 700;
}

.doctor-title {
  color: var(--yn-ink);
  font-size: 21rpx;
}

.doctor-department {
  display: block;
  margin-top: 6rpx;
  color: var(--yn-muted);
  font-size: 20rpx;
}

.doctor-specialty {
  display: -webkit-box;
  overflow: hidden;
  margin-top: 8rpx;
  color: var(--yn-muted);
  font-size: 21rpx;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
}

.doctor-specialty.expanded {
  -webkit-line-clamp: unset;
}

.expand-link {
  display: inline-block;
  margin-top: 6rpx;
  color: var(--yn-teal-mark);
  font-size: 20rpx;
}

.slot-list {
  margin-top: 16rpx;
  border-top: 1rpx solid var(--yn-line);
}

.slot-empty {
  padding: 20rpx 0;
  color: var(--yn-muted);
  font-size: 21rpx;
}

.slot-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 76rpx;
  border-bottom: 1rpx solid var(--yn-line);
}

.slot-info,
.slot-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.slot-fee {
  color: #B17A3B;
  font-size: 21rpx;
  font-weight: 700;
  white-space: nowrap;
}

.slot-date {
  color: var(--yn-muted);
  font-size: 18rpx;
}

.slot-period {
  color: var(--yn-ink);
  font-size: 21rpx;
}

.slot-status {
  color: var(--yn-muted);
  font-size: 19rpx;
}

.slot-status.available {
  color: var(--yn-teal-mark);
}

.full-badge {
  padding: 5rpx 10rpx;
  background: var(--yn-neutral);
  color: var(--yn-muted);
  font-size: 19rpx;
}

.book-button,
.waitlist-button {
  min-width: 100rpx;
  height: 54rpx;
  margin: 0;
  padding: 0 17rpx;
  border-radius: 8rpx;
  font-size: 21rpx;
  line-height: 54rpx;
}

.book-button {
  background: var(--yn-accent);
  color: var(--yn-accent-ink);
}

.waitlist-button {
  background: var(--yn-teal-mark);
  color: #fff;
}

.empty-state,
.page-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 120rpx 24rpx;
  color: var(--yn-muted);
  text-align: center;
}

.empty-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 92rpx;
  height: 92rpx;
  border: 1rpx solid var(--yn-line);
  border-radius: 50%;
  font-size: 43rpx;
}

.empty-title {
  margin-top: 21rpx;
  color: var(--yn-ink);
  font-size: 27rpx;
  font-weight: 650;
}

.empty-copy {
  margin-top: 8rpx;
  font-size: 21rpx;
}

.reset-link {
  margin-top: 20rpx;
  color: var(--yn-teal-mark);
  font-size: 22rpx;
}

.filter-mask {
  position: fixed;
  z-index: 20;
  inset: 0;
  display: flex;
  align-items: flex-end;
  background: var(--yn-overlay);
}

.filter-sheet {
  width: 100%;
  padding: 14rpx 28rpx calc(28rpx + env(safe-area-inset-bottom));
  background: var(--yn-paper);
}

.sheet-handle {
  width: 66rpx;
  height: 6rpx;
  margin: 0 auto 18rpx;
  background: var(--yn-line);
}

.sheet-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 17rpx;
  border-bottom: 1rpx solid var(--yn-line);
}

.sheet-title {
  color: var(--yn-ink);
  font-size: 27rpx;
  font-weight: 700;
}

.sheet-close {
  color: var(--yn-muted);
  font-size: 38rpx;
}

.filter-options {
  padding-top: 7rpx;
}

.filter-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 78rpx;
  border-bottom: 1rpx solid var(--yn-line);
  color: var(--yn-ink);
  font-size: 23rpx;
}

.filter-option.active {
  color: var(--yn-teal-mark);
  font-weight: 700;
}

.selected-mark {
  color: var(--yn-teal-mark);
  font-size: 24rpx;
}

/* PUMCH visual treatment */
.page { background: #F7F8F7; color: #202621; }
.schedule-intro, .date-scroll, .filter-row { background: #fff; }
.intro-note, .date-week, .date-status, .slot-date, .slot-status, .full-badge, .empty-copy { color: #4D5751; }
.date-card { border-color: #D5DAD6; border-radius: 12rpx; }
.date-card.selected { border-color: #477F6B; background: #477F6B; }
.filter-row { border-bottom-color: #D5DAD6; }
.filter-button { color: #202621; }
.notice { color: #C9792B; }
.partial-warning { border: 1rpx solid #E7C69D; border-radius: 10rpx; background: #FFF7EE; color: #70451F; }
.retry-link, .expand-link, .slot-status.available, .reset-link, .filter-option.active, .selected-mark { color: #477F6B; }
.doctor-card { border-color: #D5DAD6; border-radius: 12rpx; box-shadow: none; }
.doctor-name, .doctor-title, .slot-period, .filter-option { color: #202621; }
.doctor-department, .doctor-specialty { color: #4D5751; }
.slot-list, .slot-row, .sheet-heading, .filter-option { border-color: #D5DAD6; }
.full-badge { border-radius: 4rpx; background: #ECEFEC; }
.book-button, .waitlist-button { border-radius: 8rpx; background: #477F6B; color: #fff; }
.filter-sheet { border-radius: 14rpx 14rpx 0 0; }
.filter-option.active { font-weight: 750; }
.empty-mark { border-color: #D5DAD6; color: #477F6B; }
.empty-title { color: #202621; }
</style>
