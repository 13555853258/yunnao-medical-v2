import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { findDrugs } from '../api/outpatient'
import PrescriptionDrugSearch from '../components/PrescriptionDrugSearch.vue'

vi.mock('../api/outpatient', () => ({ findDrugs: vi.fn() }))

let wrapper
beforeEach(() => {
  vi.useFakeTimers()
  wrapper = mount(PrescriptionDrugSearch, {
    props: { items: [] },
    global: { stubs: { ElButton: { template: '<button><slot /></button>' } } },
  })
})
afterEach(() => {
  wrapper.unmount()
  vi.useRealTimers()
  vi.resetAllMocks()
})

it('连续输入仅查询最后一组词，回车立即搜索且不重复请求', async () => {
  findDrugs.mockResolvedValue([])
  const input = wrapper.get('input')
  await input.setValue('a')
  await vi.advanceTimersByTimeAsync(200)
  await input.setValue('amxl，阿莫、amxl')
  await vi.advanceTimersByTimeAsync(249)
  expect(findDrugs).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(findDrugs).toHaveBeenCalledWith(['amxl', '阿莫'])
  await input.setValue('lltd')
  await input.trigger('keydown.enter')
  expect(findDrugs).toHaveBeenLastCalledWith(['lltd'])
  await vi.advanceTimersByTimeAsync(300)
  expect(findDrugs).toHaveBeenCalledTimes(2)
  expect(wrapper.text()).toContain('未找到匹配药品')
})

it('旧响应不能替换新结果，清空输入立即移除候选', async () => {
  let finish
  findDrugs.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    .mockResolvedValueOnce([{ drug_id: 2, name: '新结果', unit_price_cents: 125, stock: 3, status: 1 }])
  const input = wrapper.get('input')
  await input.setValue('旧')
  await vi.advanceTimersByTimeAsync(250)
  await input.setValue('新')
  await vi.advanceTimersByTimeAsync(250)
  finish([{ drug_id: 1, name: '旧结果' }])
  await flushPromises()
  expect(wrapper.get('.name').text()).toBe('新结果')
  await input.setValue('')
  expect(wrapper.find('.result').exists()).toBe(false)
})
