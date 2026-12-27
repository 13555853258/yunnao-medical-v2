import { gatewayRequest, buildQuery, cleanPayload } from './caseAssistantGateway'
import { needsPatientGenderNormalization, normalizePatientGender } from '@/utils/caseAssistant'

const enc = encodeURIComponent
const ROOT = '/medical-record-assistant'

function withQuery(path, params) {
  return path + buildQuery(params)
}

function post(path, data) {
  return gatewayRequest(path, { method: 'POST', data: data === undefined ? undefined : cleanPayload(data) })
}

function put(path, data) {
  return gatewayRequest(path, { method: 'PUT', data: cleanPayload(data) })
}

function patch(path, data) {
  return gatewayRequest(path, { method: 'PATCH', data: cleanPayload(data) })
}

// ---------------------------------------------------------------------------
// 医生登录与本人资料
// ---------------------------------------------------------------------------

export function doctorLogin({ username, password }) {
  return gatewayRequest('/auth/doctor/login', {
    method: 'POST',
    auth: false,
    data: { username, password }
  })
}

export function getDoctorMe() {
  return gatewayRequest('/doctor/me')
}

// ---------------------------------------------------------------------------
// 患者级住院病案与外部资料导入
// ---------------------------------------------------------------------------

export function listCases({ patient_id, limit, offset } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/cases`, { patient_id, limit, offset }))
}

export function createCase({ patient_id, profile, field_states, reason }) {
  assertText(patient_id, '请填写患者 ID')
  return post(`${ROOT}/cases`, { patient_id, profile, field_states, reason })
}

export function getCase(caseNo) {
  return gatewayRequest(`${ROOT}/cases/${enc(caseNo)}`)
}

export function updateCase(caseNo, { expected_version, profile, changed_fields, field_states, reason }) {
  return put(`${ROOT}/cases/${enc(caseNo)}`, {
    expected_version,
    profile,
    changed_fields,
    field_states,
    reason
  })
}

/**
 * 若病案中的患者性别仍为历史/中文写法（例如“男”“女”），后端床位性别校验会按原值比较而拒绝。
 * 在办理入院/转床前将其规范化为英文枚举并写回病案，返回最新病案对象。
 */
export async function normalizeLegacyCaseGender(caseData, reason = '规范化患者性别编码以校验床位') {
  const current = caseData?.inpatient_case || caseData || null
  if (!current?.case_no || !needsPatientGenderNormalization(current.profile?.gender)) {
    return { changed: false, inpatient_case: current }
  }
  const gender = normalizePatientGender(current.profile?.gender)
  if (!gender) return { changed: false, inpatient_case: current }
  const data = await updateCase(current.case_no, {
    expected_version: current.version,
    profile: { ...(current.profile || {}), patient_id: current.patient_id, gender },
    changed_fields: ['gender'],
    field_states: { gender: gender === 'UNKNOWN' ? 'NOT_PROVIDED' : 'AVAILABLE' },
    reason
  })
  return {
    changed: true,
    inpatient_case: data?.inpatient_case || {
      ...current,
      profile: { ...(current.profile || {}), gender }
    }
  }
}

export function createCaseImport(patientId) {
  assertText(patientId, '缺少患者 ID')
  return post(`${ROOT}/case-imports`, { patient_id: patientId })
}

export function getCaseImport(candidateId) {
  return gatewayRequest(`${ROOT}/case-imports/${enc(candidateId)}`)
}

export function acceptCaseImport(candidateId, { case_no, selected_fields, reason }) {
  return post(`${ROOT}/case-imports/${enc(candidateId)}/accept`, {
    case_no,
    selected_fields,
    reason
  })
}

export function discardCaseImport(candidateId, { reason }) {
  return post(`${ROOT}/case-imports/${enc(candidateId)}/discard`, { reason })
}

// ---------------------------------------------------------------------------
// 病区与床位
// ---------------------------------------------------------------------------

export function listWards({ include_disabled, limit, offset } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/wards`, { include_disabled, limit, offset }))
}

export function createWard({ name, department, demo }) {
  return post(`${ROOT}/wards`, { name, department, demo })
}

