<script setup>
import { computed, onMounted, provide, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { FirstAidKit } from '@element-plus/icons-vue'
import { gateway, tokenKey } from '../../api/online'
import { useCaseAssistantStore } from '../../stores/caseAssistant'
import CaseAssistantNav from '../case-assistant/CaseAssistantNav.vue'

const route = useRoute()
const router = useRouter()
const inCaseAssistant = computed(() => route.path.startsWith('/case-assistant'))
const outpatientActive = computed(() => route.path.startsWith('/outpatient'))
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
            <span class="portal-avatar">{{ doctor.name?.[0] }}</span>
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
        <CaseAssistantNav />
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
  padding: 0 0 2px;
  border-top: 1px solid #edf2ee;
  background: #f7faf8;
}
.portal-sub-nav-wrap :deep(.ca-assistant-nav) {
  width: min(1380px, calc(100% - 64px));
  margin: 0 auto;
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
  .portal-sub-nav-wrap :deep(.ca-assistant-nav) {
    width: calc(100% - 32px);
  }
}
</style>
