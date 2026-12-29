import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent } from 'vue'
const mapActions = vi.hoisted(() => ({ setDestination: vi.fn(() => true), setOrigin: vi.fn(() => true), openDestinationPicker: vi.fn(), openOriginPicker: vi.fn(), planRoute: vi.fn() }))
const hooks = vi.hoisted(() => ({ show: undefined as undefined | (() => void), hide: undefined as undefined | (() => void), load: undefined as undefined | ((options:Record<string,string>)=>void) }))
vi.mock('@dcloudio/uni-app', () => ({ onShow: (fn: () => void) => { hooks.show = fn }, onLoad:(fn:(options:Record<string,string>)=>void)=>{hooks.load=fn},onHide:(fn:()=>void)=>{hooks.hide=fn} }))
vi.mock('@/features/indoor-navigation/IndoorNavigationView.vue', () => ({ default: defineComponent({ name: 'IndoorNavigation', props: ['embedded', 'examRoute', 'examPosition', 'examProgress', 'simulationStarted', 'overlayOpen', 'simulationDisabled', 'examStart', 'examTarget', 'examLocations', 'examStartName', 'examTargetName'], emits: ['simulation-ended', 'restart-simulation', 'selection-change'], setup(_props, { expose }) { expose(mapActions) }, template: '<div class="persistent-map" />' }) }))
vi.mock('@/features/exam-journey/api', async importOriginal => {
  const actual = await importOriginal<typeof import('@/features/exam-journey/api')>()
  return {
    ...actual,
    getJourney: vi.fn(),
    getExamOrder: vi.fn(),
    getAppointmentQueue: vi.fn(),
    getExamPath: vi.fn(),
    taskAction: vi.fn(),
    startJourney: vi.fn(),
    replanJourney: vi.fn(),
    restartJourney: vi.fn(),
  }
})
vi.mock('@/features/indoor-navigation/api', () => ({ getNavigationLocations: vi.fn(), getNavigationPath: vi.fn() }))
vi.mock('@/api/patient-visit-guidance', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/patient-visit-guidance')>(),
  getAppointmentQueue: vi.fn(),
}))
vi.mock('@/utils/queue-events', () => ({ subscribeToQueueCalls: vi.fn(() => () => {}) }))
vi.mock('@/features/indoor-navigation/VoiceDestinationInput.vue', () => ({ default: defineComponent({ name: 'VoiceDestinationInput', props: ['context', 'disabled', 'startId', 'targetId'], emits: ['select', 'origin', 'route', 'manual', 'auth-expired'], template: '<div class="voice-input" />' }) }))
import Page from '@/pages/exam-journey/index.vue'
import * as api from '@/features/exam-journey/api'
import * as navigationApi from '@/features/indoor-navigation/api'
import { getAppointmentQueue, type AppointmentQueue } from '@/api/patient-visit-guidance'
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-25T01:00:00Z'))
  Object.assign(uni, { pageScrollTo: vi.fn(), showModal: vi.fn(), getSystemInfoSync: () => ({ platform: 'ios' }) })
  mapActions.setDestination.mockReturnValue(true)
  mapActions.setOrigin.mockReturnValue(true)
  vi.mocked(uni.getStorageSync).mockReturnValue('patient-session')
  vi.mocked(api.getExamOrder).mockResolvedValue({
    status: 'PAID', called_at_ms: null, performed_at_ms: null,
    appointment_id: 'APPT_1', encounter_id: 'ENC_1',
  })
  vi.mocked(api.getAppointmentQueue).mockResolvedValue({
    location_id: 'DOC_1', location_name: '呼吸内科诊室',
  })
})
afterEach(() => { vi.useRealTimers() })
describe('patient journey experience', () => {
  it('waits for laboratory completion and displays the next room queue', async () => {
    const current = { task_id:'EXAM_1',exam_item_id:'CBC',source_system:'outpatient',room_id:'blood',room_name:'采血处',arrived_at_ms:1 }
    const nextTask = { task_id:'EXAM_2',exam_item_id:'ct',source_system:'outpatient',room_id:'ct',room_name:'CT室',arrived_at_ms:null }
    const active = { status:'ACTIVE' as const,current_location:'blood',current_location_name:'采血处',locations:[],plan:{plan_id:'P',revision:1,exam_sequence:[current,nextTask]},current_task:current,tasks:[{...current,status:'PENDING' as const},{...nextTask,status:'PENDING' as const}],queue:{location_id:'blood',location_name:'采血处',waiting_count:2,in_service_count:0,my_position:2,entries:[],updated_at_ms:1} }
    vi.mocked(api.getJourney).mockResolvedValue(active)
    vi.mocked(api.getExamPath).mockResolvedValue({points:[],steps:[],walking:0})
    const progressed = {...active,current_task:nextTask,plan:{...active.plan,revision:2,exam_sequence:[nextTask]},tasks:[{...current,status:'COMPLETED'}, {...nextTask,status:'PENDING'}],queue:{location_id:'ct',location_name:'CT室',waiting_count:7,in_service_count:0,my_position:null,entries:[],updated_at_ms:2}}
    vi.mocked(uni.showModal).mockImplementation(options => { options?.success?.({confirm:true,cancel:false}); return undefined as any })
    const page = mount(Page); hooks.show?.(); await flushPromises()
    expect(page.text()).toContain('候检')
    expect(page.text()).not.toContain('我已做完，确认完成')
    vi.mocked(api.getJourney).mockResolvedValue(progressed as api.Journey)
    await vi.advanceTimersByTimeAsync(5000); await flushPromises()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(api.getExamPath).toHaveBeenLastCalledWith('blood','ct',undefined)
    expect(page.text()).not.toContain('我已做完，确认完成')
    const queue = page.find('.queue-card')
    expect(queue.text()).toContain('候检队列')
    expect(queue.text()).toContain('CT室')
    expect(queue.text()).toContain('7')
    expect(queue.text()).toContain('您尚未报到')
    expect(queue.text()).not.toContain('我的候检位置')
    page.unmount()
  })
  it('keeps map visible, bounds queue display, requires a location for arrival, and does not report arrival at simulation end', async () => {
    const current = { task_id: 'T1', exam_item_id: 'ITEM_CT', room_id: 'ct', exam_name:'后端新检查',room_name:'后端新检查室',floor:2,arrived_at_ms: null, estimated_wait_s: 300 }
    vi.mocked(api.getJourney).mockResolvedValue({ status: 'ACTIVE', current_location: 'lobby', current_location_name:'大厅', locations:[{id:'lobby',name:'大厅',floor:1,x:0,z:0},{id:'ct',name:'CT室',floor:2,x:1,z:1}], plan: { plan_id: 'P', revision: 1, navigation_cost_version: 'plan-v1', exam_sequence: [current] }, current_task: current, tasks: [{ task_id: 'T1', exam_item_id: 'ITEM_CT', exam_name:'CT检查', status: 'PENDING' }], queue: { location_id: 'ct', location_name:'CT室', waiting_count: 30, in_service_count: 1, my_position: null, entries: Array.from({ length: 30 }, (_, i) => ({ ticket: 'PRIVATE-' + i, status: 'WAITING', is_me: false })), updated_at_ms: Date.now() } })
    vi.mocked(api.getExamPath).mockResolvedValue({ points: [], steps: [], walking: 0 })
    const page = mount(Page)
    hooks.show?.(); await flushPromises()
    expect(api.getExamPath).toHaveBeenCalledWith('lobby', 'ct', 'plan-v1')
    const map = page.findComponent({ name: 'IndoorNavigation' })
    expect(map.exists()).toBe(true)
    expect(page.findAll('button').find(button => button.text() === '我已到达，扫码报到')!.attributes('disabled')).toBeUndefined()
    map.vm.$emit('simulation-ended'); await flushPromises()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(page.find('.persistent-map').exists()).toBe(true)
    expect(page.text()).not.toContain('PRIVATE-')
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
    expect(page.text()).toContain('我已到达，扫码报到')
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
    expect(page.find('button.location').text()).toContain('门诊服务台')
    expect(page.find('button.location').text()).toContain('2楼')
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

  it('restarts into a page-local demo, simulates each report and reloads backend state after leaving',async()=>{
    vi.setSystemTime(new Date('2026-12-25T18:00:00+08:00'))
    const first={task_id:'EXAM_DEMO_CT',source_system:'triage-demo',is_formal:false,is_demo:true,exam_item_id:'CT',room_id:'ct'}
    const second={task_id:'EXAM_DEMO_US',source_system:'triage-demo',is_formal:false,is_demo:true,exam_item_id:'US',room_id:'us'}
    const demo={status:'ACTIVE' as const,can_restart:true,current_location:'lobby',current_location_name:'大厅',locations:[{id:'lobby',name:'大厅',floor:1,x:0,z:0},{id:'ct',name:'CT室',floor:1,x:1,z:1},{id:'us',name:'超声室',floor:2,x:2,z:2}],plan:{plan_id:'DEMO',revision:1,exam_sequence:[first,second]},current_task:{...first,exam_name:'CT检查',room_name:'CT室'},tasks:[{...first,exam_name:'CT检查',status:'COMPLETED'},{...second,exam_name:'超声检查',status:'PENDING'}],queue:null}
    const live={...demo,can_restart:false,current_task:{...first,exam_name:'CT检查',room_name:'CT室',arrived_at_ms:null},tasks:[{...first,exam_name:'CT检查',status:'PENDING'},{...second,exam_name:'超声检查',status:'PENDING'}]}
    vi.mocked(api.getJourney).mockResolvedValueOnce(demo).mockResolvedValue(live)
    vi.mocked(api.getExamPath).mockResolvedValue({points:[],steps:[],walking:0})
    const modal=vi.fn();Object.assign(uni,{showModal:modal})
    const page=mount(Page);hooks.show?.();await flushPromises()
    const restart=page.findAll('button').find(button=>button.text()==='重新开始')!
    expect(restart.exists()).toBe(true)
    await restart.trigger('tap')
    expect(api.restartJourney).not.toHaveBeenCalled()
    modal.mock.calls[0][0].success({confirm:false});await flushPromises()
    expect(api.restartJourney).not.toHaveBeenCalled()
    await restart.trigger('tap');modal.mock.calls[1][0].success({confirm:true});await flushPromises()
    expect(api.restartJourney).not.toHaveBeenCalled()
    expect(page.text()).toContain('演示模式')
    await page.findAll('button').find(button=>button.text()==='演示报到')!.trigger('tap');await flushPromises()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(uni.chooseImage).not.toHaveBeenCalled()
    expect(uni.showModal).toHaveBeenCalledWith(expect.objectContaining({ title: '演示报到成功', showCancel: false }))
    expect(page.text()).toContain('演示报到成功')
    expect(page.text()).toContain('下一站导航：超声检查')
    expect(page.text()).not.toContain('已加入')
    expect(page.findComponent({name:'AppointmentQueueCard'}).exists()).toBe(false)
    await page.findAll('button').find(button=>button.text()==='模拟到达下一站')!.trigger('tap');await flushPromises()
    await page.findAll('button').find(button=>button.text()==='演示报到')!.trigger('tap');await flushPromises()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(page.text()).toContain('演示路线已完成')
    hooks.hide?.();hooks.show?.();await flushPromises()
    expect(page.text()).not.toContain('演示模式')
    expect(page.text()).toContain('前往检查室')
    expect(page.find('.persistent-map').exists()).toBe(true)
    page.unmount()
  })

  it('waits for the laboratory on formal tasks, hides reset and completion, then offers return navigation',async()=>{
    vi.useFakeTimers()
    const task={task_id:'EXAM_1',source_system:'outpatient',is_formal:true,is_demo:false,exam_item_id:'CBC',room_id:'blood',estimated_wait_s:120}
    const active={status:'ACTIVE' as const,can_restart:true,current_location:'lobby',current_location_name:'大厅',locations:[{id:'lobby',name:'大厅',floor:1,x:0,z:0},{id:'blood',name:'采血处',floor:1,x:1,z:1}],plan:{plan_id:'P',revision:1,exam_sequence:[task]},current_task:{...task,exam_name:'血常规',room_name:'采血处',floor:1},tasks:[{task_id:'EXAM_1',source_system:'outpatient',is_formal:true,is_demo:false,exam_item_id:'CBC',exam_name:'血常规',status:'PENDING'}],queue:null}
    const completed={...active,status:'COMPLETED' as const,current_task:null,tasks:[{task_id:'EXAM_1',exam_item_id:'CBC',exam_name:'血常规',status:'COMPLETED'}]}
    vi.mocked(api.getJourney).mockResolvedValueOnce(active).mockResolvedValueOnce(active).mockResolvedValue(completed)
    vi.mocked(api.getExamOrder)
      .mockResolvedValueOnce({status:'PAID',called_at_ms:null,performed_at_ms:null,appointment_id:'APPT_1',encounter_id:'ENC_1'})
      .mockResolvedValue({status:'PERFORMED',called_at_ms:1000,performed_at_ms:2000,appointment_id:'APPT_1',encounter_id:'ENC_1'})
    vi.mocked(api.getExamPath).mockResolvedValue({points:[],steps:[],walking:0})
    const page=mount(Page);hooks.show?.();await flushPromises()
    expect(page.text()).toContain('前往检查室')
    expect(page.text()).toContain('我已到达，扫码报到')
    expect(page.text()).not.toContain('已到达检验区域')
    expect(page.text()).not.toContain('我已完成这项检查')
    expect(page.text()).not.toContain('重新开始')
    await vi.advanceTimersByTimeAsync(5000);await flushPromises()
    expect(page.text()).toContain('本次检查采样已完成')
    expect(page.text()).toContain('回诊导航')
    expect(api.getAppointmentQueue).toHaveBeenCalledWith('APPT_1')
    expect(page.text()).toContain('请按医嘱安排后续就诊')
    page.unmount()
  })

  it('reminds a called formal task that has not arrived and still allows arrival',async()=>{
    const task={task_id:'EXAM_CALLED',source_system:'outpatient',is_formal:true,is_demo:false,exam_item_id:'CBC',room_id:'blood'}
    vi.mocked(api.getJourney).mockResolvedValue({status:'ACTIVE',current_location:'lobby',current_location_name:'大厅',locations:[],plan:{plan_id:'P',revision:1,exam_sequence:[task]},current_task:{...task,exam_name:'血常规',room_name:'采血处',floor:1,arrived_at_ms:null},tasks:[{task_id:'EXAM_CALLED',source_system:'outpatient',is_formal:true,is_demo:false,exam_item_id:'CBC',exam_name:'血常规',status:'PENDING'}],queue:null})
    vi.mocked(api.getExamOrder).mockResolvedValue({status:'PAID',called_at_ms:1000,performed_at_ms:null,appointment_id:'APPT_1',encounter_id:'ENC_1'})
    vi.mocked(api.getExamPath).mockResolvedValue({points:[],steps:[],walking:0})
    Object.assign(uni, { navigateTo: vi.fn() })
    const page=mount(Page);hooks.show?.();await flushPromises()
    const dialog = page.get('.exam-call-dialog')
    expect(dialog.text()).toContain('可以检查了')
    expect(dialog.text()).toContain('检查地点：采血处')
    await dialog.get('.exam-call-close').trigger('tap')
    expect(uni.navigateTo).not.toHaveBeenCalled()
    expect(page.text()).toContain('检验科已叫号')
    expect(page.text()).toContain('我已到达，扫码报到')
    expect(page.text()).not.toContain('我已完成这项检查')
    page.unmount()
  })

  it('shows in progress once the laboratory accepts the order and keeps polling until return navigation',async()=>{
    vi.useFakeTimers()
    const task={task_id:'EXAM_ACCEPTED',source_system:'outpatient',is_formal:true,is_demo:false,exam_item_id:'CBC',room_id:'blood'}
    const active={status:'ACTIVE' as const,can_restart:true,current_location:'lobby',current_location_name:'大厅',locations:[{id:'lobby',name:'大厅',floor:1,x:0,z:0},{id:'blood',name:'采血处',floor:1,x:1,z:1}],plan:{plan_id:'P',revision:1,exam_sequence:[task]},current_task:{...task,exam_name:'血常规',room_name:'采血处',floor:1,arrived_at_ms:1000},tasks:[{task_id:'EXAM_ACCEPTED',source_system:'outpatient',is_formal:true,is_demo:false,exam_item_id:'CBC',exam_name:'血常规',status:'ACCEPTED'}],queue:{location_id:'blood',location_name:'采血处',waiting_count:3,in_service_count:1,my_position:null,entries:[],updated_at_ms:1}}
    const completed={...active,status:'COMPLETED' as const,current_task:null,tasks:[{task_id:'EXAM_ACCEPTED',exam_item_id:'CBC',exam_name:'血常规',status:'COMPLETED'}],return_location_id:'DOC_1',return_location_name:'呼吸内科诊室'}
    vi.mocked(api.getJourney).mockResolvedValueOnce(active).mockResolvedValueOnce(active).mockResolvedValue(completed)
    vi.mocked(api.getExamOrder)
      .mockResolvedValueOnce({status:'ACCEPTED',called_at_ms:1000,performed_at_ms:null,appointment_id:'APPT_1',encounter_id:'ENC_1'})
      .mockResolvedValue({status:'PERFORMED',called_at_ms:1000,performed_at_ms:2000,appointment_id:'APPT_1',encounter_id:'ENC_1'})
    vi.mocked(api.getExamPath).mockResolvedValue({points:[],steps:[],walking:0})
    const page=mount(Page);hooks.show?.();await flushPromises()
    expect(page.text()).toContain('科室已受理')
    expect(page.text()).not.toContain('等待检验科叫号')
    expect(page.text()).not.toContain('已到达检查区域')
    expect(page.text()).not.toContain('我已到达，扫码报到')
    expect(page.text()).not.toContain('候检位置更新中')
    expect(page.text()).not.toContain('检验科已叫号')
    expect(page.find('.exam-call-dialog').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(5000);await flushPromises()
    expect(api.getExamOrder).toHaveBeenCalledWith('EXAM_ACCEPTED')
    expect(page.text()).toContain('请按医嘱安排后续就诊')
    expect(page.text()).toContain('回诊导航')
    page.unmount()
  })

  it('keeps return navigation for a completed formal journey without tasks and hides reset',async()=>{
    vi.mocked(api.getJourney).mockResolvedValue({status:'COMPLETED',can_restart:true,current_location:'lobby',current_location_name:'大厅',return_location_id:'DOC_1',return_location_name:'呼吸内科诊室',locations:[],plan:null,current_task:null,tasks:[],queue:null})
    vi.mocked(navigationApi.getNavigationLocations).mockResolvedValue({locations:[{id:'DOC_1',name:'呼吸内科诊室',floor:1,x:1,z:1}],navigation_cost_version:'nav-v1'})
    const page=mount(Page);hooks.show?.();await flushPromises()
    expect(page.text()).toContain('请按医嘱安排后续就诊')
    expect(page.text()).toContain('回诊导航')
    expect(page.text()).not.toContain('重新开始')
    await page.findAll('button').find(button => button.text() === '回诊导航')!.trigger('tap')
    await flushPromises()
    expect(page.findComponent({ name: 'VoiceDestinationInput' }).props('context')).toBe('normal')
    expect(uni.pageScrollTo).toHaveBeenCalledWith({ selector: '#normal-target-panel', duration: 300 })
    page.unmount()
  })

  it('shows a dismissible check notice without changing the existing route or replaying navigation',async()=>{
    vi.useFakeTimers()
    const task={task_id:'EXAM_1',source_system:'outpatient',is_formal:true,is_demo:false,exam_item_id:'CBC',room_id:'blood',estimated_wait_s:120}
    const nextTask={task_id:'EXAM_NEXT',exam_item_id:'CT',room_id:'ct',exam_name:'CT检查',status:'PENDING'}
    const journey={status:'ACTIVE' as const,current_location:'blood',current_location_name:'采血处',locations:[],plan:{plan_id:'P',revision:1,exam_sequence:[task,nextTask]},current_task:{...task,exam_name:'血常规',room_name:'采血处',floor:1,arrived_at_ms:800},tasks:[{...task,exam_name:'血常规',status:'ARRIVED'},nextTask],queue:{location_id:'blood',location_name:'采血处',waiting_count:3,in_service_count:1,my_position:2,entries:[],updated_at_ms:1}}
    vi.mocked(api.getJourney).mockResolvedValue(journey)
    vi.mocked(api.getExamOrder)
      .mockResolvedValueOnce({status:'PAID',called_at_ms:null,performed_at_ms:null,appointment_id:'APPT_1',encounter_id:'ENC_1'})
      .mockResolvedValue({status:'PAID',called_at_ms:1000,performed_at_ms:null,appointment_id:'APPT_1',encounter_id:'ENC_1'})
    vi.mocked(api.getExamPath).mockResolvedValue({points:[{floor:1,x:3,z:2}],steps:[],walking:0})
    Object.assign(uni, { navigateTo: vi.fn() })
    const page=mount(Page);hooks.show?.();await flushPromises()
    expect(api.getExamPath).toHaveBeenCalledWith('blood', 'ct', undefined)
    expect(page.find('.exam-call-dialog').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(5000);await flushPromises()
    expect(api.getExamOrder).toHaveBeenCalledWith('EXAM_1')
    const dialog = page.get('.exam-call-dialog')
    expect(dialog.text()).toContain('可以检查了')
    expect(dialog.text()).toContain('血常规已叫号')
    expect(dialog.text()).toContain('检查地点：采血处')
    expect(dialog.text()).not.toContain('开始导航')
    const map = page.findComponent({ name: 'IndoorNavigation' })
    expect(map.props('overlayOpen')).toBe(true)
    await vi.advanceTimersByTimeAsync(10000);await flushPromises()
    expect(page.find('.exam-call-dialog').exists()).toBe(true)
    await dialog.get('.exam-call-close').trigger('tap')
    await vi.advanceTimersByTimeAsync(5000);await flushPromises()
    expect(page.find('.exam-call-dialog').exists()).toBe(false)
    expect(map.props('overlayOpen')).toBe(false)
    expect(map.props('examTarget')).toBe('ct')
    expect(map.props('simulationStarted')).toBe(false)
    expect(api.getExamPath).toHaveBeenCalledTimes(1)
    expect(uni.navigateTo).not.toHaveBeenCalled()
    expect(uni.pageScrollTo).not.toHaveBeenCalled()
    expect(api.replanJourney).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })

  it('does not treat triage-demo tasks as formal laboratory orders',async()=>{
    const task={task_id:'EXAM_DEMO_CT',source_system:'triage-demo',is_formal:false,is_demo:true,room_id:'ct'}
    vi.mocked(api.getJourney).mockResolvedValue({status:'ACTIVE',current_location:'lobby',current_location_name:'大厅',locations:[{id:'ct',name:'CT室',floor:2,x:0,z:0}],plan:{plan_id:'P',revision:1,exam_sequence:[task]},current_task:{...task,exam_name:'演示 CT',room_name:'CT室'},tasks:[task],queue:null})
    vi.mocked(api.getExamPath).mockResolvedValue({points:[],steps:[],walking:0})
    const page=mount(Page);hooks.show?.();await flushPromises()
    expect(api.getExamOrder).not.toHaveBeenCalled()
    expect(page.text()).toContain('我已到达，扫码报到')
    expect(page.text()).not.toContain('等待检验科叫号')
    page.unmount()
  })

  it('uses the examination order appointment id and queue location when opening a completed journey',async()=>{
    const task={task_id:'EXAM_1',source_system:'outpatient',is_formal:true,is_demo:false}
    vi.mocked(api.getJourney).mockResolvedValue({status:'COMPLETED',current_location:'lobby',current_location_name:'大厅',locations:[],plan:null,current_task:null,tasks:[{...task,status:'COMPLETED'}],queue:null})
    vi.mocked(api.getExamOrder).mockResolvedValue({status:'PERFORMED',called_at_ms:1000,performed_at_ms:2000,appointment_id:'APPT_9',encounter_id:'ENC_9'})
    vi.mocked(api.getAppointmentQueue).mockResolvedValue({location_id:'DOC_9',location_name:'原诊室'})
    const page=mount(Page);hooks.show?.();await flushPromises();await flushPromises()
    expect(api.getExamOrder).toHaveBeenCalledWith('EXAM_1')
    expect(api.getAppointmentQueue).toHaveBeenCalledWith('APPT_9')
    expect(page.text()).toContain('回诊导航')
    page.unmount()
  })

  it('plays the next station from the completed examination room without choosing an origin again',async()=>{
    vi.useFakeTimers()
    const first={task_id:'EXAM_1',source_system:'outpatient',is_formal:true,room_id:'ct',exam_name:'CT检查',room_name:'CT室',arrived_at_ms:800}
    const second={task_id:'EXAM_2',source_system:'outpatient',is_formal:true,room_id:'ultrasound',exam_name:'超声检查',room_name:'超声室',arrived_at_ms:null}
    const locations=[{id:'ct',name:'CT室',floor:2,x:0,z:0},{id:'ultrasound',name:'超声室',floor:2,x:8,z:0}]
    const initial={status:'ACTIVE' as const,current_location:'ct',current_location_name:'CT室',locations,plan:{plan_id:'P',revision:1,exam_sequence:[first,second]},current_task:first,tasks:[{...first,status:'PENDING'},{...second,status:'PENDING'}],queue:null}
    const advanced={...initial,plan:{plan_id:'P',revision:2,exam_sequence:[second]},current_task:second,tasks:[{...first,status:'COMPLETED'},{...second,status:'PENDING'}]}
    vi.mocked(api.getJourney).mockResolvedValueOnce(initial).mockResolvedValueOnce(initial).mockResolvedValue(advanced)
    vi.mocked(api.getExamOrder)
      .mockResolvedValueOnce({status:'PAID',called_at_ms:null,performed_at_ms:null,appointment_id:'APPT_1',encounter_id:'ENC_1'})
      .mockResolvedValueOnce({status:'PERFORMED',called_at_ms:1000,performed_at_ms:2000,appointment_id:'APPT_1',encounter_id:'ENC_1'})
      .mockResolvedValue({status:'PAID',called_at_ms:null,performed_at_ms:null,appointment_id:'APPT_1',encounter_id:'ENC_1'})
    vi.mocked(api.getExamPath).mockResolvedValue({points:locations,steps:[{kind:'walk',from:2,to:2,name:'超声室',distance:8,endIndex:1}],walking:8})
    const page=mount(Page);hooks.show?.();await flushPromises()
    await vi.advanceTimersByTimeAsync(5000);await flushPromises()
    expect(api.getExamOrder).toHaveBeenCalledWith('EXAM_2')
    expect(api.getExamPath).toHaveBeenLastCalledWith('ct','ultrasound',undefined)
    const map = page.findComponent({ name: 'IndoorNavigation' })
    expect(map.props()).toMatchObject({ examStart: 'ct', examTarget: 'ultrasound', simulationStarted: false })
    map.vm.$emit('restart-simulation'); await flushPromises()
    expect(map.props('simulationStarted')).toBe(true)
    expect(page.find('.location-picker').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(2500); await flushPromises()
    expect(map.props('examProgress')).toBeGreaterThan(0)
    expect(map.props('examProgress')).toBeLessThan(1)
    await vi.advanceTimersByTimeAsync(2500); await flushPromises()
    expect(uni.showModal).toHaveBeenCalledWith(expect.objectContaining({ title: '路线演示已结束' }))
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })

  it('prompts for check-in when the next examination is in the same room', async () => {
    const task={task_id:'EXAM_LIVER',source_system:'outpatient',is_formal:true,room_id:'blood',exam_name:'肝功能',room_name:'采血处',arrived_at_ms:null}
    const location={id:'blood',name:'采血处',floor:1,x:0,z:0}
    vi.mocked(api.getJourney).mockResolvedValue({status:'ACTIVE',current_location:'blood',current_location_name:'采血处',locations:[location],plan:{plan_id:'P',revision:3,exam_sequence:[task]},current_task:task,tasks:[task],queue:null})
    vi.mocked(api.getExamPath).mockResolvedValue({points:[location],steps:[],walking:0})
    const page=mount(Page); hooks.show?.(); await flushPromises()
    const map = page.findComponent({ name: 'IndoorNavigation' })
    expect(map.props('examProgress')).toBe(1)
    expect(uni.showModal).not.toHaveBeenCalled()
    map.vm.$emit('restart-simulation'); await flushPromises()
    expect(uni.showModal).toHaveBeenCalledWith(expect.objectContaining({ title: '路线演示已结束' }))
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })

  it('supports a normal-mode return target without loading the examination journey',async()=>{
    vi.mocked(navigationApi.getNavigationLocations).mockResolvedValue({locations:[{id:'lobby',name:'大厅',floor:1,x:0,z:0},{id:'demo-1-10',name:'呼吸内科诊室',floor:1,x:10,z:0}],navigation_cost_version:'nav-v2'})
    vi.mocked(navigationApi.getNavigationPath).mockResolvedValue({points:[{floor:1,x:0,z:0},{floor:1,x:10,z:0}],steps:[{kind:'walk',from:1,to:1,name:'呼吸内科诊室',distance:10,endIndex:1}],walking:10})
    const page=mount(Page)
    hooks.load?.({mode:'normal',target:'demo-1-10'});hooks.show?.();await flushPromises()
    expect(api.getJourney).not.toHaveBeenCalled()
    expect(page.text()).toContain('回诊导航')
    expect(page.text()).toContain('呼吸内科诊室')
    await page.find('button.location').trigger('tap')
    await page.find('.location-result').trigger('tap')
    await flushPromises()
    expect(navigationApi.getNavigationPath).not.toHaveBeenCalled()
    expect(uni.pageScrollTo).not.toHaveBeenCalled()
    await page.findAll('button').find(button => button.text() === '规划回诊路线')!.trigger('tap')
    await flushPromises()
    expect(navigationApi.getNavigationPath).toHaveBeenCalledWith('lobby','demo-1-10','nav-v2')
    expect(page.text()).toContain('当前位置：大厅')
    expect(uni.pageScrollTo).toHaveBeenCalledWith({ selector: '#journey-navigation-map', duration: 300 })
    const map = page.findComponent({ name: 'IndoorNavigation' })
    expect(map.props('simulationDisabled')).toBe(false)
    map.vm.$emit('restart-simulation'); await flushPromises()
    expect(map.props('simulationStarted')).toBe(true)
    await vi.advanceTimersByTimeAsync(500)
    await flushPromises()
    expect(map.props('examProgress')).toBeGreaterThan(0)
    expect(api.startJourney).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })

  it.each([false, true])('starts the appointment route and keeps the call visible (called before arrival: %s)', async earlyCall => {
    let queue: AppointmentQueue = {
      appointment_id: 'APPT_1', queue_no: 'A003', current_no: 'A001', ahead_count: 2,
      estimated_minutes: 5, queue_status: 'WAITING', called_at_ms: null,
      location_id: 'demo-1-10', location_name: '呼吸内科诊室',
    }
    vi.mocked(getAppointmentQueue).mockImplementation(async () => queue)
    vi.mocked(navigationApi.getNavigationLocations).mockResolvedValue({
      locations: [
        { id: 'lobby', name: '门诊大厅', floor: 1, x: 0, z: 0 },
        { id: 'demo-1-10', name: '呼吸内科诊室', floor: 1, x: 10, z: 0 },
      ],
      navigation_cost_version: 'nav-v2',
    })
    vi.mocked(navigationApi.getNavigationPath).mockResolvedValue({
      points: [{ floor: 1, x: 0, z: 0 }, { floor: 1, x: 10, z: 0 }],
      steps: [{ kind: 'walk', from: 1, to: 1, name: '呼吸内科诊室', distance: 10, endIndex: 1 }],
      walking: 40,
    })
    const page = mount(Page)
    hooks.load?.({ mode: 'normal', target: 'demo-1-10', appointmentId: 'APPT_1' })
    hooks.show?.()
    await flushPromises()
    expect(navigationApi.getNavigationPath).toHaveBeenCalledWith('lobby', 'demo-1-10', 'nav-v2')
    expect(page.text()).toContain('就诊导航')
    const map = page.findComponent({ name: 'IndoorNavigation' })
    expect(map.props('simulationStarted')).toBe(true)
    expect(page.find('.queue-dialog').exists()).toBe(false)
    if (earlyCall) {
      queue = { ...queue, queue_status: 'CALLED', called_at_ms: Date.now(), ahead_count: 0 }
      await vi.advanceTimersByTimeAsync(5100)
      expect(map.props('examProgress')).toBeLessThan(1)
    } else {
      await vi.advanceTimersByTimeAsync(12100)
      expect(map.props('examProgress')).toBe(1)
      expect(page.get('.queue-dialog').text()).toContain('前面还有 2 人')
      queue = { ...queue, queue_status: 'CALLED', called_at_ms: Date.now(), ahead_count: 0 }
      await vi.advanceTimersByTimeAsync(5000)
    }
    expect(map.props('overlayOpen')).toBe(true)
    expect(page.get('.queue-dialog').text()).toContain('可以就诊')
    await vi.advanceTimersByTimeAsync(15000)
    expect(page.get('.queue-dialog').text()).toContain('可以就诊')
    await page.get('.queue-dialog-close').trigger('tap')
    await vi.advanceTimersByTimeAsync(5000)
    expect(page.find('.queue-dialog').exists()).toBe(false)
    expect(map.props('overlayOpen')).toBe(false)
    expect(api.getJourney).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })

  it('keeps ordinary navigation usable when the return target service is unavailable',async()=>{
    vi.mocked(navigationApi.getNavigationLocations).mockRejectedValue(new Error('offline'))
    const page=mount(Page)
    hooks.load?.({mode:'normal',target:'demo-1-10'});hooks.show?.();await flushPromises()
    expect(page.text()).toContain('回诊导航服务暂不可用')
    expect(page.find('.persistent-map').exists()).toBe(true)
    expect(api.getJourney).not.toHaveBeenCalled()
    page.unmount()
  })

})

describe('扫码报到与路线演示分离', () => {
  function state(arrived = false) {
    const current = { task_id: 'T1', room_id: 'ct', exam_name: 'CT检查', room_name: 'CT室', arrived_at_ms: arrived ? 100 : null }
    return { status: 'ACTIVE' as const, current_location: 'lobby', current_location_name: '大厅',
      locations: [{ id: 'lobby', name: '大厅', floor: 1, x: 0, z: 0 }, { id: 'ct', name: 'CT室', floor: 1, x: 10, z: 0 }],
      plan: { plan_id: 'P', revision: 1, exam_sequence: [current] }, current_task: current,
      tasks: [{ task_id: 'T1', exam_name: 'CT检查', status: 'PENDING' }],
      queue: { location_id: 'ct', location_name: 'CT室', waiting_count: 4, in_service_count: 1, my_position: arrived ? 4 : null, entries: [] },
    }
  }
  const path = { points: [{ floor: 1, x: 0, z: 0 }, { floor: 1, x: 10, z: 0 }], steps: [], walking: 10 }
  const button = (page: ReturnType<typeof mount>, text: string) => page.findAll('button').find(button => button.text() === text)!
  const scanner = vi.fn()
  const imagePicker = vi.fn()
  async function open() { const page = mount(Page); hooks.show?.(); await flushPromises(); return page }
  beforeEach(() => {
    Object.assign(uni, { scanCode: scanner, chooseImage: imagePicker })
    scanner.mockReset().mockImplementation(options => options.success({ result: 'ct' }))
    imagePicker.mockReset().mockImplementation(options => options.success({ tempFilePaths: ['demo.jpg'], tempFiles: [] }))
    vi.mocked(api.getJourney).mockResolvedValue(state())
    vi.mocked(api.getExamPath).mockResolvedValue(path)
    vi.mocked(api.taskAction).mockResolvedValue(state(true))
  })
  it('无需播放或模拟到达即可扫码，同一次操作锁定并展示真实候检位置', async () => {
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(scanner).toHaveBeenCalledOnce()
    expect(api.taskAction).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'arrivals', expect.any(String))
    expect(page.text()).toContain('第 4 位')
    expect(page.text()).not.toContain('暂不可用')
    expect(page.text()).not.toContain('我已完成这项检查')
    expect(page.text()).not.toContain('我已到达，扫码报到')
    page.unmount()
  })
  it('报到成功后保留当前候检队列，并把路线切到下一项', async () => {
    const before = {
      ...state(),
      navigation_cost_version: 'nav-v3',
      locations: [...state().locations, { id: 'us', name: '超声检查', floor: 2, x: 20, z: 0 }],
      plan: { plan_id: 'P1', revision: 1, navigation_cost_version: 'nav-v1', exam_sequence: [
        { task_id: 'T1', exam_item_id: 'CT', room_id: 'ct' },
        { task_id: 'T2', exam_item_id: 'US', room_id: 'us' },
      ] },
      tasks: [
        { task_id: 'T1', exam_item_id: 'CT', exam_name: 'CT检查', status: 'PENDING' },
        { task_id: 'T2', exam_item_id: 'US', exam_name: '超声检查', status: 'PENDING' },
      ],
    }
    const arrived = { ...before, current_task: { ...before.current_task!, arrived_at_ms: 1234 } }
    vi.mocked(api.getJourney).mockResolvedValue(before)
    vi.mocked(api.taskAction).mockResolvedValue(arrived)
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(api.taskAction).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'arrivals', expect.any(String))
    expect(uni.showToast).toHaveBeenCalledWith({ title: '报到成功' })
    expect(page.text()).toContain('报到成功，已加入CT室候检队列')
    expect(page.text()).toContain('下一站导航：超声检查')
    expect(page.text()).toContain('CT室候检中')
    expect(page.find('.destination').text()).toBe('超声检查')
    expect(page.text()).toContain('超声检查下一站导航')
    expect(page.text()).not.toContain('当前号')
    expect(page.text()).not.toContain('前方人数')
    expect(page.text()).not.toContain('预计等待')
    expect(page.findComponent({ name: 'IndoorNavigation' }).props('examTarget')).toBe('us')
    expect(api.getExamPath).toHaveBeenLastCalledWith('ct', 'us', 'nav-v3')
    page.findComponent({ name: 'IndoorNavigation' }).vm.$emit('restart-simulation')
    await flushPromises()
    expect(page.findComponent({ name: 'IndoorNavigation' }).props('simulationStarted')).toBe(true)
    expect(page.findAll('button').some(item => item.text() === '我已到达，扫码报到')).toBe(false)
    page.unmount()
  })
  it('地图升级后已报到的患者保留候检位置，不再用旧计划请求同地点路线', async () => {
    const arrived = { ...state(true), current_location: 'ct', navigation_cost_version: 'nav-v3',
      plan: { ...state(true).plan, navigation_cost_version: 'nav-v1' } }
    vi.mocked(api.getJourney).mockResolvedValue(arrived)
    vi.mocked(api.getExamPath).mockRejectedValue(new Error('导航成本版本已变更'))
    const page = await open()
    await vi.advanceTimersByTimeAsync(5000); await flushPromises()
    expect(api.getExamPath).not.toHaveBeenCalled()
    expect(api.replanJourney).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(page.text()).toContain('第 4 位')
    expect(page.text()).not.toContain('地图路线暂不可用')
    expect(page.findComponent({ name: 'IndoorNavigation' }).props('examRoute').points).toEqual([arrived.locations[1]])
    page.unmount()
  })
  it.each(['devtools', 'windows'])('电脑端打开图片选择器后按当前地点模拟扫码报到 (%s)', async platform => {
    Object.assign(uni, { getSystemInfoSync: () => ({ platform }) })
    const page = await open()
    const desktopButton = button(page, '我已到达，扫码报到')
    expect(desktopButton.exists()).toBe(true)
    await desktopButton.trigger('tap'); await flushPromises()
    expect(uni.showModal).not.toHaveBeenCalled()
    expect(imagePicker).toHaveBeenCalledOnce()
    expect(api.taskAction).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'arrivals', expect.any(String))
    expect(uni.showToast).toHaveBeenCalledWith({ title: '报到成功' })
    expect(page.text()).toContain('第 4 位')
    expect(page.text()).not.toContain('我已到达，扫码报到')
    page.unmount()
  })
  it('电脑端取消图片选择器也按当前地点调用后端报到', async () => {
    Object.assign(uni, { getSystemInfoSync: () => ({ platform: 'windows' }) })
    imagePicker.mockImplementation(options => options.fail({ errMsg: 'chooseImage:fail cancel' }))
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(imagePicker).toHaveBeenCalledOnce()
    expect(api.taskAction).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'arrivals', expect.any(String))
    expect(uni.showToast).toHaveBeenCalledWith({ title: '报到成功' })
    page.unmount()
  })
  it('电脑端关闭图片选择器触发 complete 时也继续报到', async () => {
    Object.assign(uni, { getSystemInfoSync: () => ({ platform: 'devtools' }) })
    imagePicker.mockImplementation(options => options.complete?.({ errMsg: 'chooseImage:fail cancel' }))
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap')
    expect(button(page, '正在处理…').exists()).toBe(true)
    await flushPromises()
    expect(api.taskAction).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'arrivals', expect.any(String))
    expect(uni.showToast).toHaveBeenCalledWith({ title: '报到成功' })
    page.unmount()
  })
  it('电脑端图片选择器期间触发页面隐藏，关闭后仍提交报到', async () => {
    Object.assign(uni, { getSystemInfoSync: () => ({ platform: 'devtools' }) })
    let picker: any
    imagePicker.mockImplementation(options => { picker = options })
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    hooks.hide?.()
    picker.fail({ errMsg: 'chooseImage:fail cancel' })
    await flushPromises()
    expect(api.taskAction).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'arrivals', expect.any(String))
    expect(uni.showToast).toHaveBeenCalledWith({ title: '报到成功' })
    vi.mocked(api.getJourney).mockResolvedValue(state(true))
    hooks.show?.(); await flushPromises()
    expect(page.text()).toContain('报到成功')
    page.unmount()
  })
  it('电脑模拟报到窗口关闭时说明原因，不会静默无响应', async () => {
    vi.setSystemTime(new Date('2026-12-25T17:00:00+08:00'))
    Object.assign(uni, { getSystemInfoSync: () => ({ platform: 'devtools' }) })
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(page.text()).toContain('检查自助报到开放时间为 08:00—17:00')
    expect(scanner).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })
  async function playToEnd(page: ReturnType<typeof mount>) {
    await button(page, '确认从大厅出发').trigger('tap'); await flushPromises()
    page.findComponent({ name: 'IndoorNavigation' }).vm.$emit('restart-simulation'); await flushPromises()
    await vi.advanceTimersByTimeAsync(5000); await flushPromises()
  }
  it('播放结束只询问，确认后才打开摄像头，扫码正确才提交报到', async () => {
    const page = await open()
    await playToEnd(page)
    expect(page.text()).toContain('路线演示已结束')
    const modal = vi.mocked(uni.showModal)
    expect(modal).toHaveBeenCalledOnce()
    expect(modal.mock.calls[0][0]).toMatchObject({ title: '路线演示已结束', confirmText: '扫码报到', cancelText: '稍后再扫' })
    expect(modal.mock.calls[0][0]?.content).toContain('路线演示不代表实际到达')
    expect(scanner).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(page.findComponent({ name: 'IndoorNavigation' }).props('overlayOpen')).toBe(true)
    modal.mock.calls[0][0]?.success?.({ confirm: true, cancel: false, errMsg: 'showModal:ok' })
    await flushPromises()
    expect(scanner).toHaveBeenCalledOnce()
    expect(api.taskAction).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'arrivals', expect.any(String))
    expect(page.text()).toContain('第 4 位')
    page.unmount()
  })
  it('稍后再扫不打开相机、不报到，同次播放刷新也不重复提醒，仍可直接扫码', async () => {
    const page = await open()
    await playToEnd(page)
    vi.mocked(uni.showModal).mock.calls[0][0]?.success?.({ confirm: false, cancel: true, errMsg: 'showModal:ok' })
    await flushPromises()
    expect(scanner).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10000); await flushPromises()
    expect(uni.showModal).toHaveBeenCalledOnce()
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(scanner).toHaveBeenCalledOnce()
    expect(api.taskAction).toHaveBeenCalledOnce()
    page.unmount()
  })
  it('重新播放后可再次询问，播放或弹窗期间页面隐藏后不再扫码', async () => {
    const page = await open()
    await playToEnd(page)
    vi.mocked(uni.showModal).mock.calls[0][0]?.success?.({ confirm: false, cancel: true, errMsg: 'showModal:ok' })
    page.findComponent({ name: 'IndoorNavigation' }).vm.$emit('restart-simulation'); await flushPromises()
    await vi.advanceTimersByTimeAsync(5000); await flushPromises()
    expect(uni.showModal).toHaveBeenCalledTimes(2)
    hooks.hide?.()
    vi.mocked(uni.showModal).mock.calls[1][0]?.success?.({ confirm: true, cancel: false, errMsg: 'showModal:ok' })
    await flushPromises()
    expect(scanner).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    const calls = vi.mocked(api.getJourney).mock.calls.length
    await vi.advanceTimersByTimeAsync(10000)
    expect(api.getJourney).toHaveBeenCalledTimes(calls)
    page.unmount(); expect(vi.getTimerCount()).toBe(0)
  })
  it('弹窗期间切换账号后确认不扫描或提交旧任务', async () => {
    const page = await open()
    await playToEnd(page)
    vi.mocked(uni.getStorageSync).mockReturnValue('another-patient')
    vi.mocked(uni.showModal).mock.calls[0][0]?.success?.({ confirm: true, cancel: false, errMsg: 'showModal:ok' })
    await flushPromises()
    expect(scanner).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })
  it('弹窗期间方案更新后确认要求重新核对，不扫描另一任务', async () => {
    const page = await open()
    await playToEnd(page)
    const updated = state(); updated.plan.revision = 2
    vi.mocked(api.getJourney).mockResolvedValue(updated)
    await vi.advanceTimersByTimeAsync(5000); await flushPromises()
    vi.mocked(uni.showModal).mock.calls[0][0]?.success?.({ confirm: true, cancel: false, errMsg: 'showModal:ok' })
    await flushPromises()
    expect(page.text()).toContain('检查安排已更新')
    expect(scanner).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })
  it('弹窗确认时已过报到窗口则提示现场处理，不打开相机', async () => {
    const page = await open()
    await playToEnd(page)
    vi.setSystemTime(new Date('2026-12-25T17:00:00+08:00'))
    vi.mocked(uni.showModal).mock.calls[0][0]?.success?.({ confirm: true, cancel: false, errMsg: 'showModal:ok' })
    await flushPromises()
    expect(page.text()).toContain('08:00—17:00')
    expect(scanner).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })
  it.each(['lobby', 'https://unrelated.example', ' ct '])('错误或无效扫码 %s 不提交', async content => {
    scanner.mockImplementation(options => options.success({ result: content }))
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(page.text()).toMatch(/当前应先前往|无效的地点二维码/)
    page.unmount()
  })
  it.each(['cancel', 'auth deny'])('扫码取消或权限失败 %s 不提交', async reason => {
    scanner.mockImplementation(options => options.fail({ errMsg: reason }))
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(page.text()).toMatch(/已取消扫码|相机权限/)
    page.unmount()
  })
  it('移除演示扫码按钮，地图失败仍可直接真实扫码', async () => {
    vi.mocked(api.getExamPath).mockRejectedValue(new Error('map offline'))
    const page = await open()
    expect(page.text()).toContain('仍可扫码报到')
    expect(page.text()).not.toContain('演示扫码')
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(scanner).toHaveBeenCalledOnce()
    expect(api.taskAction).toHaveBeenCalledOnce()
    page.unmount()
  })
  it('扫码期间切换账号不提交旧任务', async () => {
    let finish!: (result: { result: string }) => void
    scanner.mockImplementation(options => { finish = options.success })
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap')
    vi.mocked(uni.getStorageSync).mockReturnValue('another-patient')
    finish({ result: 'ct' }); await flushPromises()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })
  it('重复点击不会并发入队，超时后先查询并复用请求编号重试', async () => {
    let finish!: (value: ReturnType<typeof state>) => void
    vi.mocked(api.taskAction).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const page = await open()
    await button(page, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(button(page, '正在提交报到…').attributes('disabled')).toBeDefined()
    expect(api.taskAction).toHaveBeenCalledOnce()
    finish(state(true)); await flushPromises()
    page.unmount()
    vi.mocked(api.taskAction).mockClear().mockRejectedValueOnce(new Error('网络超时'))
    const retryPage = await open()
    await button(retryPage, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    const id = vi.mocked(api.taskAction).mock.calls[0][2]
    expect(api.getJourney).toHaveBeenCalled()
    await button(retryPage, '我已到达，扫码报到').trigger('tap'); await flushPromises()
    expect(vi.mocked(api.taskAction).mock.calls[1][2]).toBe(id)
    retryPage.unmount()
  })
})

