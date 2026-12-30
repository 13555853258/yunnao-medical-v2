import { beforeEach, describe, expect, it, vi } from 'vitest'
import { request, requestGateway } from '@/utils/request'

vi.mock('@/utils/patient-api-config', () => ({
  USE_UNIFIED_GATEWAY: true,
  PATIENT_TOKEN_KEY: 'yunnao_unified_patient_token',
  LEGACY_FEATURE_UNAVAILABLE: '该功能的接口尚未接入联合网关。',
}))

const requestMock = vi.mocked(uni.request)
const storageMock = vi.mocked(uni.getStorageSync)

function respond(statusCode: number, data: object) {
  requestMock.mockImplementationOnce(options => {
    options.success?.({ statusCode, data, header: {}, cookies: [] })
    return {} as UniApp.RequestTask
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  requestMock.mockReset()
  storageMock.mockReset()
})

describe('patient requests through the unified gateway', () => {
  it('unwraps the gateway response and sends only the unified token', async () => {
    storageMock.mockReturnValue('gateway-test-token')
    const profile = { patient_id: 'P10001' }
    respond(200, { code: 0, msg: 'ok', request_id: 'req1', data: { profile } })

    await expect(requestGateway({ url: '/v1/records/profile' })).resolves.toEqual({ profile })
    expect(uni.getStorageSync).toHaveBeenCalledExactlyOnceWith('yunnao_unified_patient_token')
    expect(uni.request).toHaveBeenCalledWith(expect.objectContaining({
      header: expect.objectContaining({ Authorization: 'Bearer gateway-test-token' }),
    }))
  })

  it('does not include an authorization header on account login', async () => {
    respond(200, { code: 0, msg: 'ok', request_id: 'req2', data: {} })

    await requestGateway({ url: '/v1/auth/patient/login', method: 'POST', auth: false })

    expect(uni.getStorageSync).not.toHaveBeenCalled()
    expect(requestMock.mock.calls[0][0].header).not.toHaveProperty('Authorization')
  })

  it('clears the unified token after an authenticated 40101 response', async () => {
    storageMock.mockReturnValue('old-gateway-token')
    respond(401, { code: 40101, msg: 'unauthorized', request_id: 'req3', data: null })

    await expect(requestGateway({ url: '/v1/records/profile' })).rejects.toThrow('请重新登录')
    expect(uni.removeStorageSync).toHaveBeenCalledExactlyOnceWith('yunnao_unified_patient_token')
  })

  it('preserves a newer token when an earlier request fails after sign-in', async () => {
    storageMock.mockReturnValueOnce('old-gateway-token').mockReturnValueOnce('new-gateway-token')
    respond(401, { code: 40101, msg: 'unauthorized', request_id: 'req4', data: null })

    await expect(requestGateway({ url: '/v1/records/profile' })).rejects.toThrow('请重新登录')
    expect(uni.removeStorageSync).not.toHaveBeenCalled()
  })

  it('keeps the default booking timeout message when no timeoutMessage is provided', async () => {
    storageMock.mockReturnValue('gateway-test-token')
    requestMock.mockImplementationOnce(options => {
      options.fail?.({ errMsg: 'request:fail timeout' } as UniApp.GeneralCallbackResult)
      return {} as UniApp.RequestTask
    })

    await expect(requestGateway({ url: '/v1/patient/appointments', timeout: 15000 }))
      .rejects.toThrow('确认挂号请求超时，请点击“重试确认”查询预约结果。')
  })

  it('uses the custom timeoutMessage for requests that provide one', async () => {
    storageMock.mockReturnValue('gateway-test-token')
    requestMock.mockImplementationOnce(options => {
      options.fail?.({ errMsg: 'request:fail timeout' } as UniApp.GeneralCallbackResult)
      return {} as UniApp.RequestTask
    })

    await expect(requestGateway({
      url: '/v1/patient/inpatient/portal',
      timeout: 15000,
      timeoutMessage: '查询住院信息超时，请稍后重试',
    })).rejects.toThrow('查询住院信息超时，请稍后重试')
  })

  it('does not send unsupported legacy requests in unified mode', async () => {
    await expect(request({ url: '/api/registration/patient/list' })).rejects.toThrow('尚未接入联合网关')
    expect(uni.request).not.toHaveBeenCalled()
  })
})

it('gives model requests a longer deadline without using the registration error message', async () => {
  for (const url of ['/v1/consult/sessions', '/v1/consult/sessions/S/chat', '/v1/consult/sessions/S/exam-results',
    '/v1/ai-triage/health-chat', '/v1/ai-triage/appointments/A/previsit/suggest', '/v1/ai-triage/medicines/questions']) {
    requestMock.mockImplementationOnce(options => {
      options.fail?.({ errMsg: 'request:fail timeout' } as UniApp.GeneralCallbackResult)
      return {} as UniApp.RequestTask
    })
    await expect(requestGateway({ url, method: 'POST' })).rejects.toMatchObject({ code: 50401, message: 'AI 请求超时，请稍后重试。' })
    expect(requestMock.mock.calls.at(-1)?.[0].timeout).toBe(55_000)
  }
  respond(200, { code: 0, data: {} })
  await requestGateway({ url: '/v1/ai-triage/health-chat' })
  expect(requestMock.mock.calls.at(-1)?.[0].timeout).toBeUndefined()
})
