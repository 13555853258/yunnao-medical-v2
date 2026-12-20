<template>
  <view class="page">
    <view class="profile">
      <image v-if="avatarUrl" class="avatar avatar-image" :src="avatarUrl" mode="aspectFill" />
      <view v-else class="avatar">{{ auth.patient?.name?.slice(0, 1) || '我' }}</view>
      <view class="profile-info">
        <text class="name">{{ auth.patient?.name || '未登录用户' }}</text>
        <text>{{ auth.patient?.phone || '登录后管理健康档案' }}</text>
      </view>
      <button v-if="!auth.isLoggedIn()" :loading="auth.loading" @tap="login">微信登录</button>
      <view v-else class="edit-entry" @tap="go('/pages/profile/edit')">编辑资料 ›</view>
    </view>

    <view class="health-profile-card" @tap="openHealthInfo">
      <view class="health-icon">档</view>
      <view class="health-info">
        <text class="health-title">就诊人基本信息</text>
        <text class="health-summary">{{ healthSummary }}</text>
      </view>
      <text class="health-arrow">›</text>
    </view>

    <view class="card">
      <view @tap="go('/pages/registrations/list')"><text>挂号记录</text><text>查看全部记录 ›</text></view>
      <view @tap="go('/pages/medical-records/list')"><text>电子病历</text><text>查看就诊病历 ›</text></view>
      <view @tap="go('/pages/reports/list')"><text>检查报告</text><text>查看检查结果 ›</text></view>
      <view @tap="go('/pages/prescriptions/list')"><text>我的处方</text><text>查看处方记录 ›</text></view>
    </view>

    <view class="service">健康服务热线 <b>400-888-2026</b></view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { API_BASE_URL, showError } from '@/utils/request'
import { getPatientHealthInfo } from '@/utils/patient-health-profile'

const auth = useAuthStore()
const healthSummary = ref('补充年龄、既往病史和过敏史')
const go = (url: string) => uni.navigateTo({ url })

const avatarUrl = computed(() => {
  const avatar = auth.patient?.avatar
  return avatar ? (avatar.startsWith('/') ? API_BASE_URL + avatar : avatar) : ''
})

function refreshHealthSummary() {
  const info = getPatientHealthInfo(auth.patient?.id, auth.patient)
  const summary: string[] = []
  if (info.gender) summary.push(info.gender)
  if (info.age !== null) summary.push(String(info.age) + '岁')
  if (info.pastHistory) summary.push('既往病史已填写')
  if (info.allergyHistory) summary.push('过敏史已填写')
  healthSummary.value = summary.length ? summary.join(' · ') : '补充年龄、既往病史和过敏史'
}

async function loadProfile() {
  if (auth.isLoggedIn()) {
    try {
      await auth.loadProfile()
    } catch (error) {
      showError(error)
    }
  }
  refreshHealthSummary()
}

async function login() {
  try {
    await auth.login()
    refreshHealthSummary()
    uni.showToast({ title: '登录成功' })
  } catch (error) {
    showError(error)
  }
}

function openHealthInfo() {
  if (!auth.isLoggedIn()) {
    go('/pages/auth/index')
    return
  }
  go('/pages/profile/edit')
}

onShow(loadProfile)
</script>

<style scoped>
.page { min-height: 100vh; padding: 22rpx 24rpx 40rpx; background: #fff; color: #202621; }
.profile { display: flex; align-items: center; padding: 22rpx; border: 1rpx solid #D5DAD6; border-left: 7rpx solid #477F6B; background: #fff; color: #202621; }
.avatar { display: flex; align-items: center; justify-content: center; width: 92rpx; height: 92rpx; flex: none; margin-right: 18rpx; border: 1rpx solid #D5DAD6; border-radius: 50%; background: #E7F2EC; color: #477F6B; font-size: 35rpx; }
.avatar-image { display: block; background: #E7F2EC; }
.profile-info { flex: 1; min-width: 0; }
.profile text { display: block; color: #4D5751; font-size: 21rpx; opacity: 1; }
.profile .name { margin-bottom: 8rpx; color: #202621; font-size: 31rpx; font-weight: 750; }
.profile button { height: 60rpx; margin: 0; padding: 0 18rpx; border-radius: 4rpx; background: #477F6B; color: #fff; font-size: 22rpx; line-height: 60rpx; }
.edit-entry { flex: none; margin-left: 12rpx; color: #477F6B; font-size: 21rpx; }

.health-profile-card { display: flex; align-items: center; gap: 15rpx; margin-top: 14rpx; padding: 19rpx 18rpx; border: 1rpx solid #D5DAD6; background: #fff; }
.health-icon { display: flex; flex: none; align-items: center; justify-content: center; width: 58rpx; height: 58rpx; border-radius: 50%; background: #E7F2EC; color: #477F6B; font-size: 24rpx; font-weight: 700; }
.health-info { flex: 1; min-width: 0; }
.health-title, .health-summary { display: block; }
.health-title { color: #202621; font-size: 26rpx; font-weight: 700; }
.health-summary { margin-top: 6rpx; overflow: hidden; color: #4D5751; font-size: 21rpx; text-overflow: ellipsis; white-space: nowrap; }
.health-arrow { flex: none; color: #477F6B; font-size: 30rpx; }

.card { margin-top: 16rpx; padding: 0 22rpx; border: 1rpx solid #D5DAD6; background: #fff; }
.card view { display: flex; justify-content: space-between; gap: 16rpx; padding: 25rpx 0; border-bottom: 1rpx solid #D5DAD6; color: #202621; font-size: 25rpx; }
.card view:last-child { border: 0; }
.card text:last-child { color: #4D5751; font-size: 21rpx; }
.service { margin-top: 32rpx; color: #4D5751; text-align: center; font-size: 21rpx; }
.service b { color: #477F6B; }
</style>
