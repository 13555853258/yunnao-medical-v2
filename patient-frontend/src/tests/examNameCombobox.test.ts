import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ExamNameCombobox from '@/components/ExamNameCombobox.vue'

const render = (props: { modelValue?: string; suggestions?: string[]; disabled?: boolean } = {}) =>
  mount(ExamNameCombobox, { props })

describe('患者提交检查结果的项目 combobox', () => {
  it('聚焦后展示本轮医生下发检查，输入可筛选并点选', async () => {
    const page = render({ suggestions: ['血常规', '胸部CT', '尿常规'] })
    const input = page.get('input')
    expect(input.attributes('role')).toBe('combobox')
    expect(input.attributes('aria-expanded')).toBe('false')
    expect(page.findAll('[role="option"]')).toHaveLength(0)

    await input.trigger('focus')
    expect(input.attributes('aria-expanded')).toBe('true')
    expect(page.findAll('[role="option"]').map(item => item.text())).toEqual(['血常规', '胸部CT', '尿常规'])

    await input.setValue('胸')
    expect(page.emitted('update:modelValue')?.at(-1)).toEqual(['胸'])
    await page.setProps({ modelValue: '胸' })
    expect(page.findAll('[role="option"]').map(item => item.text())).toEqual(['胸部CT'])

    await page.get('[role="option"]').trigger('tap')
    expect(page.emitted('update:modelValue')?.at(-1)).toEqual(['胸部CT'])
    expect(page.find('[role="listbox"]').exists()).toBe(false)
    page.unmount()
  })

  it('一份报告对应一个项目，重新选择时替换原检查名称', async () => {
    const page = render({ modelValue: '血常规', suggestions: ['血常规', '胸部CT'] })
    await page.get('input').trigger('focus')
    await page.get('[role="option"]').trigger('tap')
    expect(page.emitted('update:modelValue')?.at(-1)).toEqual(['胸部CT'])
    page.unmount()
  })

  it('没有匹配或医生未下发检查时仍可填写自定义项目', async () => {
    const page = render({ suggestions: ['血常规'] })
    await page.get('input').trigger('focus')
    await page.get('input').setValue('院外项目')
    expect(page.emitted('update:modelValue')?.at(-1)).toEqual(['院外项目'])
    await page.setProps({ modelValue: '院外项目' })
    expect(page.findAll('[role="option"]')).toHaveLength(0)
    expect(page.text()).toContain('可直接填写自定义名称')

    await page.setProps({ modelValue: '', suggestions: [] })
    await page.get('input').trigger('focus')
    expect(page.find('[role="listbox"]').exists()).toBe(false)
    await page.get('input').setValue('院外项目')
    expect(page.emitted('update:modelValue')?.at(-1)).toEqual(['院外项目'])
    page.unmount()
  })

  it('刷新后建议更新时保留当前已填内容，并继续提供筛选候选', async () => {
    const page = render({ modelValue: '院外项目', suggestions: [] })
    await page.get('input').trigger('focus')
    expect(page.find('[role="listbox"]').exists()).toBe(false)

    await page.setProps({ suggestions: ['血常规', '院外项目'] })
    expect((page.get('input').element as HTMLInputElement).value).toBe('院外项目')
    expect(page.emitted('update:modelValue')).toBeUndefined()
    expect(page.findAll('[role="option"]').map(item => item.text())).toEqual(['血常规'])

    await page.setProps({ modelValue: '院外', suggestions: ['血常规', '院外项目'] })
    expect(page.findAll('[role="option"]').map(item => item.text())).toEqual(['院外项目'])
    page.unmount()
  })

  it('支持 H5 键盘筛选选择、小程序 detail.value 输入事件和失焦后点击候选', async () => {
    const page = render({ suggestions: ['血常规', '胸部CT'] })
    const input = page.get('input')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(page.findAll('[role="option"]')[1].attributes('aria-selected')).toBe('true')
    await input.trigger('keydown', { key: 'Enter' })
    expect(page.emitted('update:modelValue')?.at(-1)).toEqual(['胸部CT'])

    await page.setProps({ modelValue: '' })
    await input.trigger('focus')
    await input.trigger('blur')
    expect(page.find('[role="listbox"]').exists()).toBe(true)
    await page.findAll('[role="option"]')[0].trigger('tap')
    expect(page.emitted('update:modelValue')?.at(-1)).toEqual(['血常规'])

    await page.setProps({ modelValue: '' })
    await input.trigger('input', { detail: { value: '血常' } })
    expect(page.emitted('update:modelValue')?.at(-1)).toEqual(['血常'])
    await page.setProps({ modelValue: '血常' })
    expect(page.findAll('[role="option"]').map(item => item.text())).toEqual(['血常规'])
    page.unmount()
  })

  it('禁用时不可展开或修改，并对建议去重和去空白', async () => {
    const page = render({ disabled: true, suggestions: [' 血常规 ', '血常规', '', '胸部CT'] })
    const input = page.get('input')
    expect(input.attributes('disabled')).toBeDefined()
    await input.trigger('focus')
    expect(page.find('[role="listbox"]').exists()).toBe(false)
    input.element.value = '自定义'
    await input.trigger('input')
    expect(page.emitted('update:modelValue')).toBeUndefined()

    await page.setProps({ disabled: false })
    await input.trigger('focus')
    expect(page.findAll('[role="option"]').map(item => item.text())).toEqual(['血常规', '胸部CT'])
    page.unmount()
  })
})

it('完整输入项目名称后回车不会换成另一份报告', async () => {
  const page = render({ modelValue: '血常规', suggestions: ['血常规', '胸部CT'] })
  const input = page.get('input')
  await input.trigger('focus')
  await input.trigger('keydown', { key: 'Enter' })
  expect(page.emitted('update:modelValue')).toBeUndefined()
  expect(page.find('[role="listbox"]').exists()).toBe(false)
  page.unmount()
})
