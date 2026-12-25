import {
  REQUEST_ID_PATTERN,
  newRequestId,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'

// 与 PR #2 的医生统一工作台共用同一个医生令牌存储位置（注意拼写为 yunnao）。
export const doctorTokenKey = 'yunnao_online_doctor'
export const doctorProfileKey = 'yunnao_case_assistant_doctor'
export const doctorProfileTokenKey = 'yunnao_case_assistant_doctor_token'
export const CASE_ASSISTANT_UNAUTHORIZED_EVENT = 'case-assistant:unauthorized'

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const LOGIN_PATH = '/auth/doctor/login'

export class CaseAssistantError extends Error {
  constructor(message, { code, httpStatus, requestId, rawMessage, data } = {}) {
    super(message)
    this.name = 'CaseAssistantError'
    this.code = code
    this.httpStatus = httpStatus
    this.requestId = requestId
    this.rawMessage = rawMessage
    this.data = data
  }

  get isVersionConflict() {
    return this.code === 40901
  }

  get isUnauthorized() {
    return this.code === 40101 || this.httpStatus === 401
  }
}

function readSession(key) {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null
  } catch {
    return null
  }
}

function clearDoctorSession() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(doctorTokenKey)
      sessionStorage.removeItem(doctorProfileKey)
      sessionStorage.removeItem(doctorProfileTokenKey)
    }
  } catch {
    // 忽略存储不可用
  }
}

function notifyUnauthorized(path) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
  window.dispatchEvent(
    new CustomEvent(CASE_ASSISTANT_UNAUTHORIZED_EVENT, { detail: { path } })
  )
}

export function buildQuery(params = {}) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    if (Array.isArray(value)) {
      value.forEach((item) => {
        if (item !== undefined && item !== null && item !== '') search.append(key, String(item))
      })
      return
    }
    search.append(key, String(value))
  })
  const text = search.toString()
  return text ? `?${text}` : ''
}

export function cleanPayload(payload = {}) {
  const result = {}
  Object.entries(payload).forEach(([key, value]) => {
    if (value === undefined || value === null) return
    if (typeof value === 'string' && value.trim() === '') return
    result[key] = value
  })
  return result
}

function timeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms)
  }
  const controller = new AbortController()
  setTimeout(() => controller.abort(), ms)
  return controller.signal
}

function isAbortError(error) {
  return error?.name === 'AbortError' || error?.name === 'TimeoutError' || error?.code === 23
}

/**
 * 调用统一网关 `/v1` 接口。
 * - 自动附带 `Authorization: Bearer <doctor_token>`（登录接口除外）
 * - 写请求强制附带合法 `X-Request-ID`；网络失败时使用同一 ID 自动重试一次
 * - 只有 HTTP 成功且业务 `code === 0` 才返回 `data`
 */
export async function gatewayRequest(
  path,
  { method = 'GET', data, requestId, auth = true, timeoutMs = 20000, retryOnNetworkFailure = true } = {}
) {
  const upperMethod = String(method).toUpperCase()
  const isWrite = WRITE_METHODS.has(upperMethod)
  const isLogin = path === LOGIN_PATH

  let operationRequestId = requestId
  if (isWrite) {
    operationRequestId = operationRequestId || newRequestId()
    if (!REQUEST_ID_PATTERN.test(operationRequestId)) {
      throw new CaseAssistantError('请求标识格式不正确', { code: 40001 })
    }
  }

  const token = auth && !isLogin ? readSession(doctorTokenKey) : null
  const url = `/v1${path}`

  const buildRequest = () => {
    const headers = { Accept: 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`
    if (isWrite) headers['X-Request-ID'] = operationRequestId
    const init = { method: upperMethod, headers, signal: timeoutSignal(timeoutMs) }
    if (data !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(data)
    }
    return init
  }

  const fetchOnce = async () => {
    try {
      return await fetch(url, buildRequest())
    } catch (firstError) {
      if (isWrite && retryOnNetworkFailure) {
        try {
          return await fetch(url, buildRequest())
        } catch (secondError) {
          throw networkFailure(secondError, operationRequestId)
        }
      }
      throw networkFailure(firstError, operationRequestId)
    }
  }

  const response = await fetchOnce()
  const result = await response.json().catch(() => null)
  const rawCode = result?.code
  const resultCode = typeof rawCode === 'number'
    ? rawCode
    : (typeof rawCode === 'string' && /^-?\d+$/.test(rawCode) ? Number(rawCode) : Number.NaN)

  if (response.status === 401 || resultCode === 40101) {
    if (token) {
      // 并发请求同时过期时，只由第一个仍持有当前令牌的请求清理会话并派发一次事件。
      if (readSession(doctorTokenKey) === token) {
        clearDoctorSession()
        notifyUnauthorized(path)
      }
      throw new CaseAssistantError('登录已过期或当前账号无权访问病历助手，请重新登录', {
        code: 40101,
        httpStatus: response.status,
        requestId: result?.request_id || operationRequestId,
        rawMessage: result?.msg || result?.message
      })
    }
    const message = isLogin
      ? '医生工号或密码错误，请重新输入'
      : translateCaseAssistantMessage(result?.msg || result?.message, 40101)
    throw new CaseAssistantError(message, {
      code: Number.isFinite(resultCode) ? resultCode : 40101,
      httpStatus: response.status,
      requestId: result?.request_id || operationRequestId,
      rawMessage: result?.msg || result?.message
    })
  }

  if (!response.ok || !result || resultCode !== 0) {
    const code = Number.isFinite(resultCode)
      ? resultCode
      : response.status === 404
        ? 40401
        : response.status === 409
          ? 40901
          : 50001
    const rawMessage = result?.msg || result?.message || ''
    throw new CaseAssistantError(translateCaseAssistantMessage(rawMessage, code), {
      code,
      httpStatus: response.status,
      requestId: result?.request_id || operationRequestId,
      rawMessage,
      data: result?.data
    })
  }

  return result.data
}

function networkFailure(error, requestId) {
  const timedOut = isAbortError(error)
  return new CaseAssistantError(
    timedOut ? '请求超时，请稍后重试' : '网络连接失败，请确认网关服务已启动后重试',
    { code: timedOut ? 50401 : 50301, requestId, rawMessage: error?.message }
  )
}
