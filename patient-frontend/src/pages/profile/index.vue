<template>
  <view class="page">
    <view class="profile">
      <image v-if="avatarUrl" class="avatar avatar-image" :src="avatarUrl" mode="aspectFill" />
      <view v-else class="avatar"><image class="avatar-symbol" src="/static/teammate/icons/line-icon-020.svg" mode="aspectFit" aria-hidden="true" /></view>
      <view class="profile-info">
        <text class="name">{{ accountName || '未登录用户' }}</text>
        <text>{{ profileCaption }}</text>
      </view>
      <button v-if="!auth.isLoggedIn()" :loading="auth.loading" @tap="login">{{ USE_UNIFIED_GATEWAY ? '患者登录' : '微信登录' }}</button>
      <view v-else class="edit-entry" @tap="go('/pages/profile/edit')"><text>编辑资料</text><image class="icon-svg" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
    </view>

    <view class="health-profile-card" @tap="openHealthInfo">
      <view class="health-icon"><image class="icon-svg" src="/static/icons/portal/record.svg" mode="aspectFit" aria-hidden="true" /></view>
      <view class="health-info">
        <text class="health-title">就诊人基本信息</text>
        <text class="health-summary">{{ healthSummary }}</text>
      </view>
      <image class="icon-svg health-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
    </view>

    <view class="card">
      <view v-if="USE_UNIFIED_GATEWAY" @tap="openPatientPage('/pages/billing/orders')"><text>门诊缴费</text><view class="row-action"><text>药费与检查费订单</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view v-if="USE_UNIFIED_GATEWAY" @tap="openPatientPage('/pages/billing/wallet')"><text>预存钱包</text><view class="row-action"><text>余额与收支明细</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view @tap="openPatientPage('/pages/profile/health-timeline')"><text>健康档案</text><view class="row-action"><text>查看健康记录时间线</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view @tap="openPatientPage('/pages/registrations/list')"><text>挂号记录</text><view class="row-action"><text>查看全部记录</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view v-if="USE_UNIFIED_GATEWAY" @tap="openPatientPage('/pages/timeline/index')"><text>就医动态</text><view class="row-action"><text>查看就诊进度与提醒</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view v-if="USE_UNIFIED_GATEWAY" @tap="openPatientPage('/pages/inpatient/index')"><text>住院服务</text><view class="row-action"><text>住院门户、待确认与费用</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view v-if="USE_UNIFIED_GATEWAY" @tap="openPatientPage('/pages/inpatient/index?tab=archives')"><text>归档病案</text><view class="row-action"><text>查看本人已归档病案</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view @tap="openPatientPage('/pages/medical-records/list')"><text>电子病历</text><view class="row-action"><text>查看就诊病历</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view @tap="openPatientPage('/pages/reports/list')"><text>检查报告</text><view class="row-action"><text>查看检查结果</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view @tap="openPatientPage('/pages/prescriptions/list')"><text>我的处方</text><view class="row-action"><text>查看处方记录</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
      <view @tap="openPatientPage('/pages/ai/followup')"><text>智能随访</text><view class="row-action"><text>查看随访计划</text><image class="icon-svg row-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view>
    </view>

    <button v-if="USE_UNIFIED_GATEWAY && auth.isLoggedIn()" class="logout-button" @tap="logout">退出登录</button>
    <view class="service">健康服务热线 <b>400-888-2026</b></view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { API_BASE_URL, showError } from '@/utils/request'
import { getPatientHealthInfo } from '@/utils/patient-health-profile'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

const auth = useAuthStore()
const profileHint = USE_UNIFIED_GATEWAY ? '补充年龄、慢性病和过敏史' : '补充年龄、既往病史和过敏史'
const healthSummary = ref(profileHint)
const go = (url: string) => uni.navigateTo({ url })

const accountName = computed(() => {
  if (USE_UNIFIED_GATEWAY) return auth.gatewayContact?.display_name || auth.gatewayUsername || (auth.gatewayProfile ? '患者' : '')
  return auth.patient?.name || ''
})

