<template>
  <view class="page">
    <view v-if="checkingIn" class="check-in-note">请打开今天的待就诊预约办理报到。</view>
    <view class="tabs">
      <text v-for="s in statuses" :key="s" :class="{ on: status === s }" @tap="change(s)">{{ s || '全部' }}</text>
    </view>
    <template v-for="(r, index) in displayRecords" :key="r.id">
    <view v-if="index === 0 || groupOf(r) !== groupOf(displayRecords[index - 1])" class="check-in-note">{{ groupOf(r) }}</view>
    <view class="card" @tap="open(r.id)">
      <view class="head">
        <text>{{ r.departmentName }}</text>
        <text class="status">{{ bookingStatus(r) }}</text>
      </view>
      <text class="doctor">{{ r.doctorName }} 医生</text>
      <view class="time"><text>{{ r.registrationDate }}</text><text class="time-slot">{{ r.timeSlot }}</text></view>
      <view class="foot">
        <text>预约编号 {{ typeof r.id === 'number' ? 'YN' + String(r.id).padStart(6, '0') : r.id }}</text>
        <view class="foot-link">
          <text>{{ checkingIn && canCheckIn(r) ? '去报到' : '查看详情' }}</text>
          <image class="icon-svg foot-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
        </view>
      </view>
    </view>
    </template>
    <view v-if="loading && !list.length" class="empty">正在查询预约</view>
    <view v-else-if="!list.length && errorText" class="empty">
      <text>{{ errorText }}</text>
      <button class="load-more" @tap="load">重新加载</button>
    </view>
    <view v-else-if="!list.length" class="empty">还没有相关挂号记录</view>
    <button v-if="hasMore" class="load-more" :loading="loading" :disabled="loading" @tap="loadMore">加载更多</button>
  </view>
</template>
<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { appointmentDetailUrl, bookingStatus, canCheckIn, hospitalDate, type BookingRecord } from '@/api/gateway-triage'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'
import { useRegistrationsStore } from '@/stores/registrations'
import type { RegistrationStatus } from '@/types/api'

const registrationStore = useRegistrationsStore()
const { records: list, activeStatus: status, loading, hasMore } = storeToRefs(registrationStore)
const statuses: (RegistrationStatus | '')[] = ['', '待就诊', '就诊中', '已就诊', '已取消']
const checkingIn = ref(false)
const errorText = ref('')
const today = ref(hospitalDate())
const groupOf = (record: BookingRecord) => record.status === '待就诊' && record.checkedInAtMs != null
  ? '已报到 · 候诊' : record.registrationDate === today.value && record.status === '待就诊' ? '今日待报到' : '其他预约记录'
const groupOrder = ['已报到 · 候诊', '今日待报到', '其他预约记录']
const displayRecords = computed(() => [...list.value].sort((a, b) => groupOrder.indexOf(groupOf(a)) - groupOrder.indexOf(groupOf(b))))

async function load() {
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
  if (checkingIn.value) status.value = '待就诊'
})
onShow(() => { today.value = hospitalDate(); return load() })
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
.check-in-note { margin-bottom: 16rpx; color: var(--yn-teal-text); font-size: 24rpx; }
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

