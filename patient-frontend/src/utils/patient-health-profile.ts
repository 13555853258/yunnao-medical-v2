import type { Patient } from '@/types/api'

export interface PatientHealthInfo {
  age: number | null
  gender: string
  pastHistory: string
  allergyHistory: string
}

function storageKey(patientId: number | string) {
  return 'yunnao_patient_health_profile_' + patientId
}

function toAge(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const age = Number(value)
  return Number.isFinite(age) ? age : null
}

export function getPatientHealthInfo(
  patientId?: number | string,
  patient?: Pick<Patient, 'age' | 'gender' | 'allergyHistory'> | null,
): PatientHealthInfo {
  const serverInfo: PatientHealthInfo = {
    age: patient?.age ?? null,
    gender: patient?.gender || '',
    pastHistory: '',
    allergyHistory: patient?.allergyHistory || '',
  }

  if (!patientId) return serverInfo

  const stored = uni.getStorageSync(storageKey(patientId)) as Partial<PatientHealthInfo> | null
  if (!stored || typeof stored !== 'object') return serverInfo

  const hasStoredAge = Object.prototype.hasOwnProperty.call(stored, 'age')
  const hasStoredGender = Object.prototype.hasOwnProperty.call(stored, 'gender')
  const hasStoredAllergyHistory = Object.prototype.hasOwnProperty.call(stored, 'allergyHistory')

  return {
    age: hasStoredAge ? toAge(stored.age) : serverInfo.age,
    gender: hasStoredGender ? String(stored.gender || '') : serverInfo.gender,
    pastHistory: String(stored.pastHistory || ''),
    allergyHistory: hasStoredAllergyHistory
      ? String(stored.allergyHistory || '')
      : serverInfo.allergyHistory,
  }
}

export function savePatientHealthInfo(patientId: number | string, info: PatientHealthInfo) {
  uni.setStorageSync(storageKey(patientId), {
    age: info.age,
    gender: info.gender,
    pastHistory: info.pastHistory.trim(),
    allergyHistory: info.allergyHistory.trim(),
  })
}