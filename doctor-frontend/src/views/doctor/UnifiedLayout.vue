<script setup>
import { computed, onMounted, provide, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { FirstAidKit } from '@element-plus/icons-vue'
import { gateway, tokenKey } from '../../api/online'
import { useCaseAssistantStore } from '../../stores/caseAssistant'

const route = useRoute()
const router = useRouter()
const inCaseAssistant = computed(() => route.path.startsWith('/case-assistant'))
const outpatientActive = computed(() => route.path.startsWith('/outpatient'))
const caseCasesActive = computed(() =>
  route.path.startsWith('/case-assistant/cases') || route.path.startsWith('/case-assistant/encounters')
)
const caseAdmissionsActive = computed(() => route.path.startsWith('/case-assistant/admissions'))
const caseAgentTasksActive = computed(() => route.path.startsWith('/case-assistant/agent-tasks'))
const caseNotificationsActive = computed(() => route.path.startsWith('/case-assistant/notifications'))
const caseArchivesActive = computed(() => route.path.startsWith('/case-assistant/archives'))
const caseStatisticsActive = computed(() => route.path.startsWith('/case-assistant/statistics'))
const doctor = ref()
const updating = ref(false)
const error = ref('')
const today = new Date().toLocaleDateString('zh-CN', { dateStyle: 'full', timeZone: 'Asia/Shanghai' })
provide('onlineDoctor', doctor)

async function load() {
  error.value = ''
  try {
    doctor.value = (await gateway('/doctor/me')).doctor
  } catch (failure) {
    error.value = failure.message
  }
}
onMounted(load)

async function toggleOnline() {
  if (updating.value) return
  updating.value = true
  try {
    const online_status = doctor.value.online_status ? 0 : 1
    await gateway('/doctor/me/status', { method: 'PUT', data: { online_status } })
    doctor.value.online_status = online_status
  } catch (failure) {
    ElMessage.error(failure.message)
  } finally {
    updating.value = false
  }
}

async function logout() {
  // A visit with unsaved edits may cancel navigation.
  if (!(await router.replace('/login'))) {
    sessionStorage.removeItem(tokenKey)
    // 共用统一令牌的病历助手缓存与内存身份随退出一起清理，避免下一位医生沿用。
    useCaseAssistantStore().clearSession()
  }
}
</script>

<template>
  <div class="portal-shell pumch-workbench-shell">
    <header class="portal-layout-header">
      <div class="portal-strip">
        <div class="portal-strip-inner">
          <span>云脑医疗医生工作站</span>
          <div class="portal-links">
            <span>{{ today }}</span>
            <button @click="logout">退出登录</button>
          </div>
        </div>
      </div>
      <div class="portal-main-nav">
        <router-link to="/workbench" class="portal-brand">
          <span class="portal-brand-mark"><el-icon><FirstAidKit /></el-icon></span><strong>云脑医疗</strong><small>医生工作站</small>
        </router-link>
        <nav class="portal-top-nav" aria-label="医生工作站导航">
          <router-link to="/workbench" active-class="active">工作台</router-link>
          <router-link to="/outpatient" :class="{ active: outpatientActive }"
            >门诊接诊</router-link
          >
          <router-link to="/online" active-class="active">在线接诊</router-link>
          <router-link to="/history" active-class="active">门诊历史</router-link>
          <router-link to="/inventory" active-class="active">库存管理</router-link>
          <router-link
            to="/case-assistant"
            :class="{ active: inCaseAssistant }"
            >病历助手</router-link
          >
        </nav>
        <div v-if="doctor" class="portal-header-right">
          <div class="portal-doctor">
            <span class="portal-avatar"><el-icon :size="19" aria-hidden="true"><UserFilled /></el-icon></span>
            <div>
              <strong>{{ doctor.name }}　{{ doctor.title }}</strong>
              <small>{{ doctor.department }}</small>
            </div>
          </div>
          <div class="portal-divider"></div>
          <el-button
            :loading="updating"
            @click="toggleOnline"
            :type="doctor.online_status ? 'default' : 'primary'"
          >
            {{ doctor.online_status ? '暂停在线接诊' : '开启在线接诊' }}
          </el-button>
        </div>
      </div>
      <div v-if="inCaseAssistant" class="portal-sub-nav-wrap">
        <nav class="portal-sub-nav" aria-label="病历助手导航">
          <router-link
            to="/case-assistant/cases"
            :class="{ active: caseCasesActive }"
            :aria-current="caseCasesActive ? 'page' : undefined"
            >住院病案</router-link
          >
          <router-link
            to="/case-assistant/admissions"
            :class="{ active: caseAdmissionsActive }"
            :aria-current="caseAdmissionsActive ? 'page' : undefined"
            >预入院与床位</router-link
          >
          <router-link
            to="/case-assistant/agent-tasks"
            :class="{ active: caseAgentTasksActive }"
            :aria-current="caseAgentTasksActive ? 'page' : undefined"
            >智能体任务</router-link
          >
          <router-link
            to="/case-assistant/notifications"
            :class="{ active: caseNotificationsActive }"
            :aria-current="caseNotificationsActive ? 'page' : undefined"
            >医生通知</router-link
          >
          <router-link
            to="/case-assistant/archives"
            :class="{ active: caseArchivesActive }"
            :aria-current="caseArchivesActive ? 'page' : undefined"
            >归档检索</router-link
          >
          <router-link
            to="/case-assistant/statistics"
            :class="{ active: caseStatisticsActive }"
            :aria-current="caseStatisticsActive ? 'page' : undefined"
            >住院统计</router-link
          >
        </nav>
      </div>
    </header>
    <main class="portal-main-content">
      <div v-if="error" role="alert">{{ error }} <el-button @click="load">重新加载</el-button></div>
      <router-view v-else-if="doctor" v-slot="{ Component }">
        <keep-alive include="OnlineConsultView"
          ><component :is="Component" :key="route.path"
        /></keep-alive>
      </router-view>
    </main>
  </div>
</template>

<style scoped src="../../doctor-portal.css"></style>
<style scoped>
.portal-shell {
  --el-border-radius-base: 2px;
}
.portal-brand strong {
  color: #287c39;
}
.portal-brand-mark .el-icon {
  font-size: 22px;
}
.portal-links button {
  color: inherit;
  font: inherit;
  border: 0;
  background: none;
  cursor: pointer;
}
.portal-links button:hover {
  text-decoration: underline;
}
.portal-sub-nav-wrap {
  border-top: 1px solid #edf2ee;
  background: #f7faf8;
}
.portal-sub-nav {
  display: flex;
  align-items: stretch;
  gap: 28px;
  width: min(1380px, calc(100% - 64px));
  min-height: 44px;
  margin: 0 auto;
  overflow-x: auto;
}
.portal-sub-nav a {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 0 4px;
  color: #4d5e52;
  font-size: 14px;
  text-decoration: none;
  white-space: nowrap;
}
.portal-sub-nav a::after {
  position: absolute;
  right: 4px;
  bottom: 0;
  left: 4px;
  height: 2px;
  background: transparent;
  content: '';
}
.portal-sub-nav a:hover,
.portal-sub-nav a.active {
  color: #287c39;
}
.portal-sub-nav a.active {
  font-weight: 600;
}
.portal-sub-nav a.active::after {
  background: #287c39;
}
@media (max-width: 1020px) {
  .portal-doctor,
  .portal-brand small {
    display: none;
  }
}
@media (min-width: 831px) and (max-width: 1320px) {
  .portal-main-nav {
    flex-wrap: wrap;
    gap: 8px 24px;
    padding-top: 10px;
  }
  .portal-top-nav {
    order: 3;
    width: 100%;
    min-height: 42px;
    overflow-x: auto;
  }
}
@media (max-width: 830px) {
  .portal-main-nav {
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 10px;
  }
  .portal-top-nav {
    order: 3;
    width: 100%;
    min-height: 42px;
    overflow-x: auto;
  }
  .portal-links span {
    display: none;
  }
  .portal-sub-nav {
    width: calc(100% - 32px);
    gap: 20px;
  }
}
</style>
