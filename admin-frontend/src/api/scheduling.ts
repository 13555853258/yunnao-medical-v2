import axios from 'axios'

export const schedulingMode = import.meta.env.VITE_ADMIN_API_MODE === 'unified-scheduling'
export const schedulingTokenKey = 'schedule_admin_token'
export const schedulingAccountKey = 'schedule_admin_id'
export const schedulingHome = '/schedules'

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

export interface Schedule {
  week_start: string
  department: string
  status: 'DRAFT' | 'PUBLISHED'
  revision: number
  rule_text: string
  doctors: ScheduleDoctor[]
  slots: ScheduleSlot[]
  published_at_ms?: number | null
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
}

interface ScheduleWeekReply {
  schedules: Schedule[]
  issues: string[]
}

interface DraftRequest extends ScheduleScope {
  candidate_doctor_ids: string[]
  rule_text: string
  revision?: number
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

export function generateScheduleDraft(draft: DraftRequest) {
  return gateway(client.post<GatewayReply<ScheduleReply>>(
    '/v1/admin/schedules/draft',
    draft,
    { headers: authorization() },
  ))
}

export function saveScheduleDraft(draft: RevisionRequest & { slots: ScheduleSlot[] }) {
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
