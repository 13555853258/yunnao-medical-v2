import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Route } from '@/features/indoor-navigation/types'

const map = vi.hoisted(() => ({
  draw: vi.fn(), loadFloor: vi.fn(), dispose: vi.fn(), pick: vi.fn(), pan: vi.fn(),
  size: { width: 360, height: 300 },
  canvas: {},
}))
vi.mock('@dcloudio/uni-app', () => ({ onReady: vi.fn(), onResize: vi.fn(), onUnload: vi.fn(), onHide: vi.fn(), onShow: vi.fn() }))
vi.mock('@/features/indoor-navigation/map-view', () => ({
  createWebglView: vi.fn(() => map), cameraBounds: vi.fn(() => [0, 0, 20, 20]), drawFloor: vi.fn(() => []), hitRoom: vi.fn(), planPan: vi.fn(),
}))
vi.mock('@/features/indoor-navigation/api', () => ({ getNavigationLocations: vi.fn(), getNavigationPath: vi.fn(), getPlaceDescriptions: vi.fn() }))
vi.mock('@/api/gateway-knowledge', () => ({ searchKnowledge: vi.fn() }))
import * as api from '@/features/indoor-navigation/api'
import { searchKnowledge, type KnowledgeArticle } from '@/api/gateway-knowledge'
import type { NavigationDirectory } from '@/features/indoor-navigation/api'
import Navigation from '@/features/indoor-navigation/IndoorNavigationView.vue'
import { roomById } from '@/features/indoor-navigation/layout'

const route: Route = {
  points: [{ floor: 1, x: 0, z: 0 }, { floor: 1, x: 10, z: 0 }],
  steps: [{ kind: 'walk', from: 1, to: 1, name: 'CT室', distance: 10, endIndex: 1 }], walking: 10,
}
const directory: NavigationDirectory = {
  locations: [
    { id: 'origin', name: '门诊大厅', floor: 1, x: 0, z: 0 },
    { id: 'ct', name: 'CT检查', floor: 2, x: 10, z: 0 },
    { id: 'blood', name: '采血处', floor: 1, x: 4, z: 0 },
  ],
  navigation_cost_version: 'current-v2',
}
interface Controls {
  setDestination(id: string, directory: NavigationDirectory): boolean
  setOrigin(id: string, directory: NavigationDirectory): boolean
  planRoute(): void
  openDestinationPicker(): void
  openOriginPicker(): void
}
const button = (page: ReturnType<typeof mount>, text: string) => page.findAll('button').find(item => item.text() === text)!
async function open() {
  const page = mount(Navigation, { props: { embedded: true, examRoute: route, examPosition: route.points[0], examProgress: 0 } })
  await flushPromises()
  return page
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.getNavigationLocations).mockReset().mockResolvedValue(directory)
  vi.mocked(api.getNavigationPath).mockReset().mockResolvedValue(route)
  vi.mocked(api.getPlaceDescriptions).mockReset().mockResolvedValue({ items: [] })
  vi.mocked(searchKnowledge).mockReset().mockResolvedValue({ items: [] })
  map.pick.mockReset()
  map.pan.mockReturnValue([1, 1])
  map.size = { width: 360, height: 300 }
  Object.assign(uni, {
    pageScrollTo: vi.fn(),
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2 }),
    createSelectorQuery: () => {
      const query = {
        in: () => query, select: () => query, selectViewport: () => query,
        boundingClientRect: () => query, scrollOffset: () => query,
        fields: (_options: unknown, callback: (result: unknown) => void) => {
          callback({ node: map.canvas, ...map.size })
          return query
        },
        exec: vi.fn(callback => callback?.([{ top: 480 }, { scrollTop: 120 }])),
      }
      return query
    },
  })
  // Exercise the mini-program canvas lifecycle, without scheduling the H5 branch.
  vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(0)
})

