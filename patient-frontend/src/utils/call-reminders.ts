import { PATIENT_TOKEN_KEY } from './patient-api-config'

let session: unknown
const calls = new Set<string>()

export function markCall(kind: 'outpatient' | 'exam', id: string, calledAt: number) {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (token !== session) { calls.clear(); session = token }
  if (!token) return false
  const key = `${kind}:${id}:${calledAt}`
  if (calls.has(key)) return false
  calls.add(key)
  return true
}
