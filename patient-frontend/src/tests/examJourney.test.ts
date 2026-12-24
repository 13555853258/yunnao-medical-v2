import { beforeEach, describe, expect, it, vi } from 'vitest'
import { examRequest, taskAction, startJourney, replanJourney } from '@/features/exam-journey/api'
import type { Journey } from '@/features/exam-journey/api'
beforeEach(() => { vi.clearAllMocks() })
function reply(code = 0, data: unknown = {}) {
  vi.mocked(uni.request).mockImplementation(options => {
    options.success?.({ statusCode: 200, data: { code, data, msg: 'failed' }, header: {}, cookies: [] })
    return {} as ReturnType<typeof uni.request>
  })
}
describe('exam gateway adapter', () => {
  it('reuses patient credentials and sends no patient identity header', async () => {
    vi.mocked(uni.getStorageSync).mockReturnValue('gateway-token'); reply()
    await examRequest('/v1/ai-triage/journey')
    expect(uni.getStorageSync).toHaveBeenCalledWith('patient_token')
    const headers = vi.mocked(uni.request).mock.calls[0][0].header!
    expect(headers.Authorization).toBe('Bearer gateway-token')
    expect(headers['X-Patient-Id']).toBeUndefined()
  })
  it('rejects other API success codes instead of mixing contracts', async () => {
    reply(200)
    await expect(examRequest('/v1/ai-triage/journey')).rejects.toThrow('failed')
  })
  it('adds operation ids to start, replan and arrival writes', async () => {
    reply()
    await startJourney('lobby')
    await replanJourney()
    await taskAction({ plan: { plan_id: 'P', revision: 1 }, current_task: { task_id: 'T' } } as Journey, 'arrivals')
    for (const [options] of vi.mocked(uni.request).mock.calls.filter(([options]) => options.method !== 'GET')) expect(options.header?.['X-Request-ID']).toMatch(/^[A-Za-z0-9_-]+$/)
  })
  it('preserves the plan revision and completion idempotency key', async () => {
    reply()
    const journey = { plan: { plan_id: 'P', revision: 3 }, current_task: { task_id: 'T' } } as Journey
    await taskAction(journey, 'completions', 'same-operation')
    const options = vi.mocked(uni.request).mock.calls[0][0]
    expect(options.data).toEqual({ plan_id: 'P', revision: 3, task_id: 'T' })
    expect(options.header?.['X-Request-ID']).toBe('same-operation')
  })
})