describe('voice destination applied to the ordinary planner', () => {
  it('passes the live catalog to the renderer without mutating shared static room names', async () => {
    const original = roomById.get('ct')!.name
    const page = mount(Navigation)
    await flushPromises()
    expect(roomById.get('ct')!.name).toBe(original)
    const locations = map.draw.mock.lastCall?.[6]
    expect(locations?.map((location: { id: string }) => location.id)).toEqual(['origin', 'ct', 'blood'])
    page.unmount()
  })
  async function ordinary() {
    const page = mount(Navigation)
    await flushPromises()
    return page
  }
  async function selectStart(page: Awaited<ReturnType<typeof ordinary>>) {
    await page.findAll('.place-field')[0].trigger('tap')
    await page.find('.location-result').trigger('tap')
  }
  it('keeps the origin and travel mode and waits for an explicit route request', async () => {
    const page = await ordinary()
    await selectStart(page)
    await button(page, '电梯').trigger('tap')
    const controls = page.vm as unknown as Controls
    expect(controls.setDestination('ct', directory)).toBe(true)
    await flushPromises()
    expect(page.findAll('.place-field')[0].text()).toContain('门诊大厅')
    expect(page.findAll('.place-field')[1].text()).toContain('CT检查')
    expect(api.getNavigationPath).not.toHaveBeenCalled()
    expect(uni.pageScrollTo).not.toHaveBeenCalled()
    await page.get('.plan-button').trigger('tap'); await flushPromises()
    expect(api.getNavigationPath).toHaveBeenCalledWith('origin', 'ct', 'current-v2', 'elevator')
    expect(uni.pageScrollTo).toHaveBeenCalledWith({ scrollTop: 588, duration: 300 })
    page.unmount()
  })
  it('requires an origin and rejects IDs outside the provided directory', async () => {
    const page = await ordinary(), controls = page.vm as unknown as Controls
    expect(controls.setDestination('unknown', directory)).toBe(false)
    expect(controls.setDestination('ct', directory)).toBe(true)
    await flushPromises()
    expect(page.get('.plan-button').attributes('disabled')).toBeDefined()
    expect(page.text()).toContain('请先确认您当前的位置')
    controls.openDestinationPicker(); await flushPromises()
    expect(page.find('.location-picker').exists()).toBe(true)
    page.unmount()
  })
  it('sets an origin, retains a valid destination, and publishes only actual selections', async () => {
    const page = await ordinary(), controls = page.vm as unknown as Controls
    controls.setDestination('ct', directory)
    expect(controls.setOrigin('origin', directory)).toBe(true)
    await flushPromises()
    expect(page.findAll('.place-field')[0].text()).toContain('门诊大厅')
    expect(page.findAll('.place-field')[1].text()).toContain('CT检查')
    expect(page.emitted('selection-change')?.at(-1)).toEqual([{ startId: 'origin', targetId: 'ct' }])
    expect(api.getNavigationPath).not.toHaveBeenCalled()
    controls.planRoute(); await flushPromises()
    expect(api.getNavigationPath).toHaveBeenCalledWith('origin', 'ct', 'current-v2', 'auto')
    page.unmount()
  })
  it('does not use embedded examination markers as voice-selected origins', async () => {
    const page = await open(), controls = page.vm as unknown as Controls
    expect(controls.setOrigin('origin', directory)).toBe(false)
    expect(page.emitted('selection-change')).toBeUndefined()
    page.unmount()
  })
  it('opens the ordinary origin picker and does not invent an endpoint', async () => {
    const page = await ordinary(), controls = page.vm as unknown as Controls
    expect(controls.setOrigin('unknown', directory)).toBe(false)
    controls.openOriginPicker(); await flushPromises()
    expect(page.find('.location-picker').text()).toContain('选择您附近的地标')
    expect(page.get('.plan-button').attributes('disabled')).toBeDefined()
    page.unmount()
  })
  it('discards an old route response after a new voice destination is selected', async () => {
    const page = await ordinary(), controls = page.vm as unknown as Controls
    await selectStart(page)
    controls.setDestination('ct', directory)
    let finish!: (value: Route) => void
    vi.mocked(api.getNavigationPath).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await page.get('.plan-button').trigger('tap')
    controls.setDestination('blood', directory)
    finish(route); await flushPromises()
    expect(page.findAll('.place-field')[1].text()).toContain('采血处')
    expect(page.find('.simulation').exists()).toBe(false)
    expect(page.findAll('.direction-step')).toHaveLength(0)
    expect(uni.pageScrollTo).not.toHaveBeenCalled()
    page.unmount()
  })
  it('keeps the current viewport when route planning fails', async () => {
    const page = await ordinary(), controls = page.vm as unknown as Controls
    controls.setOrigin('origin', directory)
    controls.setDestination('ct', directory)
    vi.mocked(api.getNavigationPath).mockRejectedValueOnce(new Error('路线暂不可用'))
    controls.planRoute(); await flushPromises()
    expect(page.text()).toContain('路线暂不可用')
    expect(uni.pageScrollTo).not.toHaveBeenCalled()
    page.unmount()
  })
  it('does not let an older directory request overwrite a voice selection', async () => {
    let finish!: (value: NavigationDirectory) => void
    vi.mocked(api.getNavigationLocations).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const page = mount(Navigation), controls = page.vm as unknown as Controls
    controls.setDestination('ct', directory)
    finish({ locations: [], navigation_cost_version: 'old-version' }); await flushPromises()
    controls.openDestinationPicker(); await flushPromises()
    expect(page.findAll('.location-result')).toHaveLength(3)
    expect(page.findAll('.place-field')[1].text()).toContain('CT检查')
    page.unmount()
  })
  it('applies after exam mode restores ordinary state and leaves the exam route untouched', async () => {
    const page = await ordinary(), controls = page.vm as unknown as Controls
    await selectStart(page)
    controls.setDestination('blood', directory)
    await page.setProps({ embedded: true, examRoute: route })
    expect(controls.setDestination('ct', directory)).toBe(false)
    await page.setProps({ embedded: false })
    expect(controls.setDestination('ct', directory)).toBe(true)
    await flushPromises()
    expect(page.findAll('.place-field')[1].text()).toContain('CT检查')
    expect(page.props('examRoute')).toEqual(route)
    expect(api.getNavigationPath).not.toHaveBeenCalled()
    page.unmount()
  })
})
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

