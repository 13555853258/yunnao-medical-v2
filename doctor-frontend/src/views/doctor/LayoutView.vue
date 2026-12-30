<template>
  <el-container class="portal-shell pumch-workbench-shell">
    <el-header class="portal-layout-header">
      <div class="portal-strip"><div class="portal-strip-inner"><span>云脑医疗 · 医生工作站</span><div class="portal-links"><span class="portal-active">医生端</span><span>患者端</span><span>药房端</span><span>检验科端</span></div></div></div>
      <div class="portal-main-nav"><router-link to="/workbench" class="portal-brand" aria-label="返回医生工作台"><span class="portal-brand-mark">✚</span><strong>云脑医疗</strong><small>医生工作站</small></router-link><nav class="portal-top-nav" aria-label="医生工作站导航"><router-link to="/workbench" :class="{ active: route.path === '/workbench' || route.path === '/schedule' }">工作台与排班</router-link><router-link :to="patientRoute" :class="{ active: route.path.startsWith('/patient/') || route.path === '/history' }">患者接诊</router-link><router-link :to="recordRoute" :class="{ active: route.path.startsWith('/consultation/') }">病历与处方</router-link><router-link to="/inpatient" :class="{ active: route.path.startsWith('/inpatient') || route.path.startsWith('/case-assistant') }">住院管理</router-link><router-link to="/profile" :class="{ active: route.path === '/profile' }">个人中心</router-link></nav><div class="portal-header-right"><button type="button" class="notification-bell" aria-label="打开通知中心" @click="showNotificationDrawer = true"><el-badge :value="doctorStore.unreadCount" :hidden="doctorStore.unreadCount === 0"><el-icon size="20"><Bell /></el-icon></el-badge></button><div class="portal-divider"></div><div class="portal-date"><span>{{ weekday }}</span><strong>{{ today }}</strong></div><div class="portal-divider"></div><div class="portal-doctor"><span class="portal-avatar"><el-icon :size="19" aria-hidden="true"><UserFilled /></el-icon></span><div><strong>{{ doctorStore.doctorName }}</strong><small>{{ doctorStore.doctorTitle }} · {{ doctorStore.departmentName }}</small></div></div><el-dropdown trigger="click" popper-class="pumch-workbench-overlay"><button type="button" class="more-button" aria-label="账户菜单"><el-icon><ArrowDown /></el-icon></button><template #dropdown><el-dropdown-menu><el-dropdown-item @click="handleLogout"><el-icon><SwitchButton /></el-icon>退出登录</el-dropdown-item></el-dropdown-menu></template></el-dropdown></div></div>
    </el-header>
    <el-main class="portal-main-content"><router-view /></el-main>
  </el-container>

  <el-drawer v-model="showNotificationDrawer" class="pumch-workbench-overlay" title="通知中心" size="380px"><div v-if="doctorStore.notifications.length === 0" class="notification-empty"><el-empty description="暂无通知" /></div><div v-else class="notification-list"><div v-for="(n, idx) in doctorStore.notifications" :key="idx" :class="['notification-item', { unread: !n.read }]" @click="doctorStore.markRead(idx)"><div class="notification-item-header"><el-tag :type="n.type === 'HIGH_RISK_MEDICATION' ? 'danger' : 'warning'" size="small" effect="dark">{{ n.type === 'HIGH_RISK_MEDICATION' ? '高风险' : '提醒' }}</el-tag><span class="notification-time">{{ n.time }}</span></div><div class="notification-title">{{ n.title }}</div><div class="notification-content">{{ n.content }}</div><div v-if="n.data?.suggestions" class="notification-suggestions">{{ n.data.suggestions }}</div></div></div></el-drawer>
</template>
<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import {
  Bell, FirstAidKit, User,
  Calendar, ArrowDown, SwitchButton
} from '@element-plus/icons-vue'
import { useDoctorStore, useRegistrationStore } from '../../stores'
import { useCaseAssistantStore } from '../../stores/caseAssistant'
import { API_BASE_URL } from '../../utils/api-base'

const route = useRoute()
const router = useRouter()
const doctorStore = useDoctorStore()
const regStore = useRegistrationStore()

const usesPumchTheme = computed(() => true)
const navItems = [
  { path: '/workbench', label: '今日工作台' },
  { path: '/schedule', label: '出诊排班' },
  { path: '/history', label: '预约与诊疗记录' },
  { path: '/profile', label: '个人中心' }
]

const now = new Date()
const weekday = now.toLocaleDateString('zh-CN', { weekday: 'long' })
const today = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
const currentTime = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
const patientRoute = computed(() => {
  const id = regStore.currentRegistrationId || regStore.registrations[0]?.id
  return id ? `/patient/${id}` : '/workbench'
})
const recordRoute = computed(() => {
  const id = regStore.currentRegistrationId || regStore.registrations[0]?.id
  return id ? `/consultation/${id}` : '/workbench'
})

const showNotificationDrawer = ref(false)

