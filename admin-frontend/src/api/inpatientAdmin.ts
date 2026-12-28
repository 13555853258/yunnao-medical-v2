import { adminRequest } from './medicalRecordAdmin'

// 住院管理域 API：均使用 /v1/inpatient/admin/*，调用时必须传入页面内存中的 AdminToken。
function withQuery(path: string, params: Record<string, unknown> = {}) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    search.append(key, String(value))
  })
  const text = search.toString()
  return text ? `${path}?${text}` : path
}

export interface CampusDTO {
  campus_id: string
  name: string
  status: string
  version: number
  created_at_ms: number
  updated_at_ms: number
}

export interface DepartmentDTO {
  department_id: string
  campus_id: string
  name: string
  status: string
  version: number
  created_at_ms: number
  updated_at_ms: number
}

export interface NurseStationDTO {
  nurse_station_id: string
  ward_id: string
  name: string
  enabled: boolean
  demo: boolean
  created_at_ms: number
  updated_at_ms: number
}

export interface StaffCredentialDTO {
  credential_id: string
  staff_id: string
  staff_kind: string
  job_role: string
  professional_title: string
  nursing_level: string
  status: string
  permissions: string[]
  valid_from_ms: number
  valid_until_ms: number
  version: number
  reason: string
  updated_at_ms: number
}

export interface CoverageAssignmentDTO {
  coverage_id: string
  staff_id: string
  staff_kind: string
  ward_id: string
  nurse_station_id: string
  coverage_role: string
  scopes: string[]
  valid_from_ms: number
  valid_until_ms: number
  status: string
  reason: string
  version: number
  updated_at_ms: number
}

export interface WardStandardDTO {
  standard_id: string
  ward_id: string
  standard_version: number
  ward_type: string
  status: string
  supported_care_levels: string[]
  config_json: string
  effective_from_ms: number
  effective_until_ms: number
  published_by: string
  published_at_ms: number
  version: number
  reason: string
  updated_at_ms: number
}

export interface WardStandardImpactDTO {
  standard_id: string
  ward_id: string
  active_encounters: number
  active_nursing_tasks: number
  active_charges: number
  estimated_impact_amount_cents: number
  impact_json: string
}

export interface WardShiftDTO {
  shift_id: string
  ward_id: string
  shift_type: string
  coverage_scope: string
  primary_staff_id: string
  backup_staff_id: string
  escalation_staff_id: string
  starts_at_ms: number
  ends_at_ms: number
  status: string
  version: number
  reason: string
  created_at_ms: number
}

export interface PatientMergeCandidateDTO {
  candidate_id: string
  source_patient_id: string
  target_patient_id: string
  reason: string
  evidence_json: string
  status: string
  version: number
  decision_reason: string
  secondary_actor_id: string
  decided_by: string
  decided_at_ms: number
  created_by: string
  created_at_ms: number
}

export interface InpatientAuditEventDTO {
  audit_id: string
  actor_id: string
  action: string
  resource_type: string
  resource_id: string
  request_id: string
  details_json: string
  created_at_ms: number
}

export interface CaseRevisionDTO {
  revision_id: string
  case_no: string
  version: number
  source_type: string
  actor_id: string
  reason: string
  changed_fields: string[]
  before_json: string
  after_json: string
  request_id: string
  created_at_ms: number
}

// ---------------------------------------------------------------------------
// 院区与科室
// ---------------------------------------------------------------------------
export function listCampuses(token: string, params: { include_disabled?: boolean; limit?: number; offset?: number } = {}) {
  return adminRequest<{ campuses?: CampusDTO[] }>(token, withQuery('/v1/inpatient/admin/campuses', params))
}

export function createCampus(token: string, payload: { name: string }, requestId?: string) {
  return adminRequest<{ campus?: CampusDTO }>(token, '/v1/inpatient/admin/campuses', {
    method: 'POST', data: payload, requestId
  })
}

export function listDepartments(
  token: string,
  params: { campus_id?: string; include_disabled?: boolean; limit?: number; offset?: number } = {}
) {
  return adminRequest<{ departments?: DepartmentDTO[] }>(
    token, withQuery('/v1/inpatient/admin/departments', params)
  )
}

export function createDepartment(token: string, payload: { campus_id: string; name: string }, requestId?: string) {
  return adminRequest<{ department?: DepartmentDTO }>(token, '/v1/inpatient/admin/departments', {
    method: 'POST', data: payload, requestId
  })
}

