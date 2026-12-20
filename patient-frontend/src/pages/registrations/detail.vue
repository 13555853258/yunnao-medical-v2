<template>
  <view v-if="item" class="page">
    <view class="state">
      <text class="check">✓</text>
      <text class="status">{{ item.status }}</text>
      <text class="status-tip">请按预约时间提前到院候诊</text>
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
      <view><text>患者姓名</text><b>{{ item.patientName }}</b></view>
      <view><text>预约编号</text><b>YN{{ String(item.id).padStart(6, '0') }}</b></view>
    </view>

    <navigator
      class="finish-button"
      url="/pages/index/index"
      open-type="reLaunch"
      hover-class="finish-button-hover"
    >完成并返回首页</navigator>
    <button v-if="item.status === '待就诊'" class="cancel-button" @tap="cancel">取消预约</button>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { cancelRegistration, getRegistrationDetail } from '@/api/patient'
import { showError } from '@/utils/request'
import type { Registration } from '@/types/api'

const item = ref<Registration>()
let id = 0

async function load() {
  try {
    item.value = await getRegistrationDetail(id)
  } catch (error) {
    showError(error)
  }
}

onLoad((query) => {
  id = Number(query?.id)
  load()
})

function cancel() {
  uni.showModal({
    confirmColor: '#D25D5D',
    title: '确认取消预约？',
    content: '取消后如需就诊，请重新预约。',
    success: async (result) => {
      if (!result.confirm) return
      try {
        await cancelRegistration(id)
        uni.showToast({ title: '已取消' })
        load()
      } catch (error) {
        showError(error)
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
