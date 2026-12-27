import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CASE_ASSISTANT_UNAUTHORIZED_EVENT,
  CaseAssistantError,
  buildQuery,
  cleanPayload,
  doctorProfileKey,
  doctorTokenKey,
  gatewayRequest
} from '@/api/caseAssistantGateway'
import { REQUEST_ID_PATTERN } from '@/utils/caseAssistant'

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => body
  }
}

describe('caseAssistantGateway', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    sessionStorage.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('GET 请求携带 Bearer 令牌并只返回 data', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    fetchMock.mockResolvedValue(
      jsonResponse({ code: 0, msg: 'ok', request_id: 'req-1', data: { cases: [{ case_no: 'C1' }] } })
    )
    const data = await gatewayRequest('/medical-record-assistant/cases' + buildQuery({ patient_id: 'P10001', limit: 20 }))

    expect(data).toEqual({ cases: [{ case_no: 'C1' }] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/v1/medical-record-assistant/cases?patient_id=P10001&limit=20')
    expect(init.method).toBe('GET')
    expect(init.headers.Authorization).toBe('Bearer doctor-token')
    expect(init.headers['X-Request-ID']).toBeUndefined()
    expect(init.body).toBeUndefined()
  })

  it('写请求自动生成合法 X-Request-ID 并携带 JSON 请求体', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    fetchMock.mockResolvedValue(
      jsonResponse({ code: 0, msg: 'ok', request_id: 'req-2', data: { inpatient_case: { case_no: 'C1' } } })
    )
    await gatewayRequest('/medical-record-assistant/cases', {
      method: 'POST',
      data: { patient_id: 'P10001' }
    })

    const [, init] = fetchMock.mock.calls[0]
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.headers['X-Request-ID']).toMatch(REQUEST_ID_PATTERN)
    expect(JSON.parse(init.body)).toEqual({ patient_id: 'P10001' })
  })

  it('网络失败时使用同一个 X-Request-ID 重试一次写请求', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        jsonResponse({ code: 0, msg: 'ok', request_id: 'req-3', data: { inpatient_case: { case_no: 'C1' } } })
      )

    const data = await gatewayRequest('/medical-record-assistant/cases', {
      method: 'POST',
      data: { patient_id: 'P10001' }
    })

    expect(data.inpatient_case.case_no).toBe('C1')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const firstRequestId = fetchMock.mock.calls[0][1].headers['X-Request-ID']
    const secondRequestId = fetchMock.mock.calls[1][1].headers['X-Request-ID']
    expect(firstRequestId).toMatch(REQUEST_ID_PATTERN)
    expect(secondRequestId).toBe(firstRequestId)
  })

  it('网络失败重试后仍失败时抛出可读错误', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(
      gatewayRequest('/medical-record-assistant/cases', { method: 'POST', data: { patient_id: 'P1' } })
    ).rejects.toMatchObject({
      code: 50301,
      message: '网络连接失败，请确认网关服务已启动后重试'
    })
  })

  it('拒绝格式非法的显式 X-Request-ID', async () => {
    await expect(
      gatewayRequest('/medical-record-assistant/cases', {
        method: 'POST',
        requestId: 'bad id!',
        data: { patient_id: 'P1' }
      })
    ).rejects.toMatchObject({ code: 40001 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('HTTP 200 但业务 code 非 0 时按错误处理，40901 标记为版本冲突', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    fetchMock.mockResolvedValue(
      jsonResponse({
        code: 40901,
        msg: 'document version conflict',
        request_id: 'req-conflict'
      })
    )

    let caught = null
    try {
      await gatewayRequest('/medical-record-assistant/documents/D1/versions', {
        method: 'PUT',
        data: { expected_version: 1, sections: {}, reason: 'x' }
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(CaseAssistantError)
    expect(caught.code).toBe(40901)
    expect(caught.isVersionConflict).toBe(true)
    expect(caught.message).toBe('文书版本已变化，请刷新后重试')
    expect(caught.requestId).toBe('req-conflict')
  })

  it('已登录请求收到 401 时清理医生会话并派发未授权事件', async () => {
    sessionStorage.setItem(doctorTokenKey, 'expired-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_001' }))
    fetchMock.mockResolvedValue(
      jsonResponse({ code: 40101, msg: 'unauthorized', request_id: 'req-401' }, { status: 401 })
    )
    const listener = vi.fn()
    window.addEventListener(CASE_ASSISTANT_UNAUTHORIZED_EVENT, listener)

    await expect(gatewayRequest('/medical-record-assistant/cases')).rejects.toMatchObject({
      code: 40101,
      message: '登录已过期或当前账号无权访问病历助手，请重新登录'
    })

    expect(sessionStorage.getItem(doctorTokenKey)).toBeNull()
    expect(sessionStorage.getItem(doctorProfileKey)).toBeNull()
    expect(listener).toHaveBeenCalledTimes(1)
    window.removeEventListener(CASE_ASSISTANT_UNAUTHORIZED_EVENT, listener)
  })

  it('并发请求同时收到 401 时只清理并派发一次未授权事件', async () => {
    sessionStorage.setItem(doctorTokenKey, 'expired-token')
    fetchMock.mockImplementation(async () =>
      jsonResponse({ code: 40101, msg: 'unauthorized', request_id: 'req-401' }, { status: 401 })
    )
    const listener = vi.fn()
    window.addEventListener(CASE_ASSISTANT_UNAUTHORIZED_EVENT, listener)

    const results = await Promise.allSettled([
      gatewayRequest('/medical-record-assistant/cases'),
      gatewayRequest('/medical-record-assistant/cases'),
      gatewayRequest('/medical-record-assistant/encounters')
    ])

    expect(results.every((item) => item.status === 'rejected')).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem(doctorTokenKey)).toBeNull()
    window.removeEventListener(CASE_ASSISTANT_UNAUTHORIZED_EVENT, listener)
  })

  it('医生登录失败返回中文提示且不会清理已有令牌', async () => {
    sessionStorage.setItem(doctorTokenKey, 'existing-token')
    fetchMock.mockResolvedValue(
      jsonResponse({ code: 40101, msg: 'unauthorized', request_id: 'req-login' }, { status: 401 })
    )

    await expect(
      gatewayRequest('/auth/doctor/login', {
        method: 'POST',
        auth: false,
        data: { username: 'doc_zhang', password: 'bad' }
      })
    ).rejects.toMatchObject({ message: '医生工号或密码错误，请重新输入' })

    const [, init] = fetchMock.mock.calls[0]
    expect(init.headers.Authorization).toBeUndefined()
    expect(sessionStorage.getItem(doctorTokenKey)).toBe('existing-token')
  })
})

describe('caseAssistantGateway helpers', () => {
  it('buildQuery 忽略空值并拼接查询串', () => {
    expect(buildQuery({ a: 1, b: '', c: undefined, d: null, e: false })).toBe('?a=1&e=false')
    expect(buildQuery({})).toBe('')
  })

  it('cleanPayload 去除 undefined、null 与空白字符串但保留 0 和 false', () => {
    expect(cleanPayload({ a: '', b: ' ', c: undefined, d: null, e: 0, f: false, g: 'ok' })).toEqual({
      e: 0,
      f: false,
      g: 'ok'
    })
  })
})