describe('voice destination navigation integration', () => {
  const directory = { locations: [{ id: 'voice-ct', name: 'CT检查', floor: 2, x: 1, z: 2 }], navigation_cost_version: 'voice-v3' }
  const empty = { status: 'EMPTY' as const, current_location: '', current_location_name: '', locations: [], plan: null, current_task: null, tasks: [], queue: null }
  it.each(['exam', 'normal'])('fills the normal planner from %s without remounting the map or planning a route', async mode => {
    vi.mocked(api.getJourney).mockResolvedValue(empty)
    const page = mount(Page)
    hooks.load?.({ mode }); hooks.show?.(); await flushPromises()
    const map = page.findComponent({ name: 'IndoorNavigation' })
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('select', 'voice-ct', directory)
    await flushPromises()
    expect(mapActions.setDestination).toHaveBeenCalledWith('voice-ct', directory, undefined)
    expect(page.findComponent({ name: 'IndoorNavigation' }).vm).toBe(map.vm)
    expect(map.props('embedded')).toBe(false)
    expect(page.text()).toContain('已选择：2楼 CT检查')
    expect(navigationApi.getNavigationPath).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(api.startJourney).not.toHaveBeenCalled()
    await page.findAll('button').find(button => button.text() === '检查导航')!.trigger('tap')
    await flushPromises()
    expect(page.findComponent({ name: 'IndoorNavigation' }).vm).toBe(map.vm)
    page.unmount()
  })
  it('exits return-to-clinic mode while preserving its selected origin', async () => {
    const locations = [...directory.locations, { id: 'return-room', name: '原诊室', floor: 1, x: 0, z: 0 }]
    vi.mocked(navigationApi.getNavigationLocations).mockResolvedValue({ ...directory, locations })
    const page = mount(Page)
    hooks.load?.({ mode: 'normal', target: 'return-room' }); hooks.show?.(); await flushPromises()
    await page.find('button.location').trigger('tap')
    await page.findAll('.location-result')[1].trigger('tap')
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('select', 'voice-ct', directory)
    await flushPromises()
    expect(mapActions.setDestination).toHaveBeenCalledWith('voice-ct', directory, 'return-room')
    expect(page.find('.normal-target-panel').exists()).toBe(false)
    expect(page.findComponent({ name: 'IndoorNavigation' }).props('embedded')).toBe(false)
    page.unmount()
  })
  it('does not fill a destination if the page hides before the mode transition finishes', async () => {
    const page = mount(Page); hooks.load?.({ mode: 'normal' })
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('select', 'voice-ct', directory)
    hooks.hide?.(); await flushPromises()
    expect(mapActions.setDestination).not.toHaveBeenCalled()
    page.unmount()
  })
  it('invalidates a pending return-location load when voice switches to an ordinary destination', async () => {
    let resolve!: (value: typeof directory) => void
    vi.mocked(navigationApi.getNavigationLocations).mockReturnValueOnce(new Promise(done => { resolve = done }))
    const page = mount(Page)
    hooks.load?.({ mode: 'normal', target: 'return-room' }); hooks.show?.(); await flushPromises()
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('select', 'voice-ct', directory)
    await flushPromises()
    resolve(directory); await flushPromises()
    expect(mapActions.setDestination).toHaveBeenCalledWith('voice-ct', directory, '')
    expect(page.find('.normal-target-panel').exists()).toBe(false)
    expect(page.findComponent({ name: 'IndoorNavigation' }).props('embedded')).toBe(false)
    expect(page.text()).not.toContain('暂未找到回诊目的地')
    page.unmount()
  })
  it('opens the normal destination picker for manual fallback', async () => {
    const page = mount(Page); hooks.load?.({ mode: 'normal' })
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('manual')
    await flushPromises()
    expect(mapActions.openDestinationPicker).toHaveBeenCalledOnce()
    expect(navigationApi.getNavigationPath).not.toHaveBeenCalled()
    page.unmount()
  })
})


