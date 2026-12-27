import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AdminRequestError,
  DEFAULT_ADMIN_REQUEST_TIMEOUT_MS,
  adminRequest,
  rebuildArchiveSearchIndex,
  translateAdminMessage,
  upsertDoctorPatientGrant,
  upsertDoctorWardAssignment,
} from '@/api/medicalRecordAdmin'

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

describe('住院受控管理接口', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    vi.restoreAllMocks()
  })

  it('缺少管理令牌时不发请求', async () => {
    await expect(adminRequest('  ', '/admin/medical-record-assistant/archive-search-index/rebuild', { method: 'POST' }))
      .rejects.toThrow('请先填写管理令牌 AdminToken')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('写请求携带 Bearer 管理令牌、X-Request-ID 与 JSON 请求体', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      code: 0,
      msg: 'ok',
      request_id: 'srv-1',
      data: { assignment: { doctor_id: 'DOC_001' } },
    }))
    const data = await upsertDoctorWardAssignment('ops-secret', {
      target_doctor_id: 'DOC_001',
      ward_id: 'WARD_DEMO_01',
      assignment_role: 'ATTENDING',
      active: true,
      reason: '开通权限',
    }, 'req-1')

    expect(data).toEqual({ assignment: { doctor_id: 'DOC_001' } })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/admin/medical-record-assistant/doctor-ward-assignments')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Bearer ops-secret')
    expect(init.headers['X-Request-ID']).toBe('req-1')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual({
      target_doctor_id: 'DOC_001',
      ward_id: 'WARD_DEMO_01',
      assignment_role: 'ATTENDING',
      active: true,
      reason: '开通权限',
    })
  })

  it('网络失败时使用同一 X-Request-ID 自动重试一次', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse({ code: 0, msg: 'ok', request_id: 'srv-2', data: { active: true } }))
    const data = await upsertDoctorPatientGrant('ops-secret', {
      target_doctor_id: 'DOC_001',
      patient_id: 'P10001',
      active: true,
      reason: '患者授权',
    }, 'retry-id-1')
    expect(data).toEqual({ active: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1].headers['X-Request-ID']).toBe('retry-id-1')
    expect(fetchMock.mock.calls[1][1].headers['X-Request-ID']).toBe('retry-id-1')
  })

  it('管理令牌无效或参数错误时返回中文错误', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 40101, msg: 'unauthorized', request_id: 'r' }, 401))
    await expect(rebuildArchiveSearchIndex('ops-secret', 'req-2'))
      .rejects.toMatchObject({ code: 40101, message: expect.stringContaining('管理令牌无效或已过期') })

    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 40001, msg: 'invalid doctor ward assignment', request_id: 'r' }, 200))
    await expect(rebuildArchiveSearchIndex('ops-secret', 'req-3'))
      .rejects.toBeInstanceOf(AdminRequestError)

    expect(translateAdminMessage('invalid doctor patient grant', 40001)).toContain('医生-患者授权参数不完整')
    expect(translateAdminMessage('invalid doctor ward assignment', 40001)).toContain('医生-病区授权参数不完整')
    expect(translateAdminMessage('中文错误信息', 40001)).toBe('中文错误信息')
  })

  it('重建归档检索索引路径与响应', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ code: 0, msg: 'ok', request_id: 'srv', data: { rebuilt_count: 5 } }))
    const data = await rebuildArchiveSearchIndex('ops-secret', 'idx-1')
    expect(data).toEqual({ rebuilt_count: 5 })
    expect(fetchMock.mock.calls[0][0]).toBe('/admin/medical-record-assistant/archive-search-index/rebuild')
    expect(fetchMock.mock.calls[0][1].method).toBe('POST')
    expect(fetchMock.mock.calls[0][1].headers['X-Request-ID']).toBe('idx-1')
  })

  it('请求挂起超时后抛出 50401 中文错误、携带请求编号且不自动重试', async () => {
    expect(DEFAULT_ADMIN_REQUEST_TIMEOUT_MS).toBe(15000)
    fetchMock.mockImplementation(() => new Promise(() => {}))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses', {
      method: 'POST',
      data: { name: '东院区' },
      requestId: 'timeout-id',
      timeoutMs: 20,
    })).rejects.toMatchObject({
      name: 'AdminRequestError',
      code: 50401,
      status: 504,
      requestId: 'timeout-id',
      message: '请求超时，请稍后重试',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const init = fetchMock.mock.calls[0][1]
    expect(init.headers['X-Request-ID']).toBe('timeout-id')
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(init.signal.aborted).toBe(true)
  })

  it('fetch 监听 AbortSignal 中止时按超时处理且只调用一次', async () => {
    fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => {
        const error = new Error('aborted')
        error.name = 'AbortError'
        reject(error)
      })
    }))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses', {
      timeoutMs: 20,
    })).rejects.toMatchObject({
      name: 'AdminRequestError',
      code: 50401,
      message: '请求超时，请稍后重试',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('网络失败后重试一次仍超时则抛超时错误而不是连接错误', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementationOnce(() => new Promise(() => {}))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses', {
      method: 'POST',
      data: { name: '东院区' },
      requestId: 'timeout-retry-id',
      timeoutMs: 20,
    })).rejects.toMatchObject({
      code: 50401,
      requestId: 'timeout-retry-id',
      message: '请求超时，请稍后重试',
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
