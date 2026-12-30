export const USE_UNIFIED_GATEWAY = import.meta.env.VITE_PATIENT_API_MODE === 'unified'

export const PATIENT_TOKEN_KEY = USE_UNIFIED_GATEWAY ? 'yunnao_unified_patient_token' : 'patient_token'

export const LEGACY_FEATURE_UNAVAILABLE = '该功能的接口尚未接入联合网关。'
