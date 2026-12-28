import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { doctorLogin, getDoctorMe } from '@/api/caseAssistant'
import {
  doctorProfileKey,
  doctorProfileTokenKey,
  doctorTokenKey,
  CASE_ASSISTANT_UNAUTHORIZED_EVENT
} from '@/api/caseAssistantGateway'

function readStorage(key) {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null
  } catch {
    return null
  }
}

function writeStorage(key, value) {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, value)
  } catch {
    // 忽略存储不可用
  }
}

function removeStorage(key) {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key)
  } catch {
    // 忽略存储不可用
  }
}

const CASE_ASSISTANT_PERSIST_PREFIXES = [
  'case_assistant_quality_runs_v1:',
  'case_assistant_export_tasks_v1:',
  'case_assistant_nurse_station_id'
]

function clearCaseAssistantPersistedData() {
  try {
    if (typeof localStorage === 'undefined') return
    const keys = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key && CASE_ASSISTANT_PERSIST_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        keys.push(key)
      }
    }
    keys.forEach((key) => localStorage.removeItem(key))
  } catch {
    // 忽略本地存储不可用
  }
}

function parseDoctor(raw) {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function readCachedDoctor(tokenValue) {
  if (!tokenValue || readStorage(doctorProfileTokenKey) !== tokenValue) return null
  return parseDoctor(readStorage(doctorProfileKey))
}

export const useCaseAssistantStore = defineStore('caseAssistant', () => {
  const token = ref(readStorage(doctorTokenKey) || '')
  const doctor = ref(readCachedDoctor(token.value))

  const isAuthenticated = computed(() => Boolean(token.value))
  const doctorName = computed(() => doctor.value?.name || '医生')
  const doctorId = computed(() => doctor.value?.doctor_id || '')
  const doctorDepartment = computed(() => doctor.value?.department || '')

  let restorePromise = null
  let restoreToken = ''

  async function login(username, password) {
    if (!String(username || '').trim()) throw new Error('请输入医生工号')
    if (!String(password || '').trim()) throw new Error('请输入登录密码')
    const data = await doctorLogin({ username: String(username).trim(), password })
    if (!data?.doctor_token) throw new Error('未收到医生登录凭据')
    writeStorage(doctorTokenKey, data.doctor_token)
    writeStorage(doctorProfileTokenKey, data.doctor_token)
    token.value = data.doctor_token
    doctor.value = data.doctor || null
    writeStorage(doctorProfileKey, JSON.stringify(doctor.value))
    return data
  }

  /**
   * 已有医生令牌但缺少匹配的资料时（例如由统一工作台登录），补拉一次本人资料。
   * 并发的页面加载复用同一个进行中的请求；资料缓存与令牌绑定，避免显示上一位医生。
   */
  async function restoreDoctor() {
    const storedToken = readStorage(doctorTokenKey) || ''
    token.value = storedToken
    if (!storedToken) {
      doctor.value = null
      removeStorage(doctorProfileKey)
      removeStorage(doctorProfileTokenKey)
      return null
    }
    const cached = readCachedDoctor(storedToken)
    if (cached?.doctor_id) {
      doctor.value = cached
      return cached
    }
    // 资料缓存缺失或与当前令牌不匹配（例如切换了登录医生），丢弃旧资料后再拉取本人资料。
    doctor.value = null
    removeStorage(doctorProfileKey)
    removeStorage(doctorProfileTokenKey)
    if (restorePromise && restoreToken === storedToken) return restorePromise
    restoreToken = storedToken
    const pending = getDoctorMe()
      .then((data) => {
        // 请求期间账号已再次切换时，旧响应不得写入新账号的状态与缓存。
        if ((readStorage(doctorTokenKey) || '') !== storedToken) return null
        const next = data?.doctor || null
        doctor.value = next
        if (next) {
          writeStorage(doctorProfileKey, JSON.stringify(next))
          writeStorage(doctorProfileTokenKey, storedToken)
        }
        return next
      })
      .finally(() => {
        if (restorePromise === pending) {
          restorePromise = null
          restoreToken = ''
        }
      })
    restorePromise = pending
    return pending
  }

  function clearSession() {
    removeStorage(doctorTokenKey)
    removeStorage(doctorProfileKey)
    removeStorage(doctorProfileTokenKey)
    clearCaseAssistantPersistedData()
    token.value = ''
    doctor.value = null
  }

  function logout() {
    clearSession()
  }

  /**
   * 供应用启动时监听网关 401 后清空会话的通知。
   */
  function bindUnauthorizedListener(handler) {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return () => {}
    }
    const listener = (event) => {
      clearSession()
      if (typeof handler === 'function') handler(event)
    }
    window.addEventListener(CASE_ASSISTANT_UNAUTHORIZED_EVENT, listener)
    return () => window.removeEventListener(CASE_ASSISTANT_UNAUTHORIZED_EVENT, listener)
  }

  return {
    token,
    doctor,
    isAuthenticated,
    doctorName,
    doctorId,
    doctorDepartment,
    login,
    restoreDoctor,
    clearSession,
    logout,
    bindUnauthorizedListener
  }
})
