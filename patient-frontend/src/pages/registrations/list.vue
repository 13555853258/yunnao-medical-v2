<template>
  <view class="page">
    <view v-if="!checkingIn" class="tabs">
      <text v-for="s in statuses" :key="s" :class="{ on: status === s }" @tap="change(s)">{{ s || '全部' }}</text>
    </view>
    <view v-for="group in groups" :key="group.title" class="record-group">
      <text v-if="group.title" class="group-title">{{ group.title }}</text>
      <view v-for="r in group.records" :key="r.id" class="card" @tap="open(r.id)">
        <view class="head">
          <text>{{ r.departmentName }}</text>
          <text class="status">{{ checkingIn ? checkInStatus(r) : bookingStatus(r) }}</text>
        </view>
        <text class="doctor">{{ r.doctorName }} 医生</text>
        <view class="time"><text>{{ checkingIn ? '预约时段 ' : '' }}{{ r.registrationDate }}</text><text class="time-slot">{{ r.timeSlot }}</text></view>
        <text v-if="checkingIn && r.checkedInAtMs != null" class="check-in-time">报到时间 {{ beijingDateTime(r.checkedInAtMs) }}</text>
        <view class="foot" :class="{ 'check-in-foot': checkingIn }">
          <text v-if="!checkingIn">预约编号 {{ typeof r.id === 'number' ? 'YN' + String(r.id).padStart(6, '0') : r.id }}</text>
          <view class="foot-link">
            <text>{{ checkingIn && canCheckIn(r) ? '去报到' : '查看详情' }}</text>
            <image class="icon-svg foot-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
          </view>
        </view>
      </view>
      <text v-if="group.empty && !group.records.length" class="group-empty">{{ group.empty }}</text>
    </view>
    <view v-if="(checkingIn ? checkInLoading : loading && !list.length)" class="empty">{{ checkingIn ? '正在查询报到记录' : '正在查询预约' }}</view>
    <view v-else-if="(checkingIn || !list.length) && errorText" class="empty">
      <text>{{ errorText }}</text>
      <button class="load-more" @tap="load">重新加载</button>
    </view>
    <view v-else-if="!checkingIn && !list.length" class="empty">还没有相关挂号记录</view>
    <button v-if="!checkingIn && hasMore" class="load-more" :loading="loading" :disabled="loading" @tap="loadMore">加载更多</button>
  </view>
</template>
<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { appointmentDetailUrl, bookingStatus, canCheckIn, hospitalDate, listGatewayBookings, type BookingRecord } from '@/api/gateway-triage'
import { beijingDateTime } from '@/features/visit-guidance/visit-guidance-actions'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'
import { useRegistrationsStore } from '@/stores/registrations'
import type { RegistrationStatus } from '@/types/api'

const registrationStore = useRegistrationsStore()
const { records: list, activeStatus: status, loading, hasMore } = storeToRefs(registrationStore)
const statuses: (RegistrationStatus | '')[] = ['', '待就诊', '就诊中', '已就诊', '已取消']
const checkingIn = ref(false)
const checkInRecords = ref<BookingRecord[]>([])
const checkInLoading = ref(false)
const errorText = ref('')
const today = ref(hospitalDate())
let checkInRequest = 0

const groupOf = (record: BookingRecord) => record.status === '待就诊' && record.checkedInAtMs != null
  ? '已报到 · 候诊' : record.registrationDate === today.value && record.status === '待就诊' ? '今日待报到' : '其他预约记录'
const groupOrder = ['已报到 · 候诊', '今日待报到', '其他预约记录']
const groups = computed(() => {
  if (!checkingIn.value) {
    return groupOrder.map(title => ({ title, records: list.value.filter(record => groupOf(record) === title), empty: '' }))
      .filter(group => group.records.length)
  }
  if (checkInLoading.value || errorText.value) return []
  return [
    {
      title: '今日待报到',
      records: checkInRecords.value.filter(record => record.registrationDate === today.value
        && record.status === '待就诊' && record.checkedInAtMs == null),
      empty: '今天没有待报到的门诊预约。',
    },
    {
      title: '已报到记录',
      records: checkInRecords.value.filter(record => record.checkedInAtMs != null)
        .sort((a, b) => (b.checkedInAtMs ?? 0) - (a.checkedInAtMs ?? 0)),
      empty: '还没有门诊报到记录。',
    },
  ]
})

function checkInStatus(record: BookingRecord) {
  if (record.checkedInAtMs == null) return '待报到'
  if (record.status !== '待就诊') return bookingStatus(record)
  return record.registrationDate === today.value ? bookingStatus(record) : '已报到'
}

