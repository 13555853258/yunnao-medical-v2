<template>
  <el-container class="layout-container">
    <el-aside width="248px" class="layout-aside">
      <div class="brand">
        <div class="brand-mark"><el-icon><FirstAidKit /></el-icon></div>
        <div>
          <strong>云脑诊疗</strong>
          <span>NEUSOFT SMART CARE</span>
        </div>
      </div>
      <div class="workspace-label">医生工作站</div>
      <el-menu :default-active="activeMenu" router>
        <el-menu-item index="/workbench">
          <el-icon><Monitor /></el-icon>
          <span>今日工作台</span>
        </el-menu-item>
        <el-menu-item index="/history">
          <el-icon><Document /></el-icon>
          <span>预约与诊疗记录</span>
        </el-menu-item>
        <el-menu-item index="/profile">
          <el-icon><User /></el-icon>
          <span>个人中心</span>
        </el-menu-item>
      </el-menu>
      <div class="aside-footer">
        <div class="secure-icon"><el-icon><Lock /></el-icon></div>
        <div>
          <strong>医疗数据安全连接</strong>
          <span>系统运行正常</span>
        </div>
        <i></i>
      </div>
    </el-aside>
    <el-container>
      <el-header class="layout-header">
        <div class="header-left">
          <div class="page-title">{{currentTitle}}</div>
          <div class="breadcrumb">医生工作站 <span>/</span> {{currentTitle}}</div>
        </div>
        <div class="header-right">
          <!-- 通知铃铛 -->
          <div class="notification-bell" @click="showNotificationDrawer = true">
            <el-badge :value="doctorStore.unreadCount" :hidden="doctorStore.unreadCount === 0" class="notification-badge">
              <el-icon size="20"><Bell /></el-icon>
            </el-badge>
          </div>
          <div class="header-divider"></div>
          <div class="date-box">
            <el-icon><Calendar /></el-icon>
            <div>
              <span>{{weekday}}</span>
              <strong>{{today}}</strong>
            </div>
          </div>
          <div class="header-divider"></div>
          <div class="doctor-mini">
            <div class="mini-avatar">{{doctorStore.doctorInitial}}</div>
            <div>
              <strong>{{doctorStore.doctorName}}</strong>
              <span>{{doctorStore.doctorTitle}} · {{doctorStore.departmentName}}</span>
            </div>
          </div>
          <el-dropdown trigger="click">
            <button class="more-button"><el-icon><ArrowDown /></el-icon></button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item @click="handleLogout">
                  <el-icon><SwitchButton /></el-icon>退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>
      <el-main class="layout-main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>

  <!-- 通知抽屉 -->
  <el-drawer v-model="showNotificationDrawer" title="通知中心" size="380px">
    <div v-if="doctorStore.notifications.length === 0" class="notification-empty">
      <el-empty description="暂无通知" />
    </div>
    <div v-else class="notification-list">
      <div
        v-for="(n, idx) in doctorStore.notifications"
        :key="idx"
        :class="['notification-item', { unread: !n.read }]"
        @click="doctorStore.markRead(idx)"
      >
        <div class="notification-item-header">
          <el-tag
            :type="n.type === 'HIGH_RISK_MEDICATION' ? 'danger' : 'warning'"
            size="small"
            effect="dark"
          >
            {{ n.type === 'HIGH_RISK_MEDICATION' ? '高风险' : '提醒' }}
          </el-tag>
          <span class="notification-time">{{ n.time }}</span>
        </div>
        <div class="notification-title">{{ n.title }}</div>
        <div class="notification-content">{{ n.content }}</div>
        <div v-if="n.data?.suggestions" class="notification-suggestions">
          {{ n.data.suggestions }}
        </div>
      </div>
    </div>
  </el-drawer>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import {
  Bell, FirstAidKit, Monitor, Document, User, Lock,
  Calendar, ArrowDown, SwitchButton
} from '@element-plus/icons-vue'
import { useDoctorStore, useRegistrationStore } from '../../stores'
import { API_BASE_URL } from '../../utils/api-base'

const route = useRoute()
const router = useRouter()
const doctorStore = useDoctorStore()
const regStore = useRegistrationStore()

const activeMenu = computed(() => route.path)
const currentTitle = computed(() => route.meta?.title || '工作台')

const now = new Date()
const weekday = now.toLocaleDateString('zh-CN', { weekday: 'long' })
const today = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })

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
  await ElMessageBox.confirm('确定退出医生工作站吗？', '退出登录', {
    type: 'warning',
    confirmButtonText: '确认退出',
    cancelButtonText: '暂不退出'
  })
  doctorStore.clearDoctorInfo()
  regStore.clearAll()
  ElMessage.success('已安全退出')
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
    type: msg.type === 'HIGH_RISK_MEDICATION' ? 'error' : 'warning',
    duration: 0,
    position: 'top-right'
  })
}
</script>

