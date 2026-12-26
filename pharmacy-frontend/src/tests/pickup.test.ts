import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ElMessageBox } from 'element-plus'
import { confirmPickup, fetchQueue, CredentialError } from '@/api/pickup'
import Desk from '@/views/PharmacyDesk.vue'

const order = {
  order_no: 'ORD_EXAMPLE',
  source: 'OUTPATIENT',
  paid_at_ms: 1800000000000,
  items: [
    {
      drug_id: 7,
      drug_name: '测试药品',
      spec: '演示规格',
      boxes: 2,
      dosage: '演示',
      frequency: '测试',
      duration: '演示',
    },
  ],
}
const response = (data: object, status = 200) => ({
  ok: status === 200,
  status,
  json: async () => ({ code: 0, data }),
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('lists paid items under the pharmacy identity and requires a fresh manual check before confirmation', async () => {
  const ask = vi
    .spyOn(ElMessageBox, 'confirm')
    .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
  const send = vi
    .fn()
    .mockResolvedValueOnce(response({ items: [order], total: 1 }))
    .mockResolvedValueOnce(response({ status: 'PICKED_UP' }))
    .mockResolvedValueOnce(response({ items: [], total: 0 }))
  vi.stubGlobal('fetch', send)
  const wrapper = mount(Desk, {
    global: { stubs: { ElButton: { template: '<button type="button"><slot /></button>' } } },
  })
  try {
    await wrapper.get('input').setValue('test-credential')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(send.mock.calls[0][0]).toBe('/v1/pharmacy/queue?limit=20&offset=0')
    expect(send.mock.calls[0][1].headers.Authorization).toBe('Bearer test-credential')
    await wrapper.get('tbody button').trigger('click')
    expect(wrapper.text()).toContain('测试药品')
    await wrapper.get('.pickup-code input').setValue('pick-21DFFG')
    await wrapper.get('form').trigger('submit')
    expect(ask).not.toHaveBeenCalled()
    for (const item of wrapper.findAll('input[type=checkbox]')) await item.setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(send.mock.calls[1][0]).toBe('/v1/pharmacy/confirm')
    expect(JSON.parse(send.mock.calls[1][1].body)).toEqual({
      order_no: 'ORD_EXAMPLE',
      pickup_code: 'PICK-21DFFG',
    })
    expect(wrapper.text()).toContain('已核销')
    expect(wrapper.text()).not.toContain('测试药品')
    await wrapper.get('.bar button').trigger('click')
    expect(wrapper.get('input').element.value).toBe('')
    expect(wrapper.text()).not.toContain('ORD_EXAMPLE')
  } finally {
    wrapper.unmount()
  }
})

it('does not submit malformed codes or report success for duplicates', async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(response({}, 409))
    .mockResolvedValueOnce(response({ status: 'PAID' }))
  vi.stubGlobal('fetch', send)
  await expect(confirmPickup('operator', 'ORD_1', 'wrong')).rejects.toThrow('格式错误')
  expect(send).not.toHaveBeenCalled()
  await expect(confirmPickup('operator', 'ORD_1', 'PICK-123ABC')).rejects.toThrow('切勿重复发药')
  await expect(confirmPickup('operator', 'ORD_1', 'PICK-123ABC')).rejects.toThrow('未能确认')
})

it('rejects unsigned credentials on the queue', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({}, 401)))
  await expect(fetchQueue('invalid', 20, 0)).rejects.toThrow(CredentialError)
})
