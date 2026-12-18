<template>
  <view class="page safe-bottom">
    <view class="hero">
      <view class="status-space" :style="{ height: headerClearance }" />
      <view class="topbar">
        <view><text class="eyebrow">NEUSOFT SMART CARE</text><text class="brand">云脑诊疗</text></view>
        <image v-if="homeAvatarUrl" class="avatar avatar-photo" :src="homeAvatarUrl" mode="aspectFill" @tap="go('/pages/profile/index')" />
        <view v-else class="avatar" @tap="go('/pages/profile/index')">{{ initial }}</view>
      </view>
      <view class="hero-copy">
        <text class="hero-title">让每一次就医，\n都更从容</text>
        <text class="hero-sub">科室查找、医生预约、诊疗记录，一站式守护您的健康</text>
      </view>
      <view class="search" @tap="go('/pages/doctors/list')"><text>⌕</text><text class="placeholder">搜索科室、医生或擅长领域</text></view>
    </view>

    <view class="content">
      <view v-if="activeWarning" class="critical-banner" @tap="openWarning">
        <text class="warning-title">危急值预警</text>
        <text>{{ activeWarning.criticalItems || '有一条检验危急值提醒' }} · 查看对应报告 ›</text>
      </view>
      <view class="triage-card" @tap="go('/pages/triage/index')">
        <view><text class="triage-title">AI 导诊</text><text class="triage-sub">描述不适，查询出诊医生并预约</text></view>
        <text class="triage-arrow">›</text>
      </view>
      <view class="quick-card">
        <view class="quick-item primary" @tap="go('/pages/doctors/list')"><text class="quick-icon">＋</text><text class="quick-title">预约挂号</text><text>按科室选择医生</text></view>
        <view class="divider" />
        <view class="quick-item" @tap="go('/pages/ai/service')"><text class="quick-icon mint">?</text><text class="quick-title">就医帮助</text><text>查看常用就医流程</text></view>
      </view>

      <view class="section-head"><text class="section-title">热门科室</text><text class="more" @tap="go('/pages/departments/list')">查看全部 ›</text></view>
      <view class="dept-grid">
          <view v-for="(item, index) in popularDepartments" :key="item.id" class="dept-card" @tap="openDepartment(item.id)">
            <view class="dept-icon" :class="`tone-${index % 4}`">{{ deptIcon(index) }}</view>
            <text class="dept-name">{{ item.name }}</text>
          </view>
          <view v-if="loading" class="dept-card skeleton" />
      </view>
    </view>

    <view class="tabbar">
      <view class="tab active"><text class="tab-icon">⌂</text><text>首页</text></view>
      <view class="tab" @tap="go('/pages/registrations/list')"><text class="tab-icon">▣</text><text>挂号记录</text></view>
      <view class="tab" @tap="go('/pages/profile/index')"><text class="tab-icon">○</text><text>我的</text></view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import { getDepartments, getPatientCriticalWarnings } from '@/api/patient'
import { showError } from '@/utils/request'
import { useAuthStore } from '@/stores/auth'
import { API_BASE_URL } from '@/utils/request'
import type { CriticalValueWarning, Department, Patient } from '@/types/api'

const departments = ref<Department[]>([])
const loading = ref(true)
const auth = useAuthStore()
const checkingAuth = ref(false)
const headerClearance = ref('88px')
try {
  const menuButton = uni.getMenuButtonBoundingClientRect()
  headerClearance.value = `${menuButton.bottom + 12}px`
} catch {
  headerClearance.value = '88px'
}
const initial = computed(() => auth.patient?.name?.slice(0, 1) || '我')
const homeAvatarUrl = computed(() => {
  const avatar = auth.patient?.avatar
  return avatar ? (avatar.startsWith('/') ? `${API_BASE_URL}${avatar}` : avatar) : ''
})
const popularDepartments = computed(() => departments.value.slice(0, 6))
const activeWarning = ref<CriticalValueWarning>()
const icons = ['心', '儿', '内', '外', '眼', '骨']
const deptIcon = (i: number) => icons[i % icons.length]
const go = (url: string) => uni.navigateTo({ url })
const openDepartment = (id: number) => go(`/pages/doctors/list?departmentId=${id}`)
const openWarning = () => go(activeWarning.value?.examinationId
  ? `/pages/reports/detail?id=${activeWarning.value.examinationId}`
  : '/pages/ai/critical')

function needsProfileAuthorization(patient: Patient | null) {
  const name = patient?.name?.trim() || ''
  const avatar = patient?.avatar?.trim() || ''
  const defaultNames = ['微信用户', '未登录用户', '用户', '我']
  return !avatar || !name || defaultNames.includes(name)
}

async function ensureWechatAuthorization() {
  if (checkingAuth.value) return
  checkingAuth.value = true
  try {
    if (!auth.isLoggedIn()) {
      await auth.login()
    } else {
      await auth.loadProfile()
    }
    if (needsProfileAuthorization(auth.patient)) {
      uni.reLaunch({ url: '/pages/auth/index' })
    }
  } catch (e) {
    showError(e)
  } finally {
    checkingAuth.value = false
  }
}

onShow(async () => {
  // #ifdef MP-WEIXIN
  uni.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })
  // #endif
  await ensureWechatAuthorization()
  if (auth.isLoggedIn()) {
    getPatientCriticalWarnings({ page: 1, size: 1, activeOnly: true })
      .then(page => { activeWarning.value = page.content[0] })
      .catch(() => { activeWarning.value = undefined })
  } else {
    activeWarning.value = undefined
  }
  try { departments.value = await getDepartments() } catch (e) { showError(e) } finally { loading.value = false }
})

onShareAppMessage(() => ({
  title: '云脑诊疗｜便捷预约，安心就医',
  path: '/pages/index/index',
}))