export function setDepartmentDisabled(
  token: string,
  departmentId: string,
  payload: { disabled: boolean; expected_version: number; reason: string },
  requestId?: string
) {
  return adminRequest<{ department?: DepartmentDTO }>(
    token,
    `/v1/inpatient/admin/departments/${encodeURIComponent(departmentId)}/status`,
    { method: 'PATCH', data: payload, requestId }
  )
}

// ---------------------------------------------------------------------------
// 护士站、床位归属与人员资质/覆盖
// ---------------------------------------------------------------------------
export function listNurseStations(
  token: string,
  params: { ward_id?: string; include_disabled?: boolean; limit?: number; offset?: number } = {}
) {
  return adminRequest<{ nurse_stations?: NurseStationDTO[] }>(
    token, withQuery('/v1/inpatient/admin/nurse-stations', params)
  )
}

export function createNurseStation(token: string, payload: { ward_id: string; name: string }, requestId?: string) {
  return adminRequest<{ nurse_station?: NurseStationDTO }>(token, '/v1/inpatient/admin/nurse-stations', {
    method: 'POST', data: payload, requestId
  })
}

export function assignBedNurseStation(
  token: string,
  bedId: string,
  payload: { nurse_station_id: string; expected_version: number; reason: string },
  requestId?: string
) {
  return adminRequest<{ bed?: Record<string, unknown> }>(
    token,
    `/v1/inpatient/admin/beds/${encodeURIComponent(bedId)}/nurse-station`,
    { method: 'PATCH', data: payload, requestId }
  )
}

export interface StaffCredentialPayload {
  staff_kind: string
  job_role: string
  professional_title?: string
  nursing_level?: string
  status: string
  permissions: string[]
  valid_from_ms?: number
  valid_until_ms?: number
  reason: string
}

export function upsertStaffCredential(token: string, staffId: string, payload: StaffCredentialPayload, requestId?: string) {
  return adminRequest<{ credential?: StaffCredentialDTO }>(
    token,
    `/v1/inpatient/admin/staff-credentials/${encodeURIComponent(staffId)}`,
    { method: 'PUT', data: payload, requestId }
  )
}

export function getStaffAuthorization(
  token: string,
  staffId: string,
  params: { staff_kind?: string; ward_id?: string; action?: string; at_ms?: number } = {}
) {
  return adminRequest<{ allowed?: boolean; reasons?: string[]; credential?: StaffCredentialDTO | null }>(
    token,
    withQuery(`/v1/inpatient/admin/staff-credentials/${encodeURIComponent(staffId)}/authorization`, params)
  )
}

export function listCoverageAssignments(
  token: string,
  params: { staff_id?: string; ward_id?: string; status?: string; limit?: number; offset?: number } = {}
) {
  return adminRequest<{ assignments?: CoverageAssignmentDTO[] }>(
    token, withQuery('/v1/inpatient/admin/coverage-assignments', params)
  )
}

export interface CoverageAssignmentPayload {
  staff_id: string
  staff_kind: string
  ward_id: string
  nurse_station_id?: string
  coverage_role: string
  scopes: string[]
  valid_from_ms: number
  valid_until_ms: number
  reason: string
}

export function createCoverageAssignment(token: string, payload: CoverageAssignmentPayload, requestId?: string) {
  return adminRequest<{ coverage?: CoverageAssignmentDTO }>(token, '/v1/inpatient/admin/coverage-assignments', {
    method: 'POST', data: payload, requestId
  })
}

export function cancelCoverageAssignment(
  token: string,
  coverageId: string,
  payload: { expected_version: number; reason: string },
  requestId?: string
) {
  return adminRequest<{ coverage?: CoverageAssignmentDTO }>(
    token,
    `/v1/inpatient/admin/coverage-assignments/${encodeURIComponent(coverageId)}/cancel`,
    { method: 'POST', data: payload, requestId }
  )
}

// ---------------------------------------------------------------------------
// 病区标准与迁移
// ---------------------------------------------------------------------------
export function listWardStandards(
  token: string,
  params: { ward_id?: string; status?: string; limit?: number; offset?: number } = {}
) {
  return adminRequest<{ standards?: WardStandardDTO[] }>(
    token, withQuery('/v1/inpatient/admin/ward-standards', params)
  )
}

export interface WardStandardPayload {
  ward_id: string
  ward_type: string
  supported_care_levels: string[]
  config_json: string
  effective_from_ms: number
  reason: string
}

export function createWardStandard(token: string, payload: WardStandardPayload, requestId?: string) {
  return adminRequest<{ standard?: WardStandardDTO }>(token, '/v1/inpatient/admin/ward-standards', {
    method: 'POST', data: payload, requestId
  })
}

