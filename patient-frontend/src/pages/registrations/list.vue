<template><view class="page"><view class="tabs"><text v-for="s in statuses" :key="s" :class="{on:status===s}" @tap="change(s)">{{s||'全部'}}</text></view><view v-for="r in list" :key="r.id" class="card" @tap="open(r.id)"><view class="head"><text>{{r.departmentName}}</text><text class="status">{{r.status}}</text></view><text class="doctor">{{r.doctorName}} 医生</text><view class="time">{{r.registrationDate}} · {{r.timeSlot}}</view><view class="foot">预约编号 YN{{String(r.id).padStart(6,'0')}} <text>查看详情 ›</text></view></view><view v-if="!list.length" class="empty">还没有相关挂号记录</view></view></template>
<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { onShow } from '@dcloudio/uni-app'
import { showError } from '@/utils/request'
import { useRegistrationsStore } from '@/stores/registrations'

const registrationStore = useRegistrationsStore()
const { records: list, activeStatus: status } = storeToRefs(registrationStore)
const statuses = ['', '待就诊', '就诊中', '已就诊', '已取消']
async function load() {
  try { await registrationStore.load() } catch (error) { showError(error) }
}
async function change(value: string) {
  try { await registrationStore.changeStatus(value) } catch (error) { showError(error) }
}
const open = (id: number) => uni.navigateTo({ url: `/pages/registrations/detail?id=${id}` })
onShow(load)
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
.time { color: var(--yn-teal-text); font-size: 24rpx; }
.foot { margin-top: 20rpx; padding-top: 17rpx; border-top: 1rpx solid var(--yn-line); color: var(--yn-muted); font-size: 20rpx; }
.foot text { float: right; color: var(--yn-teal-mark); }
.empty { padding: 170rpx 0; color: var(--yn-muted); text-align: center; font-size: 23rpx; }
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
.foot text { color: #477F6B; }
.empty { color: #4D5751; }
</style>

