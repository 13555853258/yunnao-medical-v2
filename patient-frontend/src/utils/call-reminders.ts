import { PATIENT_TOKEN_KEY } from './patient-api-config'

let session: unknown
const calls = new Set<string>()

function callKey(kind: 'outpatient' | 'exam', id: string, calledAt: number) {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (token !== session) { calls.clear(); session = token }
  return token ? `${kind}:${id}:${calledAt}` : undefined
}

export function wasCallHandled(kind: 'outpatient' | 'exam', id: string, calledAt: number) {
  const key = callKey(kind, id, calledAt)
  return !key || calls.has(key)
}

export function markCall(kind: 'outpatient' | 'exam', id: string, calledAt: number) {
  const key = callKey(kind, id, calledAt)
  if (!key || calls.has(key)) return false
  calls.add(key)
  return true
}
