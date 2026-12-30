import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import Model from '@/views/operations/HospitalModel.vue'

vi.mock('@/views/operations/scene', () => ({
  labels: { normal: '正常', busy: '繁忙', tight: '拥堵', unknown: '未知' },
  colors: { normal: '#0b956c', busy: '#da901d', tight: '#d25347', unknown: '#83999f' },
  floors: [{ id: 1, name: '一层' }],
  examRooms: [{ id: 'blood', floor: 1, name: '采血处' }],
  hospitalScene: () => ({ draw: vi.fn(), project: () => ({ x: 100, y: 100 }), dispose: vi.fn() }),
}))

it('clicking a room marker selects it and displays real queue data', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { queueMicrotask(() => fn(0)); return 1 })
  const rooms = [{ id: 'blood', name: '采血处', floor: 1, count: 4, status: '', level: 'busy' as const }]
  const wrapper = mount(Model, { props: { loads: { blood: 'busy' }, rooms, modelValue: '' }, global: { stubs: { 'el-icon': true } } })
  await flushPromises()
  expect(wrapper.get('.map-summary').text()).toContain('4')
  await wrapper.get('.room-pin').trigger('click')
  expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['blood'])
  await wrapper.setProps({ modelValue: 'blood' })
  expect(wrapper.get('.room-detail').text()).toContain('4 人候检')
  await wrapper.get('.filter').trigger('click')
  await wrapper.setProps({ rooms: [{ ...rooms[0], count: 0, level: 'normal' }] })
  await flushPromises()
  expect(wrapper.findAll('.room-pin')).toHaveLength(0)
  expect(wrapper.get('.no-busy').text()).toContain('暂无繁忙')
  wrapper.unmount()
  vi.unstubAllGlobals()
})
