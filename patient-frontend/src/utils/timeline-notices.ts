import { getActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'

// Store only opaque, namespaced resource IDs on this device. Never cache record
// text, pickup codes, payment details or patient tokens in the notification list.
const storageKey = (patient: string) => 'yn_timeline_read_' + patient

export function readIds(patient: string): Set<string> {
  try {
    const saved = uni.getStorageSync(storageKey(patient))
    if (Array.isArray(saved)) return new Set(saved.filter(key => typeof key === 'string'))
  } catch {
    // Clinical data must still be available if device storage is disabled.
  }
  return new Set()
}

export function markRead(patient: string, keys: string[]) {
  if (!patient || !keys.length) return
  const previous = readIds(patient)
  const marked = new Set([...keys, ...previous])
  try {
    if (marked.size !== previous.size) uni.setStorageSync(storageKey(patient), [...marked].slice(0, 500))
  } catch {
    // A full device store must not block access to the report or order.
  }
}

export function markViewed(key: string) {
  const pinia = getActivePinia()
  const patient = pinia && useAuthStore(pinia).gatewayProfile?.patient_id
  if (patient) markRead(patient, [key])
}