<style scoped>
.layout-container{height:100vh;background:var(--yn-canvas)}
.layout-aside{position:relative;display:flex;flex-direction:column;overflow:hidden;background:var(--yn-rail);box-shadow:inset -1px 0 var(--yn-line);color:var(--yn-teal-ink)}
.layout-aside:after{content:'';position:absolute;right:-110px;bottom:90px;width:240px;height:240px;border:1px solid var(--yn-line);border-radius:50%;box-shadow:none;visibility:hidden}
.brand{position:relative;z-index:1;display:flex;align-items:center;gap:13px;padding:27px 24px 24px;border-bottom:1px solid var(--yn-line)}
.brand-mark{width:43px;height:43px;display:flex;align-items:center;justify-content:center;border-radius:14px;background:var(--yn-accent);color:var(--yn-accent-ink);font-size:22px;box-shadow:none}
.brand strong,.brand span{display:block}
.brand strong{color:var(--yn-teal-ink);font-size:19px;letter-spacing:1px}
.brand span{margin-top:3px;color:var(--yn-muted);font-size:8px;letter-spacing:1.4px}
.workspace-label{padding:23px 25px 10px;color:var(--yn-teal-ink);font-size:10px;font-weight:700;letter-spacing:2px}
.el-menu{position:relative;z-index:1;border:0;background:transparent}
.el-menu-item{height:50px;margin:5px 14px;padding:0 16px!important;border-radius:13px;color:var(--yn-teal-ink);transition:.25s}
.el-menu-item:hover{background:var(--yn-teal-light);color:var(--yn-teal-ink)}
.el-menu-item.is-active{background:var(--yn-teal-strong);color:var(--yn-teal-ink);font-weight:650;box-shadow:inset 3px 0 var(--yn-teal-mark)}
.el-menu-item .el-icon{font-size:19px}
.aside-footer{position:relative;z-index:1;display:flex;align-items:center;gap:10px;margin:auto 16px 20px;padding:14px;border:1px solid var(--yn-line);border-radius:15px;background:var(--yn-hover);color:var(--yn-teal-ink);border-color:var(--yn-teal-border)}
.secure-icon{width:34px;height:34px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:var(--yn-teal-strong);color:var(--yn-teal-text)}
.aside-footer strong,.aside-footer span{display:block}
.aside-footer strong{font-size:11px}
.aside-footer span{font-size:9px;color:var(--yn-teal-ink)}
.layout-header{display:flex;align-items:center;justify-content:space-between;height:64px;padding:0 28px;border-bottom:1px solid var(--yn-line);background:var(--yn-paper)}
.header-left{display:flex;flex-direction:column;gap:2px}
.page-title{font-size:16px;font-weight:700;color:var(--yn-teal-ink)}
.breadcrumb{font-size:11px;color:var(--yn-muted)}
.breadcrumb span{margin:0 6px}
.header-right{display:flex;align-items:center;gap:16px}
.date-box{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:10px;background:var(--yn-hover);color:var(--yn-teal-text);font-size:12px}
.date-box span{display:block;font-size:10px}
.date-box strong{font-size:13px;color:var(--yn-teal-ink)}
.header-divider{width:1px;height:24px;background:var(--yn-teal)}
.doctor-mini{display:flex;align-items:center;gap:10px}
.mini-avatar{width:32px;height:32px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:var(--yn-teal);color:var(--yn-teal-ink);font-size:13px;font-weight:700}
.doctor-mini strong{display:block;font-size:13px;color:var(--yn-teal-ink)}
.doctor-mini span{display:block;font-size:10px;color:var(--yn-muted)}
.more-button{width:28px;height:28px;border:0;border-radius:8px;background:var(--yn-neutral);color:var(--yn-teal-text);cursor:pointer;transition:.2s}
.more-button:hover{background:var(--yn-teal-light)}

/* 通知样式 */
.notification-bell{cursor:pointer;padding:6px;border-radius:8px;transition:.2s;display:flex;align-items:center;color:var(--yn-teal-text)}
.notification-bell:hover{background:var(--yn-neutral);color:var(--yn-teal-ink)}
.notification-badge :deep(.el-badge__content){border:0}
.notification-list{padding:0 8px}
.notification-item{padding:14px 12px;border-radius:10px;margin-bottom:10px;border:1px solid var(--yn-line);transition:.2s;cursor:pointer}
.notification-item:hover{background:var(--yn-hover)}
.notification-item.unread{background:var(--yn-hover);border-color:var(--yn-teal-border)}
.notification-item-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.notification-time{font-size:11px;color:var(--yn-muted)}
.notification-title{font-weight:600;font-size:13px;color:var(--yn-teal-ink);margin-bottom:4px}
.notification-content{font-size:12px;color:var(--yn-teal-text);line-height:1.5}
.notification-suggestions{margin-top:6px;padding:6px 10px;border-radius:6px;background:var(--yn-teal-light);font-size:11px;color:var(--yn-teal-text)}
.notification-empty{padding:40px 0}
</style>
