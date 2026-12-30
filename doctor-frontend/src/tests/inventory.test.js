import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { gateway } from '../api/online'
import InventoryView from '../views/doctor/InventoryView.vue'

vi.mock('../api/online', () => ({ gateway: vi.fn() }))

const item = {
  drug_id: 7,
  name: '演示药品',
  spec: '10 片/盒',
  stock: 20,
  status: 1,
  unit_price_cents: 1560,
  data_version: 4,
  updated_at_ms: 1766500000000,
}
const initial = { can_edit: true, drugs: [item] }

beforeEach(() => gateway.mockReset())

async function render() {
  const view = mount(InventoryView, {
    global: {
      stubs: {
        ElAlert: true,
        ElButton: {
          props: ['nativeType'],
          template: '<button :type="nativeType || \'button\'"><slot /></button>',
        },
        ElDialog: { template: '<div><slot /></div>' },
      },
    },
  })
  await flushPromises()
  return view
}

it('shows read-only drug pages without offering stock mutations', async () => {
  gateway
    .mockResolvedValueOnce({
      can_edit: false,
      drugs: Array.from({ length: 21 }, (_, i) => ({ ...item, drug_id: i + 1 })),
    })
    .mockResolvedValueOnce({ can_edit: false, drugs: [{ ...item, drug_id: 21, stock: 0 }] })
  const view = await render()
  expect(view.findAll('tbody tr')).toHaveLength(20)
  expect(view.find('tbody button').exists()).toBe(false)
  expect(view.text()).toContain('15.60')
  await view.get('footer button:last-child').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenLastCalledWith('/doctor/inventory?limit=21&offset=20')
  expect(view.text()).toContain('缺货')
  expect(view.get('footer button:last-child').attributes('disabled')).toBeDefined()
  view.unmount()
})

it('sends an absolute stock and the original version, then reloads the committed row', async () => {
  gateway
    .mockResolvedValueOnce(initial)
    .mockResolvedValueOnce({ data_version: 5 })
    .mockResolvedValueOnce({
      can_edit: true,
      drugs: [{ ...item, status: 0, stock: 0, data_version: 5 }],
    })
  const view = await render()
  await view.get('tbody button').trigger('click')
  await view.get('input').setValue('-1')
  await view.get('form').trigger('submit')
  expect(gateway).toHaveBeenCalledTimes(1)
  await view.get('input').setValue('0')
  await view.get('select').setValue('0')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(gateway).toHaveBeenNthCalledWith(2, '/doctor/inventory/7/stock', {
    method: 'PUT',
    data: { stock: 0, status: 0, data_version: 4 },
  })
  expect(view.find('form').exists()).toBe(false)
  expect(view.get('tbody').text()).toContain('停售')
  view.unmount()
})

it('requires a fresh user choice after a conflicting adjustment', async () => {
  gateway
    .mockResolvedValueOnce(initial)
    .mockRejectedValueOnce(Object.assign(Error('stale'), { code: 40901 }))
    .mockResolvedValueOnce({ can_edit: true, drugs: [{ ...item, stock: 8, data_version: 5 }] })
  const view = await render()
  await view.get('tbody button').trigger('click')
  await view.get('input').setValue('12')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(view.get('[role=alert]').text()).toContain('库存已变动')
  await view.get('form').trigger('submit')
  expect(gateway).toHaveBeenCalledTimes(2)
  await view.get('form footer button:last-child').trigger('click')
  await flushPromises()
  expect(view.find('form').exists()).toBe(false)
  await view.get('tbody button').trigger('click')
  expect(view.get('input').element.value).toBe('8')
  view.unmount()
})
