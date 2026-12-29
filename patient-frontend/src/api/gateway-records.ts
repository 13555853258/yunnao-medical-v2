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

export interface ExamAdvice {
  preliminary_judgment: string
  suggested_exams: string[]
  advice: string
}

export interface ConsultStep {
  session_id: string
  consult_mode?: ConsultMode
  fsm_state: SessionState
  doctor_name: string
  action_kind?: string
  reply_text: string
  prescription?: OnlinePrescription
  exam_advice?: ExamAdvice
}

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
  order_status?: string
  prescription?: OnlinePrescription | null
  advice?: string
  exam_advice?: ExamAdvice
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

export function canResumeConsult(state: string) {
  return ['S1_CONSULTING', 'S_WAIT_DOCTOR', 'S_WAIT_EXAM'].includes(state)
}

export function resumeConsultUrl(sessionId: string) {
  return '/pages/consult/index?sessionId=' + encodeURIComponent(sessionId)
}

type RecordedMessage = NonNullable<GatewayRecordDetail['messages']>[number]

function examText(text: string) {
  if (!text || text === 'null') return ''
  try {
    const rows = JSON.parse(text)
    if (Array.isArray(rows) && rows.every(row => row?.exam_name && row.summary)) {
      return rows.map(row => [row.exam_name, row.reported_at, row.summary].filter(Boolean).join('　')).join('\n')
    }
  } catch {
    // Older records can contain a free-text report.
  }
  return text
}

// A report is archived as both the patient's turn and a separate exam_upload event.
// Keep it once at the position of that turn, before the doctor's reply.
export function patientTranscript(detail: GatewayRecordDetail) {
  const messages = detail.messages || []
  const exams = new Map(messages.filter(m => m.role === 'exam_upload').map(m => [m.turn_no, m]))
  const patientTurns = new Set(messages.filter(m => m.role === 'patient').map(m => m.turn_no))
  const visible: RecordedMessage[] = []
  for (const message of messages) {
    if (!['patient', 'assistant', 'exam_upload'].includes(message.role)) continue
    if (message.role === 'exam_upload' && patientTurns.has(message.turn_no)) continue
    const exam = message.role === 'patient' ? exams.get(message.turn_no) : undefined
    const line = exam || message
    const content = line.role === 'exam_upload' ? examText(line.content) : line.content
    if (content?.trim() || line.media_ids?.length) visible.push({ ...line, content })
  }
  return visible
}
