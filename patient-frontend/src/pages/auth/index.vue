<template>
  <view class="auth-page">
    <image class="auth-background" src="/static/teammate/R.jpg" mode="aspectFill" aria-hidden="true" />
    <view class="auth-overlay" aria-hidden="true"></view>
    <view class="auth-content">
      <view class="brand-block">
        <text class="brand">云脑医疗</text>
        <text class="slogan">{{ USE_UNIFIED_GATEWAY ? '患者线上服务入口' : '微信授权后，为你建立专属就诊档案' }}</text>
      </view>

      <view class="auth-card">
        <view class="icon-wrap">
          <image class="auth-icon" src="/static/icons/portal/auth.svg" mode="aspectFit" aria-hidden="true" />
        </view>
        <text class="title">{{ title }}</text>
        <text v-if="!USE_UNIFIED_GATEWAY" class="subtitle">授权头像和昵称后，即可预约挂号、查看挂号记录和诊疗信息</text>

        <view v-if="!USE_UNIFIED_GATEWAY" class="wechat-profile-card">
          <button class="avatar-button" open-type="chooseAvatar" @chooseavatar="chooseAvatar">
            <image v-if="previewUrl" class="avatar" :src="previewUrl" mode="aspectFill" />
            <view v-else class="avatar avatar-placeholder"><image class="avatar-symbol" src="/static/teammate/icons/line-icon-020.svg" mode="aspectFit" aria-hidden="true" /></view>
            <view class="camera"><image class="camera-icon" src="/static/icons/portal/camera.svg" mode="aspectFit" aria-hidden="true" /></view>
          </button>
          <text class="avatar-tip">点击头像区域授权微信头像</text>
          <view class="name-panel">
            <text class="field-label">微信昵称</text>
            <input
              v-model="name"
              class="nickname-input"
              type="nickname"
              maxlength="20"
              placeholder="点击填写微信昵称"
              placeholder-class="input-placeholder"
              aria-label="微信昵称"
            />
            <text class="field-tip">用于挂号记录和就诊身份展示</text>
          </view>
        </view>

        <button v-if="!USE_UNIFIED_GATEWAY" class="auth-button" :loading="saving || auth.loading" @tap="authorizeAndEnter">
          授权并进入小程序
        </button>

        <view v-if="!USE_UNIFIED_GATEWAY" class="login-divider"><view /><text>队友联调</text><view /></view>
        <view class="test-login-panel">
          <view v-if="!USE_UNIFIED_GATEWAY" class="test-login-heading">
            <text class="test-login-title">测试账号登录</text>
            <text class="test-login-badge">实训专用</text>
          </view>
          <text v-if="!USE_UNIFIED_GATEWAY" class="test-login-tip">无需微信授权，也能进入同一患者档案</text>
          <input v-model="testAccount" class="test-input" :maxlength="USE_UNIFIED_GATEWAY ? 64 : 50" :placeholder="USE_UNIFIED_GATEWAY ? '请输入患者账号' : '请输入测试账号'" :aria-label="USE_UNIFIED_GATEWAY ? '患者账号' : '测试账号'" placeholder-class="input-placeholder" />
          <input v-model="testPassword" class="test-input" password :maxlength="USE_UNIFIED_GATEWAY ? 72 : 50" placeholder="请输入登录密码" aria-label="登录密码" placeholder-class="input-placeholder" />
          <button class="test-login-button" :loading="auth.loading" @tap="loginByAccount">{{ accountAction }}</button>
          <button v-if="USE_UNIFIED_GATEWAY" class="wechat-login-button" :disabled="auth.loading" @tap="toggleRegistration">{{ registering ? '返回登录' : '注册患者账号' }}</button>
          <!-- #ifdef MP-WEIXIN -->
          <button v-if="USE_UNIFIED_GATEWAY && !registering" class="wechat-login-button" :disabled="auth.loading" @tap="loginByWechat">使用已绑定的微信登录</button>
          <!-- #endif -->
        </view>
        <text v-if="!USE_UNIFIED_GATEWAY" class="privacy-tip">仅用于本实训项目中的患者身份展示，不会用于其他用途</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { updatePatientInfo, uploadAvatar } from '@/api/patient'
import { useAuthStore } from '@/stores/auth'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { API_BASE_URL, showError } from '@/utils/request'
import type { Patient } from '@/types/api'

