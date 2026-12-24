import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { gatewayRequest } from '@/utils/gateway-request'
import { API_BASE_URL } from '@/utils/request'
import { getNavigationPath } from '@/features/indoor-navigation/api'
export interface PlanItem {
  task_id: string
  exam_item_id?: string
  room_id?: string
  arrived_at_ms?: number | null
  estimated_wait_s?: number
  source_system?: string | null
  is_formal?: boolean | null
  is_demo?: boolean | null
}
export interface DisplayPlanItem extends PlanItem { exam_name?:string;room_name?:string;floor?:number|null }
export type JourneyQueueStatus = 'WAITING' | 'CALLED' | 'SKIPPED' | 'IN_PROGRESS' | 'COMPLETED'
export interface JourneyQueue {
  location_id: string
  location_name: string
  waiting_count?: number
  in_service_count?: number
  my_position?: number | null
  entries?: { ticket: string; status: string; is_me: boolean }[]
  updated_at_ms?: number
  // Legacy triage-demo payloads may still provide these fields. Formal tasks
  // never use them as the source of truth for a laboratory call.
  queue_no?: string | null
  current_no?: string | null
  ahead_count?: number
  estimated_minutes?: number
  queue_status?: JourneyQueueStatus
  called_at_ms?: number | null
}
export interface Journey {
  can_restart?: boolean
  status: 'ACTIVE' | 'REPLAN_REQUIRED' | 'COMPLETED' | 'EMPTY'
  current_location: string
  navigation_cost_version?: string | null
  current_location_name: string | null
  return_location_id?: string | null
  return_location_name?: string | null
  locations: {id:string;name:string;floor:number;x:number;z:number}[]
  plan: { plan_id: string; revision: number; navigation_cost_version?: string | null; exam_sequence: PlanItem[] } | null
  current_task: DisplayPlanItem | null
  tasks: { task_id: string; exam_item_id?: string; exam_name?:string; status?: string; source_system?: string | null; is_formal?: boolean | null; is_demo?: boolean | null }[]
  queue: JourneyQueue | null
}
export interface ExamOrderDetail {
  status: string
  called_at_ms: number | null
  performed_at_ms: number | null
  appointment_id: string
  encounter_id: string
}
export interface JourneyAppointmentQueue {
  location_id: string | null
  location_name: string | null
  my_position?: number | null
  entries?: unknown[]
  updated_at_ms?: number
  waiting_count?: number
  in_service_count?: number
}

export const isFormalTask = (task?: {
  task_id?: string
  source_system?: string | null
  is_formal?: boolean | null
  is_demo?: boolean | null
} | null) => {
  if (!task?.task_id || task.is_demo === true || task.source_system === 'triage-demo') return false
  if (typeof task.is_formal === 'boolean') return task.is_formal
  if (task.source_system) return task.source_system === 'outpatient'
  // Compatibility for older upstream responses that predate the explicit
  // source flags. Demo ids must never be promoted to formal tasks by prefix.
  return task.task_id.startsWith('EXAM_') && !/^EXAM_DEMO_/i.test(task.task_id)
}
export const isQueueCalled = (queue?: JourneyQueue | null) => queue?.queue_status === 'CALLED'
  || Boolean(queue?.queue_no && queue.current_no === queue.queue_no)
export const isExamCalled = (exam?: ExamOrderDetail | null) => Boolean(
  exam?.called_at_ms != null
  && exam.performed_at_ms == null
  && !['PERFORMED', 'PUBLISHED', 'REVIEWED', 'CANCELLED'].includes(exam.status),
)
export const isExamPerformed = (exam?: ExamOrderDetail | null) => Boolean(
  exam?.performed_at_ms != null || ['PERFORMED', 'PUBLISHED', 'REVIEWED'].includes(exam?.status || ''),
)
const legacy = import.meta.env.VITE_LEGACY_BACKEND_ENABLED === 'true'
const base = legacy ? API_BASE_URL : (import.meta.env.VITE_EXAM_API_BASE_URL || '')
export function examRequest<T>(path: string, method: 'GET' | 'POST' = 'GET', data?: Record<string, unknown>, requestId?: string): Promise<T> {
  if (!legacy) return gatewayRequest<T>(path,method,data,requestId)
  return new Promise((resolve, reject) => {
    const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
    const header: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) header.Authorization = `Bearer ${token}`
    if (method !== 'GET') header['X-Request-ID'] = requestId || 'exam-' + Date.now() + '-' + Math.random().toString(36).slice(2)
    uni.request({ url: base + (legacy ? path.replace('/v1/ai-triage', '/api/exam-journey') : path), method, data, header,
      success(response) {
        const body = response.data as { code: number; msg: string; data: T }
        if (response.statusCode >= 200 && response.statusCode < 300 && body.code === (legacy ? 200 : 0)) resolve(body.data)
        else {
          if (response.statusCode === 401 || body.code === 401) uni.removeStorageSync(PATIENT_TOKEN_KEY)
          reject(new Error(body.msg || '检查服务请求失败'))
        }
      }, fail: () => reject(new Error('无法连接检查服务，请检查网关配置')),
    })
  })
}
const prefix = '/v1/ai-triage'
export const getJourney = () => examRequest<Journey>(prefix + '/journey/view')
export const getExamOrder = (examId: string) =>
  examRequest<ExamOrderDetail>(prefix + '/exam-orders/' + encodeURIComponent(examId))
export const getAppointmentQueue = (appointmentId: string) =>
  examRequest<JourneyAppointmentQueue>(prefix + '/appointments/' + encodeURIComponent(appointmentId) + '/queue')
export async function startJourney(current_location:string){await examRequest(prefix+'/journey/start','POST',{current_location});return getJourney()}
export async function replanJourney(){await examRequest(prefix+'/journey/replan','POST');return getJourney()}
export async function taskAction(journey: Journey, action: 'arrivals' | 'completions', requestId?: string) {
  if (!journey.plan || !journey.current_task) return Promise.reject(new Error('当前没有可操作的检查'))
  await examRequest(prefix + '/journey/' + action, 'POST', {
    plan_id: journey.plan.plan_id, revision: journey.plan.revision, task_id: journey.current_task.task_id,
  }, requestId)
  return getJourney()
}
export const getExamPath = getNavigationPath

export async function restartJourney(){await examRequest(prefix+'/journey/restart','POST');return getJourney()}

const examReminderPrefix = 'yunnao-patient-exam-call-reminder:'
const remindedExamCalls = new Set<string>()

export function shouldNotifyExamCall(examId: string, exam?: ExamOrderDetail | null) {
  if (!isExamCalled(exam) || exam?.called_at_ms == null) return false
  const key = `${examId}:${exam.called_at_ms}`
  if (remindedExamCalls.has(key)) return false
  const storageKey = examReminderPrefix + examId
  try {
    if (String(uni.getStorageSync(storageKey)) === String(exam.called_at_ms)) {
      remindedExamCalls.add(key)
      return false
    }
    uni.setStorageSync(storageKey, exam.called_at_ms)
  } catch {
    // The in-memory key still prevents repeats during this session.
  }
  remindedExamCalls.add(key)
  return true
}
