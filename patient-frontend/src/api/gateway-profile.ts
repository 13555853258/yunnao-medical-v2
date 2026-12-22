import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { API_BASE_URL, requestGateway } from '@/utils/request'

export interface GatewayPatientProfile {
  patient_id: string
  is_initialized: boolean
  age: number
  gender: string
  allergies: string[] | null
  chronic_diseases: string[] | null
  updated_at_ms: number
}

export interface GatewayPatientLogin {
  patient_id: string
  username: string
  is_initialized: boolean
  patient_token: string
}

export interface GatewayProfileUpdate {
  age: number
  gender: string
  allergies: string[]
  chronic_diseases: string[]
}

export interface GatewayContactProfile {
  display_name: string
  phone: string
  avatar_media_id: string
}

export interface GatewayWechatStatus {
  enabled: boolean
  linked: boolean
}

export function loginGatewayPatient(username: string, password: string) {
  return requestGateway<GatewayPatientLogin>({
    url: '/v1/auth/patient/login',
    method: 'POST',
    data: { username, password },
    auth: false,
  })
}

export function registerGatewayPatient(username: string, password: string) {
  return requestGateway<GatewayPatientLogin>({
    url: '/v1/auth/patient/register',
    method: 'POST',
    data: { username, password },
    auth: false,
  })
}

export function loginGatewayWechat(code: string) {
  return requestGateway<GatewayPatientLogin>({
    url: '/v1/auth/patient/wechat',
    method: 'POST',
    data: { code },
    auth: false,
  })
}

export async function readGatewayProfile() {
  const { profile } = await requestGateway<{ profile: GatewayPatientProfile }>({
    url: '/v1/records/profile',
  })
  return profile
}

export async function updateGatewayProfile(update: GatewayProfileUpdate) {
  const { profile } = await requestGateway<{ profile: GatewayPatientProfile }>({
    url: '/v1/records/profile',
    method: 'PUT',
    data: { ...update },
  })
  return profile
}

export async function readGatewayContact() {
  const { profile } = await requestGateway<{ profile: GatewayContactProfile }>({ url: '/v1/ai-triage/profile' })
  return profile
}

export async function updateGatewayContact(update: GatewayContactProfile) {
  const { profile } = await requestGateway<{ profile: GatewayContactProfile }>({
    url: '/v1/ai-triage/profile',
    method: 'PUT',
    data: { ...update },
  })
  return profile
}

export function getWechatCode() {
  return new Promise<string>((resolve, reject) => {
    uni.login({
      provider: 'weixin',
      success: ({ code }) => code ? resolve(code) : reject(new Error('微信未返回授权码，请重新授权')),
      fail: () => reject(new Error('无法获取微信授权，请确认小程序配置后重试')),
    })
  })
}

export function readGatewayWechatStatus() {
  return requestGateway<GatewayWechatStatus>({ url: '/v1/ai-triage/profile/wechat' })
}

export function linkGatewayWechat(code: string) {
  return requestGateway<{ linked: boolean }>({
    url: '/v1/ai-triage/profile/wechat',
    method: 'POST',
    data: { code },
  })
}

export function uploadGatewayAvatar(filePath: string) {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY) as string
  if (!token) return Promise.reject(new Error('请先登录后再保存头像'))
  return new Promise<string>((resolve, reject) => {
    uni.uploadFile({
      url: API_BASE_URL + '/v1/media/images',
      filePath,
      name: 'file',
      header: { Authorization: 'Bearer ' + token },
      success: (response) => {
        try {
          const result = JSON.parse(response.data)
          if (response.statusCode === 200 && result.code === 0 && typeof result.data?.media_id === 'string') {
            resolve(result.data.media_id)
            return
          }
          reject(new Error(result.msg || '头像上传失败'))
        } catch {
          reject(new Error('头像上传响应异常'))
        }
      },
      fail: () => reject(new Error('头像上传失败，请检查网络')),
    })
  })
}

export function downloadGatewayAvatar(mediaId: string) {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY) as string
  if (!token || !mediaId) return Promise.resolve('')
  return new Promise<string>((resolve, reject) => {
    uni.downloadFile({
      url: API_BASE_URL + '/v1/media/images/' + encodeURIComponent(mediaId),
      header: { Authorization: 'Bearer ' + token },
      success: (response) => {
        if (response.statusCode === 200) resolve(response.tempFilePath)
        else {
          releaseGatewayAvatar(response.tempFilePath)
          reject(new Error('无法读取头像'))
        }
      },
      fail: () => reject(new Error('无法读取头像')),
    })
  })
}

export function releaseGatewayAvatar(path: string) {
  // #ifdef H5
  if (path.startsWith('blob:')) URL.revokeObjectURL(path)
  // #endif
}