const auth = useAuthStore()
const name = ref('')
const localAvatar = ref('')
const savedAvatar = ref('')
const saving = ref(false)
const testAccount = ref('')
const testPassword = ref('')
const registering = ref(false)
const title = computed(() => {
  if (!USE_UNIFIED_GATEWAY) return '微信授权登录'
  return registering.value ? '注册患者账号' : '患者账号登录'
})
const accountAction = computed(() => {
  if (!USE_UNIFIED_GATEWAY) return '使用测试账号登录'
  return registering.value ? '注册并登录' : '登录'
})

const previewUrl = computed(() => localAvatar.value || (savedAvatar.value ? (savedAvatar.value.startsWith('/') ? `${API_BASE_URL}${savedAvatar.value}` : savedAvatar.value) : ''))

function needsAuthorization(patient: Patient | null) {
  const nickname = patient?.name?.trim() || ''
  const avatar = patient?.avatar?.trim() || ''
  const defaultNames = ['微信用户', '未登录用户', '用户', '我']
  return !avatar || !nickname || defaultNames.includes(nickname)
}

function chooseAvatar(event: { detail: { avatarUrl: string } }) {
  localAvatar.value = event.detail.avatarUrl
}

function isInvalidPatientError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || '')
  return message.includes('患者不存在') || message.includes('登录已过期') || message.includes('token') || message.includes('Token')
}

async function ensureLogin() {
  if (!auth.isLoggedIn()) {
    await auth.login()
    return
  }

  try {
    await auth.loadProfile()
  } catch (error) {
    if (!isInvalidPatientError(error)) throw error
    auth.logout()
    await auth.login()
  }
}

async function authorizeAndEnter() {
  const nickname = name.value.trim()
  if (!previewUrl.value) return uni.showToast({ title: '请先授权微信头像', icon: 'none' })
  if (!nickname) return uni.showToast({ title: '请填写微信昵称', icon: 'none' })
  saving.value = true
  try {
    await ensureLogin()
    const avatar = localAvatar.value ? await uploadAvatar(localAvatar.value) : savedAvatar.value
    await updatePatientInfo({ name: nickname, avatar })
    await auth.loadProfile()
    uni.reLaunch({ url: '/pages/index/index' })
  } catch (e) {
    showError(e)
  } finally {
    saving.value = false
  }
}

async function loginByAccount() {
  if (auth.loading) return
  const account = testAccount.value.trim()
  const password = testPassword.value
  if (!account || !password) return uni.showToast({ title: '请输入账号和密码', icon: 'none' })
  try {
    auth.logout()
    if (registering.value) await auth.registerWithGateway(account, password)
    else if (USE_UNIFIED_GATEWAY) await auth.loginToGateway(account, password)
    else await auth.loginWithTestAccount(account, password)
    uni.showToast({ title: registering.value ? '注册成功' : '登录成功', icon: 'success' })
    setTimeout(() => uni.reLaunch({ url: '/pages/index/index' }), 350)
  } catch (e) {
    showError(e)
  }
}

function toggleRegistration() {
  if (auth.loading) return
  registering.value = !registering.value
  testPassword.value = ''
}

async function loginByWechat() {
  if (auth.loading) return
  try {
    auth.logout()
    await auth.loginWithGatewayWechat()
    uni.reLaunch({ url: '/pages/index/index' })
  } catch (error) {
    showError(error)
  }
}

onLoad(async () => {
  if (!auth.isLoggedIn()) return
  try {
    await auth.loadProfile()
    name.value = auth.patient?.name || ''
    savedAvatar.value = auth.patient?.avatar || ''
    if (USE_UNIFIED_GATEWAY || !needsAuthorization(auth.patient)) {
      uni.reLaunch({ url: '/pages/index/index' })
    }
  } catch (e) {
    showError(e)
  }
})
</script>