export function listBeds({ ward_id, status, limit, offset } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/beds`, { ward_id, status, limit, offset }))
}

export function createBed({ ward_id, room_no, bed_no, allowed_gender, isolation_kind, demo }) {
  return post(`${ROOT}/beds`, { ward_id, room_no, bed_no, allowed_gender, isolation_kind, demo })
}

export function updateBedStatus(bedId, { status, expected_version, reason }) {
  return patch(`${ROOT}/beds/${enc(bedId)}/status`, { status, expected_version, reason })
}

// ---------------------------------------------------------------------------
// 住院周期：入院、更新、转床、出院、事件时间线
// ---------------------------------------------------------------------------

export function listEncounters({ case_no, ward_id, status, limit, offset } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/encounters`, { case_no, ward_id, status, limit, offset }))
}

export function listPreAdmissions({ patient_id, ward_id, status, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/pre-admissions`, { patient_id, ward_id, status, limit, offset })
  )
}

export function createPreAdmission({
  case_no,
  source,
  department,
  ward_id,
  bed_id,
  admission_reason,
  preliminary_diagnosis,
  expected_admitted_at_ms,
  priority,
  attention,
  reservation_expires_at_ms
}) {
  return post(`${ROOT}/pre-admissions`, {
    case_no,
    source,
    department,
    ward_id,
    bed_id,
    admission_reason,
    preliminary_diagnosis,
    expected_admitted_at_ms,
    priority,
    attention,
    reservation_expires_at_ms
  })
}

export function getPreAdmission(preAdmissionNo) {
  return gatewayRequest(`${ROOT}/pre-admissions/${enc(preAdmissionNo)}`)
}

export function reservePreAdmissionBed(
  preAdmissionNo,
  { bed_id, expires_at_ms, expected_version, reason }
) {
  return post(`${ROOT}/pre-admissions/${enc(preAdmissionNo)}/reserve-bed`, {
    bed_id,
    expires_at_ms,
    expected_version,
    reason
  })
}

export function cancelPreAdmission(preAdmissionNo, { expected_version, reason }) {
  return post(`${ROOT}/pre-admissions/${enc(preAdmissionNo)}/cancel`, {
    expected_version,
    reason
  })
}

export function admitPreAdmission(
  preAdmissionNo,
  {
    attending_doctor_id,
    responsible_nursing_resource,
    nursing_level,
    condition_level,
    chief_complaint,
    admission_diagnosis,
    effective_admitted_at_ms,
    reason,
    expected_version
  }
) {
  return post(`${ROOT}/pre-admissions/${enc(preAdmissionNo)}/admit`, {
    attending_doctor_id,
    responsible_nursing_resource,
    nursing_level,
    condition_level,
    chief_complaint,
    admission_diagnosis,
    effective_admitted_at_ms,
    reason,
    expected_version
  })
}

export function listBedWaitlist({ ward_id, status, limit, offset } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/bed-waitlist`, { ward_id, status, limit, offset }))
}

export function listBedCleaningTasks({ ward_id, status, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/bed-cleaning-tasks`, { ward_id, status, limit, offset })
  )
}

export function completeBedCleaningTask(taskId, { expected_version, reason }) {
  return post(`${ROOT}/bed-cleaning-tasks/${enc(taskId)}/complete`, {
    expected_version,
    reason
  })
}

export function listBedOccupancyHistory({ bed_id, encounter_no, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/bed-occupancy-history`, { bed_id, encounter_no, limit, offset })
  )
}

export function getEncounter(encounterNo) {
  return gatewayRequest(`${ROOT}/encounters/${enc(encounterNo)}`)
}

export function updateEncounter(
  encounterNo,
  {
    expected_version,
    responsible_nursing_resource,
    nursing_level,
    condition_level,
    chief_complaint,
    admission_diagnosis,
    reason
  }
) {
  return patch(`${ROOT}/encounters/${enc(encounterNo)}`, {
    expected_version,
    responsible_nursing_resource,
    nursing_level,
    condition_level,
    chief_complaint,
    admission_diagnosis,
    reason
  })
}