export function publishWardStandard(
  token: string,
  standardId: string,
  payload: { expected_version: number; reason: string },
  requestId?: string
) {
  return adminRequest<{ standard?: WardStandardDTO }>(
    token,
    `/v1/inpatient/admin/ward-standards/${encodeURIComponent(standardId)}/publish`,
    { method: 'POST', data: payload, requestId }
  )
}

export function previewWardStandardImpact(token: string, standardId: string) {
  return adminRequest<{ impact?: WardStandardImpactDTO }>(
    token,
    `/v1/inpatient/admin/ward-standards/${encodeURIComponent(standardId)}/impact`
  )
}

export function migrateInpatientWardStandard(
  token: string,
  encounterNo: string,
  payload: { standard_id: string; expected_version: number; reason: string },
  requestId?: string
) {
  return adminRequest<{ encounter?: Record<string, unknown> }>(
    token,
    `/v1/inpatient/admin/encounters/${encodeURIComponent(encounterNo)}/ward-standard-migration`,
    { method: 'POST', data: payload, requestId }
  )
}

// ---------------------------------------------------------------------------
// 病房排班
// ---------------------------------------------------------------------------
export function listWardShifts(
  token: string,
  params: { ward_id?: string; status?: string; from_ms?: number; to_ms?: number; limit?: number; offset?: number } = {}
) {
  return adminRequest<{ shifts?: WardShiftDTO[] }>(
    token, withQuery('/v1/inpatient/admin/ward-shifts', params)
  )
}

export interface WardShiftPayload {
  ward_id: string
  shift_type: string
  coverage_scope: string
  primary_staff_id: string
  backup_staff_id?: string
  escalation_staff_id?: string
  starts_at_ms: number
  ends_at_ms: number
  reason: string
}

export function createWardShift(token: string, payload: WardShiftPayload, requestId?: string) {
  return adminRequest<{ shift?: WardShiftDTO }>(token, '/v1/inpatient/admin/ward-shifts', {
    method: 'POST', data: payload, requestId
  })
}

export function setWardShiftPublished(
  token: string,
  shiftId: string,
  payload: { published: boolean; expected_version: number; reason: string },
  requestId?: string
) {
  return adminRequest<{ shift?: WardShiftDTO }>(
    token,
    `/v1/inpatient/admin/ward-shifts/${encodeURIComponent(shiftId)}/publish`,
    { method: 'POST', data: payload, requestId }
  )
}

// ---------------------------------------------------------------------------
// 患者合并、审计与病案修订
// ---------------------------------------------------------------------------
export function listPatientMergeCandidates(
  token: string,
  params: { status?: string; limit?: number; offset?: number } = {}
) {
  return adminRequest<{ candidates?: PatientMergeCandidateDTO[] }>(
    token, withQuery('/v1/inpatient/admin/patient-merge-candidates', params)
  )
}

export function createPatientMergeCandidate(
  token: string,
  payload: { source_patient_id: string; target_patient_id: string; reason: string; evidence_json: string },
  requestId?: string
) {
  return adminRequest<{ candidate?: PatientMergeCandidateDTO }>(
    token, '/v1/inpatient/admin/patient-merge-candidates', { method: 'POST', data: payload, requestId }
  )
}

export function decidePatientMergeCandidate(
  token: string,
  candidateId: string,
  payload: { action: 'APPROVE' | 'REJECT'; expected_version: number; reason: string; secondary_actor_id: string },
  requestId?: string
) {
  return adminRequest<{ candidate?: PatientMergeCandidateDTO }>(
    token,
    `/v1/inpatient/admin/patient-merge-candidates/${encodeURIComponent(candidateId)}/decision`,
    { method: 'POST', data: payload, requestId }
  )
}

export function listInpatientAudit(
  token: string,
  params: {
    from_ms?: number
    to_ms?: number
    action?: string
    resource_type?: string
    resource_id?: string
    limit?: number
    offset?: number
  } = {}
) {
  return adminRequest<{ events?: InpatientAuditEventDTO[] }>(
    token, withQuery('/v1/inpatient/admin/audit', params)
  )
}

export function listCaseRevisions(
  token: string,
  caseNo: string,
  params: { limit?: number; offset?: number } = {}
) {
  return adminRequest<{ revisions?: CaseRevisionDTO[] }>(
    token,
    withQuery(`/v1/inpatient/admin/cases/${encodeURIComponent(caseNo)}/revisions`, params)
  )
}