async function tapPlace(page: ReturnType<typeof mount>, id?: string) {
  map.pick.mockReturnValue(directory.locations.find(place => place.id === id))
  const touch = { identifier: 1, x: 120, y: 150 }
  await page.get('.map-surface').trigger('touchstart', { touches: [touch] })
  await page.get('.map-surface').trigger('touchend', { touches: [], changedTouches: [touch] })
  await flushPromises()
}

describe('map place preview', () => {
  it.each([
    { id: 'demo-1-69', name: '饮水间', floor: 1, x: -3.6005, z: 53.0245 },
    { id: 'demo-1-86', name: '儿童营养门诊', floor: 1, x: -17.4605, z: 61.7145 },
    { id: 'demo-1-07', name: '咨询服务台', floor: 1, x: 13.7042, z: -3.47 },
    { id: 'demo-1-48', name: '轮椅借用处', floor: 1, x: -1.58, z: 22.96 },
    { id: 'demo-1-50', name: '便民服务点', floor: 1, x: 1.79066, z: 36.69 },
  ])('allows the connected $name to be confirmed as a destination', async location => {
    vi.mocked(api.getNavigationLocations).mockResolvedValue({ ...directory, locations: [...directory.locations, location] })
    const page = mount(Navigation)
    await flushPromises()
    map.pick.mockReturnValue(location)
    const touch = { identifier: 1, x: 120, y: 150 }
    await page.get('.map-surface').trigger('touchstart', { touches: [touch] })
    await page.get('.map-surface').trigger('touchend', { touches: [], changedTouches: [touch] })
    await flushPromises()
    expect(page.get('.map-selection').text()).toContain(location.name)
    expect(page.get('.map-selection').text()).not.toContain('仅显示位置')
    expect(api.getNavigationPath).not.toHaveBeenCalled()
    await button(page, '设为目的地').trigger('tap')
    expect(page.findAll('.place-field')[1].text()).toContain(location.name)
    expect(page.emitted('selection-change')?.at(-1)).toEqual([{ startId: '', targetId: location.id }])
    page.unmount()
  })
  it('uses backend descriptions for model annotations even when knowledge is unavailable', async () => {
    vi.mocked(api.getPlaceDescriptions).mockResolvedValue({ items: [{ id: 'model:lobby', name: '影像质控室', floor: 1,
      description: '用于医学影像质量检查，属于工作人员用房。', version: 2 }] })
    vi.mocked(searchKnowledge).mockRejectedValue(new Error('offline'))
    const page = mount(Navigation)
    await flushPromises()
    map.pick.mockReturnValue({ ...roomById.get('lobby')!, id: 'model:lobby', name: '影像质控室', navigable: false })
    const touch = { identifier: 1, x: 120, y: 150 }
    await page.get('canvas').trigger('touchstart', { touches: [touch] })
    await page.get('canvas').trigger('touchend', { touches: [], changedTouches: [touch] })
    await flushPromises()
    expect(page.get('.selection-description').text()).toContain('医学影像质量检查')
    expect(page.get('.selection-description').text()).not.toContain('具体服务内容请查看')
    expect(page.find('.selection-actions').exists()).toBe(false)
    page.unmount()
  })

  it('shows a model annotation card without offering to change navigation endpoints', async () => {
    const page = mount(Navigation)
    await flushPromises()
    const annotation = { ...roomById.get('lobby')!, id: 'model:lobby', name: '门诊公共区', navigable: false }
    map.pick.mockReturnValue(annotation)
    const touch = { identifier: 1, x: 120, y: 150 }
    await page.get('canvas').trigger('touchstart', { touches: [touch] })
    await page.get('canvas').trigger('touchend', { touches: [], changedTouches: [touch] })
    await flushPromises()
    expect(page.get('.map-selection').text()).toContain('门诊公共区')
    expect(page.find('.selection-actions').exists()).toBe(false)
    expect(page.findAll('.place-field')[1].text()).toContain('搜索科室或地点')
    expect(api.getNavigationPath).not.toHaveBeenCalled()
    page.unmount()
  })

  it('keeps the current destination and route until the card button is pressed', async () => {
    const page = mount(Navigation)
    await flushPromises()
    const controls = page.vm as unknown as Controls
    controls.setOrigin('origin', directory)
    controls.setDestination('ct', directory)
    controls.planRoute()
    await flushPromises()
    await tapPlace(page, 'blood')
    expect(page.get('.map-selection').text()).toContain('采血处')
    expect(page.get('.selection-floor').text()).toBe('1楼')
    expect(page.get('.selection-description').text()).toContain('抽血采样')
    expect(page.findAll('.place-field')[1].text()).toContain('CT检查')
    expect(page.findAll('.direction-step').length).toBeGreaterThan(0)
    expect(api.getNavigationPath).toHaveBeenCalledTimes(1)
    expect(map.draw.mock.lastCall?.[4]).toMatchObject({ id: 'blood' })
    await button(page, '设为目的地').trigger('tap')
    expect(page.findAll('.place-field')[1].text()).toContain('采血处')
    expect(page.find('.map-selection').exists()).toBe(false)
    expect(page.text()).toContain('目的地已设置，请点击规划路线')
    expect(api.getNavigationPath).toHaveBeenCalledTimes(1)
    page.unmount()
  })

  it('previews a map tap while a picker is open and allows closing or tapping empty space', async () => {
    const page = mount(Navigation)
    await flushPromises()
    const controls = page.vm as unknown as Controls
    controls.openDestinationPicker()
    await flushPromises()
    await tapPlace(page, 'blood')
    expect(page.find('.location-picker').exists()).toBe(false)
    expect(page.findAll('.place-field')[1].text()).toContain('搜索科室或地点')
    expect(page.emitted('selection-change')?.at(-1)).toEqual([{ startId: '', targetId: '' }])
    await page.get('[aria-label="关闭地点信息"]').trigger('tap')
    expect(page.find('.map-selection').exists()).toBe(false)
    await tapPlace(page, 'blood')
    await tapPlace(page)
    expect(page.find('.map-selection').exists()).toBe(false)
    expect(api.getNavigationPath).not.toHaveBeenCalled()
    page.unmount()
  })

  it('shows published place hours with their source and does not reuse unrelated hours', async () => {
    const hours = { id: 'hours', version: 1, category: 'SERVICE_HOURS', question: '几点开放？',
      answer: '采血服务 08:00—11:00。', navigation_location_id: 'blood', source_title: '采血服务公告',
      updated_at_ms: 10, demo: true } as KnowledgeArticle
    vi.mocked(searchKnowledge).mockImplementation(async (_query, category) => ({ items: category === 'SERVICE_HOURS' ? [hours] : [] }))
    const page = mount(Navigation)
    await flushPromises()
    await tapPlace(page, 'blood')
    expect(page.get('.selection-knowledge').text()).toContain('08:00—11:00')
    expect(page.get('.selection-knowledge').text()).toContain('演示资料 · 来源：采血服务公告')
    await tapPlace(page, 'ct')
    expect(page.find('.selection-knowledge').exists()).toBe(false)
    expect(searchKnowledge).toHaveBeenCalledTimes(2)
    page.unmount()
  })

  it('retries failed place descriptions without reloading successful knowledge', async () => {
    vi.mocked(api.getPlaceDescriptions).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ items: [{ id: 'ct', name: 'CT检查', floor: 2, description: '恢复后的地点介绍', version: 1 }] })
    const page = mount(Navigation)
    await flushPromises()
    await tapPlace(page, 'blood')
    expect(page.get('.map-selection').text()).toContain('服务信息暂不可用')
    await tapPlace(page, 'ct')
    expect(page.get('.selection-description').text()).toContain('恢复后的地点介绍')
    expect(page.get('.map-selection').text()).not.toContain('服务信息暂不可用')
    expect(api.getPlaceDescriptions).toHaveBeenCalledTimes(2)
    expect(searchKnowledge).toHaveBeenCalledTimes(2)
    await tapPlace(page, 'blood')
    expect(api.getPlaceDescriptions).toHaveBeenCalledTimes(2)
    page.unmount()
  })

  it('retains successful articles while retrying only the failed category', async () => {
    const hours = { id: 'hours', version: 1, category: 'SERVICE_HOURS', question: '几点开放？',
      answer: '采血服务 08:00—11:00。', navigation_location_id: 'blood', source_title: '采血服务公告',
      updated_at_ms: 10, demo: true } as KnowledgeArticle
    let locationAttempts = 0
    vi.mocked(searchKnowledge).mockImplementation(async (_query, category) => {
      if (category === 'LOCATION' && locationAttempts++ === 0) throw new Error('offline')
      return { items: category === 'SERVICE_HOURS' ? [hours] : [] }
    })
    const page = mount(Navigation)
    await flushPromises()
    await tapPlace(page, 'blood')
    expect(page.get('.selection-knowledge').text()).toContain('08:00—11:00')
    expect(page.get('.map-selection').text()).toContain('服务信息暂不可用')
    await tapPlace(page, 'ct')
    expect(page.get('.map-selection').text()).not.toContain('服务信息暂不可用')
    await tapPlace(page, 'blood')
    expect(page.get('.selection-knowledge').text()).toContain('08:00—11:00')
    expect(api.getPlaceDescriptions).toHaveBeenCalledTimes(1)
    expect(searchKnowledge).toHaveBeenCalledTimes(3)
    expect(searchKnowledge).toHaveBeenLastCalledWith('', 'LOCATION')
    page.unmount()
  })

  it('keeps navigation usable if knowledge cannot be loaded', async () => {
    vi.mocked(searchKnowledge).mockRejectedValue(new Error('offline'))
    const page = mount(Navigation)
    await flushPromises()
    await tapPlace(page, 'blood')
    expect(page.get('.map-selection').text()).toContain('服务信息暂不可用')
    await button(page, '设为目的地').trigger('tap')
    expect(page.findAll('.place-field')[1].text()).toContain('采血处')
    page.unmount()
  })

  it('allows viewing a place in examination mode without changing the assigned endpoint', async () => {
    const page = mount(Navigation, { props: { embedded: true, examRoute: route, examLocations: directory.locations } })
    await flushPromises()
    await tapPlace(page, 'blood')
    expect(page.get('.map-selection').text()).toContain('检查目的地由检查安排确定')
    expect(page.find('.selection-actions').exists()).toBe(false)
    expect(page.props('examRoute')).toEqual(route)
    expect(page.emitted('selection-change')).toBeUndefined()
    expect(api.getNavigationPath).not.toHaveBeenCalled()
    page.unmount()
  })

  it('does not open a card after dragging or pinching', async () => {
    const page = mount(Navigation)
    await flushPromises()
    const surface = page.get('.map-surface')
    const first = { identifier: 1, x: 120, y: 150 }
    const moved = { ...first, x: 150 }
    await surface.trigger('touchstart', { touches: [first] })
    await surface.trigger('touchmove', { touches: [moved] })
    await surface.trigger('touchend', { touches: [], changedTouches: [moved] })
    const second = { identifier: 2, x: 210, y: 150 }
    await surface.trigger('touchstart', { touches: [first, second] })
    await surface.trigger('touchend', { touches: [first], changedTouches: [second] })
    await surface.trigger('touchend', { touches: [], changedTouches: [first] })
    expect(map.pick).not.toHaveBeenCalled()
    expect(page.find('.map-selection').exists()).toBe(false)
    page.unmount()
  })

  it('animates focus without repeatedly increasing zoom and stops when a new gesture starts', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const page = mount(Navigation)
    await flushPromises()
    await tapPlace(page, 'blood')
    await vi.advanceTimersByTimeAsync(320)
    expect(map.draw.mock.lastCall?.[0]).toMatchObject({ zoom: 3, panX: -6, panY: -10 })
    await tapPlace(page, 'origin')
    await vi.advanceTimersByTimeAsync(320)
    expect(map.draw.mock.lastCall?.[0]).toMatchObject({ zoom: 3, panX: -10, panY: -10 })
    await button(page, '复位').trigger('tap')
    await tapPlace(page, 'blood')
    await vi.advanceTimersByTimeAsync(80)
    const currentZoom = map.draw.mock.lastCall?.[0].zoom
    expect(currentZoom).toBeGreaterThan(1)
    expect(currentZoom).toBeLessThan(3)
    await page.get('.map-surface').trigger('touchstart', { touches: [{ identifier: 1, x: 120, y: 150 }] })
    await vi.advanceTimersByTimeAsync(320)
    expect(map.draw.mock.lastCall?.[0].zoom).toBe(currentZoom)
    page.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('navigation viewport', () => {
  it('starts in the route area and follows the same position used by check-in', async () => {
    const page = await open()
    expect(map.draw.mock.lastCall?.[0]).toMatchObject({ full: false, zoom: 1, focus: route.points[0] })
    const position = { floor: 2, x: 6, z: 4 }
    await page.setProps({ examPosition: position, examProgress: .5 })
    expect(map.loadFloor).toHaveBeenLastCalledWith(2)
    expect(map.draw.mock.lastCall?.[0]).toMatchObject({ full: false, focus: position })
    expect(page.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('50')
    page.unmount()
  })

  it('shows start before playback, then replay, and resets the camera for either action', async () => {
    const page = await open()
    expect(button(page, '开始模拟').classes()).toContain('play')
    expect(page.findAll('button').some(item => item.text() === '重新模拟')).toBe(false)
    await button(page, '开始模拟').trigger('tap')
    expect(page.emitted('restart-simulation')).toHaveLength(1)
    await page.setProps({ simulationStarted: true })
    await button(page, '全楼层').trigger('tap')
    await page.find('[aria-label="放大地图"]').trigger('tap')
    expect(map.draw.mock.lastCall?.[0]).toMatchObject({ full: true, zoom: 1.4 })
    expect(button(page, '重新模拟').classes()).toContain('play')
    await button(page, '重新模拟').trigger('tap')
    expect(map.draw.mock.lastCall?.[0]).toMatchObject({ full: false, zoom: 1, panX: 0, panY: 0 })
    expect(page.emitted('restart-simulation')).toHaveLength(2)
    expect(page.findAll('button').some(item => ['暂停', '模拟导航', '继续'].includes(item.text()))).toBe(false)
    page.unmount()
  })

  it('removes the native canvas for a dialog and restores the current view after dismissal', async () => {
    const page = await open()
    const position = { floor: 1, x: 9, z: 0 }
    await page.setProps({ examPosition: position, examProgress: .9 })
    await page.setProps({ overlayOpen: true })
    expect(page.findAll('.map-canvas')).toHaveLength(0)
    expect(map.dispose).toHaveBeenCalled()
    await page.setProps({ overlayOpen: false }); await flushPromises()
    expect(page.find('.map-canvas').exists()).toBe(true)
    expect(map.draw.mock.lastCall?.[0]).toMatchObject({ full: false, focus: position })
    page.unmount()
  })

  it('remeasures the existing canvas when entering and leaving fullscreen', async () => {
    const page = await open(), initialCanvas = page.find('#indoor-webgl').element
    map.size.height = 600
    await button(page, '全屏').trigger('tap'); await flushPromises()
    expect(page.find('.map-card').classes()).toContain('expanded')
    expect(page.find('#indoor-webgl').element).toBe(initialCanvas)
    expect(map.draw.mock.lastCall?.[0]).toMatchObject({ width: 360, height: 600 })
    map.size.height = 300
    await button(page, '退出全屏').trigger('tap'); await flushPromises()
    expect(page.find('#indoor-webgl').element).toBe(initialCanvas)
    expect(map.draw.mock.lastCall?.[0]).toMatchObject({ height: 300 })
    expect(map.dispose).not.toHaveBeenCalled()
    page.unmount()
  })
})
