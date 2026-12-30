import { clearOnlineDrafts } from '../utils/onlineDraft'
export const unified = import.meta.env.VITE_DOCTOR_API_MODE === 'unified'
export const tokenKey = 'yunnao_online_doctor'

export async function gateway(path, { method = 'GET', data, requestId, image = false, stream = false, signal } = {}) {
  const headers = {}
  const token = sessionStorage.getItem(tokenKey)
  if (token && path !== '/auth/doctor/login') headers.Authorization = 'Bearer ' + token
  if (data) headers['Content-Type'] = 'application/json'
  if (requestId) headers['X-Request-ID'] = requestId
  const response = await fetch('/v1' + path, {
    method,
    headers,
    body: JSON.stringify(data),
    signal: signal ?? AbortSignal.timeout(path.endsWith('/assist') ? 55_000 : 20_000),
  })
  if (stream && response.ok && response.headers.get('content-type')?.startsWith('application/x-ndjson'))
    return response.body
  if (image && response.ok) return response.blob()
  const result = await response.json().catch(() => null)
  if (response.status === 401 && path === '/auth/doctor/login') {
    throw Error('医生工号或密码错误，请重新输入')
  }
  if (
    response.status === 401 &&
    response.headers.get('WWW-Authenticate')?.startsWith('Bearer') &&
    headers.Authorization &&
    token === sessionStorage.getItem(tokenKey)
  ) {
    clearOnlineDrafts()
    sessionStorage.removeItem(tokenKey)
    location.replace(import.meta.env.BASE_URL + 'login?expired=1')
    throw Error('登录已过期，请重新登录')
  }
  if (response.status === 401 || response.status === 403) {
    throw Error('当前账号无权执行此操作')
  }
  if (!response.ok || result?.code !== 0)
    throw Object.assign(Error(result?.message || result?.msg || '请求失败，请稍后重试'), {
      code: result?.code,
    })
  return result.data
}

export function decision(draft) {
  const action_kind = draft.kind
  if (action_kind === 'ASK') return { action_kind, question: draft.question }
  if (action_kind === 'ADVISE_EXAM') {
    const suggested_exams = [...new Set(splitNames(draft.exams))]
    if (!suggested_exams.length) throw Error('请填写检查项目')
    return {
      action_kind,
      exam_advice: {
        preliminary_judgment: draft.judgment,
        suggested_exams,
        advice: draft.examAdvice,
      },
    }
  }
  const { diagnosis, basis, advice } = draft
  const body = { action_kind, diagnosis, basis, advice }
  if (action_kind === 'PRESCRIBE') {
    if (!draft.items.length) throw Error('请添加药品')
    body.rx_items = draft.items.map(({ drug_id, boxes, dosage, frequency, duration }) => ({
      drug_id,
      boxes,
      dosage,
      frequency,
      duration,
    }))
  }
  return body
}

export const splitNames = (value) =>
  (value || '')
    .split(/[,，、\n]/)
    .map((s) => s.trim())
    .filter(Boolean)

// Structured exam uploads are serialized into the message content by consult.
export function reportText(content) {
  if (!content?.startsWith('[')) return content
  try {
    const rows = JSON.parse(content)
    if (Array.isArray(rows) && rows.length && rows.every((row) => row?.exam_name && row.summary)) {
      return rows
        .map((row) => [row.reported_at, row.exam_name, row.summary].filter(Boolean).join('　'))
        .join('\n')
    }
  } catch {
    // Ordinary chat messages can also begin with a bracket.
  }
  return content
}
