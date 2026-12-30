// The gateway intentionally keeps consult_mode immutable. Keep only a local,
// patient-scoped shortcut from the new HUMAN session to its originating AI one.
const key = (patient: string) => 'yn_consult_origins_' + patient
export function consultOrigin(patient: string | undefined, id: string): string {
  if (!patient) return ''
  try {
    const value = uni.getStorageSync(key(patient))?.[id]
    return typeof value === 'string' && /^SES_[A-Za-z0-9_-]+$/.test(value) ? value : ''
  } catch {
    return ''
  }
}
export function rememberOrigin(patient: string | undefined, id: string, origin: string) {
  if (!patient) return
  try {
    const saved = uni.getStorageSync(key(patient))
    const entries = saved && typeof saved === 'object' ? Object.entries(saved).slice(-49) : []
    uni.setStorageSync(key(patient), { ...Object.fromEntries(entries), [id]: origin })
  } catch {
    // History remains accessible through the authenticated records endpoint.
  }
}
