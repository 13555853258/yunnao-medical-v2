import type { GatewayRecordSummary } from '@/api/gateway-records'
import { canResumeConsult, resumeConsultUrl } from '@/api/gateway-records'
import { recordDetailUrl } from '@/api/gateway-visit-records'

const key = (patient: string) => 'yn_waiting_consults_' + patient
export function waitingIds(patient: string) {
  const ids = uni.getStorageSync(key(patient))
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
}

// Only opaque session IDs are persisted, never symptoms, photos or replies.
export function trackResponse(patient: string | undefined, sessionId: string, waiting: boolean) {
  if (!patient) return
  // Notifications should never block a successfully submitted clinical turn.
  try {
    const ids = waitingIds(patient)
    if (waiting === ids.includes(sessionId)) return
    const next = waiting ? [sessionId, ...ids] : ids.filter(id => id !== sessionId)
    if (next.length) uni.setStorageSync(key(patient), next.slice(0, 20))
    else uni.removeStorageSync(key(patient))
  } catch {
    // A full device store only disables the home-page reminder.
  }
}

export function unreadConsults(patient: string, sessions: GatewayRecordSummary[]) {
  const ids = new Set(waitingIds(patient))
  return sessions.filter(row => ids.has(row.session_id) && row.consult_mode === 'HUMAN' &&
    ['S1_CONSULTING', 'S_WAIT_EXAM', 'S4_COMPLETED', 'S4_WAIT_PAY', 'S5_PAID_DISPENSED', 'S_EMERGENCY'].includes(row.final_state))
    .map(row => ({
      id: row.session_id,
      doctor: row.doctor_name || '接诊医生',
      url: canResumeConsult(row.final_state) ? resumeConsultUrl(row.session_id) : recordDetailUrl(row.session_id, 'consult'),
    }))
}
