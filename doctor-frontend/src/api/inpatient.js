import { gatewayRequest, buildQuery, cleanPayload } from './caseAssistantGateway'

const enc = encodeURIComponent
const ROOT = '/inpatient/doctor'

function withQuery(path, params) {
  return path + buildQuery(params)
}

function post(path, data, { requestId } = {}) {
  const options = { method: 'POST', data: data === undefined ? undefined : cleanPayload(data) }
  if (requestId) options.requestId = requestId
  return gatewayRequest(path, options)
}

// ---------------------------------------------------------------------------
// 住院工作流记录（医嘱、临床申请、知情同意、患者确认等）
// ---------------------------------------------------------------------------

export function listDoctorRecords({
  encounter_no,
  patient_id,
  ward_id,
  resource_type,
  status,
  limit,
  offset
} = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/records`, {
      encounter_no,
      patient_id,
      ward_id,
      resource_type,
      status,
      limit,
      offset
    })
  )
}

export function createDoctorRecord({
  resource_type,
  business_no,
  encounter_no,
  priority = 'NORMAL',
  source_type,
  source_id,
  effective_at_ms,
  amount_cents,
  data_json,
  requestId
}) {
  return post(
    `${ROOT}/records`,
    {
      resource_type,
      business_no,
      encounter_no,
      priority,
      source_type,
      source_id,
      effective_at_ms,
      amount_cents,
      data_json
    },
    { requestId }
  )
}

export function transitionDoctorRecord(
  recordId,
  { action, expected_version, reason, data_json, secondary_actor_id, effective_at_ms }
) {
  return post(`${ROOT}/records/${enc(recordId)}/transitions`, {
    action,
    expected_version,
    reason,
    data_json,
    secondary_actor_id,
    effective_at_ms
  })
}

// ---------------------------------------------------------------------------
// 观察记录、出入量、早期预警评分与临床结果
// ---------------------------------------------------------------------------

export function listDoctorObservations({
  encounter_no,
  category,
  code,
  limit,
  offset
} = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/observations`, { encounter_no, category, code, limit, offset })
  )
}

export function recordDoctorObservation({
  encounter_no,
  category,
  code,
  numeric_value,
  has_numeric_value,
  unit,
  measured_at_ms,
  abnormal,
  risk_level,
  data_json,
  nurse_station_id
}) {
  return post(`${ROOT}/observations`, {
    encounter_no,
    category,
    code,
    numeric_value,
    has_numeric_value,
    unit,
    measured_at_ms,
    abnormal,
    risk_level,
    data_json,
    nurse_station_id
  })
}

export function recordDoctorObservationBatch({ encounter_no, observations, nurse_station_id }) {
  return post(`${ROOT}/observations/batch`, { encounter_no, observations, nurse_station_id })
}

export function getDoctorFluidBalance({ encounter_no, from_ms, to_ms }) {
  return gatewayRequest(
    withQuery(`${ROOT}/observations/fluid-balance`, { encounter_no, from_ms, to_ms })
  )
}

export function calculateDoctorEarlyWarningScore({ encounter_no, at_ms }) {
  return post(`${ROOT}/observations/early-warning-score`, { encounter_no, at_ms })
}

export function listDoctorClinicalResults({
  encounter_no,
  request_record_id,
  include_superseded,
  limit,
  offset
} = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/clinical-results`, {
      encounter_no,
      request_record_id,
      include_superseded,
      limit,
      offset
    })
  )
}

// ---------------------------------------------------------------------------
// 真实护理任务、护理计划与健康教育
// ---------------------------------------------------------------------------

export function listDoctorNursingTasks({
  encounter_no,
  ward_id,
  nurse_station_id,
  assigned_staff_id,
  status,
  task_type,
  limit,
  offset
} = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/nursing-tasks`, {
      encounter_no,
      ward_id,
      nurse_station_id,
      assigned_staff_id,
      status,
      task_type,
      limit,
      offset
    })
  )
}

