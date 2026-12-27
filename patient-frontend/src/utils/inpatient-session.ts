import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'

export function readPatientToken() {
  return String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
}

export function isUnauthorizedError(error: unknown) {
  const code = Number((error as { code?: number } | null)?.code)
  if (code === 401 || code === 40101) return true
  const message = error instanceof Error ? error.message : String(error || '')
  const normalized = message.toLowerCase()
  return message.includes('登录已过期') || message.includes('请重新登录') ||
    normalized.includes('unauthorized') || normalized.includes('unauthenticated')
}
