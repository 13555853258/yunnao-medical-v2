export class AdminRequestError extends Error {
  code?: number
  status?: number
  requestId?: string

  constructor(message: string, options: { code?: number; status?: number; requestId?: string } = {}) {
    super(message)
    this.name = 'AdminRequestError'
    this.code = options.code
    this.status = options.status
    this.requestId = options.requestId
  }
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/
export const DEFAULT_ADMIN_REQUEST_TIMEOUT_MS = 15000

const MESSAGE_MAP: Record<string, string> = {
  'invalid doctor ward assignment': '医生-病区授权参数不完整或授权角色不合法',
  'invalid doctor patient grant': '医生-患者授权参数不完整',
  'invalid parameter': '请求参数有误，请检查后重试',
  unauthorized: '管理令牌无效或已过期，请核对部署配置的 AdminToken',
  'rate limited': '操作过于频繁，请稍后重试',
  'access store is unavailable': '授权存储暂不可用，请稍后重试或联系运维',
  'internal error': '服务内部错误，请稍后重试',
  'not found': '未找到对应对象，请核对编号或配置',
  'invalid campus request': '院区参数有误',
  'invalid department request': '科室参数有误',
  'invalid department status request': '科室启停参数有误',
  'invalid nurse station request': '护士站参数有误',
  'invalid nurse station assignment': '床位护士站归属参数有误',
  'invalid staff credential': '人员资质参数有误',
  'permissions are required': '请至少填写一个权限标识',
  'invalid coverage assignment': '临时覆盖授权参数有误',
  'invalid ward standard': '病区标准参数有误',
  'supported care levels are required': '请至少选择一个支持护理等级',
  'unsupported care level': '不支持的护理等级',
  'invalid ward standard migration': '病区标准迁移参数有误',
  'invalid shift schedule': '病房排班参数有误',
  'invalid patient merge candidate': '患者合并申请参数有误',
  'invalid patient merge decision': '患者合并审批参数有误',
  'patient merge storage is not configured': '患者合并存储未配置',
  'ward standard does not exist': '病区标准不存在，请刷新后重试',
  'ward shift does not exist': '排班记录不存在，请刷新后重试',
  'campus name or request already exists': '院区名称已存在或请求重复',
  'department name or request already exists': '科室名称已存在或请求重复',
  'staff already has an overlapping ward shift': '该人员已有时间重叠的病区排班',
  'source patient is already merged': '源患者已完成合并',
  'department still has enabled wards; migrate them before disabling': '该科室仍有启用病区，请先迁移再停用',
  'ward is disabled': '病区已停用',
  'nurse station must be enabled in the bed ward': '护士站必须在所属病区启用',
  'nurse station must be enabled in coverage ward': '护士站必须在覆盖病区启用',
  'target standard must be published for the encounter ward': '目标标准必须已发布且适用于该住院病区',
  'merge patient case was not found': '未找到患者合并病案',
  'source patient has an active encounter; resolve it before merge approval': '源患者存在有效住院周期，请先处理后再审批合并',
  'campus is disabled': '院区已停用',
  'nurse station already exists': '护士站已存在',
  'campus request payload mismatch': '院区请求重复但参数不一致',
  'department request payload mismatch': '科室请求重复但参数不一致',
  'department version conflict': '科室版本已变化，请刷新后重试',
  'staff credential request already applied': '人员资质请求已应用，请勿重复提交',
  'active coverage assignment already exists': '已存在生效中的临时覆盖授权',
  'coverage version conflict': '临时覆盖授权版本已变化，请刷新后重试',
  'ward standard version already exists': '病区标准版本已存在',
  'ward standard version conflict or immutable': '病区标准版本已变化或不可修改，请刷新后重试',
  'only a published standard can be previewed for migration': '仅已发布的病区标准可用于迁移影响预览',
  'patient merge candidate already exists': '患者合并申请已存在',
  'patient merge candidate version conflict': '患者合并申请版本已变化，请刷新后重试',
  'patient merge candidate request payload mismatch': '患者合并申请重复但参数不一致',
  'shift version conflict': '排班版本已变化，请刷新后重试',
  'cancelled shift cannot be republished': '已撤回的排班不能重新发布',
  'encounter version conflict': '住院周期版本已变化，请刷新后重试',
  'compliance query store is not configured': '审计查询存储未配置，请稍后重试或联系运维',
}

const CODE_MAP: Record<number, string> = {
  40001: '请求参数有误，请检查后重试',
  40101: '管理令牌无效或已过期，请重新输入',
  40401: '未找到对应对象，请核对编号',
  40901: '数据已变化，请刷新后重新确认',
  42901: '操作过于频繁，请稍后重试',
  50001: '服务内部错误，请稍后重试',
  50301: '管理网关暂时不可用，请稍后重试',
  50401: '请求超时，请稍后重试',
}

export function translateAdminMessage(message: string, code?: number) {
  const text = String(message || '').trim()
  if (text) {
    const mapped = MESSAGE_MAP[text.toLowerCase()]
    if (mapped) return mapped
    if (/[\u4e00-\u9fa5]/.test(text)) return text
    if (code && CODE_MAP[code]) return `${CODE_MAP[code]}（${text}）`
    return text
  }
  return (code && CODE_MAP[code]) || '请求失败，请稍后重试'
}

function mapHttpStatusToAdminCode(status: number) {
  if (status === 401) return 40101
  if (status === 404) return 40401
  if (status === 409) return 40901
  if (status === 429) return 42901
  if (status === 502 || status === 503) return 50301
  if (status === 504) return 50401
  return 50001
}

function normalizeBusinessCode(rawCode: unknown) {
  if (typeof rawCode === 'number') return Number.isFinite(rawCode) ? rawCode : undefined
  if (typeof rawCode === 'string' && rawCode.trim() !== '') {
    const parsed = Number(rawCode)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

export function newAdminRequestId() {
  return globalThis.crypto?.randomUUID?.() ?? `adm-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

interface AdminRequestOptions {
  method?: string
  data?: unknown
  requestId?: string
  retryOnNetworkFailure?: boolean
  /** 单次请求超时（毫秒），默认 15000ms。 */
  timeoutMs?: number
}

export async function adminRequest<T>(
  token: string,
  path: string,
  { method = 'GET', data, requestId, retryOnNetworkFailure = true, timeoutMs }: AdminRequestOptions = {}
): Promise<T> {
  const cleanToken = String(token || '').trim()
  if (!cleanToken) throw new AdminRequestError('请先填写管理令牌 AdminToken')
  const upper = method.toUpperCase()
  const isWrite = WRITE_METHODS.has(upper)
  const operationId = isWrite ? requestId || newAdminRequestId() : requestId
  if (isWrite && operationId && !REQUEST_ID_PATTERN.test(operationId)) {
    throw new AdminRequestError('请求标识格式不正确', { code: 40001 })
  }
  const effectiveTimeout = typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
    ? timeoutMs
    : DEFAULT_ADMIN_REQUEST_TIMEOUT_MS

  const buildInit = (signal: AbortSignal): RequestInit => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${cleanToken}`,
    }
    if (isWrite && operationId) headers['X-Request-ID'] = operationId
    const init: RequestInit = { method: upper, headers, signal }
    if (data !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(data)
    }
    return init
  }

  const timeoutError = () => new AdminRequestError('请求超时，请稍后重试', {
    code: 50401,
    status: 504,
    requestId: operationId,
  })
  const isTimeoutError = (error: unknown) => error instanceof AdminRequestError && error.code === 50401

  const requestOnce = async (): Promise<{ response: Response; result: any }> => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let timedOut = false
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true
        controller.abort()
        reject(timeoutError())
      }, effectiveTimeout)
    })
    const operation = (async () => {
      const response = await fetch(path, buildInit(controller.signal))
      let result: any = null
      try {
        result = await response.json()
      } catch {
        result = null
      }
      return { response, result }
    })()
    operation.catch(() => undefined)
    try {
      return await Promise.race([operation, timeout])
    } catch (error) {
      if (timedOut || controller.signal.aborted) throw timeoutError()
      throw error
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  let response: Response
  let result: any = null
  try {
    const once = await requestOnce()
    response = once.response
    result = once.result
  } catch (firstError) {
    // 超时不做无意义的网络重试，直接按超时错误返回。
    if (isTimeoutError(firstError)) throw firstError
    if (isWrite && retryOnNetworkFailure) {
      try {
        const once = await requestOnce()
        response = once.response
        result = once.result
      } catch (retryError) {
        if (isTimeoutError(retryError)) throw retryError
        throw new AdminRequestError('无法连接管理网关，请确认网关服务已启动后重试', { requestId: operationId })
      }
    } else {
      throw new AdminRequestError('无法连接管理网关，请确认网关服务已启动后重试', { requestId: operationId })
    }
  }

  const businessCode = normalizeBusinessCode(result?.code)
  if (!response.ok || !result || businessCode === undefined || businessCode !== 0) {
    const rawMessage = String(result?.msg || result?.message || '')
    const safeCode = businessCode !== undefined && businessCode !== 0
      ? businessCode
      : mapHttpStatusToAdminCode(response.status)
    throw new AdminRequestError(translateAdminMessage(rawMessage, safeCode), {
      code: safeCode,
      status: response.status,
      requestId: result?.request_id || operationId,
    })
  }
  return result.data as T
}

