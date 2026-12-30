import axios from 'axios'

export const schedulingMode = import.meta.env.VITE_ADMIN_API_MODE !== 'legacy'
export const schedulingTokenKey = 'schedule_admin_token'
export const schedulingAccountKey = 'schedule_admin_id'
export const schedulingHome = '/operations'

export interface ScheduleDoctor {
  doctor_id: string
  name: string
}

export interface ScheduleDirectoryDoctor extends ScheduleDoctor {
  department: string
  title: string
}

export type TimeSlot = 'AM' | 'PM'

export interface ScheduleSlot {
  doctor_id: string
  date: string
  time_slot: TimeSlot
  capacity: number
}

export interface CombinedScheduleSlot extends ScheduleSlot {
  department: string
}

export interface Schedule {
  week_start: string
  department: string
  status: 'DRAFT' | 'PUBLISHED'
  revision: number
  rule_text: string
  doctors: ScheduleDoctor[]
  slots: ScheduleSlot[]
  locked_assignments?: ScheduleSlot[]
  published_at_ms?: number | null
}

export interface ScheduleRevision {
  revision: number
  status: 'DRAFT' | 'PUBLISHED'
  created_at_ms: number
  created_by: string
}

export interface ScheduleDiff {
  from_revision: number
  to_revision: number
  added: ScheduleSlot[]
  removed: ScheduleSlot[]
  changed: Array<{ before: ScheduleSlot; after: ScheduleSlot }>
}

interface CombinedScheduleDepartment {
  department: string
  candidate_doctor_ids: string[]
}

export interface SchedulePreference {
  type: 'BALANCE_WORKLOAD' | 'AVOID_CONSECUTIVE_DAYS'
  weight: number
}

interface CombinedRestConstraints {
  max_consecutive_work_days?: number | null
  min_rest_days_per_week?: number | null
}

export interface CombinedSchedulePlan {
  week_start: string
  plan_revision: number
  status: 'DRAFT' | 'PUBLISHED' | 'SPLIT'
  rule_text: string
  rest_constraints: CombinedRestConstraints
  preferences: SchedulePreference[]
  schedules: Schedule[]
}

export interface CombinedScheduleReply {
  plan: CombinedSchedulePlan | null
  issues: string[]
  agent_summary?: string | null
}

export interface ScheduleHistoryPeriod {
  weekday: number
  weekday_label: string
  time_slot: TimeSlot
  scheduled_capacity: number
  booked: number
  attended: number
  cancelled: number
  utilization: number
  average_doctors: number
  recommended_doctors: number
}

export interface ScheduleHistoryDoctor {
  doctor_id: string
  doctor_name: string
  scheduled_capacity: number
  booked: number
  attended: number
  utilization: number
}

export interface ScheduleHistoryDepartment {
  department: string
  scheduled_capacity: number
  booked: number
  attended: number
  cancelled: number
  utilization: number
  periods: ScheduleHistoryPeriod[]
  doctors: ScheduleHistoryDoctor[]
  recommendation: string
}

export interface ScheduleHistoryRecommendation {
  level: 'HIGH' | 'LOW'
  department: string
  weekday: number
  weekday_label: string
  time_slot: TimeSlot
  current_doctors: number
  recommended_doctors: number
  title: string
  reason: string
}

export interface ScheduleHistoryAnalysis {
  from: string
  to: string
  history_weeks: number
  scheduled_capacity: number
  booked: number
  attended: number
  cancelled: number
  utilization: number
  attendance_rate: number
  departments: ScheduleHistoryDepartment[]
  recommendations: ScheduleHistoryRecommendation[]
  generated_at_ms: number
}

interface GatewayReply<T> {
  code: number
  msg: string
  request_id: string
  data: T
}

interface ScheduleScope {
  week_start: string
  department: string
}

interface ScheduleReply {
  schedule: Schedule | null
  issues: string[]
  agent_summary?: string | null
}

interface ScheduleWeekReply {
  schedules: Schedule[]
  issues: string[]
}

export interface ScheduleResources { date: string; doctors: number; capacity: number; departments: number }

export function getScheduleResources(date: string) {
  return gateway<ScheduleResources>(client.get('/v1/admin/schedules/resources', {
    params: { date }, headers: authorization(),
  }))
}

interface DraftRequest extends ScheduleScope {
  candidate_doctor_ids: string[]
  rule_text: string
  locked_assignments?: ScheduleSlot[]
  revision?: number
}

export interface CombinedDraftRequest {
  week_start: string
  departments: CombinedScheduleDepartment[]
  rule_text: string
  plan_revision?: number
  locked_assignments?: CombinedScheduleSlot[]
  rest_constraints: CombinedRestConstraints
  preferences: SchedulePreference[]
  history_aware?: boolean
  history_weeks?: number
}

interface RevisionRequest extends ScheduleScope {
  revision: number
}

const client = axios.create({ timeout: 60000 })

