import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { catalog } from '../api/outpatient-exams'
import ExamSuggestionInput from '../components/ExamSuggestionInput.vue'

vi.mock('../api/outpatient-exams', () => ({ catalog: vi.fn() }))

const items = [
  { code: 'US', name: '超声检查', price_cents: 8000 },
  { code: 'CBC', name: '血常规', price_cents: 2000 },
  { code: 'CRP', name: 'C 反应蛋白', price_cents: 3000 },
]
const Host = defineComponent({
  components: { ExamSuggestionInput },
  props: { initial: { type: String, default: '' } },
  setup(props) {
    return { value: ref(props.initial) }
  },
  template: '<ExamSuggestionInput v-model="value" required />',
})

let wrapper

async function mountInput(initial = '') {
  wrapper = mount(Host, { props: { initial } })
  await flushPromises()
  return wrapper.get('input')
}

beforeEach(() => {
  catalog.mockResolvedValue({ items })
})

afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

it('filters catalog candidates by name or code and preserves custom and multiple entries', async () => {
  const input = await mountInput()
  await input.trigger('focus')
  await flushPromises()
  expect(catalog).toHaveBeenCalledTimes(1)
  expect(wrapper.findAll('.option')).toHaveLength(3)

  await input.setValue('自定义检查，c反应')
  await flushPromises()
  expect(wrapper.findAll('.option').map((option) => option.text())).toEqual(['C 反应蛋白￥30.00'])
  await wrapper.get('.option').trigger('click')
  expect(input.element.value).toBe('自定义检查，C 反应蛋白')

  await input.setValue('自定义检查,C 反应蛋白、血')
  await flushPromises()
  expect(wrapper.findAll('.option').map((option) => option.text())).toEqual(['血常规￥20.00'])
  await wrapper.get('.option').trigger('click')
  expect(input.element.value).toBe('自定义检查,C 反应蛋白、血常规')

  await input.setValue('自定义检查,C 反应蛋白、血常规，临时自填项目')
  await flushPromises()
  expect(input.element.value).toBe('自定义检查,C 反应蛋白、血常规，临时自填项目')
  expect(wrapper.text()).toContain('可直接保留自定义名称')
  expect(catalog).toHaveBeenCalledTimes(1)
})

it('does not offer an already chosen item and supports keyboard selection', async () => {
  const input = await mountInput('自定义检查，')
  await input.trigger('focus')
  await flushPromises()
  expect(wrapper.findAll('.option').map((option) => option.text())).toHaveLength(3)

  await input.setValue('自定义检查，c')
  await flushPromises()
  expect(wrapper.findAll('.option').map((option) => option.text())).toEqual([
    'C 反应蛋白￥30.00',
    '血常规￥20.00',
  ])
  const scroll = vi.spyOn(wrapper.findAll('[role="option"]')[1].element, 'scrollIntoView')
  await input.trigger('keydown', { key: 'ArrowDown' })
  expect(wrapper.get('[role="option"][aria-selected="true"]').text()).toBe('血常规￥20.00')
  await flushPromises()
  expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })
  const scrollFirst = vi.spyOn(wrapper.findAll('[role="option"]')[0].element, 'scrollIntoView')
  await input.trigger('keydown', { key: 'ArrowUp' })
  expect(wrapper.get('[role="option"][aria-selected="true"]').text()).toBe('C 反应蛋白￥30.00')
  await flushPromises()
  expect(scrollFirst).toHaveBeenCalledWith({ block: 'nearest' })
  await input.trigger('keydown', { key: 'ArrowDown' })
  await flushPromises()
  await input.trigger('keydown', { key: 'Enter' })
  expect(input.element.value).toBe('自定义检查，血常规')
  expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  await input.trigger('click')
  expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
  await input.trigger('keydown', { key: 'Escape' })
  expect(wrapper.find('[role="listbox"]').exists()).toBe(false)

  await input.setValue('自定义检查，血常规，')
  await flushPromises()
  expect(wrapper.findAll('.option').map((option) => option.text())).not.toContain('血常规￥20.00')
})

it('reopens remaining catalog candidates when the input contains only chosen catalog items', async () => {
  const input = await mountInput('血常规')
  await input.trigger('focus')
  await flushPromises()
  const options = wrapper.findAll('.option')
  expect(options).toHaveLength(2)
  expect(options.map((option) => option.text())).not.toContain('血常规￥20.00')
  await options.find((option) => option.text().startsWith('C 反应蛋白')).trigger('click')
  expect(input.element.value).toBe('血常规，C 反应蛋白')
})

it('keeps custom input usable when the catalog fails and retries on request', async () => {
  let finish
  catalog
    .mockRejectedValueOnce(Error('目录服务不可用'))
    .mockReturnValueOnce(new Promise((resolve) => {
      finish = resolve
    }))
  const input = await mountInput()
  await input.setValue('临时自填项目')
  await flushPromises()
  expect(catalog).toHaveBeenCalledTimes(1)
  expect(wrapper.get('[role="alert"]').text()).toContain('检查目录暂不可用')
  expect(input.element.value).toBe('临时自填项目')

  await wrapper.get('[role="alert"] button').trigger('click')
  expect(wrapper.text()).toContain('正在读取院内检查目录')
  finish({ items })
  await flushPromises()
  expect(catalog).toHaveBeenCalledTimes(2)
  expect(wrapper.text()).toContain('没有匹配的院内检查')
})

it('replaces a partial search from the full catalog and distinguishes custom entries', async () => {
  const input = await mountInput()
  expect(wrapper.get('.browse').text()).toBe('院内目录（3）')
  await input.setValue('自填项目，血常')
  await wrapper.get('.browse').trigger('click')
  expect(wrapper.findAll('.option')).toHaveLength(3)
  await wrapper.findAll('.option').find(option => option.text().startsWith('血常规')).trigger('click')
  expect(input.element.value).toBe('自填项目，血常规')
  expect(wrapper.get('.matches .custom').text()).toContain('自填项目 · 自定义，仅作建议')
  expect(wrapper.get('.matches').text()).toContain('血常规 · 院内 ￥20.00')
  await wrapper.get('.browse').trigger('click')
  expect(wrapper.findAll('.option')).toHaveLength(2)
})

it('never appends another item on exact Enter and lets the doctor remove or verify entries', async () => {
  const input = await mountInput()
  await input.setValue('血常规')
  await input.trigger('keydown', { key: 'Enter' })
  expect(input.element.value).toBe('血常规')
  await input.setValue('血常规，血常规')
  await input.trigger('blur')
  expect(input.element.value).toBe('血常规')
  await wrapper.get('[aria-label="移除血常规"]').trigger('click')
  expect(input.element.value).toBe('')
  await input.setValue('血常')
  const field = wrapper.getComponent(ExamSuggestionInput)
  expect(field.vm.validate()).toBe(false)
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toContain('尚未输入完整')
  await wrapper.get('.matches button').trigger('click')
  expect(field.vm.validate()).toBe(true)
  await input.setValue('自定义检查')
  const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true })
  input.element.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  expect(input.element.value).toBe('自定义检查')
})
