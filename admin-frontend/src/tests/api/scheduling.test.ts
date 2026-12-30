import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  generateScheduleDraft,
  getDepartmentSchedule,
  getScheduleRevision,
  getScheduleRevisions,
  getScheduleWeek,
  getScheduleHistoryAnalysis,
  compareScheduleRevisions,
  publishSchedule,
  restoreScheduleRevision,
  saveScheduleDraft,
  splitCombinedScheduleDraft,
  schedulingTokenKey,
} from '@/api/scheduling'

const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))

vi.mock('axios', () => ({
  default: { create: () => client, isAxiosError: (error: { isAxiosError?: boolean }) => error.isAxiosError === true },
}))

const scope = { week_start: '2026-12-21', department: '全科' }
const headers = { Authorization: 'Bearer test-admin' }
const success = (data: unknown) => ({ data: { code: 0, msg: 'ok', request_id: 'test-request', data } })

describe('scheduling gateway contract', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.setItem(schedulingTokenKey, 'test-admin')
  })

  it('requests an overall week without a department and a department week with its own response shape', async () => {
    const overview = { schedules: [], issues: [] }
    const department = { schedule: null, issues: [] }
    client.get.mockResolvedValueOnce(success(overview)).mockResolvedValueOnce(success(department))

    await expect(getScheduleWeek(scope.week_start)).resolves.toEqual(overview)
    expect(client.get).toHaveBeenNthCalledWith(
      1, '/v1/admin/schedules', { headers, params: { week_start: scope.week_start } },
    )

    await expect(getDepartmentSchedule(scope)).resolves.toEqual(department)
    expect(client.get).toHaveBeenNthCalledWith(2, '/v1/admin/schedules', { headers, params: scope })
  })

  it('loads historical outpatient demand for an auditable scheduling forecast', async () => {
    const analysis = { history_weeks: 4, booked: 32, attended: 27, departments: [], recommendations: [] }
    client.get.mockResolvedValueOnce(success(analysis))

    await expect(getScheduleHistoryAnalysis(scope.week_start, 4)).resolves.toEqual(analysis)
    expect(client.get).toHaveBeenCalledWith('/v1/admin/schedules/analytics', {
      headers, params: { week_start: scope.week_start, history_weeks: 4 },
    })
  })

  it('keeps generation issues and sends the reviewed revision when saving and publishing', async () => {
    const issues = { schedule: null, issues: ['周三上午缺少可用医生'] }
    client.post.mockResolvedValueOnce(success(issues)).mockResolvedValueOnce(success({ schedule: {}, issues: [] }))
    client.put.mockResolvedValue(success({ schedule: {}, issues: [] }))
    const draft = { ...scope, candidate_doctor_ids: ['DOC_001'], rule_text: '每班十个号' }

    await expect(generateScheduleDraft(draft)).resolves.toEqual(issues)
    expect(client.post).toHaveBeenNthCalledWith(1, '/v1/admin/schedules/draft', draft, { headers })

    const slots = [{ doctor_id: 'DOC_001', date: '2026-12-23', time_slot: 'AM' as const, capacity: 10 }]
    await saveScheduleDraft({ ...scope, revision: 1, slots })
    expect(client.put).toHaveBeenCalledWith('/v1/admin/schedules/draft', { ...scope, revision: 1, slots }, { headers })

    await publishSchedule({ ...scope, revision: 2 })
    expect(client.post).toHaveBeenNthCalledWith(2, '/v1/admin/schedules/publish', { ...scope, revision: 2 }, { headers })
  })

  it('surfaces revision conflict details from non-success HTTP responses', async () => {
    client.put.mockRejectedValue({
      isAxiosError: true,
      response: { data: { code: 40901, msg: '本周排班已有新版本，请刷新后重试' } },
    })
    await expect(saveScheduleDraft({ ...scope, revision: 1, slots: [] })).rejects.toThrow('本周排班已有新版本')
  })

  it('sends locked assignments when generating a draft', async () => {
    const draft = {
      ...scope,
      candidate_doctor_ids: ['DOC_001'],
      rule_text: '周一上午安排一位医生',
      revision: 2,
      locked_assignments: [
        { doctor_id: 'DOC_001', date: '2026-12-21', time_slot: 'AM' as const, capacity: 12 },
      ],
    }
    client.post.mockResolvedValueOnce(success({ schedule: {}, issues: [] }))

    await generateScheduleDraft(draft)

    expect(client.post).toHaveBeenCalledWith('/v1/admin/schedules/draft', draft, { headers })
  })

  it('splits a global draft into independent department drafts using its plan revision', async () => {
    const request = { week_start: '2026-12-28', plan_revision: 3 }
    const response = { plan: { ...request, status: 'SPLIT' }, issues: [] }
    client.post.mockResolvedValueOnce(success(response))

    await expect(splitCombinedScheduleDraft(request)).resolves.toEqual(response)
    expect(client.post).toHaveBeenCalledWith('/v1/admin/schedules/combined/split', request, { headers })
  })

  it('loads revision history and snapshots, compares versions, and restores as a new revision', async () => {
    const history = { revisions: [{ revision: 2, status: 'DRAFT', created_at_ms: 1, created_by: 'admin' }] }
    const snapshot = { week_start: scope.week_start, department: scope.department, revision: 1 }
    const diff = { from_revision: 1, to_revision: 2, added: [], removed: [], changed: [] }
    const restored = { ...snapshot, revision: 3, status: 'DRAFT' }
    client.get.mockResolvedValueOnce(success(history))
      .mockResolvedValueOnce(success(snapshot))
      .mockResolvedValueOnce(success(diff))
    client.post.mockResolvedValueOnce(success(restored))

    await expect(getScheduleRevisions(scope)).resolves.toEqual(history)
    expect(client.get).toHaveBeenNthCalledWith(1, '/v1/admin/schedules/revisions', { headers, params: scope })

    await expect(getScheduleRevision({ ...scope, revision: 1 })).resolves.toEqual(snapshot)
    expect(client.get).toHaveBeenNthCalledWith(2, '/v1/admin/schedules/revisions/1', { headers, params: scope })

    const diffQuery = { ...scope, from_revision: 1, to_revision: 2 }
    await expect(compareScheduleRevisions(diffQuery)).resolves.toEqual(diff)
    expect(client.get).toHaveBeenNthCalledWith(3, '/v1/admin/schedules/diff', { headers, params: diffQuery })

    const restore = { ...scope, source_revision: 1, revision: 2 }
    await expect(restoreScheduleRevision(restore)).resolves.toEqual(restored)
    expect(client.post).toHaveBeenCalledWith('/v1/admin/schedules/restore', restore, { headers })
  })
})
