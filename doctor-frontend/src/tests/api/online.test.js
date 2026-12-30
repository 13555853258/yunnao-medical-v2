import { describe, expect, it, vi, afterEach } from 'vitest'
import { decision, gateway, reportText, tokenKey } from '../../api/online'

describe('online consultation', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('isolates the doctor token and sends a stable decision request ID', async () => {
    const send = vi
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({ code: 0, data: { fsm_state: 'S1_CONSULTING' } }),
      })
    vi.stubGlobal('fetch', send)
    vi.stubGlobal('sessionStorage', { getItem: (key) => (key === tokenKey ? 'doctor' : null) })
    const data = decision({ kind: 'ASK', question: '何时开始？', advice: 'unused' })
    await gateway('/doctor/sessions/SES_1/decide', { data, method: 'POST', requestId: 'retry' })
    expect(send).toHaveBeenCalledWith(
      '/v1/doctor/sessions/SES_1/decide',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer doctor', 'X-Request-ID': 'retry' }),
        body: JSON.stringify({ action_kind: 'ASK', question: '何时开始？' }),
      }),
    )
  })

  it.each([
    ['/auth/doctor/login', '医生工号或密码错误，请重新输入'],
    ['/doctor/sessions/SES_1', '当前账号无权执行此操作'],
  ])('translates unauthorized for %s', async (path, message) => {
    vi.stubGlobal('sessionStorage', { getItem: () => 'doctor' })
    vi.stubGlobal('fetch', async () => new Response('{"code":40101,"msg":"unauthorized"}', { status: 401 }))
    await expect(gateway(path)).rejects.toThrow(message)
  })

  it('preserves the gateway reason for a rejected prescription', async () => {
    vi.stubGlobal('sessionStorage', { getItem: () => 'doctor' })
    vi.stubGlobal('fetch', async () => ({
      ok: false,
      json: async () => ({ code: 40001, msg: '禁忌过敏原' }),
    }))
    await expect(gateway('/doctor/sessions/SES_1/decide')).rejects.toThrow('禁忌过敏原')
  })

  it('separates exam advice from final diagnosis and formats returned results', () => {
    expect(
      decision({
        kind: 'ADVISE_EXAM',
        judgment: '待查',
        exams: '项目一、 项目二',
        examAdvice: '检查说明',
      }),
    ).toEqual({
      action_kind: 'ADVISE_EXAM',
      exam_advice: {
        preliminary_judgment: '待查',
        suggested_exams: ['项目一', '项目二'],
        advice: '检查说明',
      },
    })
    expect(() => decision({ kind: 'ADVISE_EXAM' })).toThrow('请填写检查项目')
    expect(reportText('[{"exam_name":"项目一","summary":"结果","reported_at":"2026-12-24"}]')).toBe(
      '2026-12-24　项目一　结果',
    )
    expect(reportText('[患者] 补充')).toBe('[患者] 补充')
  })

  it('only sends prescribed fields and never includes drug data in advice-only decisions', () => {
    const item = { drug_id: 7, boxes: 1, dosage: '用量', frequency: '频次', duration: '疗程' }
    const draft = { diagnosis: '测试', advice: '说明', items: [{ ...item, stock: 8 }] }
    expect(decision({ ...draft, kind: 'PRESCRIBE' }).rx_items).toEqual([item])
    expect(decision({ ...draft, kind: 'ADVICE_ONLY' })).not.toHaveProperty('rx_items')
    expect(() => decision({ kind: 'PRESCRIBE', items: [] })).toThrow('请添加药品')
  })
})

it('leaves room for AI generation without extending ordinary doctor reads', async () => {
  const timer = vi.spyOn(AbortSignal, 'timeout')
  const send = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ code: 0, data: {} }) })
  vi.stubGlobal('fetch', send)
  try {
    await gateway('/doctor/sessions/S/assist', { method: 'POST' })
    expect(timer).toHaveBeenLastCalledWith(55_000)
    await gateway('/ai-triage/doctor/encounters/E/assist', { method: 'POST' })
    expect(timer).toHaveBeenLastCalledWith(55_000)
    await gateway('/doctor/sessions')
    expect(timer).toHaveBeenLastCalledWith(20_000)
    const controller = new AbortController()
    await gateway('/ai-triage/doctor/encounters/E/completions', { signal: controller.signal })
    expect(send.mock.calls.at(-1)[1].signal).toBe(controller.signal)
  } finally {
    timer.mockRestore()
    vi.unstubAllGlobals()
  }
})
