<template>
  <view v-if="item" class="page">
    <view class="state">
      <text class="check">✓</text>
      <text class="status">{{ item.status === '待就诊' && item.checkedInAtMs != null ? '已报到' : item.status }}</text>
      <text v-if="item.status === '待就诊'" class="status-tip">{{ item.checkedInAtMs != null ? '报到成功，请等候医生接诊' : '请按预约时间提前到院候诊' }}</text>
    </view>

    <view class="visit-time">
      <view class="time-icon">诊</view>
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

    <button v-if="USE_UNIFIED_GATEWAY && canCheckIn(item)" class="finish-button" :disabled="busy" :loading="busy" @tap="checkIn">就诊报到</button>
    <navigator
      class="finish-button"
      url="/pages/index/index"
      open-type="reLaunch"
      hover-class="finish-button-hover"
    >完成并返回首页</navigator>
    <button v-if="item.status === '待就诊' && item.checkedInAtMs == null" class="cancel-button" :disabled="busy" @tap="cancel">取消预约</button>
  </view>
  <view v-else class="page">
    <view class="state">
      <text class="status">{{ errorText || '正在加载预约详情' }}</text>
      <button v-if="errorText && id" class="finish-button" @tap="load">重新加载</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { canCheckIn, getGatewayBooking, updateGatewayBooking } from '@/api/gateway-triage'
import type { BookingRecord } from '@/api/gateway-triage'
import { cancelRegistration, getRegistrationDetail } from '@/api/patient'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

const item = ref<BookingRecord>()
const id = ref<string | number>()
const busy = ref(false)
const errorText = ref('')

async function load() {
  errorText.value = ''
  try {
    const key = id.value
    if (typeof key === 'string') item.value = await getGatewayBooking(key)
    else if (typeof key === 'number') item.value = await getRegistrationDetail(key)
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '暂时无法加载预约详情'
  }
}

onLoad((query) => {
  if (USE_UNIFIED_GATEWAY) {
    const value = String(query?.id || '')
    if (value) id.value = value
  } else {
    const value = Number(query?.id)
    if (Number.isSafeInteger(value) && value > 0) id.value = value
  }
  if (id.value) void load()
  else errorText.value = '预约编号无效，请返回重试。'
})

async function checkIn() {
  const key = id.value
  if (busy.value || typeof key !== 'string' || !item.value || !canCheckIn(item.value)) return
  busy.value = true
  try {
    item.value = await updateGatewayBooking(key, 'check-in')
    uni.showToast({ title: '报到成功' })
  } catch (error) {
    showError(error)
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
.check { width: 78rpx; height: 78rpx; margin: auto; border: 1rpx solid #B8D7C4; border-radius: 50%; background: #EAF3ED; color: var(--yn-teal-mark); font-size: 40rpx; font-weight: 700; line-height: 78rpx; }
.status { margin: 17rpx 0 8rpx; color: var(--yn-ink); font-size: 34rpx; font-weight: 700; }
.status-tip { color: var(--yn-muted); font-size: 22rpx; }
.visit-time { display: flex; align-items: center; margin-bottom: 18rpx; padding: 24rpx; border: 1rpx solid var(--yn-line); border-left: 6rpx solid var(--yn-teal-mark); background: var(--yn-paper); color: var(--yn-ink); }
.time-icon { display: flex; align-items: center; justify-content: center; width: 68rpx; height: 68rpx; margin-right: 19rpx; border-radius: 50%; background: #EAF3ED; color: var(--yn-teal-mark); font-size: 27rpx; font-weight: 700; }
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
.cancel-button { margin-top: 16rpx; border: 1rpx solid #D8A7A4; border-radius: 4rpx; background: var(--yn-paper); color: #B7413A; font-size: 24rpx; }
/* PUMCH visual treatment */
.page { background: #F7F8F7; color: #202621; }
.check { border-color: #A9CDB8; background: #E6F0EA; color: #477F6B; }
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
