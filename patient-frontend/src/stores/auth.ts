import { defineStore } from 'pinia'
import { ref } from 'vue'
import { devPatientLogin, getPatientInfo, testPatientLogin, wxLogin } from '@/api/patient'
import { loginGatewayPatient, readGatewayProfile, updateGatewayProfile } from '@/api/gateway-profile'
import type { GatewayPatientProfile, GatewayProfileUpdate } from '@/api/gateway-profile'
import type { Patient } from '@/types/api'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

const GATEWAY_USERNAME_KEY = 'yunnao_unified_patient_username'

export const useAuthStore = defineStore('auth', () => {
  const patient = ref<Patient | null>(null)
  const gatewayProfile = ref<GatewayPatientProfile | null>(null)
  const gatewayUsername = ref('')
  const loading = ref(false)
  const isLoggedIn = () => Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY))

  async function login() {
    loading.value = true
    try {
      // 本地联调阶段保持测试登录；配置真实 AppSecret 后再关闭。
      const useDevLogin = false
      const result = useDevLogin
        ? await devPatientLogin()
        : await new Promise<string>((resolve, reject) => {
            uni.login({ provider: 'weixin', success: r => resolve(r.code), fail: reject })
          }).then(wxLogin)
      uni.setStorageSync(PATIENT_TOKEN_KEY, result.token)
      patient.value = await getPatientInfo()
      return result
    } finally { loading.value = false }
  }

  async function loadProfile() {
    if (!isLoggedIn()) {
      if (USE_UNIFIED_GATEWAY && (gatewayProfile.value || gatewayUsername.value)) logout()
      return
    }
    if (USE_UNIFIED_GATEWAY) {
      const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
      try {
        const profile = await readGatewayProfile()
        if (uni.getStorageSync(PATIENT_TOKEN_KEY) === token) {
          gatewayProfile.value = profile
          gatewayUsername.value = String(uni.getStorageSync(GATEWAY_USERNAME_KEY) || '')
        }
      } catch (error) {
        if (!isLoggedIn()) logout()
        throw error
      }
      return
    }
    try {
      patient.value = await getPatientInfo()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error || '')
      if (message.includes('患者不存在') || message.includes('登录已过期') || message.includes('token') || message.includes('Token')) {
        logout()
      }
      throw error
    }
  }

  async function loginWithTestAccount(account: string, password: string) {
    loading.value = true
    try {
      const result = await testPatientLogin(account, password)
      uni.setStorageSync(PATIENT_TOKEN_KEY, result.token)
      patient.value = await getPatientInfo()
      return result
    } finally {
      loading.value = false
    }
  }

  async function loginToGateway(account: string, password: string) {
    loading.value = true
    try {
      const result = await loginGatewayPatient(account, password)
      uni.setStorageSync(PATIENT_TOKEN_KEY, result.patient_token)
      uni.setStorageSync(GATEWAY_USERNAME_KEY, result.username)
      await loadProfile()
    } catch (error) {
      logout()
      throw error
    } finally {
      loading.value = false
    }
  }

  async function saveGatewayProfile(update: GatewayProfileUpdate) {
    const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
    if (!token) throw new Error('请先登录后再保存档案')
    const profile = await updateGatewayProfile(update)
    if (uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) throw new Error('登录信息已变化，请重新打开档案')
    gatewayProfile.value = profile
  }

  function logout() {
    uni.removeStorageSync(PATIENT_TOKEN_KEY)
    if (USE_UNIFIED_GATEWAY) uni.removeStorageSync(GATEWAY_USERNAME_KEY)
    patient.value = null
    gatewayProfile.value = null
    gatewayUsername.value = ''
  }

  return {
    patient, gatewayProfile, gatewayUsername, loading, isLoggedIn,
    login, loginWithTestAccount, loginToGateway, loadProfile, saveGatewayProfile, logout,
  }
})

