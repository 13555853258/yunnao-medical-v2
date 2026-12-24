import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { gatewayRequest } from '@/utils/gateway-request'
import { API_BASE_URL } from '@/utils/request'
import { getNavigationPath } from '@/features/indoor-navigation/api'
export interface PlanItem { task_id: string; exam_item_id: string; room_id: string; arrived_at_ms: number | null; estimated_wait_s: number }
export interface DisplayPlanItem extends PlanItem { exam_name:string;room_name:string;floor:number|null }
export interface Journey {
  can_restart?: boolean
  status: 'ACTIVE' | 'REPLAN_REQUIRED' | 'COMPLETED' | 'EMPTY'
  current_location: string
  navigation_cost_version?: string | null
  current_location_name: string | null
  locations: {id:string;name:string;floor:number;x:number;z:number}[]
  plan: { plan_id: string; revision: number; navigation_cost_version?: string | null; exam_sequence: PlanItem[] } | null
  current_task: DisplayPlanItem | null
  tasks: { task_id: string; exam_item_id: string; exam_name:string; status: string }[]
  queue: { location_id: string; location_name:string; waiting_count: number; in_service_count: number; my_position: number | null; entries: { ticket: string; status: string; is_me: boolean }[]; updated_at_ms: number } | null
}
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
