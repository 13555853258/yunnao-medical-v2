import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  examRequest,
  taskAction,
  startJourney,
  replanJourney,
  isExamCalled,
  isExamPerformed,
  isFormalTask,
  isQueueCalled,
  shouldNotifyExamCall,
} from '@/features/exam-journey/api'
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
    const tokenKey = import.meta.env.VITE_PATIENT_API_MODE === 'unified' ? 'yunnao_unified_patient_token' : 'patient_token'
    vi.mocked(uni.getStorageSync).mockReturnValue('gateway-token'); reply()
    await examRequest('/v1/ai-triage/journey')
    expect(uni.getStorageSync).toHaveBeenCalledWith(tokenKey)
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
  it('distinguishes formal examination tasks and called queue snapshots', () => {
    expect(isFormalTask({ task_id: 'EXAM_1' })).toBe(true)
    expect(isFormalTask({ task_id: 'DEMO_1' })).toBe(false)
    expect(isFormalTask({ task_id: 'EXAM_1', source_system: 'outpatient', is_formal: true, is_demo: false })).toBe(true)
    expect(isFormalTask({ task_id: 'EXAM_DEMO_CT', source_system: 'triage-demo', is_formal: false, is_demo: true })).toBe(false)
    expect(isFormalTask({ task_id: 'EXAM_DEMO_CT' })).toBe(false)
    expect(isQueueCalled({ location_id: 'blood', location_name: '采血处', waiting_count: 1, in_service_count: 0, my_position: 1, entries: [], updated_at_ms: 1, queue_no: 'A1', current_no: 'A1', queue_status: 'CALLED' })).toBe(true)
    expect(isQueueCalled({ location_id: 'blood', location_name: '采血处', waiting_count: 1, in_service_count: 0, my_position: 2, entries: [], updated_at_ms: 1, queue_no: 'A2', current_no: 'A1', queue_status: 'WAITING' })).toBe(false)
  })
  it('derives laboratory calls and sampling progress from the examination order detail', () => {
    const waiting = { status: 'PAID', called_at_ms: null, performed_at_ms: null, appointment_id: 'APPT_1', encounter_id: 'ENC_1' }
    const called = { ...waiting, status: 'ACCEPTED', called_at_ms: 1000 }
    const performed = { ...called, status: 'PERFORMED', performed_at_ms: 2000 }
    expect(isExamCalled(waiting)).toBe(false)
    expect(isExamCalled(called)).toBe(true)
    expect(isExamCalled(performed)).toBe(false)
    expect(isExamPerformed(performed)).toBe(true)
    expect(shouldNotifyExamCall('EXAM_1', called)).toBe(true)
    expect(shouldNotifyExamCall('EXAM_1', called)).toBe(false)
  })
})
