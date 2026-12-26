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
                <text v-if="slot.registrationFeeCents != null || entry.doctor.fee != null" class="slot-fee">{{ registrationFeeText(slot.registrationFeeCents, entry.doctor.fee) }}</text>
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
import { listGatewayDoctors } from '@/api/gateway-doctors'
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
import { registrationFeeText } from '@/utils/registration-fee'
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

<style scoped src="./schedules-clinic-style.css"></style>
