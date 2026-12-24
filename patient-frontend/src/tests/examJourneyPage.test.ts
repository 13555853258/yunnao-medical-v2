import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent } from 'vue'
const hooks = vi.hoisted(() => ({ show: undefined as undefined | (() => void), hide: undefined as undefined | (() => void), load: undefined as undefined | ((options:Record<string,string>)=>void) }))
vi.mock('@dcloudio/uni-app', () => ({ onShow: (fn: () => void) => { hooks.show = fn }, onLoad:(fn:(options:Record<string,string>)=>void)=>{hooks.load=fn},onHide:(fn:()=>void)=>{hooks.hide=fn} }))
vi.mock('@/features/indoor-navigation/IndoorNavigationView.vue', () => ({ default: defineComponent({ name: 'IndoorNavigation', props: ['examPosition', 'examProgress', 'simulationStarted', 'overlayOpen', 'simulationDisabled'], emits: ['restart-simulation'], template: '<div class="persistent-map" />' }) }))
vi.mock('@/features/exam-journey/api', () => ({ getJourney: vi.fn(), getExamPath: vi.fn(), taskAction: vi.fn(), startJourney: vi.fn(), replanJourney: vi.fn(), restartJourney:vi.fn() }))
import Page from '@/pages/exam-journey/index.vue'
import * as api from '@/features/exam-journey/api'
beforeEach(() => { vi.clearAllMocks(); vi.mocked(uni.getStorageSync).mockReturnValue('patient-session') })
describe('patient journey experience', () => {
  it('keeps map visible, bounds queue display, and requires a location for arrival', async () => {
    const current = { task_id: 'T1', exam_item_id: 'ITEM_CT', room_id: 'ct', exam_name:'后端新检查',room_name:'后端新检查室',floor:2,arrived_at_ms: null, estimated_wait_s: 300 }
    vi.mocked(api.getJourney).mockResolvedValue({ status: 'ACTIVE', current_location: 'lobby', current_location_name:'大厅', locations:[{id:'lobby',name:'大厅',floor:1,x:0,z:0},{id:'ct',name:'CT室',floor:2,x:1,z:1}], plan: { plan_id: 'P', revision: 1, navigation_cost_version: 'plan-v1', exam_sequence: [current] }, current_task: current, tasks: [{ task_id: 'T1', exam_item_id: 'ITEM_CT', exam_name:'CT检查', status: 'PENDING' }], queue: { location_id: 'ct', location_name:'CT室', waiting_count: 30, in_service_count: 1, my_position: null, entries: Array.from({ length: 30 }, (_, i) => ({ ticket: 'PRIVATE-' + i, status: 'WAITING', is_me: false })), updated_at_ms: Date.now() } })
    vi.mocked(api.getExamPath).mockResolvedValue({ points: [], steps: [], walking: 0 })
    const page = mount(Page)
    hooks.show?.(); await flushPromises()
    expect(api.getExamPath).toHaveBeenCalledWith('lobby', 'ct', 'plan-v1')
    const map = page.findComponent({ name: 'IndoorNavigation' })
    expect(map.exists()).toBe(true)
    expect(page.findAll('button').find(button => button.text() === '我已到达检查室')!.attributes('disabled')).toBeDefined()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(page.find('.persistent-map').exists()).toBe(true)
    expect(page.text()).toContain('30')
    expect(page.text()).toContain('后端新检查')
    expect(page.text()).toContain('后端新检查室')
    expect(page.text()).not.toContain('PRIVATE-')
    expect(page.findAll('input')).toHaveLength(0)
    expect(page.text()).toContain('返回首页')
    Object.assign(uni, { navigateTo: vi.fn() })
    const normal = page.findAll('button').find(button => button.text() === '常规导航')!
    await normal.trigger('tap')
    expect(uni.navigateTo).not.toHaveBeenCalled()
    expect(page.findComponent({name:'IndoorNavigation'}).exists()).toBe(true)
    await page.findAll('button').find(button=>button.text()==='检查导航')!.trigger('tap')
    await flushPromises()
    expect(page.find('.persistent-map').exists()).toBe(true)
    expect(page.text()).toContain('我已到达检查室')
    expect(page.findComponent({name:'IndoorNavigation'}).vm).toBe(map.vm)
    page.unmount()
  })
  it('requires an explicit origin and collapses the shared picker after choosing', async () => {
    const state = { status: 'EMPTY' as const, current_location: '', current_location_name: '', locations: [{id:'api-origin',name:'门诊服务台',floor:2,x:0,z:0}], plan: null, current_task: null, tasks: [{task_id:'T1',exam_item_id:'E1',exam_name:'检查',status:'PENDING' as const}], queue: null }
    vi.mocked(api.getJourney).mockResolvedValue(state)
    vi.mocked(api.startJourney).mockResolvedValue(state)
    const page = mount(Page); hooks.show?.(); await flushPromises()
    const startButton = () => page.findAll('button').find(button => button.text() === '安排检查路线')!
    expect(startButton().attributes('disabled')).toBeDefined()
    expect(page.find('.location-picker').exists()).toBe(false)
    await page.find('button.location').trigger('tap')
    await page.find('.location-result').trigger('tap')
    expect(page.find('.location-picker').exists()).toBe(false)
    expect(page.find('button.location').text()).toContain('门诊服务台 · 2楼')
    expect(startButton().attributes('disabled')).toBeUndefined()
    await startButton().trigger('tap'); await flushPromises()
    expect(api.startJourney).toHaveBeenCalledWith('api-origin')
    page.unmount()
  })
  it('keeps map mounted when no pending examinations exist', async () => {
    vi.mocked(api.getJourney).mockResolvedValue({ status: 'EMPTY', current_location: '', current_location_name:'', locations:[], plan: null, current_task: null, tasks: [], queue: null })
    const page = mount(Page); hooks.show?.(); await flushPromises()
    expect(page.find('.persistent-map').exists()).toBe(true)
    expect(page.text()).toContain('暂时没有待检查项目')
    page.unmount()
  })
  it('opens normal mode directly and switches content without pushing another page',async()=>{
    Object.assign(uni,{navigateTo:vi.fn()})
    vi.mocked(api.getJourney).mockResolvedValue({status:'EMPTY',current_location:'',current_location_name:'',locations:[],plan:null,current_task:null,tasks:[],queue:null})
    const page=mount(Page)
    hooks.load?.({mode:'normal'});hooks.show?.();await flushPromises()
    const map=page.findComponent({name:'IndoorNavigation'})
    const button=()=>page.findAll('button').find(button=>button.text()==='常规导航')!
    expect(button().classes()).toContain('current-navigation')
    expect(api.getJourney).not.toHaveBeenCalled()
    await page.findAll('button').find(button=>button.text()==='检查导航')!.trigger('tap');await flushPromises()
    expect(api.getJourney).toHaveBeenCalledOnce()
    expect(page.findComponent({name:'IndoorNavigation'}).vm).toBe(map.vm)
    expect(uni.navigateTo).not.toHaveBeenCalled()
    page.unmount()
  })

  it('restarts only after confirmation and only when the backend allows it',async()=>{
    const state={status:'EMPTY' as const,can_restart:true,current_location:'',current_location_name:'',locations:[],plan:null,current_task:null,tasks:[],queue:null}
    vi.mocked(api.getJourney).mockResolvedValue(state);vi.mocked(api.restartJourney).mockResolvedValue(state)
    const modal=vi.fn();Object.assign(uni,{showModal:modal})
    const page=mount(Page);hooks.show?.();await flushPromises()
    const restart=page.findAll('button').find(button=>button.text()==='重新开始')!
    expect(restart.exists()).toBe(true)
    await restart.trigger('tap')
    expect(api.restartJourney).not.toHaveBeenCalled()
    modal.mock.calls[0][0].success({confirm:false});await flushPromises()
    expect(api.restartJourney).not.toHaveBeenCalled()
    await restart.trigger('tap');modal.mock.calls[1][0].success({confirm:true});await flushPromises()
    expect(api.restartJourney).toHaveBeenCalledOnce()
    expect(page.find('.persistent-map').exists()).toBe(true)
    page.unmount()
  })

})

