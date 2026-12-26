import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getQaQualityOverview } from '@/api/qa-quality'
import { schedulingTokenKey } from '@/api/scheduling'

const client = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('axios', () => ({
  default: {
    create: () => client,
    isAxiosError: (error: { isAxiosError?: boolean }) => error.isAxiosError === true,
  },
}))

describe('QA quality gateway contract', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.setItem(schedulingTokenKey, 'test-admin')
  })

  it('loads an overview for a half-open week interval with the admin token', async () => {
    const overview = {
      period: { from: '2026-12-14', to: '2026-12-21' },
      summary: { total_questions: 7, unresolved_questions: 2, unresolved_rate: 0.2857, assistance_requests: 1, triage_recommendations: 3 },
      common_questions: [],
      unresolved_questions: [],
      assistance_trend: [],
      department_recommendations: [{
        department: '全科',
        recommendation_count: 3,
        booking_count: 2,
        completed_visit_count: 2,
        patient_feedback_count: 2,
        patient_suitable_rate: 0.5,
      }],
    }
    client.get.mockResolvedValueOnce({ data: { code: 0, msg: 'ok', data: overview } })

    await expect(getQaQualityOverview('2026-12-14', '2026-12-21')).resolves.toEqual(overview)
    expect(client.get).toHaveBeenCalledWith('/v1/admin/qa-quality/overview', {
      headers: { Authorization: 'Bearer test-admin' },
      params: { from: '2026-12-14', to: '2026-12-21' },
    })
  })

  it('shows the gateway message for an unsuccessful API reply', async () => {
    client.get.mockResolvedValueOnce({ data: { code: 50001, msg: '统计服务不可用', data: null } })
    await expect(getQaQualityOverview('2026-12-14', '2026-12-20')).rejects.toThrow('统计服务不可用')
  })
})