<style scoped>
.auth-page { position: relative; min-height: 100vh; background: #edf1ee; overflow-x: hidden; }
.auth-background, .auth-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 235px; }
.auth-background { display: block; background: #315c4d; }
.auth-overlay { background: linear-gradient(135deg, rgba(10,50,37,.76) 0%, rgba(10,50,37,.42) 34%, rgba(10,50,37,0) 66%); }
.auth-content { position: relative; z-index: 1; box-sizing: border-box; min-height: 100vh; padding: 34px 18px 36px; padding-top: calc(34px + constant(safe-area-inset-top)); padding-top: calc(34px + env(safe-area-inset-top)); padding-bottom: calc(36px + constant(safe-area-inset-bottom)); padding-bottom: calc(36px + env(safe-area-inset-bottom)); }
.brand-block { margin-bottom: 84px; color: #fff; }
.brand, .slogan { display: block; }
.brand { color: #fff; font-size: 46rpx; font-weight: 800; letter-spacing: 2rpx; text-shadow: 0 1px 4px rgba(0,0,0,.28); }
.slogan { max-width: 560rpx; margin-top: 12rpx; color: rgba(255,255,255,.92); font-size: 24rpx; line-height: 1.5; }
.auth-card { box-sizing: border-box; padding: 28rpx 24rpx 22rpx; border: 1px solid #c9d3cd; border-radius: 4px; background: #fff; box-shadow: none; }
.icon-wrap { display: flex; align-items: center; justify-content: center; width: 86rpx; height: 86rpx; margin: 0 auto 16rpx; border-radius: 4px; background: #E7F2EC; }
.auth-icon { width: 46rpx; height: 46rpx; }
.wechat-login-button { box-sizing: border-box; width: 100%; height: 86rpx; margin: 16rpx 0 0; padding: 0; border: 1px solid #3d7d62; border-radius: 4px; background: #fff; color: #347257; font-size: 26rpx; font-weight: 700; line-height: 84rpx; box-shadow: none; }
.wechat-login-button::after { border: 0; }
.title, .subtitle { display: block; text-align: center; }
.title { color: #20372e; font-size: 38rpx; font-weight: 800; }
.subtitle { max-width: 560rpx; margin: 14rpx auto 0; color: #65736c; font-size: 24rpx; line-height: 1.6; }
.wechat-profile-card { display: flex; flex-direction: column; align-items: center; margin-top: 26rpx; padding: 0; }
.avatar-button { position: relative; display: block; width: 172rpx; height: 172rpx; margin: 0; padding: 0; border: 0; border-radius: 50%; background: transparent; overflow: visible; }
.avatar-button:after { border: 0; }
.avatar { display: block; width: 172rpx; height: 172rpx; border: 1px solid #cfd7d2; border-radius: 50%; background: #E7F2EC; box-shadow: none; }
.avatar-placeholder { display: flex; align-items: center; justify-content: center; color: #477F6B; font-size: 32rpx; font-weight: 700; }
.camera { position: absolute; right: -8rpx; bottom: -8rpx; display: flex; align-items: center; justify-content: center; width: 56rpx; height: 56rpx; border: 5rpx solid #fff; border-radius: 50%; background: #477F6B; }
.camera-icon { width: 28rpx; height: 28rpx; }
.avatar-tip { display: block; margin-top: 18rpx; color: #69766f; text-align: center; font-size: 23rpx; }
.name-panel { width: 100%; margin-top: 28rpx; }
.field-label { display: block; margin-bottom: 12rpx; color: #263b32; font-size: 30rpx; font-weight: 700; }
.nickname-input { box-sizing: border-box; height: 90rpx; padding: 0 22rpx; border: 1px solid #cfd7d2; border-radius: 4px; background: #fff; color: #202621; font-size: 30rpx; font-weight: 600; }
.field-tip { display: block; margin-top: 12rpx; color: #69766f; font-size: 22rpx; }
.input-placeholder { color: #89938d; font-weight: 400; }
.auth-button { box-sizing: border-box; width: 100%; height: 90rpx; margin-top: 26rpx; border: 0; border-radius: 4px; background: #3d7d62; color: #fff; font-size: 30rpx; font-weight: 750; box-shadow: none; }
.login-divider { display: flex; align-items: center; gap: 20rpx; margin: 30rpx 0 22rpx; color: #7b8780; font-size: 22rpx; }
.login-divider view { height: 1px; flex: 1; background: #d5ddd8; }
.test-login-panel { padding: 0; border: 0; background: transparent; }
.test-login-heading { display: flex; align-items: center; justify-content: space-between; }
.test-login-title { color: #263b32; font-size: 29rpx; font-weight: 750; }
.test-login-badge { padding: 7rpx 12rpx; border-radius: 4rpx; background: #E7F2EC; color: #477F6B; font-size: 20rpx; }
.test-login-tip { display: block; margin: 10rpx 0 18rpx; color: #65736c; font-size: 22rpx; }
.test-input { box-sizing: border-box; width: 100%; height: 84rpx; margin-top: 12rpx; padding: 0 20rpx; border: 1px solid #cfd7d2; border-radius: 4px; background: #fff; color: #202621; font-size: 28rpx; }
.test-login-button { box-sizing: border-box; width: 100%; height: 86rpx; margin-top: 18rpx; border: 0; border-radius: 4px; background: #3d7d62; color: #fff; font-size: 28rpx; font-weight: 750; box-shadow: none; }
.test-login-button::after, .auth-button::after { border: 0; }
.privacy-tip { display: block; margin-top: 20rpx; color: #7b8780; text-align: center; font-size: 20rpx; line-height: 1.5; }
</style>
