import { API_BASE_URL } from '@/utils/request'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'

export function transcribeNavigationAudio(filePath: string): Promise<string> {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY) as string
  if (!token) return Promise.reject(new Error('请登录后再使用语音输入。'))
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: API_BASE_URL + '/v1/ai-triage/navigation/transcriptions',
      filePath,
      name: 'file',
      timeout: 38_000,
      header: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      success: ({ statusCode, data }) => {
        if (uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) {
          reject(new Error('登录状态已变化，请重新录音。'))
          return
        }
        let result: { code?: number; msg?: string; data?: { text?: unknown } } | null
        try {
          result = JSON.parse(data)
        } catch {
          result = null
        }
        if (statusCode === 401 || result?.code === 40101) {
          if (uni.getStorageSync(PATIENT_TOKEN_KEY) === token) uni.removeStorageSync(PATIENT_TOKEN_KEY)
          reject(new Error('登录已过期，请重新登录。'))
          return
        }
        if (statusCode === 404 || result?.code === 40401) {
          reject(new Error('语音识别接口尚未部署，请联系管理员更新网关和语音服务。'))
          return
        }
        if (statusCode === 504 || result?.code === 50401) {
          reject(new Error('语音识别超时，请重试或手动选择地点。'))
          return
        }
        if (statusCode === 503 || statusCode === 502 || result?.code === 50301) {
          reject(new Error('语音识别服务尚未配置或暂不可用，请稍后重试或手动选择地点。'))
          return
        }
        const message = result?.data?.text
        if (statusCode >= 200 && statusCode < 300 && result?.code === 0) {
          if (typeof message === 'string' && message.trim()) resolve(message.trim())
          else reject(new Error('没有识别到清晰的语音，请重试。'))
          return
        }
        reject(new Error(result?.msg || '语音转写暂时不可用。'))
      },
      fail: error => reject(new Error(error.errMsg?.toLowerCase().includes('timeout')
        ? '语音识别超时，请重试或手动选择地点。'
        : '无法上传录音，请检查网络和小程序上传域名配置。')),
    })
  })
}