export function createDoctorNursingTask({
  encounter_no,
  nurse_station_id,
  task_type,
  title,
  requirements,
  priority,
  planned_at_ms,
  due_at_ms,
  assigned_staff_id,
  double_check_required,
  demo
}) {
  return post(`${ROOT}/nursing-tasks`, {
    encounter_no,
    nurse_station_id,
    task_type,
    title,
    requirements,
    priority,
    planned_at_ms,
    due_at_ms,
    assigned_staff_id,
    double_check_required,
    demo
  })
}

export function assignDoctorNursingTask(
  taskId,
  { assigned_staff_id, expected_version, reason }
) {
  return post(`${ROOT}/nursing-tasks/${enc(taskId)}/assign`, {
    assigned_staff_id,
    expected_version,
    reason
  })
}

export function listDoctorCarePlans({ encounter_no, include_ended, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/care-plans`, { encounter_no, include_ended, limit, offset })
  )
}

export function createDoctorCarePlan({
  encounter_no,
  nursing_diagnosis,
  goals_json,
  interventions_json,
  effective_from_ms
}) {
  return post(`${ROOT}/care-plans`, {
    encounter_no,
    nursing_diagnosis,
    goals_json,
    interventions_json,
    effective_from_ms
  })
}

export function completeDoctorCarePlan(carePlanId, { status, expected_version, reason }) {
  return post(`${ROOT}/care-plans/${enc(carePlanId)}/complete`, {
    status,
    expected_version,
    reason
  })
}

export function listDoctorEducation({ encounter_no, limit, offset } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/education`, { encounter_no, limit, offset }))
}

export function recordDoctorEducation({
  encounter_no,
  topic,
  content_json,
  delivered_at_ms,
  understanding_level,
  patient_response_json,
  next_review_at_ms
}) {
  return post(`${ROOT}/education`, {
    encounter_no,
    topic,
    content_json,
    delivered_at_ms,
    understanding_level,
    patient_response_json,
    next_review_at_ms
  })
}

// ---------------------------------------------------------------------------
// 护理等级、主管医生交接、终末离院、约束与管路、通知
// ---------------------------------------------------------------------------

export function setInpatientNursingLevel(
  encounterNo,
  { nursing_level, basis, effective_from_ms, expected_version, reason }
) {
  return post(`${ROOT}/encounters/${enc(encounterNo)}/nursing-level`, {
    nursing_level,
    basis,
    effective_from_ms,
    expected_version,
    reason
  })
}

export function listInpatientNursingLevels(
  encounterNo,
  { include_history, limit, offset } = {}
) {
  return gatewayRequest(
    withQuery(`${ROOT}/encounters/${enc(encounterNo)}/nursing-levels`, {
      include_history,
      limit,
      offset
    })
  )
}

export function changeAttendingDoctor(
  encounterNo,
  { to_doctor_id, effective_at_ms, pending_items_json, reason, expected_version }
) {
  return post(`${ROOT}/encounters/${enc(encounterNo)}/attending-doctor-change`, {
    to_doctor_id,
    effective_at_ms,
    pending_items_json,
    reason,
    expected_version
  })
}

export function acceptAttendingDoctorChange(changeId, { expected_version }) {
  return post(`${ROOT}/attending-doctor-changes/${enc(changeId)}/accept`, { expected_version })
}

export function terminateInpatientStay(
  encounterNo,
  {
    termination_type,
    occurred_at_ms,
    reason,
    summary_json,
    notification_evidence_json,
    receiver_confirmation,
    secondary_actor_id
  }
) {
  return post(`${ROOT}/encounters/${enc(encounterNo)}/terminate`, {
    termination_type,
    occurred_at_ms,
    reason,
    summary_json,
    notification_evidence_json,
    receiver_confirmation,
    secondary_actor_id
  })
}

