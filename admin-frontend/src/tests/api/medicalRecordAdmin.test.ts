import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AdminRequestError,
  DEFAULT_ADMIN_REQUEST_TIMEOUT_MS,
  adminRequest,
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
    await expect(adminRequest('  ', '/admin/medical-record-assistant/doctor-ward-assignments', { method: 'POST' }))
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
    await expect(adminRequest('ops-secret', '/admin/medical-record-assistant/doctor-ward-assignments', {
      method: 'POST', data: {}, requestId: 'req-2',
    })).rejects.toMatchObject({ code: 40101, message: expect.stringContaining('管理令牌无效或已过期') })

    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 40001, msg: 'invalid doctor ward assignment', request_id: 'r' }, 200))
    await expect(adminRequest('ops-secret', '/admin/medical-record-assistant/doctor-ward-assignments', {
      method: 'POST', data: {}, requestId: 'req-3',
    })).rejects.toBeInstanceOf(AdminRequestError)

    expect(translateAdminMessage('invalid doctor patient grant', 40001)).toContain('医生-患者授权参数不完整')
    expect(translateAdminMessage('invalid doctor ward assignment', 40001)).toContain('医生-病区授权参数不完整')
    expect(translateAdminMessage('forbidden', 40301)).toContain('无权限执行该操作')
    expect(translateAdminMessage('中文错误信息', 40001)).toBe('中文错误信息')
  })

  it('管理错误消息映射：重名冲突与业务约束英文文案返回中文', async () => {
    expect(translateAdminMessage('campus name or request already exists', 40901)).toBe('院区名称已存在或请求重复')
    expect(translateAdminMessage('department name or request already exists', 40001)).toBe('科室名称已存在或请求重复')
    expect(translateAdminMessage('staff already has an overlapping ward shift', 40901)).toBe('该人员已有时间重叠的病区排班')
    expect(translateAdminMessage('source patient is already merged', 40901)).toBe('源患者已完成合并')
    expect(translateAdminMessage('department still has enabled wards; migrate them before disabling', 40901))
      .toBe('该科室仍有启用病区，请先迁移再停用')
    expect(translateAdminMessage('ward is disabled', 40001)).toBe('病区已停用')
    expect(translateAdminMessage('nurse station must be enabled in the bed ward', 40001)).toBe('护士站必须在所属病区启用')
    expect(translateAdminMessage('target standard must be published for the encounter ward', 40901))
      .toBe('目标标准必须已发布且适用于该住院病区')
    expect(translateAdminMessage('merge patient case was not found', 40401)).toBe('未找到患者合并病案')
    expect(translateAdminMessage('source patient has an active encounter; resolve it before merge approval', 40001))
      .toBe('源患者存在有效住院周期，请先处理后再审批合并')

    fetchMock.mockResolvedValueOnce(jsonResponse({
      code: 40901, msg: 'campus name or request already exists', request_id: 'dup-1',
    }, 409))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses', {
      method: 'POST', data: { name: '东院区' }, requestId: 'dup-req-1',
    })).rejects.toMatchObject({
      name: 'AdminRequestError', code: 40901, requestId: 'dup-1', message: '院区名称已存在或请求重复',
    })

    fetchMock.mockResolvedValueOnce(jsonResponse({
      code: 40001, msg: 'department name or request already exists', request_id: 'dup-2',
    }, 200))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/departments', {
      method: 'POST', data: { campus_id: 'CAMPUS_1', name: '呼吸内科' }, requestId: 'dup-req-2',
    })).rejects.toMatchObject({
      name: 'AdminRequestError', code: 40001, requestId: 'dup-2', message: '科室名称已存在或请求重复',
    })
  })

  it('非 JSON 响应按 HTTP 状态映射错误码与中文文案', async () => {
    const htmlResponse = (status: number) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON')
      },
    } as unknown as Response)

    fetchMock.mockResolvedValueOnce(htmlResponse(404))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses')).rejects.toMatchObject({
      name: 'AdminRequestError', code: 40401, status: 404, message: '未找到对应对象，请核对编号',
    })

    fetchMock.mockResolvedValueOnce(htmlResponse(502))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses')).rejects.toMatchObject({
      name: 'AdminRequestError', code: 50301, status: 502, message: '管理网关暂时不可用，请稍后重试',
    })

    fetchMock.mockResolvedValueOnce(htmlResponse(504))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses')).rejects.toMatchObject({
      name: 'AdminRequestError', code: 50401, status: 504, message: '请求超时，请稍后重试',
    })

    fetchMock.mockResolvedValueOnce(htmlResponse(409))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses')).rejects.toMatchObject({
      code: 40901, status: 409, message: '数据已变化，请刷新后重新确认',
    })

    fetchMock.mockResolvedValueOnce(htmlResponse(401))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses')).rejects.toMatchObject({
      code: 40101, status: 401, message: '管理令牌无效或已过期，请重新输入',
    })

    fetchMock.mockResolvedValueOnce(htmlResponse(403))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses')).rejects.toMatchObject({
      code: 40301, status: 403, message: expect.stringContaining('无权限执行该操作'),
    })

    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 40301, msg: 'forbidden', request_id: 'forbidden-1' }, 403))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses')).rejects.toMatchObject({
      code: 40301, status: 403, message: expect.stringContaining('无权限执行该操作'),
    })

    fetchMock.mockResolvedValueOnce(htmlResponse(429))
    await expect(adminRequest('ops-secret', '/v1/inpatient/admin/campuses')).rejects.toMatchObject({
      code: 42901, status: 429, message: '操作过于频繁，请稍后重试',
    })
  })

  it('响应体读取挂起时超时仍抛出 50401、中止底层请求且不重试', async () => {
    vi.useFakeTimers()
    try {
      let capturedSignal: AbortSignal | undefined
      fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => {
        capturedSignal = init.signal ?? undefined
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => new Promise(() => {}),
        } as unknown as Response)
      })
      const pending = adminRequest('ops-secret', '/v1/inpatient/admin/audit', {
        method: 'POST',
        data: { name: '东院区' },
        requestId: 'body-timeout-id',
      })
      const assertion = expect(pending).rejects.toMatchObject({
        name: 'AdminRequestError',
        code: 50401,
        status: 504,
        requestId: 'body-timeout-id',
        message: '请求超时，请稍后重试',
      })
      await vi.advanceTimersByTimeAsync(DEFAULT_ADMIN_REQUEST_TIMEOUT_MS)
      await assertion
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(capturedSignal).toBeInstanceOf(AbortSignal)
      expect(capturedSignal?.aborted).toBe(true)
    } finally {
      vi.useRealTimers()
    }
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