onMounted(() => {
  // 先从缓存快速恢复，再异步刷新
  doctorStore.restoreFromCache()
  doctorStore.fetchDoctorInfo()
  window.addEventListener('doctor-profile-updated', () => doctorStore.fetchDoctorInfo())
  connectWebSocket()
})

onUnmounted(() => {
  window.removeEventListener('doctor-profile-updated', () => doctorStore.fetchDoctorInfo())
  disconnectWebSocket()
})

const handleLogout = async () => {
  const confirmed = await ElMessageBox.confirm('确定退出医生工作站吗？', '退出登录', {
    type: 'warning',
    customClass: usesPumchTheme.value ? 'pumch-workbench-overlay' : '',
    confirmButtonText: '确认退出',
    cancelButtonText: '暂不退出'
  }).then(() => true, () => false)
  if (!confirmed) return
  doctorStore.clearDoctorInfo()
  regStore.clearAll()
  // 旧门诊模式与病历助手共用同一标签页的 sessionStorage；退出时一并清理病历助手会话，
  // 避免下一位医生从旧门诊进入病历助手时沿用上一位医生的令牌与资料。
  useCaseAssistantStore().clearSession()
  ElMessage.success({
    message: '已安全退出',
    customClass: usesPumchTheme.value ? 'pumch-workbench-overlay' : ''
  })
  router.push('/login')
}

// ============ WebSocket 实时通知 ============
const ws = ref(null)
let heartbeatTimer = null
let reconnectTimer = null

const connectWebSocket = () => {
  if (ws.value?.readyState === WebSocket.OPEN) return
  const token = localStorage.getItem('token')
  const doctorId = doctorStore.doctorId
  if (!token || !doctorId) {
    reconnectTimer = setTimeout(connectWebSocket, 2000)
    return
  }

  const wsUrl = new URL(`${API_BASE_URL}/ws/doctor/${doctorId}`, window.location.origin)
  wsUrl.protocol = wsUrl.protocol === 'https:' ? 'wss:' : 'ws:'
  wsUrl.searchParams.set('token', token)
  ws.value = new WebSocket(wsUrl)

  ws.value.onopen = () => {
    console.log('[WebSocket] 连接成功')
    doctorStore.setWsConnected(true)
    startHeartbeat()
  }

  ws.value.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data)
      handleNotification(msg)
    } catch (e) {
      console.log('[WebSocket] 收到非JSON消息:', event.data)
    }
  }

  ws.value.onclose = () => {
    console.log('[WebSocket] 连接断开，3秒后重连')
    doctorStore.setWsConnected(false)
    clearInterval(heartbeatTimer)
    reconnectTimer = setTimeout(connectWebSocket, 3000)
  }

  ws.value.onerror = (err) => {
    console.error('[WebSocket] 错误:', err)
  }
}

const disconnectWebSocket = () => {
  clearInterval(heartbeatTimer)
  clearTimeout(reconnectTimer)
  doctorStore.setWsConnected(false)
  if (ws.value) {
    ws.value.close()
    ws.value = null
  }
}

const startHeartbeat = () => {
  clearInterval(heartbeatTimer)
  heartbeatTimer = setInterval(() => {
    if (ws.value?.readyState === WebSocket.OPEN) {
      ws.value.send('ping')
    }
  }, 30000)
}

const handleNotification = (msg) => {
  // 写入 store（持久化到响应式状态）
  doctorStore.addNotification(msg)

  // 自动弹窗通知
  ElNotification({
    title: msg.title || '系统通知',
    message: msg.content || '',
    customClass: usesPumchTheme.value ? 'pumch-workbench-overlay' : '',
    type: msg.type === 'HIGH_RISK_MEDICATION' ? 'error' : 'warning',
    duration: 0,
    position: 'top-right'
  })
}
</script>

<style scoped>
.layout-container {
  min-height: 100vh;
  background: var(--yn-canvas);
  color: var(--yn-ink);
}

.layout-header {
  height: auto;
  padding: 0;
  background: var(--yn-paper);
  border-bottom: 1px solid var(--yn-line);
}

.portal-strip {
  min-height: 38px;
  background: var(--yn-teal-ink);
  color: #fff;
  font-size: 14px;
}

.portal-strip-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  max-width: 1440px;
  min-height: 38px;
  margin: 0 auto;
  padding: 0 28px;
}

.portal-links {
  display: flex;
  align-items: center;
  gap: 22px;
}

.portal-links span { opacity: .82; }
.portal-links .portal-active { opacity: 1; font-weight: 600; }

.main-nav-row {
  display: flex;
  align-items: center;
  gap: 38px;
  max-width: 1440px;
  min-height: 86px;
  margin: 0 auto;
  padding: 0 28px;
}

.brand {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 12px;
  color: var(--yn-teal-ink);
  text-decoration: none;
}