export function listDoctorCareDevices({
  encounter_no,
  status,
  device_type,
  limit,
  offset
} = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/care-devices`, { encounter_no, status, device_type, limit, offset })
  )
}

export function placeDoctorCareDevice({
  encounter_no,
  device_type,
  device_identifier,
  placed_at_ms,
  review_due_at_ms,
  data_json
}) {
  return post(`${ROOT}/care-devices`, {
    encounter_no,
    device_type,
    device_identifier,
    placed_at_ms,
    review_due_at_ms,
    data_json
  })
}

export function reviewDoctorCareDevice(
  deviceId,
  { next_review_due_at_ms, data_json, expected_version, reason }
) {
  return post(`${ROOT}/care-devices/${enc(deviceId)}/review`, {
    next_review_due_at_ms,
    data_json,
    expected_version,
    reason
  })
}

export function removeDoctorCareDevice(deviceId, { data_json, expected_version, reason }) {
  return post(`${ROOT}/care-devices/${enc(deviceId)}/remove`, {
    data_json,
    expected_version,
    reason
  })
}

export function listDoctorNotifications({ ward_id, status, limit, offset } = {}) {
  return gatewayRequest(
    withQuery(`${ROOT}/notifications`, { ward_id, status, limit, offset })
  )
}

export function acknowledgeDoctorNotification(notificationId, { expected_version, reason }) {
  return post(`${ROOT}/notifications/${enc(notificationId)}/acknowledge`, {
    expected_version,
    reason
  })
}

// ---------------------------------------------------------------------------
// 风险量表
// ---------------------------------------------------------------------------

export function calculateDoctorRiskScale({
  encounter_no,
  scale_type,
  scale_version,
  answers_json,
  measured_at_ms
}) {
  return post(`${ROOT}/risk-scales`, {
    encounter_no,
    scale_type,
    scale_version,
    answers_json,
    measured_at_ms
  })
}

// ---------------------------------------------------------------------------
// 会诊、MDT、手术、输血、抢救（专用契约）
// ---------------------------------------------------------------------------

export function createDoctorConsultation({
  encounter_no,
  target_department,
  target_doctor_id,
  purpose,
  urgency,
  patient_summary,
  key_results_json,
  expected_due_at_ms
}) {
  return post(`${ROOT}/consultations`, {
    encounter_no,
    target_department,
    target_doctor_id,
    purpose,
    urgency,
    patient_summary,
    key_results_json,
    expected_due_at_ms
  })
}

export function transitionDoctorConsultation(
  recordId,
  { action, reason, expected_version, assigned_doctor_id, opinion }
) {
  return post(`${ROOT}/consultations/${enc(recordId)}/transitions`, {
    action,
    reason,
    expected_version,
    assigned_doctor_id,
    opinion
  })
}

export function createDoctorMdt({
  encounter_no,
  team_name,
  member_ids,
  purpose,
  patient_summary,
  planned_at_ms
}) {
  return post(`${ROOT}/mdts`, {
    encounter_no,
    team_name,
    member_ids,
    purpose,
    patient_summary,
    planned_at_ms
  })
}

export function appendDoctorMdtOpinion(
  recordId,
  { opinion, recommendation, expected_version }
) {
  return post(`${ROOT}/mdts/${enc(recordId)}/opinions`, {
    opinion,
    recommendation,
    expected_version
  })
}

export function closeDoctorMdt(recordId, { common_opinion, followup_items, reason, expected_version }) {
  return post(`${ROOT}/mdts/${enc(recordId)}/close`, {
    common_opinion,
    followup_items,
    reason,
    expected_version
  })
}

export function createDoctorSurgery({
  encounter_no,
  procedure_name,
  site,
  side,
  lead_surgeon_id,
  assistant_ids,
  anesthesia_method,
  urgency,
  planned_at_ms,
  preparation_json,
  reason
}) {
  return post(`${ROOT}/surgeries`, {
    encounter_no,
    procedure_name,
    site,
    side,
    lead_surgeon_id,
    assistant_ids,
    anesthesia_method,
    urgency,
    planned_at_ms,
    preparation_json,
    reason
  })
}

export function transitionDoctorSurgery(
  recordId,
  { action, planned_at_ms, reason, data_json, expected_version, secondary_actor_id }
) {
  return post(`${ROOT}/surgeries/${enc(recordId)}/transitions`, {
    action,
    planned_at_ms,
    reason,
    data_json,
    expected_version,
    secondary_actor_id
  })
}

export function createDoctorTransfusion({
  encounter_no,
  blood_type,
  product_type,
  quantity,
  crossmatch_required,
  urgency,
  indication,
  expected_due_at_ms
}) {
  return post(`${ROOT}/transfusions`, {
    encounter_no,
    blood_type,
    product_type,
    quantity,
    crossmatch_required,
    urgency,
    indication,
    expected_due_at_ms
  })
}

export function transitionDoctorTransfusion(
  recordId,
  { action, blood_bag_no, quantity, reason, data_json, expected_version, secondary_actor_id }
) {
  return post(`${ROOT}/transfusions/${enc(recordId)}/transitions`, {
    action,
    blood_bag_no,
    quantity,
    reason,
    data_json,
    expected_version,
    secondary_actor_id
  })
}

export function appendDoctorTransfusionProcess(
  recordId,
  {
    observed_at_ms,
    infusion_rate_ml_min,
    vital_signs_json,
    remaining_volume_ml,
    content,
    expected_version
  }
) {
  return post(`${ROOT}/transfusions/${enc(recordId)}/process`, {
    observed_at_ms,
    infusion_rate_ml_min,
    vital_signs_json,
    remaining_volume_ml,
    content,
    expected_version
  })
}

export function createDoctorRescue({
  encounter_no,
  reason,
  team_ids,
  started_at_ms,
  initial_json
}) {
  return post(`${ROOT}/rescues`, {
    encounter_no,
    reason,
    team_ids,
    started_at_ms,
    initial_json
  })
}

export function appendDoctorRescueEntry(
  recordId,
  { occurred_at_ms, participant_ids, content_json, expected_version }
) {
  return post(`${ROOT}/rescues/${enc(recordId)}/entries`, {
    occurred_at_ms,
    participant_ids,
    content_json,
    expected_version
  })
}

export function completeDoctorRescue(
  recordId,
  { ended_at_ms, outcome, summary, reviewer_ids, expected_version }
) {
  return post(`${ROOT}/rescues/${enc(recordId)}/complete`, {
    ended_at_ms,
    outcome,
    summary,
    reviewer_ids,
    expected_version
  })
}

export function createDoctorVerbalOrder({
  encounter_no,
  ordered_doctor_id,
  urgency,
  reason,
  confirmation_due_at_ms,
  data_json
}) {
  return post(`${ROOT}/verbal-orders`, {
    encounter_no,
    ordered_doctor_id,
    urgency,
    reason,
    confirmation_due_at_ms,
    data_json
  })
}

export function confirmDoctorVerbalOrder(recordId, { expected_version, reason }) {
  return post(`${ROOT}/verbal-orders/${enc(recordId)}/confirm`, { expected_version, reason })
}

export function createDoctorMedicationReconciliation({
  encounter_no,
  items_json,
  reason
}) {
  return post(`${ROOT}/medication-reconciliations`, { encounter_no, items_json, reason })
}

export function confirmDoctorMedicationReconciliation(recordId, { expected_version, reason }) {
  return post(`${ROOT}/medication-reconciliations/${enc(recordId)}/confirm`, {
    expected_version,
    reason
  })
}

export function createDoctorOrderSetTemplate({ name, items_json }) {
  return post(`${ROOT}/order-set-templates`, { name, items_json })
}

export function applyDoctorOrderSet({ encounter_no, template_record_id }) {
  return post(`${ROOT}/order-sets/apply`, { encounter_no, template_record_id })
}
