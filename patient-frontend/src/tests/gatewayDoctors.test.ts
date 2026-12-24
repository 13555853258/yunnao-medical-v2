import { beforeEach, describe, expect, it, vi } from 'vitest'
import { gatewayDepartmentNames, listGatewayDoctors } from '@/api/gateway-doctors'

const requestGateway = vi.hoisted(() => vi.fn())
vi.mock('@/utils/request', () => ({ requestGateway }))

describe('joint gateway doctor directory', () => {
  beforeEach(() => requestGateway.mockReset())

  it('preserves official IDs and groups real department names without reporting booking availability', async () => {
    requestGateway.mockResolvedValue({ doctors: [
      { doctor_id: 'DOC_002', name: '林医生', department: '内科', title: '主治医师', specialties: ['消化系统'], bio: '医生介绍', online_status: 1 },
      { doctor_id: 'DOC_003', name: '周医生', department: '内科', title: '', specialties: null, bio: '', online_status: 0 },
      { doctor_id: 'DOC_004', name: '刘医生', department: '', title: '', specialties: [], bio: '', online_status: 1 },
    ] })

    const doctors = await listGatewayDoctors()

    expect(requestGateway).toHaveBeenCalledWith({ url: '/v1/doctors' })
    expect(gatewayDepartmentNames(doctors)).toEqual(['内科'])
    expect(doctors[0]).toEqual({ id: 'DOC_002', name: '林医生', avatar: '/static/teammate/doctor/d2.jpg', departmentName: '内科', title: '主治医师', specialty: '消化系统', introduction: '医生介绍', fee: 35 })
    expect(doctors[1]?.specialty).toBe('')
  })

  it('accepts a null doctors collection defined by the API', async () => {
    requestGateway.mockResolvedValue({ doctors: null })

    await expect(listGatewayDoctors()).resolves.toEqual([])
  })
})