const profileCaption = computed(() => {
  if (USE_UNIFIED_GATEWAY) return auth.gatewayContact?.phone || auth.gatewayProfile?.patient_id || '登录后管理健康档案'
  return auth.patient?.phone || '登录后管理健康档案'
})

const avatarUrl = computed(() => {
  if (USE_UNIFIED_GATEWAY) return auth.gatewayAvatarUrl
  const avatar = auth.patient?.avatar
  return avatar ? (avatar.startsWith('/') ? API_BASE_URL + avatar : avatar) : ''
})

function refreshHealthSummary() {
  if (USE_UNIFIED_GATEWAY) {
    const profile = auth.gatewayProfile
    if (!profile?.is_initialized) {
      healthSummary.value = profileHint
      return
    }
    const summary = [profile.gender, `${profile.age}岁`]
    if (profile.chronic_diseases?.length) summary.push('慢性病已填写')
    if (profile.allergies?.length) summary.push('过敏史已填写')
    healthSummary.value = summary.filter(Boolean).join('，')
    return
  }
  const info = getPatientHealthInfo(auth.patient?.id, auth.patient)
  const summary: string[] = []
  if (info.gender) summary.push(info.gender)
  if (info.age !== null) summary.push(String(info.age) + '岁')
  if (info.pastHistory) summary.push('既往病史已填写')
  if (info.allergyHistory) summary.push('过敏史已填写')
  healthSummary.value = summary.length ? summary.join('，') : profileHint
}

async function loadProfile() {
  try {
    await Promise.all([auth.loadProfile(), USE_UNIFIED_GATEWAY ? auth.loadGatewayContact() : undefined])
  } catch (error) {
    showError(error)
  }
  refreshHealthSummary()
}

function openPatientPage(url: string) {
  go(auth.isLoggedIn() ? url : '/pages/auth/index')
}

function logout() {
  auth.logout()
  uni.reLaunch({ url: '/pages/auth/index' })
}

async function login() {
  if (USE_UNIFIED_GATEWAY) {
    go('/pages/auth/index')
    return
  }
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
.edit-entry { display: flex; flex: none; align-items: center; gap: 4rpx; margin-left: 12rpx; color: #477F6B; font-size: 21rpx; }
.edit-entry .icon-svg { width: 24rpx; height: 24rpx; }

.health-profile-card { display: flex; align-items: center; gap: 15rpx; margin-top: 14rpx; padding: 19rpx 18rpx; border: 1rpx solid #D5DAD6; background: #fff; }
.health-icon { display: flex; flex: none; align-items: center; justify-content: center; width: 58rpx; height: 58rpx; border-radius: 50%; background: #E7F2EC; }
.health-icon .icon-svg { width: 32rpx; height: 32rpx; }
.health-info { flex: 1; min-width: 0; }
.health-title, .health-summary { display: block; }
.health-title { color: #202621; font-size: 26rpx; font-weight: 700; }
.health-summary { margin-top: 6rpx; overflow: hidden; color: #4D5751; font-size: 21rpx; text-overflow: ellipsis; white-space: nowrap; }
.health-arrow { flex: none; width: 26rpx; height: 26rpx; }

.card { margin-top: 16rpx; padding: 0 22rpx; border: 1rpx solid #D5DAD6; background: #fff; }
.card > view { display: flex; justify-content: space-between; align-items: center; gap: 16rpx; padding: 25rpx 0; border-bottom: 1rpx solid #D5DAD6; color: #202621; font-size: 25rpx; }
.card > view:last-child { border: 0; }
.card .row-action { display: inline-flex; flex: none; align-items: center; gap: 4rpx; }
.card .row-action text { color: #4D5751; font-size: 21rpx; }
.card .row-arrow { width: 24rpx; height: 24rpx; }
.service { margin-top: 32rpx; color: #4D5751; text-align: center; font-size: 21rpx; }
.service b { color: #477F6B; }
.logout-button { margin-top: 18rpx; border: 1rpx solid #D5DAD6; border-radius: 4rpx; background: #fff; color: #477F6B; font-size: 24rpx; }
.logout-button::after { border: 0; }
</style>
