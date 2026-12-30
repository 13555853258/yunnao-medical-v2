<template>
  <div class="ca-shell" :class="{ 'ca-shell-embedded': embedded }">
    <template v-if="!embedded">
      <div class="ca-strip">
        <div class="ca-strip-inner">
          <span>云脑医疗 · 医生工作站 · 病历助手</span>
          <div class="ca-strip-links">
            <span>住院病案</span>
            <span>医疗文书</span>
            <span>质控归档</span>
            <router-link class="ca-strip-link" to="/workbench">返回医生工作站</router-link>
          </div>
        </div>
      </div>
      <header class="ca-header">
        <div class="ca-nav-inner">
          <router-link to="/case-assistant/cases" class="ca-brand" aria-label="返回住院病案列表">
            <span class="ca-brand-mark" aria-hidden="true">✚</span>
            <span class="ca-brand-text">
              <strong>云脑医疗</strong>
              <small>病历助手 · 住院病案</small>
            </span>
          </router-link>
          <nav class="ca-nav" aria-label="病历助手导航">
            <router-link to="/case-assistant/cases" :class="{ active: isCasesActive }" :aria-current="isCasesActive ? 'page' : undefined">住院病案</router-link>
            <router-link to="/case-assistant/admissions" :class="{ active: isAdmissionsActive }" :aria-current="isAdmissionsActive ? 'page' : undefined">预入院与床位</router-link>
            <router-link to="/case-assistant/agent-tasks" :class="{ active: isAgentTasksActive }" :aria-current="isAgentTasksActive ? 'page' : undefined">智能体任务</router-link>
            <router-link to="/case-assistant/notifications" :class="{ active: isNotificationsActive }" :aria-current="isNotificationsActive ? 'page' : undefined">医生通知</router-link>
            <router-link to="/case-assistant/archives" :class="{ active: isArchivesActive }" :aria-current="isArchivesActive ? 'page' : undefined">归档检索</router-link>
            <router-link to="/case-assistant/statistics" :class="{ active: isStatisticsActive }" :aria-current="isStatisticsActive ? 'page' : undefined">住院统计</router-link>
          </nav>
          <div class="ca-nav-right">
            <template v-if="store.doctor?.doctor_id">
              <div class="ca-nav-doctor">
                <strong>{{ store.doctorName }}</strong>
                <small>{{ store.doctorDepartment || '医生' }}<template v-if="store.doctor.title"> · {{ store.doctor.title }}</template></small>
              </div>
            </template>
            <span v-else-if="restoring" class="ca-meta">正在加载医生信息…</span>
            <el-button size="small" plain @click="handleLogout">退出登录</el-button>
          </div>
        </div>
      </header>
    </template>
    <component :is="embedded ? 'div' : 'main'" class="ca-main" :class="{ 'ca-main-embedded': embedded }">
      <router-view />
    </component>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  doctorProfileKey,
  doctorProfileTokenKey,
  doctorTokenKey
} from '@/api/caseAssistantGateway'
import './case-assistant.css'

// 嵌入统一医生工作站时复用本组件的登录态恢复与 401 处理，但不再渲染独立顶栏。
const props = defineProps({
  embedded: { type: Boolean, default: false }
})

const route = useRoute()
const router = useRouter()
const store = useCaseAssistantStore()
const restoring = ref(false)
let unbindUnauthorized = null
let disposed = false
let restoreRun = 0

const isCasesActive = computed(() => route.path.startsWith('/case-assistant/cases') || route.path.startsWith('/case-assistant/encounters'))
const isAdmissionsActive = computed(() => route.path.startsWith('/case-assistant/admissions'))
const isAgentTasksActive = computed(() => route.path.startsWith('/case-assistant/agent-tasks'))
const isNotificationsActive = computed(() => route.path.startsWith('/case-assistant/notifications'))
const isArchivesActive = computed(() => route.path.startsWith('/case-assistant/archives'))
const isStatisticsActive = computed(() => route.path.startsWith('/case-assistant/statistics'))

