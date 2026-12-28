import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/utils/request', () => ({
  requestGateway: vi.fn().mockResolvedValue({}),
}))

import { requestGateway } from '@/utils/request'

const mockedRequest = vi.mocked(requestGateway)
import {
  getInpatientPortal,
  getPatientInpatientBilling,
  listPatientInpatientRecords,
  listPatientMedicalRecordArchives,
  patientInpatientErrorMessage,
  respondPatientInpatientRecord,
  submitPatientInpatientRequest,
} from '@/api/gateway-inpatient'

describe('患者住院门户 API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedRequest.mockResolvedValue({})
  })

  it('住院门户、记录、账单和归档病案使用患者只读路径', async () => {
    await getInpatientPortal()
    expect(requestGateway).toHaveBeenLastCalledWith({
      url: '/v1/patient/inpatient/portal',
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    })

    await listPatientInpatientRecords({ encounter_no: 'ENC_1', resource_type: 'CHARGE', limit: 20, offset: 0 })
    expect(requestGateway).toHaveBeenLastCalledWith({
      url: '/v1/patient/inpatient/records',
      data: { encounter_no: 'ENC_1', resource_type: 'CHARGE', limit: 20, offset: 0 },
    })

    await getPatientInpatientBilling()
    expect(requestGateway).toHaveBeenLastCalledWith({
      url: '/v1/patient/inpatient/billing',
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    })

    await listPatientMedicalRecordArchives({ limit: 10, offset: 20 })
    expect(requestGateway).toHaveBeenLastCalledWith({
      url: '/v1/patient/medical-record-assistant/archives',
      data: { limit: 10, offset: 20 },
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    })
  })

  it('费用查询支持按住院周期与分页参数请求', async () => {
    await getPatientInpatientBilling({ encounter_no: 'ENC_1', limit: 100, offset: 100 })
    expect(requestGateway).toHaveBeenLastCalledWith({
      url: '/v1/patient/inpatient/billing',
      data: { encounter_no: 'ENC_1', limit: 100, offset: 100 },
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    })

    await getPatientInpatientBilling({ encounter_no: 'ENC_1' })
    expect(requestGateway).toHaveBeenLastCalledWith({
      url: '/v1/patient/inpatient/billing',
      data: { encounter_no: 'ENC_1' },
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    })
  })

  it('患者确认响应携带 X-Request-ID，可复用同一 requestId 安全重试', async () => {
    await respondPatientInpatientRecord('IREC_1', {
      action: 'CONFIRM',
      reason: '本人已阅读并确认',
      requestId: 'resp-req-1',
    })
    expect(requestGateway).toHaveBeenLastCalledWith({
      url: '/v1/patient/inpatient/records/IREC_1/respond',
      method: 'POST',
      requestId: 'resp-req-1',
      data: { action: 'CONFIRM', reason: '本人已阅读并确认' },
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    })

    await respondPatientInpatientRecord('IREC_2', {
      action: 'REFUSE',
      reason: '暂不接受',
    })
    const generated = mockedRequest.mock.calls.at(-1)?.[0]?.requestId
    expect(generated).toBeTruthy()
    expect(requestGateway).toHaveBeenLastCalledWith(expect.objectContaining({
      url: '/v1/patient/inpatient/records/IREC_2/respond',
      data: { action: 'REFUSE', reason: '暂不接受' },
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    }))
  })

  it('患者请求提交使用请求编号并支持关联住院周期', async () => {
    await submitPatientInpatientRequest({
      request_type: 'CARE_COMPLAINT',
      title: '病区噪音问题',
      data_json: '{"detail":"夜间走廊噪音较大"}',
      encounter_no: 'ENC_1',
      requestId: 'req-1',
    })
    expect(requestGateway).toHaveBeenLastCalledWith({
      url: '/v1/patient/inpatient/requests',
      method: 'POST',
      requestId: 'req-1',
      data: {
        encounter_no: 'ENC_1',
        request_type: 'CARE_COMPLAINT',
        title: '病区噪音问题',
        data_json: '{"detail":"夜间走廊噪音较大"}',
      },
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    })

    await submitPatientInpatientRequest({
      request_type: 'SATISFACTION',
      title: '满意',
      data_json: '{"detail":"服务很好"}',
      requestId: 'req-2',
    })
    expect(requestGateway).toHaveBeenLastCalledWith(expect.objectContaining({
      data: { request_type: 'SATISFACTION', title: '满意', data_json: '{"detail":"服务很好"}' },
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    }))
  })

  it('患者端错误信息保留中文并翻译已知英文业务提示', () => {
    expect(patientInpatientErrorMessage(Object.assign(new Error('invalid patient response'), { code: 40001 })))
      .toContain('确认或拒绝的参数不完整')
    expect(patientInpatientErrorMessage(Object.assign(new Error('not found'), { code: 40401 })))
      .toContain('未找到对应住院记录')
    expect(patientInpatientErrorMessage(Object.assign(new Error('session busy'), { code: 40901 })))
      .toContain('记录已发生变化')
    expect(patientInpatientErrorMessage(new Error('登录已过期')))
      .toBe('登录已过期')
    expect(patientInpatientErrorMessage(new Error('确认挂号请求超时，请点击“重试确认”查询预约结果。')))
      .toBe('查询住院信息超时，请稍后重试')
    expect(patientInpatientErrorMessage(Object.assign(new Error('登录已过期，请重新登录'), { code: 401 })))
      .toContain('登录已过期')
  })
})