async function loadCheckInRecords() {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  const sequence = ++checkInRequest
  const isCurrent = () => sequence === checkInRequest && uni.getStorageSync(PATIENT_TOKEN_KEY) === token
  checkInRecords.value = []
  errorText.value = ''
  if (!token) {
    checkInLoading.value = false
    errorText.value = '请登录后查看门诊报到记录。'
    return
  }
  checkInLoading.value = true
  try {
    const pageSize = 100
    const records = new Map<BookingRecord['id'], BookingRecord>()
    for (let offset = 0; ; offset += pageSize) {
      const page = await listGatewayBookings(pageSize, offset)
      if (!isCurrent()) {
        if (sequence === checkInRequest) errorText.value = '请重新登录后查看门诊报到记录。'
        return
      }
      for (const record of page) records.set(record.id, record)
      if (page.length < pageSize) break
    }
    checkInRecords.value = [...records.values()]
  } catch (error) {
    if (sequence !== checkInRequest) return
    errorText.value = isCurrent() && error instanceof Error ? error.message : '请重新登录后查看门诊报到记录。'
  } finally {
    if (sequence === checkInRequest) checkInLoading.value = false
  }
}

async function load() {
  if (checkingIn.value) return loadCheckInRecords()
  await change(status.value)
}
async function change(value: RegistrationStatus | '') {
  errorText.value = ''
  try {
    await registrationStore.changeStatus(value)
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '暂时无法查询预约'
    if (list.value.length) showError(error)
  }
}
async function loadMore() {
  try { await registrationStore.loadMore() } catch (error) { showError(error) }
}
const open = (id: number | string) => uni.navigateTo({ url: appointmentDetailUrl(id) })

onLoad(query => {
  checkingIn.value = USE_UNIFIED_GATEWAY && query?.checkIn === '1'
  if (checkingIn.value) uni.setNavigationBarTitle({ title: '就诊报到' })
})
onShow(() => { today.value = hospitalDate(); return load() })
onUnload(() => { checkInRequest++ })
</script>
<style scoped>
.page { min-height: 100vh; padding: 20rpx 24rpx 48rpx; background: var(--yn-canvas); color: var(--yn-ink); }
.tabs { display: flex; overflow-x: auto; gap: 28rpx; margin: 0 -24rpx 20rpx; padding: 0 24rpx; border-bottom: 1rpx solid var(--yn-line); background: var(--yn-paper); }
.tabs text { flex: none; padding: 20rpx 3rpx 16rpx; color: var(--yn-muted); font-size: 24rpx; }
.tabs .on { border-bottom: 5rpx solid var(--yn-teal-mark); color: var(--yn-teal-mark); font-weight: 700; }
.card { margin-bottom: 16rpx; padding: 24rpx; border: 1rpx solid var(--yn-line); border-radius: 8rpx; background: var(--yn-paper); }
.head { display: flex; justify-content: space-between; gap: 16rpx; color: var(--yn-ink); font-size: 25rpx; font-weight: 700; }
.status { flex: none; padding: 6rpx 12rpx; border-radius: 4rpx; background: #EAF3ED; color: var(--yn-teal-mark); font-size: 20rpx; }
.doctor { display: block; margin: 20rpx 0 11rpx; color: var(--yn-ink); font-size: 30rpx; font-weight: 700; }
.time { display: flex; align-items: baseline; gap: 12rpx; color: var(--yn-teal-text); font-size: 24rpx; }
.time-slot { color: var(--yn-muted); }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin-top: 20rpx; padding-top: 17rpx; border-top: 1rpx solid var(--yn-line); color: var(--yn-muted); font-size: 20rpx; }
.foot-link { display: inline-flex; flex: none; align-items: center; gap: 4rpx; }
.foot-link text { color: var(--yn-teal-mark); }
.foot-arrow { width: 22rpx; height: 22rpx; }
.empty { padding: 170rpx 0; color: var(--yn-muted); text-align: center; font-size: 23rpx; }
.record-group { margin-bottom: 24rpx; }
.group-title { display: block; margin: 8rpx 0 16rpx; color: var(--yn-teal-text); font-size: 27rpx; font-weight: 700; }
.group-empty { display: block; padding: 22rpx 24rpx; border: 1rpx solid var(--yn-line); border-radius: 8rpx; background: var(--yn-paper); color: var(--yn-muted); font-size: 24rpx; }
.check-in-time { display: block; margin-top: 10rpx; color: var(--yn-muted); font-size: 24rpx; }
.check-in-foot { justify-content: flex-end; }
.load-more { margin: 20rpx auto 0; background: var(--yn-accent); color: var(--yn-accent-ink); font-size: 25rpx; }
/* PUMCH visual treatment */
.page { background: #F7F8F7; color: #202621; }
.tabs { border-bottom-color: #D5DAD6; background: #fff; }
.tabs text { color: #4D5751; }
.tabs .on { border-bottom-color: #477F6B; color: #477F6B; }
.card { border-color: #D5DAD6; border-radius: 10rpx; background: #fff; box-shadow: none; }
.head, .doctor { color: #202621; }
.status { border-radius: 4rpx; background: #E6F0EA; color: #477F6B; }
.time { color: #202621; }
.foot { border-top-color: #D5DAD6; color: #4D5751; }
.foot-link text { color: #477F6B; }
.empty { color: #4D5751; }
</style>

