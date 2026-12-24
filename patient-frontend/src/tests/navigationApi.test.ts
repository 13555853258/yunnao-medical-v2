import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getNavigationLocations, getNavigationPath } from '@/features/indoor-navigation/api'
import { getExamPath } from '@/features/exam-journey/api'
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(uni.request).mockImplementation(options => {
    options.success?.({ statusCode: 200, data: { code: 0, data: { points: [], steps: [], walking: 0 } }, header: {}, cookies: [] })
    return {} as ReturnType<typeof uni.request>
  })
})
describe('live navigation contract', () => {
  it('loads the backend directory and sends mode and cost version for ordinary routes', async () => {
    await getNavigationLocations()
    expect(vi.mocked(uni.request).mock.calls[0][0].url).toContain('/navigation/locations')
    await getNavigationPath('new origin', 'new target', 'cost/v2', 'elevator')
    const url = vi.mocked(uni.request).mock.calls[1][0].url
    expect(url).toContain('from=new%20origin&to=new%20target')
    expect(url).toContain('travel_mode=elevator&navigation_cost_version=cost%2Fv2')
  })
  it('uses the same live adapter for examination routes', async () => {
    expect(getExamPath).toBe(getNavigationPath)
    await getExamPath('origin', 'target', 'plan-version')
    expect(vi.mocked(uni.request).mock.calls[0][0].url).toContain('travel_mode=auto&navigation_cost_version=plan-version')
  })
  it('does not fall back to mock routing when the API fails', async () => {
    vi.mocked(uni.request).mockImplementation(options => {
      options.fail?.({ errMsg: 'offline' })
      return {} as ReturnType<typeof uni.request>
    })
    await expect(getNavigationPath('origin', 'target', 'v1')).rejects.toThrow('无法连接网关')
  })
})