.brand-mark {
  display: grid;
  flex: 0 0 48px;
  place-items: center;
  width: 48px;
  height: 48px;
  border: 1px solid var(--yn-teal-border);
  border-radius: 50%;
  color: var(--yn-teal-ink);
  font-size: 24px;
}

.brand strong { display: block; }
.brand strong { font-size: 22px; font-weight: 600; letter-spacing: 1px; }

.top-nav {
  display: flex;
  align-self: stretch;
  align-items: stretch;
  gap: 3px;
  min-width: 0;
}

.top-nav a {
  position: relative;
  display: flex;
  align-items: center;
  padding: 0 15px;
  color: var(--yn-ink);
  font-size: 16px;
  text-decoration: none;
  white-space: nowrap;
}

.top-nav a::after {
  position: absolute;
  right: 15px;
  bottom: 0;
  left: 15px;
  height: 3px;
  background: transparent;
  content: '';
}

.top-nav a:hover, .top-nav a.active { color: var(--yn-teal-ink); }
.top-nav a.active::after { background: var(--yn-teal-text); }

.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}

.notification-bell, .more-button {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--yn-line);
  border-radius: 50%;
  background: var(--yn-paper);
  color: var(--yn-muted);
  cursor: pointer;
}

.notification-bell:hover, .more-button:hover { border-color: var(--yn-teal-text); color: var(--yn-teal-text); }
.header-divider { width: 1px; height: 27px; background: var(--yn-line); }

.date-box { display: flex; align-items: center; gap: 8px; padding: 6px 9px; color: var(--yn-muted); font-size: 13px; }
.date-box span, .date-box strong, .doctor-mini strong, .doctor-mini span { display: block; }
.date-box span, .doctor-mini span { color: var(--yn-muted); font-size: 12px; }
.date-box strong, .doctor-mini strong { color: var(--yn-ink); font-size: 15px; font-weight: 500; }
.doctor-mini { display: flex; align-items: center; gap: 9px; }
.mini-avatar { display: grid; flex: 0 0 35px; place-items: center; width: 35px; height: 35px; border-radius: 50%; background: var(--yn-teal-light); color: var(--yn-teal-ink); font-size: 15px; }

.site-breadcrumb { max-width: 1440px; margin: 0 auto; padding: 10px 28px; border-top: 1px solid var(--yn-line); color: var(--yn-muted); font-size: 14px; }
.site-breadcrumb span { margin: 0 8px; color: var(--yn-line); }
.layout-main { min-width: 0; min-height: calc(100vh - 145px); padding: 0 28px 42px; background: var(--yn-canvas); }

@media (max-width: 1100px) {
  .main-nav-row { gap: 18px; }
  .top-nav a { padding-inline: 10px; }
  .top-nav a::after { right: 10px; left: 10px; }
  .date-box, .header-divider { display: none; }
}

@media (max-width: 760px) {
  .portal-strip-inner, .main-nav-row { padding-inline: 16px; }
  .portal-strip-inner { font-size: 12px; }
  .portal-links { gap: 10px; }
  .main-nav-row { flex-wrap: wrap; gap: 10px; padding-block: 12px 0; }
  .top-nav { order: 3; width: 100%; min-height: 45px; overflow-x: auto; }
  .top-nav a { font-size: 14px; }
  .header-right { margin-left: auto; }
  .doctor-mini { display: none; }
  .layout-main { padding-inline: 16px; }
  .site-breadcrumb { padding-inline: 16px; }
}

</style>
<style scoped src="../../doctor-portal.css"></style>

<style>
.pumch-workbench-overlay {
  color: var(--yn-ink);
  font: var(--yn-type-body)/var(--yn-line-body) var(--yn-font-ui);
}

.pumch-workbench-overlay.el-drawer {
  max-width: 100%;
}

.pumch-workbench-overlay :is(.el-select-dropdown__item, .el-dropdown-menu__item, .el-message-box__message, .el-message-box__btns .el-button, .el-notification__content, .el-message__content) {
  font-size: 16px;
}

.pumch-workbench-overlay :is(.el-select-dropdown__item, .el-dropdown-menu__item) {
  min-height: 36px;
}

.pumch-workbench-overlay :is(.el-drawer__title, .el-notification__title, .el-message-box__title) {
  color: var(--yn-ink);
  font-size: 20px;
  font-weight: 400;
}

.pumch-workbench-overlay .el-message-box__btns .el-button {
  min-height: 40px;
  border-radius: 5px;
}

.pumch-workbench-overlay .notification-item {
  border-radius: 5px;
}

.pumch-workbench-overlay .notification-title {
  color: var(--yn-ink);
  font-size: 17px;
  font-weight: 500;
}

.pumch-workbench-overlay :is(.notification-content, .notification-suggestions, .el-empty__description p) {
  color: var(--yn-muted);
  font-size: 16px;
}

.pumch-workbench-overlay :is(.notification-time, .el-tag) {
  font-size: 14px;
}

.el-message.pumch-workbench-overlay {
  border-radius: 5px !important;
}
</style>