describe('voice origin and confirmed route integration', () => {
  const directory = { locations: [
    { id: 'blood', name: '采血处', floor: 1, x: 0, z: 0 },
    { id: 'ct', name: 'CT检查', floor: 2, x: 2, z: 2 },
  ], navigation_cost_version: 'voice-pair-v1' }
  const pending = { status: 'EMPTY' as const, current_location: '', current_location_name: '', locations: directory.locations,
    plan: null, current_task: null, tasks: [{ task_id: 'T1', exam_item_id: 'E1', exam_name: 'CT检查', status: 'PENDING' }], queue: null }
  const task = { task_id: 'T1', exam_item_id: 'E1', exam_name: 'CT检查', room_id: 'ct', room_name: 'CT检查', floor: 2, estimated_wait_s: 0 }
  const active = { ...pending, status: 'ACTIVE' as const, current_location: 'ct', current_location_name: 'CT检查',
    plan: { plan_id: 'P1', revision: 1, exam_sequence: [task], navigation_cost_version: 'exam-v1' }, current_task: task }
  const examPath = { points: [{ floor: 1, x: 0, z: 0 }, { floor: 2, x: 2, z: 2 }], steps: [], walking: 10 }
  it('keeps the appointment clinic target until the patient taps plan, then scrolls to the map', async () => {
    const returnRoom = { id: 'return-room', name: '皮肤科诊室', floor: 1, x: 8, z: 8 }
    const locations = [...directory.locations, returnRoom]
    vi.mocked(navigationApi.getNavigationLocations).mockResolvedValue({ locations, navigation_cost_version: 'nav-v1' })
    vi.mocked(navigationApi.getNavigationPath).mockResolvedValue(examPath)
    const page = mount(Page)
    hooks.load?.({ mode: 'normal', target: returnRoom.id }); hooks.show?.(); await flushPromises()
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('origin', 'blood', { locations, navigation_cost_version: 'nav-v1' })
    await flushPromises()
    expect(page.find('.normal-target-panel').exists()).toBe(true)
    expect(page.text()).toContain('当前位置：采血处')
    expect(navigationApi.getNavigationPath).not.toHaveBeenCalled()
    expect(uni.pageScrollTo).not.toHaveBeenCalled()
    await page.findAll('button').find(button => button.text() === '规划回诊路线')!.trigger('tap')
    await flushPromises()
    expect(navigationApi.getNavigationPath).toHaveBeenCalledWith('blood', 'return-room', 'nav-v1')
    expect(uni.pageScrollTo).toHaveBeenCalledWith({ selector: '#journey-navigation-map', duration: 300 })
    page.unmount()
  })
  it('fills the examination origin while retaining the examination workflow and its destination', async () => {
    vi.mocked(api.getJourney).mockResolvedValue(pending)
    const page = mount(Page); hooks.show?.(); await flushPromises()
    const input = page.findComponent({ name: 'VoiceDestinationInput' })
    input.vm.$emit('origin', 'blood', directory); await flushPromises()
    expect(input.props('context')).toBe('exam')
    expect(input.props('startId')).toBe('blood')
    expect(input.props('targetId')).toBe('')
    expect(page.find('button.location').text()).toContain('采血处')
    expect(page.findAll('button').find(button => button.text() === '安排检查路线')!.attributes('disabled')).toBeUndefined()
    expect(mapActions.setOrigin).not.toHaveBeenCalled()
    expect(mapActions.setDestination).not.toHaveBeenCalled()
    expect(api.startJourney).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })
  it('replans only the walking path to the existing examination destination from the spoken origin', async () => {
    vi.mocked(api.getJourney).mockResolvedValue(active)
    vi.mocked(api.getExamPath).mockResolvedValue(examPath)
    const page = mount(Page); hooks.show?.(); await flushPromises()
    vi.mocked(api.getExamPath).mockClear()
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('origin', 'blood', directory)
    await flushPromises()
    expect(api.getExamPath).toHaveBeenCalledWith('blood', 'ct', 'exam-v1')
    expect(page.findComponent({ name: 'VoiceDestinationInput' }).props('context')).toBe('exam')
    expect(page.findComponent({ name: 'IndoorNavigation' }).props()).toMatchObject({ embedded: true, examStart: 'blood', examTarget: 'ct', examRoute: examPath, simulationStarted: false })
    expect(api.startJourney).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(mapActions.planRoute).not.toHaveBeenCalled()
    expect(uni.pageScrollTo).toHaveBeenCalledWith({ selector: '#journey-navigation-map', duration: 300 })
    page.unmount()
  })
  it('does not apply a late examination path after switching to normal navigation', async () => {
    vi.mocked(api.getJourney).mockResolvedValue(active)
    vi.mocked(api.getExamPath).mockResolvedValue(examPath)
    const page = mount(Page); hooks.show?.(); await flushPromises()
    let resolve!: (path: typeof examPath) => void
    vi.mocked(api.getExamPath).mockReturnValueOnce(new Promise(done => { resolve = done }))
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('origin', 'blood', directory)
    await flushPromises()
    await page.findAll('button').find(button => button.text() === '常规导航')!.trigger('tap')
    resolve(examPath); await flushPromises()
    expect(page.findComponent({ name: 'VoiceDestinationInput' }).props('context')).toBe('normal')
    expect(page.text()).not.toContain('已从采血处重新规划')
    expect(mapActions.setOrigin).not.toHaveBeenCalled()
    page.unmount()
  })
  it('opens the examination origin picker without switching modes', async () => {
    vi.mocked(api.getJourney).mockResolvedValue(active)
    vi.mocked(api.getExamPath).mockResolvedValue(examPath)
    const page = mount(Page); hooks.show?.(); await flushPromises()
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('manual', 'start')
    await flushPromises()
    expect(page.find('.location-picker').text()).toContain('检查目的地沿用已有检查安排')
    expect(page.findComponent({ name: 'VoiceDestinationInput' }).props('context')).toBe('exam')
    expect(mapActions.openOriginPicker).not.toHaveBeenCalled()
    page.unmount()
  })
  it('applies a confirmed pair and plans only the ordinary route without changing examinations', async () => {
    const page = mount(Page)
    hooks.load?.({ mode: 'exam' })
    const map = page.findComponent({ name: 'IndoorNavigation' })
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('route', 'blood', 'ct', directory)
    await flushPromises()
    expect(mapActions.setDestination).toHaveBeenCalledWith('ct', directory, 'blood')
    expect(mapActions.planRoute).toHaveBeenCalledOnce()
    expect(map.props('embedded')).toBe(false)
    expect(page.findComponent({ name: 'IndoorNavigation' }).vm).toBe(map.vm)
    expect(api.startJourney).not.toHaveBeenCalled()
    expect(api.taskAction).not.toHaveBeenCalled()
    page.unmount()
  })
  it('sets a confirmed origin without planning a route or inventing a destination', async () => {
    const page = mount(Page); hooks.load?.({ mode: 'normal' })
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('origin', 'blood', directory)
    await flushPromises()
    expect(mapActions.setOrigin).toHaveBeenCalledWith('blood', directory)
    expect(mapActions.planRoute).not.toHaveBeenCalled()
    expect(page.text()).toContain('当前位置已设置：1楼 采血处')
    page.unmount()
  })
  it('passes actual ordinary selections back to voice input without using exam simulation coordinates', async () => {
    const page = mount(Page); hooks.load?.({ mode: 'normal' })
    const map = page.findComponent({ name: 'IndoorNavigation' })
    map.vm.$emit('selection-change', { startId: 'blood', targetId: 'ct' }); await flushPromises()
    const input = page.findComponent({ name: 'VoiceDestinationInput' })
    expect(input.props('startId')).toBe('blood')
    expect(input.props('targetId')).toBe('ct')
    page.unmount()
  })
  it('opens the start picker for voice origin fallback', async () => {
    const page = mount(Page); hooks.load?.({ mode: 'normal' })
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('manual', 'start')
    await flushPromises()
    expect(mapActions.openOriginPicker).toHaveBeenCalledOnce()
    expect(mapActions.openDestinationPicker).not.toHaveBeenCalled()
    page.unmount()
  })
  it.each([['ct', 'ct'], ['unknown', 'ct'], ['blood', 'unknown']])('rejects invalid confirmed endpoints %s -> %s', async (start, target) => {
    const page = mount(Page); hooks.load?.({ mode: 'normal' })
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('route', start, target, directory)
    await flushPromises()
    expect(mapActions.setDestination).not.toHaveBeenCalled()
    expect(mapActions.planRoute).not.toHaveBeenCalled()
    page.unmount()
  })
  it('does not apply a confirmed route after the page hides', async () => {
    const page = mount(Page); hooks.load?.({ mode: 'normal' })
    page.findComponent({ name: 'VoiceDestinationInput' }).vm.$emit('route', 'blood', 'ct', directory)
    hooks.hide?.(); await flushPromises()
    expect(mapActions.setDestination).not.toHaveBeenCalled()
    expect(mapActions.planRoute).not.toHaveBeenCalled()
    page.unmount()
  })
})
