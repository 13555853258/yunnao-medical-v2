import { requestGateway } from '@/utils/request'

export interface GatewayPatientProfile {
  patient_id: string
  is_initialized: boolean
  age: number
  gender: string
  allergies: string[] | null
  chronic_diseases: string[] | null
  updated_at_ms: number
}

interface GatewayPatientLogin {
  patient_id: string
  username: string
  is_initialized: boolean
  patient_token: string
}

export interface GatewayProfileUpdate {
  age: number
  gender: string
  allergies: string[]
  chronic_diseases: string[]
}

export function loginGatewayPatient(username: string, password: string) {
  return requestGateway<GatewayPatientLogin>({
    url: '/v1/auth/patient/login',
    method: 'POST',
    data: { username, password },
    auth: false,
  })
}

export async function readGatewayProfile() {
  const { profile } = await requestGateway<{ profile: GatewayPatientProfile }>({
    url: '/v1/records/profile',
  })
  return profile
}

export async function updateGatewayProfile(update: GatewayProfileUpdate) {
  const { profile } = await requestGateway<{ profile: GatewayPatientProfile }>({
    url: '/v1/records/profile',
    method: 'PUT',
    data: { ...update },
  })
  return profile
}