export interface DoctorWardAssignmentPayload {
  target_doctor_id: string
  ward_id: string
  assignment_role: 'ATTENDING' | 'COVERING' | 'CONSULTANT'
  active?: boolean
  valid_from_ms?: number
  valid_until_ms?: number
  reason: string
}

export function upsertDoctorWardAssignment(
  token: string,
  payload: DoctorWardAssignmentPayload,
  requestId?: string
) {
  return adminRequest<{ assignment?: Record<string, unknown> }>(
    token,
    '/admin/medical-record-assistant/doctor-ward-assignments',
    { method: 'POST', data: payload, requestId }
  )
}

export interface DoctorPatientGrantPayload {
  target_doctor_id: string
  patient_id: string
  active?: boolean
  valid_until_ms?: number
  reason: string
}

export function upsertDoctorPatientGrant(
  token: string,
  payload: DoctorPatientGrantPayload,
  requestId?: string
) {
  return adminRequest<Record<string, unknown>>(
    token,
    '/admin/medical-record-assistant/doctor-patient-grants',
    { method: 'POST', data: payload, requestId }
  )
}

export function rebuildArchiveSearchIndex(token: string, requestId?: string) {
  return adminRequest<{ rebuilt_count?: number }>(
    token,
    '/admin/medical-record-assistant/archive-search-index/rebuild',
    { method: 'POST', data: {}, requestId }
  )
}
