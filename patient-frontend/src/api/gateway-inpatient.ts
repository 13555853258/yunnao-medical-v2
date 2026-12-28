import { requestGateway } from '@/utils/request'
import { newBookingRequestId } from './gateway-triage'

export { newBookingRequestId }

export interface InpatientEncounter {
  encounter_no: string
  case_no: string
  patient_id: string
  department?: string
  ward_id?: string
  bed_id?: string
  attending_doctor_id?: string
  responsible_nursing_resource?: string
  nursing_level?: string
  condition_level?: string
  chief_complaint?: string
  admission_diagnosis?: string
  status: string
  admitted_at_ms?: number
  discharged_at_ms?: number
  version?: number
  demo?: boolean
}

export interface InpatientPreAdmission {
  pre_admission_no: string
  case_no: string
  patient_id: string
  source?: string
  department?: string
  preferred_ward_id?: string
  reserved_bed_id?: string
  reservation_expires_at_ms?: number
  admission_reason?: string
  preliminary_diagnosis?: string
  priority?: string
  status: string
  encounter_no?: string
  version?: number
  demo?: boolean
}

export interface InpatientNursingLevel {
  level_order_id: string
  encounter_no: string
  nursing_level: string
  basis?: string
  effective_from_ms?: number
  effective_until_ms?: number
  ordered_by?: string
  reason?: string
}

export interface InpatientRecord {
  record_id: string
  resource_type: string
  business_no?: string
  encounter_no?: string
  status: string
  priority?: string
  effective_at_ms?: number
  data_json?: string
  version?: number
  created_at_ms?: number
  updated_at_ms?: number
}

export interface InpatientObservation {
  observation_id: string
  encounter_no: string
  category: string
  code: string
  numeric_value?: number
  has_numeric_value?: boolean
  unit?: string
  measured_at_ms?: number
  recorded_at_ms?: number
  abnormal?: boolean
  risk_level?: string
  data_json?: string
}

export interface InpatientClinicalResult {
  result_id: string
  result_no?: string
  report_version?: number
  encounter_no?: string
  request_record_id?: string
  request_business_no?: string
  result_kind?: string
  status?: string
  source_system?: string
  summary?: string
  content_json?: string
  critical?: boolean
  critical_record_id?: string
  published_at_ms?: number
}

export interface InpatientPortal {
  patient_id: string
  active_encounter?: InpatientEncounter | null
  encounters?: InpatientEncounter[]
  pre_admissions?: InpatientPreAdmission[]
  nursing_levels?: InpatientNursingLevel[]
  records?: InpatientRecord[]
  observations?: InpatientObservation[]
  clinical_results?: InpatientClinicalResult[]
  generated_at_ms?: number
}

export interface InpatientCharge {
  charge_id: string
  encounter_no: string
  item_code?: string
  category?: string
  billing_mode?: string
  quantity?: number
  unit_price_cents?: number
  amount_cents: number
  status?: string
  charge_trigger?: string
  effective_at_ms?: number
}

export interface InpatientSettlement {
  settlement_id: string
  encounter_no: string
  version?: number
  total_charge_cents?: number
  paid_cents?: number
  refunded_cents?: number
  net_due_cents?: number
  status?: string
  billing_order_no?: string
  snapshot_json?: string
  created_at_ms?: number
  updated_at_ms?: number
}

export interface InpatientChargeAdjustment {
  adjustment_id: string
  encounter_no: string
  charge_id?: string
  adjustment_type?: string
  adjustment_value?: number
  original_amount_cents?: number
  adjustment_cents?: number
  final_amount_cents?: number
  status?: string
  reason?: string
  created_at_ms?: number
}

export interface InpatientBillingOrder {
  order_no: string
  total_amount_cents?: number
  balance_paid_cents?: number
  channel_paid_cents?: number
  status?: string
  channel?: string
  paid_at_ms?: number
  created_at_ms?: number
}

export interface PatientInpatientBilling {
  charges?: InpatientCharge[]
  settlements?: InpatientSettlement[]
  adjustments?: InpatientChargeAdjustment[]
  orders?: InpatientBillingOrder[]
}

export interface PatientArchive {
  archive_id: string
  encounter_no: string
  case_no: string
  snapshot_hash?: string
  snapshot_version?: number
  status?: string
  manifest_json?: string
  created_by?: string
  created_at_ms?: number
}

const PATIENT_ROOT = '/v1/patient/inpatient'
const ARCHIVE_ROOT = '/v1/patient/medical-record-assistant'
const INPATIENT_TIMEOUT_MESSAGE = '查询住院信息超时，请稍后重试'