async function gateway<T>(request: Promise<{ data: GatewayReply<T> }>): Promise<T> {
  try {
    const { data } = await request
    if (data.code !== 0) throw new Error(data.msg || '管理服务暂不可用，请稍后重试')
    return data.data
  } catch (error) {
    if (axios.isAxiosError<GatewayReply<T>>(error)) {
      const isLoginRequest = error.config?.url?.includes('/v1/auth/schedule-admin/login')
      if (error.response?.status === 401 && !isLoginRequest) {
        localStorage.removeItem(schedulingTokenKey)
        localStorage.removeItem(schedulingAccountKey)
        if (window.location.pathname !== '/login') window.location.replace('/login')
      }
      throw new Error(error.response?.data?.msg || '无法连接管理服务，请稍后重试')
    }
    throw error
  }
}

function authorization() {
  return { Authorization: `Bearer ${localStorage.getItem(schedulingTokenKey) || ''}` }
}

export function loginScheduleAdmin(username: string, password: string) {
  return gateway(client.post<GatewayReply<{ admin_id: string; admin_token: string }>>(
    '/v1/auth/schedule-admin/login',
    { username, password },
  ))
}

export function getScheduleDoctors() {
  return gateway(client.get<GatewayReply<{ doctors: ScheduleDirectoryDoctor[] }>>(
    '/v1/admin/doctors',
    { headers: authorization() },
  ))
}

export function getDepartmentSchedule(scope: ScheduleScope) {
  return gateway(client.get<GatewayReply<ScheduleReply>>(
    '/v1/admin/schedules',
    { headers: authorization(), params: scope },
  ))
}

export function getScheduleWeek(week_start: string) {
  return gateway(client.get<GatewayReply<ScheduleWeekReply>>(
    '/v1/admin/schedules',
    { headers: authorization(), params: { week_start } },
  ))
}

export function getScheduleHistoryAnalysis(week_start: string, history_weeks = 4) {
  return gateway(client.get<GatewayReply<ScheduleHistoryAnalysis>>(
    '/v1/admin/schedules/analytics',
    { headers: authorization(), params: { week_start, history_weeks } },
  ))
}

export function getScheduleRevisions(scope: ScheduleScope) {
  return gateway(client.get<GatewayReply<{ revisions: ScheduleRevision[] }>>(
    '/v1/admin/schedules/revisions',
    { headers: authorization(), params: scope },
  ))
}

export function getScheduleRevision(scope: ScheduleScope & { revision: number }) {
  const { revision, ...params } = scope
  return gateway(client.get<GatewayReply<Schedule>>(
    `/v1/admin/schedules/revisions/${revision}`,
    { headers: authorization(), params },
  ))
}

export function compareScheduleRevisions(scope: ScheduleScope & { from_revision: number; to_revision: number }) {
  return gateway(client.get<GatewayReply<ScheduleDiff>>(
    '/v1/admin/schedules/diff',
    { headers: authorization(), params: scope },
  ))
}

export function generateScheduleDraft(draft: DraftRequest) {
  return gateway(client.post<GatewayReply<ScheduleReply>>(
    '/v1/admin/schedules/draft',
    draft,
    { headers: authorization() },
  ))
}

export function generateCombinedScheduleDraft(draft: CombinedDraftRequest) {
  return gateway(client.post<GatewayReply<CombinedScheduleReply>>(
    '/v1/admin/schedules/combined/draft',
    draft,
    { headers: authorization(), timeout: 190000 },
  ))
}

export function getCombinedSchedule(week_start: string) {
  return gateway(client.get<GatewayReply<CombinedScheduleReply>>(
    '/v1/admin/schedules/combined',
    { headers: authorization(), params: { week_start } },
  ))
}

export function publishCombinedSchedulePlan(request: { week_start: string; plan_revision: number }) {
  return gateway(client.post<GatewayReply<CombinedScheduleReply>>(
    '/v1/admin/schedules/combined/publish',
    request,
    { headers: authorization() },
  ))
}

export function splitCombinedScheduleDraft(request: { week_start: string; plan_revision: number }) {
  return gateway(client.post<GatewayReply<CombinedScheduleReply>>(
    '/v1/admin/schedules/combined/split',
    request,
    { headers: authorization() },
  ))
}

export function saveScheduleDraft(draft: RevisionRequest & { slots: ScheduleSlot[]; locked_assignments?: ScheduleSlot[] }) {
  return gateway(client.put<GatewayReply<ScheduleReply>>(
    '/v1/admin/schedules/draft',
    draft,
    { headers: authorization() },
  ))
}

export function publishSchedule(draft: RevisionRequest) {
  return gateway(client.post<GatewayReply<ScheduleReply>>(
    '/v1/admin/schedules/publish',
    draft,
    { headers: authorization() },
  ))
}

export function restoreScheduleRevision(request: ScheduleScope & { source_revision: number; revision: number }) {
  return gateway(client.post<GatewayReply<ScheduleReply>>(
    '/v1/admin/schedules/restore',
    request,
    { headers: authorization() },
  ))
}
