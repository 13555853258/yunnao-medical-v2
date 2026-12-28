import { gatewayRequest, buildQuery, cleanPayload } from './caseAssistantGateway'

const ROOT = '/medical-record-assistant'

export function listAgentCapabilities() {
  return gatewayRequest(`${ROOT}/capabilities`)
}

export function listAgentTasks({ state, limit, offset } = {}) {
  return gatewayRequest(withQuery(`${ROOT}/tasks`, { state, limit, offset }))
}

export function createAgentTask({
  task_kind,
  patient_id,
  encounter_no,
  goal,
  expires_at_ms,
  input_json,
  requestId
}) {
  return gatewayRequest(`${ROOT}/tasks`, {
    method: 'POST',
    requestId,
    data: cleanPayload({ task_kind, patient_id, encounter_no, goal, expires_at_ms, input_json })
  })
}

export function getAgentTask(taskId) {
  return gatewayRequest(`${ROOT}/tasks/${encodeURIComponent(taskId)}`)
}

export function controlAgentTask(taskId, { action, reason, requestId }) {
  return gatewayRequest(`${ROOT}/tasks/${encodeURIComponent(taskId)}/control`, {
    method: 'POST',
    requestId,
    data: { action, reason }
  })
}

export function confirmAgentL3(taskId, {
  expected_version,
  plan_hash,
  decision,
  reason,
  evidence_hash,
  requestId
}) {
  return gatewayRequest(`${ROOT}/tasks/${encodeURIComponent(taskId)}/l3-confirmation`, {
    method: 'POST',
    requestId,
    data: { expected_version, plan_hash, decision, reason, evidence_hash }
  })
}

function withQuery(path, params) {
  return path + buildQuery(params)
}
