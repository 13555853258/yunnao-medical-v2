export const statuses = {
  PAID: '待受理',
  ACCEPTED: '检验中',
  PERFORMED: '已采样',
  PUBLISHED: '已发布',
  REVIEWED: '医生已阅',
}
export type Filter = 'PAID' | 'ACCEPTED' | 'PERFORMED' | 'HISTORY' | 'ALL'
export interface Exam {
  exam_id: string
  encounter_id?: string
  patient_id: string
  doctor_name?: string
  department?: string
  code?: string
  name: string
  status: keyof typeof statuses
  note?: string
  paid_at_ms?: number
  created_at_ms?: number
  source?: string
  called_at_ms?: number | null
  performed_at_ms?: number | null
  published_at_ms?: number
  report_text?: string
  summary?: string
}
export class LabAuthError extends Error {}

async function request<T>(credential: string, path: string, method: 'GET' | 'POST', data?: object) {
  const response = await fetch('/v1/ai-triage/lab/exam-orders' + path, {
    method,
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + credential,
      ...(data && { 'Content-Type': 'application/json' }),
    },
    body: data && JSON.stringify(data),
    signal: AbortSignal.timeout(15000),
  })
  const result = await response.json().catch(() => null)
  if (response.status === 401 || response.status === 403)
    throw new LabAuthError('检验科凭据无效，请重新登录。')
  if (!response.ok || result?.code !== 0 || !result.data) {
    const message = result?.message || result?.msg
    throw Error(
      message && /[一-龥]/.test(message) ? message : '请求失败，请刷新检查状态后重试。',
    )
  }
  return result.data as T
}

export const exams = (token: string, status: Filter, limit: number, offset: number) =>
  request<{ items: Exam[]; total: number }>(
    token,
    '?' + new URLSearchParams({ status, limit: String(limit), offset: String(offset) }),
    'GET',
  )
export const acceptExam = (token: string, id: string) =>
  request<Exam>(token, '/' + encodeURIComponent(id) + '/accept', 'POST')
export const callExam = (token: string, id: string) =>
  request<Exam>(token, '/' + encodeURIComponent(id) + '/call', 'POST')
export const performExam = (token: string, id: string) =>
  request<Exam>(token, '/' + encodeURIComponent(id) + '/perform', 'POST')
export const publishReport = (token: string, id: string, summary: string, report: string) =>
  request<Exam>(token, '/' + encodeURIComponent(id) + '/publish', 'POST', {
    summary,
    report_text: report,
  })
