<script setup>
import { onMounted, provide, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { gateway, tokenKey } from '../../api/online'

const router = useRouter()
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
  if (!(await router.replace('/login'))) sessionStorage.removeItem(tokenKey)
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
          <span class="portal-brand-mark">✚</span><strong>云脑医疗</strong><small>医生工作站</small>
        </router-link>
        <nav class="portal-top-nav" aria-label="医生工作站导航">
          <router-link to="/workbench" active-class="active">工作台</router-link>
          <router-link to="/outpatient" :class="{ active: $route.path.startsWith('/outpatient') }"
            >门诊接诊</router-link
          >
          <router-link to="/online" active-class="active">在线接诊</router-link>
          <router-link to="/history" active-class="active">门诊历史</router-link>
          <router-link to="/inventory" active-class="active">库存管理</router-link>
          <router-link
            to="/case-assistant"
            :class="{ active: $route.path.startsWith('/case-assistant') }"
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
    </header>
    <main class="portal-main-content">
      <div v-if="error" role="alert">{{ error }} <el-button @click="load">重新加载</el-button></div>
      <router-view v-else-if="doctor" v-slot="{ Component }">
        <keep-alive include="OnlineConsultView"
          ><component :is="Component" :key="$route.path"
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
@media (max-width: 1020px) {
  .portal-doctor,
  .portal-brand small {
    display: none;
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
}
</style>