export function getInpatientPortal() {
  return requestGateway<{ portal: InpatientPortal }>({
    url: `${PATIENT_ROOT}/portal`,
    timeout: 15000,
    timeoutMessage: INPATIENT_TIMEOUT_MESSAGE,
  })
}

export function listPatientInpatientRecords(params: {
  encounter_no?: string
  resource_type?: string
  limit?: number
  offset?: number
}) {
  return requestGateway<{ records: InpatientRecord[] }>({
    url: `${PATIENT_ROOT}/records`,
    data: params as Record<string, unknown>,
  })
}

export function respondPatientInpatientRecord(
  recordId: string,
  payload: { action: 'CONFIRM' | 'REFUSE'; reason: string; requestId?: string },
) {
  return requestGateway<{ record: InpatientRecord }>({
    url: `${PATIENT_ROOT}/records/${encodeURIComponent(recordId)}/respond`,
    method: 'POST',
    requestId: payload.requestId || newBookingRequestId(),
    data: { action: payload.action, reason: payload.reason },
    timeout: 15000,
    timeoutMessage: INPATIENT_TIMEOUT_MESSAGE,
  })
}

export function submitPatientInpatientRequest(payload: {
  request_type: 'ADMISSION_INFO' | 'CARE_COMPLAINT' | 'SATISFACTION'
  title: string
  data_json: string
  encounter_no?: string
  requestId?: string
}) {
  return requestGateway<{ record: InpatientRecord }>({
    url: `${PATIENT_ROOT}/requests`,
    method: 'POST',
    requestId: payload.requestId || newBookingRequestId(),
    data: {
      ...(payload.encounter_no ? { encounter_no: payload.encounter_no } : {}),
      request_type: payload.request_type,
      title: payload.title,
      data_json: payload.data_json,
    },
    timeout: 15000,
    timeoutMessage: INPATIENT_TIMEOUT_MESSAGE,
  })
}

export function getPatientInpatientBilling(params: {
  encounter_no?: string
  limit?: number
  offset?: number
} = {}) {
  const data: Record<string, unknown> = {}
  if (params.encounter_no) data.encounter_no = params.encounter_no
  if (params.limit !== undefined) data.limit = params.limit
  if (params.offset !== undefined) data.offset = params.offset
  return requestGateway<PatientInpatientBilling>({
    url: `${PATIENT_ROOT}/billing`,
    ...(Object.keys(data).length ? { data } : {}),
    timeout: 15000,
    timeoutMessage: INPATIENT_TIMEOUT_MESSAGE,
  })
}

export function listPatientMedicalRecordArchives(params: { limit?: number; offset?: number } = {}) {
  return requestGateway<{ archives: PatientArchive[] }>({
    url: `${ARCHIVE_ROOT}/archives`,
    data: params as Record<string, unknown>,
    timeout: 15000,
    timeoutMessage: INPATIENT_TIMEOUT_MESSAGE,
  })
}

const PATIENT_INPATIENT_MESSAGES: Record<string, string> = {
  'invalid patient response': '确认或拒绝的参数不完整，请填写原因后重试',
  'invalid patient request': '提交内容不完整，请检查标题与说明',
  'patient request data must be a JSON object': '提交数据格式不正确',
  'invalid pre-admission request': '预入院信息有误',
  'not found': '未找到对应住院记录，或该记录不属于当前患者',
  'record version conflict': '记录已被更新，请刷新后重试',
  'encounter version conflict': '住院信息已更新，请刷新后重试',
}

const PATIENT_CODE_MESSAGES: Record<number, string> = {
  40001: '提交内容不符合要求，请检查后重试',
  40101: '登录已过期，请重新登录后查看住院信息',
  40401: '未找到对应住院记录，或当前账号无权查看',
  40901: '记录已发生变化，请刷新后重新确认',
  42901: '操作过于频繁，请稍后重试',
  50001: '服务暂时不可用，请稍后重试',
  50301: '服务暂时不可用，请稍后重试',
  50401: '请求超时，请稍后重试',
}

export function patientInpatientErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || '')
  const code = (error as { code?: number } | null)?.code
  if (message.includes('确认挂号请求超时') || message.includes('重试确认')) {
    return INPATIENT_TIMEOUT_MESSAGE
  }
  const mapped = PATIENT_INPATIENT_MESSAGES[message.trim().toLowerCase()]
  if (mapped) return mapped
  if (/[\u4e00-\u9fa5]/.test(message)) return message
  if (code && PATIENT_CODE_MESSAGES[code]) return PATIENT_CODE_MESSAGES[code]
  return message || '操作失败，请稍后重试'
}