onShareTimeline(() => ({
  title: '云脑诊疗｜科室查询与医生预约',
  query: '',
}))
</script>

<style scoped>
.page{min-height:100vh;padding-bottom:150rpx;background:var(--yn-canvas)}.hero{padding:0 34rpx 88rpx;color:var(--yn-teal-ink);background:var(--yn-teal);border-radius:0 0 52rpx 52rpx;position:relative;overflow:hidden}.hero:after{content:'';position:absolute;width:420rpx;height:420rpx;border:1rpx solid var(--yn-line);border-radius:50%;right:-170rpx;top:30rpx;box-shadow:none;visibility:hidden}.status-space{height:72rpx}.topbar{position:relative;z-index:1;display:flex;justify-content:space-between;align-items:center}.eyebrow,.brand{display:block}.eyebrow{font-size:18rpx;letter-spacing:3rpx;opacity:.68}.brand{font-size:34rpx;font-weight:700;margin-top:4rpx}.avatar{width:68rpx;height:68rpx;border-radius:24rpx;background:var(--yn-teal);display:flex;align-items:center;justify-content:center;font-weight:700;border:1rpx solid var(--yn-line)}.hero-copy{position:relative;z-index:1;margin:65rpx 0 40rpx}.hero-title{display:block;font-size:58rpx;line-height:1.28;font-weight:750;letter-spacing:1rpx}.hero-sub{display:block;width:100%;margin-top:20rpx;font-size:23rpx;line-height:1.7;white-space:nowrap;opacity:.8}.search{position:relative;z-index:1;height:92rpx;background:var(--yn-paper);color:var(--yn-teal-ink);border-radius:26rpx;display:flex;align-items:center;padding:0 30rpx;font-size:40rpx;box-shadow:none}.placeholder{font-size:26rpx;color:var(--yn-muted);margin-left:20rpx}.content{padding:0 30rpx}.quick-card{display:flex;align-items:stretch;margin-top:-42rpx;position:relative;z-index:2;background:var(--yn-paper);border-radius:30rpx;padding:30rpx 16rpx;box-shadow:var(--yn-edge)}.quick-item{flex:1;display:flex;flex-direction:column;align-items:center;color:var(--yn-muted);font-size:21rpx}.quick-title{color:var(--yn-teal-ink);font-size:28rpx;font-weight:700;margin:12rpx 0 6rpx}.quick-icon{width:68rpx;height:68rpx;border-radius:22rpx;display:flex;align-items:center;justify-content:center;background:var(--yn-teal-light);color:var(--yn-teal-ink);font-size:38rpx;font-weight:300}.quick-icon.mint{background:var(--yn-teal-light);color:var(--yn-teal-ink)}.divider{width:1rpx;background:var(--yn-neutral);margin:6rpx 0}
.section-head{display:flex;justify-content:space-between;align-items:center;margin:48rpx 4rpx 24rpx}.section-title{font-size:33rpx;font-weight:750}.more{font-size:23rpx;color:var(--yn-teal-text)}.dept-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18rpx;padding:2rpx 4rpx 22rpx}.dept-card{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;width:100%;min-width:0;min-height:166rpx;box-sizing:border-box;padding:24rpx 20rpx;background:var(--yn-paper);border-radius:28rpx;box-shadow:var(--yn-edge)}.dept-icon{width:68rpx;height:68rpx;border-radius:22rpx;display:flex;align-items:center;justify-content:center;font-size:28rpx;font-weight:700;background:var(--yn-neutral);color:var(--yn-teal-ink)}.tone-1{background:var(--yn-teal-light);color:var(--yn-teal-ink)}.tone-2{background:var(--yn-teal);color:var(--yn-teal-ink)}.tone-3{background:var(--yn-teal-strong);color:var(--yn-teal-ink)}.dept-name{width:100%;font-size:27rpx;font-weight:700;margin-top:18rpx;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.skeleton{background:linear-gradient(100deg,var(--yn-paper),var(--yn-neutral),var(--yn-paper));animation:shine 1.2s infinite}@keyframes shine{50%{opacity:.6}}.tabbar{position:fixed;left:24rpx;right:24rpx;bottom:22rpx;height:110rpx;padding-bottom:env(safe-area-inset-bottom);background:var(--yn-paper);border-radius:34rpx;display:flex;align-items:center;justify-content:space-around;box-shadow:var(--yn-floating-shadow);z-index:10}.tab{width:150rpx;display:flex;flex-direction:column;align-items:center;color:var(--yn-muted);font-size:20rpx;gap:5rpx}.tab-icon{font-size:35rpx}.tab.active{color:var(--yn-teal-ink);font-weight:700}
.status-space{min-height:110rpx}.topbar{padding:4rpx 2rpx 8rpx}.avatar-photo{display:block;background:var(--yn-teal)}
.triage-card{display:flex;align-items:center;justify-content:space-between;margin-top:24rpx;padding:30rpx 34rpx;background:var(--yn-teal-strong);color:var(--yn-teal-ink);border-radius:30rpx}
.triage-title,.triage-sub,.warning-title{display:block}
.triage-title{font-size:38rpx;font-weight:750}.triage-sub{margin-top:10rpx;font-size:25rpx;color:var(--yn-muted)}
.triage-arrow{font-size:56rpx;line-height:1}.quick-card{margin-top:22rpx}
.critical-banner{margin-top:24rpx;padding:23rpx 28rpx;background:#fff0ec;color:#932f2d;border-left:6rpx solid #c83a39;border-radius:20rpx;font-size:24rpx}
.warning-title{margin-bottom:6rpx;font-size:30rpx;font-weight:750}

.hero .eyebrow { color: var(--yn-teal-text); }
.hero-sub { color: var(--yn-muted); }
</style>

