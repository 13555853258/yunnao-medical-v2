import { requestGateway } from '@/utils/request'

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

export {
  uploadGatewayImage as uploadGatewayAvatar,
  downloadGatewayImage as downloadGatewayAvatar,
  releaseGatewayImage as releaseGatewayAvatar,
} from './gateway-images'
