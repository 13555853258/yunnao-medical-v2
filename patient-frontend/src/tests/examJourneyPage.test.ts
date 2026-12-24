import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent } from 'vue'
const hooks = vi.hoisted(() => ({ show: undefined as undefined | (() => void), load: undefined as undefined | ((options:Record<string,string>)=>void) }))
vi.mock('@dcloudio/uni-app', () => ({ onShow: (fn: () => void) => { hooks.show = fn }, onLoad:(fn:(options:Record<string,string>)=>void)=>{hooks.load=fn},onHide:vi.fn() }))
vi.mock('@/features/indoor-navigation/IndoorNavigationView.vue', () => ({ default: defineComponent({ name: 'IndoorNavigation', emits: ['simulation-ended'], template: '<div class="persistent-map" />' }) }))
vi.mock('@/features/exam-journey/api', () => ({ getJourney: vi.fn(), getExamPath: vi.fn(), taskAction: vi.fn(), startJourney: vi.fn(), replanJourney: vi.fn(), restartJourney:vi.fn() }))
import Page from '@/pages/exam-journey/index.vue'
import * as api from '@/features/exam-journey/api'
beforeEach(() => { vi.clearAllMocks(); vi.mocked(uni.getStorageSync).mockReturnValue('patient-session') })
describe('patient journey experience', () => {
  it('keeps map visible, bounds queue display, and does not report arrival at simulation end', async () => {
    const current = { task_id: 'T1', exam_item_id: 'ITEM_CT', room_id: 'ct', exam_name:'后端新检查',room_name:'后端新检查室',floor:2,arrived_at_ms: null, estimated_wait_s: 300 }
    vi.mocked(api.getJourney).mockResolvedValue({ status: 'ACTIVE', current_location: 'lobby', current_location_name:'大厅', locations:[{id:'lobby',name:'大厅',floor:1,x:0,z:0},{id:'ct',name:'CT室',floor:2,x:1,z:1}], plan: { plan_id: 'P', revision: 1, navigation_cost_version: 'plan-v1', exam_sequence: [current] }, current_task: current, tasks: [{ task_id: 'T1', exam_item_id: 'ITEM_CT', exam_name:'CT检查', status: 'PENDING' }], queue: { location_id: 'ct', location_name:'CT室', waiting_count: 30, in_service_count: 1, my_position: null, entries: Array.from({ length: 30 }, (_, i) => ({ ticket: 'PRIVATE-' + i, status: 'WAITING', is_me: false })), updated_at_ms: Date.now() } })
    vi.mocked(api.getExamPath).mockResolvedValue({ points: [], steps: [], walking: 0 })
    const page = mount(Page)
    hooks.show?.(); await flushPromises()
    expect(api.getExamPath).toHaveBeenCalledWith('lobby', 'ct', 'plan-v1')
    const map = page.findComponent({ name: 'IndoorNavigation' })
    expect(map.exists()).toBe(true)
    map.vm.$emit('simulation-ended'); await flushPromises()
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
