import type { OutpatientPrescription } from './gateway-prescriptions'
import { requestGateway } from '@/utils/request'

interface PatientPage<T> {
  items: T[]
  total: number
}

export interface WithdrawnPrescription {
  prescription: OutpatientPrescription
  withdrawn_at_ms: number
  reason: string
}

export interface OutpatientRecord {
  id: string
  appointment_id?: string | null
  follow_up_due_at_ms?: number | null
  diagnosis?: string
  prescription?: OutpatientPrescription | null
  prescription_history?: WithdrawnPrescription[]
  doctor_name?: string
  chief_complaint?: string
  present_illness?: string
  past_history?: string
  physical_examination?: string
  treatment?: string
  created_at_ms: number
  demo: boolean
}

export interface PatientFollowUpPlan {
  encounter_id?: string | null
  demo?: boolean
  id: string
  disease: string
  plan_type: string
  total_times: number
  completed_times: number
}

export interface PatientFollowUpTask {
  encounter_id?: string | null
  demo?: boolean
  id: string
  plan_id: string
  due_at_ms: number
  ai_analysis?: string | null
  abnormal_flag?: number | null
}

const root = '/v1/ai-triage'

export function recordDetailUrl(id: string | number, type: 'outpatient' | 'consult') {
  return `/pages/medical-records/detail?id=${encodeURIComponent(id)}&type=${type}`
}

export function outpatientStatus(record: OutpatientRecord) {
  if (record.demo) return '演示病历'
  return record.appointment_id ? '已签署' : '已归档'
}

export function getOutpatientRecords(limit: number, offset: number) {
  return requestGateway<PatientPage<OutpatientRecord>>({ url: `${root}/outpatient-records`, data: { limit, offset } })
}

export function getOutpatientRecord(id: string) {
  return requestGateway<OutpatientRecord>({ url: `${root}/outpatient-records/${encodeURIComponent(id)}` })
}

export function getGatewayFollowUpPlans() {
  return requestGateway<PatientPage<PatientFollowUpPlan>>({ url: `${root}/follow-ups/plans`, data: { limit: 20 } })
}

export function getGatewayPendingFollowUps() {
  return requestGateway<PatientPage<PatientFollowUpTask>>({ url: `${root}/follow-ups/pending`, data: { limit: 30 } })
}

export function submitGatewayFollowUp(id: string, answers: Record<string, string>) {
  return requestGateway<PatientFollowUpTask>({
    url: `${root}/follow-ups/${encodeURIComponent(id)}/submit`, method: 'POST', data: { answers },
  })
}
