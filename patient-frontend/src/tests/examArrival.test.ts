import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { arriveAtLocation, validateDemoArrivalLocation } from '@/features/exam-journey/arrival'
import { getExamOrder, getJourney, taskAction, type Journey } from '@/features/exam-journey/api'
vi.mock('@/features/exam-journey/api', async original => ({ ...await original<typeof import('@/features/exam-journey/api')>(), getJourney: vi.fn(), getExamOrder: vi.fn(), taskAction: vi.fn() }))

function state(): Journey {
  const task = { task_id: 'EXAM_1', room_id: 'blood', room_name: '采血处', source_system: 'outpatient', arrived_at_ms: null }
  return { status: 'ACTIVE', current_location: 'lobby', current_location_name: '大厅', locations: [{ id: 'blood', name: '采血处', floor: 1, x: 0, z: 0 }, { id: 'ct', name: 'CT室', floor: 2, x: 0, z: 0 }], plan: { plan_id: 'PLAN_1', revision: 1, exam_sequence: [task] }, current_task: task, tasks: [{ ...task, status: 'PENDING' }], queue: null }
}
beforeEach(() => {
  vi.resetAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-25T01:00:00Z'))
  vi.mocked(getJourney).mockResolvedValue(state())
  vi.mocked(getExamOrder).mockResolvedValue({ status: 'PAID', called_at_ms: null, performed_at_ms: null, appointment_id: 'APPT_1', encounter_id: 'ENC_1' })
  vi.mocked(taskAction).mockResolvedValue({ ...state(), current_task: { ...state().current_task!, arrived_at_ms: 100 } })
})
afterEach(() => vi.useRealTimers())
describe('检查扫码提交防线', () => {
  it('演示扫码仅校验当前地点，不依赖后端报到接口', () => {
    const demo = { ...state(), current_task: { ...state().current_task!, task_id: 'EXAM_DEMO_1', is_demo: true } }
    expect(() => validateDemoArrivalLocation(demo, 'blood')).not.toThrow()
    expect(() => validateDemoArrivalLocation(demo, 'ct')).toThrow('您扫描的是 CT室，当前应先前往 采血处')
    expect(() => validateDemoArrivalLocation(demo, 'https://example.com')).toThrow('无效的地点二维码')
    expect(taskAction).not.toHaveBeenCalled()
    expect(getJourney).not.toHaveBeenCalled()
  })

  it('准确匹配后使用刷新后的方案和同一请求编号提交', async () => {
    const result = await arriveAtLocation(state(), 'blood', 'REQ_1', () => true)
    expect(taskAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ plan: expect.objectContaining({ revision: 1 }) }), 'arrivals', 'REQ_1')
    expect(result.current_task?.arrived_at_ms).toBe(100)
    expect(getExamOrder).toHaveBeenCalledWith('EXAM_1')
  })
  it.each(['plan', 'revision', 'task', 'room'])('扫码期间 %s 改变必须重扫', async field => {
    const latest = state()
    if (field === 'plan') latest.plan!.plan_id = 'PLAN_2'
    if (field === 'revision') latest.plan!.revision = 2
    if (field === 'task') latest.current_task!.task_id = 'EXAM_2'
    if (field === 'room') latest.current_task!.room_id = 'ct'
    vi.mocked(getJourney).mockResolvedValue(latest)
    await expect(arriveAtLocation(state(), 'blood', 'REQ_1', () => true)).rejects.toThrow('检查安排已更新')
    expect(taskAction).not.toHaveBeenCalled()
  })
  it.each(['UNPAID', 'ACCEPTED', 'PERFORMED', 'CANCELLED'])('正式检查 %s 不可报到', async status => {
    vi.mocked(getExamOrder).mockResolvedValue({ status, called_at_ms: null, performed_at_ms: null, appointment_id: 'A', encounter_id: 'E' })
    await expect(arriveAtLocation(state(), 'blood', 'R', () => true)).rejects.toThrow('当前检查尚不可')
    expect(taskAction).not.toHaveBeenCalled()
  })
  it('地点不匹配展示真实地点名', async () => {
    await expect(arriveAtLocation(state(), 'ct', 'R', () => true)).rejects.toThrow('您扫描的是 CT室，当前应先前往 采血处')
    expect(taskAction).not.toHaveBeenCalled()
  })
  it('过期登录、方案查询失败或关闭时间不能放行', async () => {
    await expect(arriveAtLocation(state(), 'blood', 'R', () => false)).rejects.toThrow('登录信息')
    vi.mocked(getJourney).mockRejectedValueOnce(new Error('离线'))
    await expect(arriveAtLocation(state(), 'blood', 'R', () => true)).rejects.toThrow('离线')
    vi.setSystemTime(new Date('2026-12-25T09:00:00Z'))
    await expect(arriveAtLocation(state(), 'blood', 'R', () => true)).rejects.toThrow('08:00—17:00')
    expect(taskAction).not.toHaveBeenCalled()
  })
  it('已报到重复扫描只查状态，不再次入队，闭院也保留候检', async () => {
    const arrived = { ...state(), current_task: { ...state().current_task!, arrived_at_ms: 100 } }
    vi.mocked(getJourney).mockResolvedValue(arrived)
    vi.setSystemTime(new Date('2026-12-25T09:00:00Z'))
    expect(await arriveAtLocation(state(), 'blood', 'R', () => true)).toBe(arrived)
    expect(taskAction).not.toHaveBeenCalled()
  })
  it('提交超时先查，已入队即恢复；否则保留失败不伪造成功', async () => {
    vi.mocked(taskAction).mockRejectedValue(new Error('提交超时'))
    vi.mocked(getJourney).mockResolvedValueOnce(state()).mockResolvedValueOnce({ ...state(), current_task: { ...state().current_task!, arrived_at_ms: 100 } })
    expect((await arriveAtLocation(state(), 'blood', 'R', () => true)).current_task?.arrived_at_ms).toBe(100)
    await expect(arriveAtLocation(state(), 'blood', 'R', () => true)).rejects.toThrow('提交超时')
  })
})