export function transferEncounterBed(encounterNo, { bed_id, reason, expected_version }) {
  return post(`${ROOT}/encounters/${enc(encounterNo)}/transfer-bed`, {
    bed_id,
    reason,
    expected_version
  })
}

export function listEncounterEvents(encounterNo, { event_type, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/encounters/${enc(encounterNo)}/events`, { event_type, limit, offset })
  )
}

// ---------------------------------------------------------------------------
// 模拟护理执行来源与护理任务
// ---------------------------------------------------------------------------

export function listCareSources({ ward_id, include_disabled, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/care-sources`, { ward_id, include_disabled, limit, offset })
  )
}

export function createCareSource({
  name,
  source_type,
  ward_id,
  task_categories,
  enabled,
  demo
}) {
  return post(`${ROOT}/care-sources`, { name, source_type, ward_id, task_categories, enabled, demo })
}

export function updateCareSource(sourceId, { name, task_categories, enabled, reason }) {
  return patch(`${ROOT}/care-sources/${enc(sourceId)}`, { name, task_categories, enabled, reason })
}

export function listCareTasks({ encounter_no, status, source_id, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/care-tasks`, { encounter_no, status, source_id, limit, offset })
  )
}

export function createCareTask({
  encounter_no,
  task_name,
  requirements,
  task_kind,
  priority,
  due_at_ms,
  source_id
}) {
  return post(`${ROOT}/care-tasks`, {
    encounter_no,
    task_name,
    requirements,
    task_kind,
    priority,
    due_at_ms,
    source_id
  })
}

export function confirmCareTask(taskId) {
  return post(`${ROOT}/care-tasks/${enc(taskId)}/confirm`)
}

// ---------------------------------------------------------------------------
// 文书模板、草稿、版本、签署、修订与时限
// ---------------------------------------------------------------------------

export function listDocumentTemplates({ doc_type, limit, offset } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/document-templates`, { doc_type, limit, offset }))
}

export function listDocuments({ encounter_no, doc_type, status, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/documents`, { encounter_no, doc_type, status, limit, offset })
  )
}

export function createDocumentDraft({ encounter_no, doc_type, title, reason, occurred_at_ms }) {
  return post(`${ROOT}/documents`, { encounter_no, doc_type, title, reason, occurred_at_ms })
}

export function getDocument(documentId) {
  return gatewayRequest(`${ROOT}/documents/${enc(documentId)}`)
}

export function listDocumentVersions(documentId, { limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/documents/${enc(documentId)}/versions`, { limit, offset })
  )
}

export function updateDocumentVersion(
  documentId,
  { expected_version, sections, narrative, reason }
) {
  return put(`${ROOT}/documents/${enc(documentId)}/versions`, {
    expected_version,
    sections,
    narrative,
    reason
  })
}

export function submitDocument(documentId, { expected_version, reason }) {
  return post(`${ROOT}/documents/${enc(documentId)}/submit`, { expected_version, reason })
}

export function signDocument(documentId, { expected_version, statement }) {
  return post(`${ROOT}/documents/${enc(documentId)}/sign`, { expected_version, statement })
}

export function reviseDocument(documentId, { expected_version, reason }) {
  return post(`${ROOT}/documents/${enc(documentId)}/revise`, { expected_version, reason })
}

export function listDocumentDeadlines({ encounter_no, status, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/document-deadlines`, { encounter_no, status, limit, offset })
  )
}

// ---------------------------------------------------------------------------
// AI 文书草稿异步任务
// ---------------------------------------------------------------------------

export function createDocumentGenerationTask({
  encounter_no,
  document_id,
  doc_type,
  clinician_notes
}) {
  return post(`${ROOT}/document-generation-tasks`, {
    encounter_no,
    document_id,
    doc_type,
    clinician_notes
  })
}

export function getDocumentGenerationTask(taskId) {
  return gatewayRequest(`${ROOT}/document-generation-tasks/${enc(taskId)}`)
}

// ---------------------------------------------------------------------------
// 质控运行、缺陷整改与医生裁决
// ---------------------------------------------------------------------------

export function createQualityRun({ encounter_no, document_id }) {
  return post(`${ROOT}/quality-runs`, { encounter_no, document_id })
}

export function getQualityRun(runId) {
  return gatewayRequest(`${ROOT}/quality-runs/${enc(runId)}`)
}

export function listQualityDefects({
  encounter_no,
  document_id,
  status,
  limit,
  offset
} = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/quality-defects`, { encounter_no, document_id, status, limit, offset })
  )
}

