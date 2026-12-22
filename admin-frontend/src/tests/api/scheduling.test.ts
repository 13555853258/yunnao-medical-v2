import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  generateScheduleDraft,
  getDepartmentSchedule,
  getScheduleWeek,
  publishSchedule,
  saveScheduleDraft,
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
})
