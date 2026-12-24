import { requestGateway } from '@/utils/request'
import type { Doctor } from '@/types/api'

interface GatewayDoctorInfo {
  doctor_id: string
  name: string
  department: string
  title: string
  specialties: string[] | null
  bio: string
}

export type DirectoryDoctor = Omit<Doctor, 'id'> & { id: string | number }

export async function listGatewayDoctors(onlineOnly = false) {
  const result = await requestGateway<{ doctors: GatewayDoctorInfo[] | null }>({ url: onlineOnly ? '/v1/doctors?online_only=true' : '/v1/doctors' })
  return (result.doctors ?? []).map(doctor => ({
    id: doctor.doctor_id,
    name: doctor.name,
    departmentName: doctor.department,
    title: doctor.title,
    specialty: (doctor.specialties ?? []).join('、'),
    introduction: doctor.bio,
  }))
}

export function gatewayDepartmentNames(doctors: readonly DirectoryDoctor[]): string[] {
  return [...new Set(doctors.flatMap(doctor => doctor.departmentName ? [doctor.departmentName] : []))]
}