export function submitDefectRemediation(defectId, { evidence, reason }) {
  return post(`${ROOT}/quality-defects/${enc(defectId)}/remediation`, { evidence, reason })
}

export function adjudicateDefect(defectId, { decision, reason, waiver_expires_at_ms }) {
  return post(`${ROOT}/quality-defects/${enc(defectId)}/adjudicate`, {
    decision,
    reason,
    waiver_expires_at_ms
  })
}

// ---------------------------------------------------------------------------
// 病案首页、ICD-10 与术语、标准包
// ---------------------------------------------------------------------------

export function getHomepage(encounterNo) {
  return gatewayRequest(`${ROOT}/encounters/${enc(encounterNo)}/homepage`)
}

export function updateHomepage(
  encounterNo,
  { expected_version, fields, field_states, changed_fields, reason }
) {
  return put(`${ROOT}/encounters/${enc(encounterNo)}/homepage`, {
    expected_version,
    fields,
    field_states,
    changed_fields,
    reason
  })
}

export function refreshHomepage(encounterNo, { reason }) {
  return post(`${ROOT}/encounters/${enc(encounterNo)}/homepage/refresh`, { reason })
}

export function confirmHomepage(
  encounterNo,
  { expected_version, primary_diagnosis, diagnoses, reason }
) {
  return post(`${ROOT}/encounters/${enc(encounterNo)}/homepage/confirm`, {
    expected_version,
    primary_diagnosis,
    diagnoses,
    reason
  })
}

export function listStandardPackages({ package_kind, include_disabled, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/standard-packages`, { package_kind, include_disabled, limit, offset })
  )
}

export function suggestTerminology({ term, catalog_version, limit }) {
  return post(`${ROOT}/terminology-suggestions`, { term, catalog_version, limit })
}

export function suggestIcd(encounterNo, { diagnosis, diagnosis_role, catalog_version }) {
  return post(`${ROOT}/encounters/${enc(encounterNo)}/icd-suggestions`, {
    diagnosis,
    diagnosis_role,
    catalog_version
  })
}

export function confirmIcdMapping(mappingId, { code, catalog_version, reason }) {
  return post(`${ROOT}/icd-mappings/${enc(mappingId)}/confirm`, {
    code,
    catalog_version,
    reason
  })
}

// ---------------------------------------------------------------------------
// 归档、检索、导出与统计
// ---------------------------------------------------------------------------

export function createArchive(encounterNo, { reason }) {
  return post(`${ROOT}/encounters/${enc(encounterNo)}/archive`, { reason })
}

export function getArchive(encounterNo) {
  return gatewayRequest(`${ROOT}/encounters/${enc(encounterNo)}/archive`)
}

export function searchArchives({
  q,
  department,
  doc_type,
  from_ms,
  to_ms,
  limit,
  offset
} = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/archives/search`, {
      q,
      department,
      doc_type,
      from_ms,
      to_ms,
      limit,
      offset
    })
  )
}

export function createExportTask({ archive_id, export_kind }) {
  return post(`${ROOT}/export-tasks`, { archive_id, export_kind })
}

export function getExportTask(taskId) {
  return gatewayRequest(`${ROOT}/export-tasks/${enc(taskId)}`)
}

export function getExportContent(taskId) {
  return gatewayRequest(`${ROOT}/export-tasks/${enc(taskId)}/content`)
}

export function getStatistics({ from_ms, to_ms } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/statistics`, { from_ms, to_ms }))
}

export function getStatisticsCsv({ from_ms, to_ms } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/statistics.csv`, { from_ms, to_ms }))
}

function assertText(value, message) {
  if (!value || !String(value).trim()) throw new Error(message)
}
