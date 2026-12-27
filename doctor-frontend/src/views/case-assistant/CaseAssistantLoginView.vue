<template>
  <div class="ca-login-shell">
    <div class="ca-login-top">
      <div class="inner">
        <span>云脑医疗 · 医生工作站</span>
        <span>病历助手 · 统一网关医生登录</span>
      </div>
    </div>
    <main class="ca-login-main">
      <section class="ca-login-card" aria-label="病历助手医生登录">
        <div class="ca-login-heading">
          <span class="ca-login-icon" aria-hidden="true">✚</span>
          <div>
            <h1>病历助手 · 医生登录</h1>
            <small>CASE ASSISTANT · INPATIENT RECORDS</small>
          </div>
        </div>
        <p class="ca-login-desc">
          使用统一网关医生账号登录，进入住院病案、医疗文书、质控与归档工作台。
          本病历助手账号与旧门诊系统的工号登录互不通用。
        </p>
        <el-form class="ca-login-form" label-position="top" @submit.prevent="handleLogin">
          <el-form-item label="医生工号">
            <el-input
              v-model="form.username"
              placeholder="请输入医生工号，例如 doc_zhang"
              size="large"
              clearable
              autocomplete="username"
              aria-label="医生工号"
            />
          </el-form-item>
          <el-form-item label="登录密码">
            <el-input
              v-model="form.password"
              type="password"
              placeholder="请输入登录密码"
              size="large"
              show-password
              autocomplete="current-password"
              aria-label="登录密码"
            />
          </el-form-item>
          <div class="ca-login-options">
            <el-checkbox v-model="remember">记住工号</el-checkbox>
            <span v-if="isDev" class="ca-meta">演示账号密码为 123456</span>
          </div>
          <el-button
            class="ca-login-submit"
            type="primary"
            size="large"
            :loading="loading"
            native-type="submit"
          >登 录</el-button>
        </el-form>
        <button v-if="isDev" type="button" class="ca-login-demo" @click="fillDemo">
          <span>本地演示账号：doc_zhang / 123456</span>
          <b>一键填入</b>
        </button>
        <div class="ca-login-foot">如提示登录过期或账号无权访问，请确认后端网关已包含病例助手服务。</div>
      </section>
    </main>
    <footer class="ca-login-footer">云脑医疗 · 病历助手｜医生工作站住院病案模块</footer>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import './case-assistant.css'

const USERNAME_KEY = 'yunnao_case_assistant_username'
const isDev = import.meta.env.DEV

const route = useRoute()
const router = useRouter()
const store = useCaseAssistantStore()

const form = reactive({ username: '', password: '' })
const remember = ref(true)
const loading = ref(false)

onMounted(() => {
  try {
    const saved = localStorage.getItem(USERNAME_KEY)
    if (saved) {
      form.username = saved
      remember.value = true
    }
  } catch {
    // 忽略本地存储不可用
  }
  if (route.query.expired === '1') {
    ElMessage.warning('登录已过期，请重新登录')
    const next = typeof route.query.next === 'string' ? route.query.next : ''
    router.replace({ path: '/case-assistant/login', query: next ? { next } : {} })
  }
})

function fillDemo() {
  Object.assign(form, { username: 'doc_zhang', password: '123456' })
}

const CASE_ASSISTANT_NEXT_PATTERN =
  /^\/case-assistant\/(?:cases|admissions|encounters|agent-tasks|notifications|archives|statistics)(?:\/|\?|#|$)/

function resolveNext() {
  const next = route.query.next
  if (
    typeof next === 'string' &&
    CASE_ASSISTANT_NEXT_PATTERN.test(next) &&
    !next.includes('\\') &&
    !next.includes('\r') &&
    !next.includes('\n') &&
    !next.split(/[?#]/, 1)[0].split('/').includes('..')
  ) {
    return next
  }
  return '/case-assistant/cases'
}

async function handleLogin() {
  if (loading.value) return
  if (!form.username.trim()) {
    ElMessage.warning('请输入医生工号')
    return
  }
  if (!form.password) {
    ElMessage.warning('请输入登录密码')
    return
  }
  loading.value = true
  try {
    await store.login(form.username, form.password)
    try {
      if (remember.value) localStorage.setItem(USERNAME_KEY, form.username.trim())
      else localStorage.removeItem(USERNAME_KEY)
    } catch {
      // 忽略本地存储不可用
    }
    ElMessage.success(`登录成功，欢迎 ${store.doctorName}`)
    router.replace(resolveNext())
  } catch (error) {
    ElMessage.error(error?.message || '登录失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.ca-login-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 0 16px;
}
</style>