describe('location checked arrival and queue entry', () => {
  function state(arrived = false) {
    const current = { task_id: 'T1', exam_item_id: 'CT', room_id: 'ct', exam_name: 'CT检查', room_name: 'CT室', floor: 1, arrived_at_ms: arrived ? 100 : null, estimated_wait_s: 300 }
    return { status: 'ACTIVE' as const, current_location: 'lobby', current_location_name: '大厅',
      locations: [{ id: 'lobby', name: '大厅', floor: 1, x: 0, z: 0 }, { id: 'ct', name: 'CT室', floor: 1, x: 10, z: 0 }],
      plan: { plan_id: 'P', revision: 1, exam_sequence: [current] }, current_task: current,
      tasks: [{ task_id: 'T1', exam_item_id: 'CT', exam_name: 'CT检查', status: 'PENDING' }],
      queue: { location_id: 'ct', location_name: 'CT室', waiting_count: arrived ? 4 : 3, in_service_count: 1, my_position: arrived ? 4 : null, entries: [], updated_at_ms: 100 },
    }
  }
  const path = { points: [{ floor: 1, x: 0, z: 0 }, { floor: 1, x: 10, z: 0 }], steps: [{ kind: 'walk' as const, from: 1, to: 1, name: 'CT室', distance: 10, endIndex: 1 }], walking: 10 }
  const button = (page: ReturnType<typeof mount>, text: string) => page.findAll('button').find(button => button.text() === text)!
  async function open() {
    const page = mount(Page)
    hooks.show?.(); await flushPromises()
    return page
  }
  async function begin(page: ReturnType<typeof mount>) {
    page.findComponent({ name: 'IndoorNavigation' }).vm.$emit('restart-simulation')
    await flushPromises()
  }
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(api.getJourney).mockResolvedValue(state())
    vi.mocked(api.getExamPath).mockResolvedValue(path)
    vi.mocked(api.taskAction).mockResolvedValue(state(true))
  })
  afterEach(() => { vi.useRealTimers() })

  it('waits for start even after refresh, hiding, and switching navigation tabs', async () => {
    const page = await open(), map = page.findComponent({ name: 'IndoorNavigation' })
    await vi.advanceTimersByTimeAsync(20000)
    expect(map.props('examPosition')).toEqual(path.points[0])
    expect(map.props('simulationStarted')).toBe(false)
    expect(map.props('examProgress')).toBe(0)
    expect(page.find('[role="dialog"]').exists()).toBe(false)
    expect(button(page, '我已到达检查室').attributes('disabled')).toBeDefined()
    hooks.hide?.(); hooks.show?.(); await flushPromises()
    await button(page, '刷新进度').trigger('tap'); await flushPromises()
    await button(page, '常规导航').trigger('tap')
    await button(page, '检查导航').trigger('tap'); await flushPromises()
    await vi.advanceTimersByTimeAsync(20000)
    expect(map.props('examPosition')).toEqual(path.points[0])
    expect(map.props('simulationStarted')).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    await begin(page)
    expect(map.props('simulationStarted')).toBe(true)
    await vi.advanceTimersByTimeAsync(2500)
    expect(map.props('examPosition').x).toBeCloseTo(5)
    page.unmount()
  })

  it('moves after start, keeps progress in sync, reminds once, and rechecks manual check-in after a detour', async () => {
    const page = await open(), map = page.findComponent({ name: 'IndoorNavigation' })
    expect(button(page, '我已到达检查室').attributes('disabled')).toBeDefined()
    await begin(page)
    await vi.advanceTimersByTimeAsync(2500)
    expect(map.props('examPosition')).toMatchObject({ floor: 1, z: 0 })
    expect(map.props('examPosition').x).toBeCloseTo(5)
    expect(map.props('examProgress')).toBeCloseTo(.5)
    await vi.advanceTimersByTimeAsync(2500)
    expect(page.find('[role="dialog"]').exists()).toBe(true)
    expect(map.props('overlayOpen')).toBe(true)
    expect(api.taskAction).not.toHaveBeenCalled()
    await button(page, '稍后再说').trigger('tap')
    expect(map.props('overlayOpen')).toBe(false)
    await button(page, '模拟离开').trigger('tap')
    expect(page.text()).toContain('尚未到达')
    expect(button(page, '我已到达检查室').attributes('disabled')).toBeDefined()
    await button(page, '我已到达检查室').trigger('tap')
    expect(api.taskAction).not.toHaveBeenCalled()
    await button(page, '返回检查室').trigger('tap')
    expect(page.find('[role="dialog"]').exists()).toBe(false)
    expect(button(page, '我已到达检查室').attributes('disabled')).toBeUndefined()
    await button(page, '我已到达检查室').trigger('tap'); await flushPromises()
    expect(api.taskAction).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'arrivals', expect.any(String))
    expect(page.text()).toContain('已到达 / 候诊中')
    expect(page.text()).toContain('第 4 位')
    expect(page.findAll('.number').map(number => number.text())).toEqual(['4', '1'])
    page.unmount()
  })

  it('uses the same validation for the reminder and blocks concurrent or repeated queue entry', async () => {
    const page = await open()
    await begin(page)
    await vi.advanceTimersByTimeAsync(5000)
    await button(page, '模拟离开').trigger('tap')
    expect(button(page, '签到入队').attributes('disabled')).toBeDefined()
    await button(page, '签到入队').trigger('tap')
    expect(api.taskAction).not.toHaveBeenCalled()
    await button(page, '返回检查室').trigger('tap')
    let finish!: (value: ReturnType<typeof state>) => void
    vi.mocked(api.taskAction).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    await button(page, '签到入队').trigger('tap')
    expect(api.taskAction).toHaveBeenCalledOnce()
    expect(page.find('[role="dialog"] button:last-child').attributes('disabled')).toBeDefined()
    await page.find('[role="dialog"] button:last-child').trigger('tap')
    await page.findAll('.panel button').find(button => button.text() === '处理中…')!.trigger('tap')
    expect(api.taskAction).toHaveBeenCalledOnce()
    finish(state(true)); await flushPromises()
    expect(page.find('[role="dialog"]').exists()).toBe(false)
    expect(page.text()).toContain('候诊中')
    expect(page.findAll('button').some(button => button.text() === '我已到达检查室')).toBe(false)
    page.unmount()
  })

  it('replays on click without repeating the reminder and pauses when the page hides', async () => {
    const page = await open(), map = page.findComponent({ name: 'IndoorNavigation' })
    await begin(page)
    await vi.advanceTimersByTimeAsync(5000)
    await button(page, '稍后再说').trigger('tap')
    map.vm.$emit('restart-simulation'); await flushPromises()
    expect(map.props('examPosition')).toEqual(path.points[0])
    expect(button(page, '我已到达检查室').attributes('disabled')).toBeDefined()
    await vi.advanceTimersByTimeAsync(1000)
    hooks.hide?.(); await flushPromises()
    const position = map.props('examPosition')
    await vi.advanceTimersByTimeAsync(5000)
    expect(map.props('examPosition')).toEqual(position)
    hooks.show?.(); await flushPromises()
    await vi.advanceTimersByTimeAsync(5000)
    expect(map.props('examProgress')).toBe(1)
    expect(page.find('[role="dialog"]').exists()).toBe(false)
    expect(uni.setStorageSync).toHaveBeenCalledExactlyOnceWith('exam-arrival-reminder:P:T1', true)
    page.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps the request id for a failed check-in retry and restores an already queued task', async () => {
    const page = await open()
    await begin(page)
    await vi.advanceTimersByTimeAsync(5000)
    vi.mocked(api.taskAction).mockRejectedValueOnce(new Error('网络异常'))
    await button(page, '签到入队').trigger('tap'); await flushPromises()
    expect(page.text()).toContain('网络异常')
    await button(page, '签到入队').trigger('tap'); await flushPromises()
    expect(vi.mocked(api.taskAction).mock.calls[0][2]).toBe(vi.mocked(api.taskAction).mock.calls[1][2])
    page.unmount()
    vi.mocked(api.getJourney).mockResolvedValue(state(true))
    const restored = await open()
    expect(restored.text()).toContain('第 4 位')
    expect(restored.find('[role="dialog"]').exists()).toBe(false)
    expect(restored.findComponent({ name: 'IndoorNavigation' }).props('examPosition')).toMatchObject(path.points[1])
    expect(api.taskAction).toHaveBeenCalledTimes(2)
    restored.unmount()
  })
})
