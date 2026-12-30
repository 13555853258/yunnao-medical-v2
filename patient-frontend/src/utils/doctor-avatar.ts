const DOCTOR_AVATAR_COUNT = 7

function stableNumber(doctorId: number | string) {
  const value = String(doctorId).trim()
  const numericSuffix = value.match(/(\d+)$/)?.[1]
  if (numericSuffix) return Math.max(1, Number(numericSuffix))

  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) || 1
}

export function localDoctorAvatar(doctorId: number | string) {
  const photoNumber = ((stableNumber(doctorId) - 1) % DOCTOR_AVATAR_COUNT) + 1
  return `/static/teammate/doctor/d${photoNumber}.jpg`
}

export function doctorAvatarUrl(doctorId: number | string, avatar?: string, apiBaseUrl = '') {
  if (!avatar) return localDoctorAvatar(doctorId)
  if (avatar.startsWith('/static/')) return avatar
  return avatar.startsWith('/') ? apiBaseUrl + avatar : avatar
}
