import type { OnlinePrescription } from './gateway-prescriptions'
import { requestGateway } from '@/utils/request'

const sessionStateLabels = {
  S0_LOAD_RECORD: '准备问诊',
  S1_CONSULTING: '问诊中',
  S_WAIT_DOCTOR: '等待医生',
  S_WAIT_EXAM: '等待检查结果',
  S2_QUERY_DRUG: '查询药品中',
  S3_PRESCRIBE: '开方中',
  S4_WAIT_PAY: '待支付',
  S4_COMPLETED: '已完成',
  S5_PAID_DISPENSED: '已结算',
  S_BUSY: '等待处理中',
  S_EMERGENCY: '急诊提示',
}

type SessionState = keyof typeof sessionStateLabels
type ConsultMode = 'AI' | 'HUMAN'

export interface GatewayRecordSummary {
  session_id: string
  consult_mode: ConsultMode
  doctor_name: string
  chief_complaint: string
  final_state: SessionState
  diagnosis_summary: string
  created_at_ms: number
}

export interface GatewayRecordDetail {
  session_id: string
  final_state: SessionState
  consult_mode: ConsultMode
  doctor_name: string
  messages: {
    turn_no: number
    role: string
    content: string
    media_ids: string[] | null
  }[] | null
  diagnosis?: string
  prescription?: OnlinePrescription | null
  advice?: string
  exam_advice?: {
    preliminary_judgment: string
    suggested_exams: string[]
    advice: string
  }
}

export function gatewayRecordStateLabel(state: SessionState) {
  return sessionStateLabels[state] || '问诊记录'
}

export function getGatewayRecords(limit: number, offset: number) {
  return requestGateway<{ sessions: GatewayRecordSummary[] | null }>({
    url: '/v1/records/me',
    data: { limit, offset },
  })
}

export function getGatewayRecordDetail(sessionId: string) {
  return requestGateway<GatewayRecordDetail>({
    url: `/v1/consult/sessions/${encodeURIComponent(sessionId)}`,
  })
}
