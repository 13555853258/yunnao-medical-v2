// Only restore the same doctor's unfinished decision for the same patient turn.
const prefix = 'yunnao:doctor:decision:'
const maxAge = 30 * 60 * 1000

export function clearOnlineDrafts() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(prefix)) sessionStorage.removeItem(key)
    }
  } catch { /* Storage is optional. */ }
}

export function decisionDraftKey(doctor, detail) {
  if (!doctor?.doctor_id || !detail?.patient_id || detail.fsm_state !== 'S_WAIT_DOCTOR') return
  return prefix + JSON.stringify([doctor.doctor_id, detail.patient_id, detail.session_id])
}

export function turnKey(detail) {
  return JSON.stringify([detail.patient_id, detail.messages?.length, detail.messages?.at(-1)?.created_at_ms])
}

export function saveDecision(key, draft) {
  if (!key) return
  try {
    if (!draft) return sessionStorage.removeItem(key)
    sessionStorage.setItem(key, JSON.stringify({ draft, expires: Date.now() + maxAge }))
  } catch { /* Keep the in-memory draft when storage is blocked or full. */ }
}

export function restoreDecision(key, detail) {
  if (!key) return
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (saved?.expires > Date.now() && saved.draft?.turn === turnKey(detail) && Array.isArray(saved.draft?.items)) return saved.draft
    sessionStorage.removeItem(key)
  } catch { /* Ignore unreadable drafts. */ }
}