let loginRedirected = false

function redirectToLogin(expired = true) {
  // 同一个布局实例只执行一次登录跳转，避免 401 事件与恢复请求竞态造成二次跳转覆盖过期提示。
  if (loginRedirected) return
  loginRedirected = true
  const next = route.fullPath && route.fullPath.startsWith('/case-assistant') ? route.fullPath : '/case-assistant/cases'
  const query = { next }
  if (expired) query.expired = '1'
  if (props.embedded) {
    router.replace({ path: '/login', query })
    return
  }
  router.replace({ path: '/case-assistant/login', query })
}

function readStoredSession() {
  try {
    return {
      token: sessionStorage.getItem(doctorTokenKey),
      profile: sessionStorage.getItem(doctorProfileKey),
      profileToken: sessionStorage.getItem(doctorProfileTokenKey)
    }
  } catch {
    return null
  }
}

function restoreStoredSession(snapshot) {
  if (!snapshot?.token) return
  try {
    sessionStorage.setItem(doctorTokenKey, snapshot.token)
    if (snapshot.profile) sessionStorage.setItem(doctorProfileKey, snapshot.profile)
    if (snapshot.profileToken) sessionStorage.setItem(doctorProfileTokenKey, snapshot.profileToken)
  } catch {
    // 忽略存储不可用
  }
}

function currentStoredToken() {
  return readStoredSession()?.token || ''
}

onMounted(async () => {
  unbindUnauthorized = store.bindUnauthorizedListener(() => {
    // 过期提示由登录页统一展示（expired=1），这里只负责跳转。
    if (!disposed) redirectToLogin(true)
  })
  restoring.value = true
  const run = ++restoreRun
  let attemptedToken = currentStoredToken()
  try {
    // 每次进入都按当前会话令牌校对/恢复身份，避免沿用上一位医生的缓存资料。
    // 等待期间令牌可能已被新登录替换：store.restoreDoctor() 会丢弃旧请求并返回 null，
    // 此时用当前令牌重试，只在确实没有令牌时才跳转登录页，也不在组件卸载后跳转。
    for (let attempt = 0; attempt < 5; attempt += 1) {
      let doctor = null
      let unauthorized = false
      try {
        doctor = await store.restoreDoctor()
      } catch (error) {
        if (disposed || run !== restoreRun) return
        if (!error?.isUnauthorized) throw error
        unauthorized = true
      }
      if (disposed || run !== restoreRun) return
      if (doctor) return
      const storedToken = currentStoredToken()
      if (!storedToken) {
        // 401 时监听器已清理会话并按 expired=1 跳转，避免重复跳转。
        if (!unauthorized) redirectToLogin(false)
        return
      }
      if (storedToken === attemptedToken) return
      attemptedToken = storedToken
    }
  } catch (error) {
    if (disposed || run !== restoreRun) return
    if (!error?.isUnauthorized) {
      ElMessage.error(error?.message || '加载医生信息失败，请稍后重试')
    }
  } finally {
    if (!disposed && run === restoreRun) restoring.value = false
  }
})

onBeforeUnmount(() => {
  disposed = true
  if (unbindUnauthorized) unbindUnauthorized()
})

async function handleLogout() {
  try {
    await ElMessageBox.confirm('确定退出病历助手吗？未保存的文书修改将丢失。', '退出登录', {
      type: 'warning',
      confirmButtonText: '确认退出',
      cancelButtonText: '暂不退出',
      customClass: 'pumch-workbench-overlay ca-overlay'
    })
  } catch {
    return
  }
  const snapshot = readStoredSession()
  store.logout()
  let failure = null
  try {
    failure = await router.replace('/case-assistant/login')
  } catch {
    failure = true
  }
  if (failure) {
    // 路由被文书未保存确认拦下时，恢复会话，避免停留在已清空令牌的页面。
    restoreStoredSession(snapshot)
    await store.restoreDoctor().catch(() => null)
  }
}
</script>
