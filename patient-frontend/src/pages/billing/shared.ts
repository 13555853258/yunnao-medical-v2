import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

export function requirePatient() {
  const token: string | undefined = USE_UNIFIED_GATEWAY ? uni.getStorageSync(PATIENT_TOKEN_KEY) : undefined
  if (!token) uni.redirectTo({ url: '/pages/auth/index' })
  return token
}

export function isCurrent(token: string) {
  return token === uni.getStorageSync(PATIENT_TOKEN_KEY)
}

export function confirmAction(title: string, content: string, confirmText: string) {
  return new Promise<boolean>(resolve => uni.showModal({
    title, content, confirmText, cancelText: '取消', confirmColor: '#477F6B',
    success: response => resolve(response.confirm),
    fail: () => resolve(false),
  }))
}

export function timestamp(ms: number) {
  if (!ms) return '未记录'
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ')
}

const billingMessages: Record<string, string> = {
  'not found': '未找到缴费信息，请返回订单列表重试',
  'session busy': '正在处理原申请，请稍后刷新',
  'insufficient stock': '药品库存不足，请联系开方医生',
  'invalid parameter': '操作未完成，请核对金额和订单状态',
  'rate limited': '操作过于频繁，请稍后重试',
  'order refunded': '订单已退款',
  'upstream timeout': '请求超时，请稍后刷新核对',
  'internal error': '服务暂时不可用，请稍后刷新',
  'cache unavailable': '服务暂时不可用，请稍后刷新',
}

export function billingError(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  return billingMessages[message] || (/[一-鿿]/.test(message) ? message : '操作未完成，请稍后刷新核对')
}
