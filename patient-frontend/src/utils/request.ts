import type { ApiResult } from '@/types/api'
import { LEGACY_FEATURE_UNAVAILABLE, PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

let apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080'
// #ifdef H5
apiBaseUrl = USE_UNIFIED_GATEWAY && import.meta.env.DEV
  ? ''
  : import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:8080' : '')
// #endif
export const API_BASE_URL = apiBaseUrl.replace(/\/+$/, '')

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

interface RequestOptions {
  url: string
  method?: HttpMethod
  data?: Record<string, unknown>
  auth?: boolean
  requestId?: string
  timeout?: number
  timeoutMessage?: string
}

export function request<T>(options: RequestOptions): Promise<T> {
  if (USE_UNIFIED_GATEWAY) return Promise.reject(new Error(LEGACY_FEATURE_UNAVAILABLE))
  return new Promise((resolve, reject) => {
    const token = uni.getStorageSync(PATIENT_TOKEN_KEY) as string
    const header: Record<string, string> = {}
    if (token && options.auth !== false) {
      header.Authorization = `Bearer ${token}`
    }
    if ((options.method || 'GET') !== 'GET') {
      header['Content-Type'] = 'application/json;charset=utf-8'
    }
    uni.request({
      url: `${API_BASE_URL}${options.url}`,
      method: options.method || 'GET',
      data: options.data,
      header,
      success: (response) => {
        const data = response.data as ApiResult<T>
        if (data.code === 200) return resolve(data.data)
        if (data.code === 401) {
          uni.removeStorageSync(PATIENT_TOKEN_KEY)
          uni.showToast({ title: '登录已过期，请重新登录', icon: 'none' })
        }
        reject(new Error(data.msg || '请求失败'))
      },
      fail: () => reject(new Error('网络连接失败，请检查后端服务'))
    })
  })
}

interface GatewayResult<T> {
  code: number
  msg: string
  request_id: string
  data: T
}

export function requestGateway<T>(options: RequestOptions): Promise<T> {
  if (!USE_UNIFIED_GATEWAY) return Promise.reject(new Error('当前使用旧系统接口。'))

  const authenticated = options.auth !== false
  const token = authenticated ? (uni.getStorageSync(PATIENT_TOKEN_KEY) as string) : ''
  const method = options.method ?? 'GET'
  const inference = method === 'POST' && (
    /^\/v1\/consult\/(triage|sessions(?:\/[^/]+\/(?:chat|exam-results))?)$/.test(options.url) ||
    /^\/v1\/ai-triage\/(messages|health-chat|medicines\/questions|appointments\/[^/]+\/previsit\/suggest)$/.test(options.url)
  )
  const timeout = options.timeout ?? (inference ? 55_000 : undefined)
  const header: Record<string, string> = { Accept: 'application/json' }
  if (token) header.Authorization = `Bearer ${token}`
  if (options.requestId) header['X-Request-ID'] = options.requestId
  if (method !== 'GET') header['Content-Type'] = 'application/json;charset=utf-8'

  return new Promise((resolve, reject) => {
    uni.request({
      url: `${API_BASE_URL}${options.url}`,
      method,
      data: options.data,
      header,
      timeout,
      success: (response) => {
        const result = response.data as GatewayResult<T> | null
        if (authenticated && (response.statusCode === 401 || result?.code === 40101)) {
          if (token && uni.getStorageSync(PATIENT_TOKEN_KEY) === token) {
            uni.removeStorageSync(PATIENT_TOKEN_KEY)
          }
          reject(new Error('登录已过期，请重新登录'))
          return
        }
        if (response.statusCode >= 200 && response.statusCode < 300 && result?.code === 0 && 'data' in result) {
          resolve(result.data)
          return
        }
        reject(Object.assign(new Error(result?.msg || '联合网关请求失败，请稍后重试'), { code: result?.code }))
      },
      fail: (error) => {
        if (timeout && error.errMsg?.toLowerCase().includes('timeout')) {
          const message = inference ? 'AI 请求超时，请稍后重试。' : '确认挂号请求超时，请点击“重试确认”查询预约结果。'
          reject(Object.assign(new Error(options.timeoutMessage || message), { code: 50401 }))
          return
        }
        reject(new Error('无法连接联合网关，请检查服务地址和网络'))
      },
    })
  })
}

export function showError(error: unknown) {
  const message = error instanceof Error ? error.message : '操作失败，请稍后重试'
  uni.showToast({ title: message, icon: 'none', duration: 2400 })
}

