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
  createWebglView: vi.fn(() => map), cameraBounds: vi.fn(), drawFloor: vi.fn(() => []), hitRoom: vi.fn(), planPan: vi.fn(),
}))
import Navigation from '@/features/indoor-navigation/IndoorNavigationView.vue'

const route: Route = {
  points: [{ floor: 1, x: 0, z: 0 }, { floor: 1, x: 10, z: 0 }],
  steps: [{ kind: 'walk', from: 1, to: 1, name: 'CT室', distance: 10, endIndex: 1 }], walking: 10,
}
const button = (page: ReturnType<typeof mount>, text: string) => page.findAll('button').find(item => item.text() === text)!
async function open() {
  const page = mount(Navigation, { props: { embedded: true, examRoute: route, examPosition: route.points[0], examProgress: 0 } })
  await flushPromises()
  return page
}

beforeEach(() => {
  vi.clearAllMocks()
  map.size = { width: 360, height: 300 }
  Object.assign(uni, {
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2 }),
    createSelectorQuery: () => {
      const query = {
        in: () => query, select: () => query,
        fields: (_options: unknown, callback: (result: unknown) => void) => {
          callback({ node: map.canvas, ...map.size })
          return query
        },
        exec: vi.fn(),
      }
      return query
    },
  })
  // Exercise the mini-program canvas lifecycle, without scheduling the H5 branch.
  vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(0)
})
afterEach(() => { vi.restoreAllMocks() })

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
