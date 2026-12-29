import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ElementPlus, { ElTooltip } from 'element-plus'
import CaHelpTip from '@/views/case-assistant/components/CaHelpTip.vue'

describe('CaHelpTip 帮助提示组件', () => {
  it('渲染紧凑问号按钮与 sr-only 文本，支持悬浮、聚焦、点击与键盘开关', async () => {
    const wrapper = mount(CaHelpTip, {
      props: { text: '这是一段帮助说明文本', label: '测试说明' },
      global: { plugins: [ElementPlus] }
    })

    const root = wrapper.find('.ca-help')
    const button = wrapper.find('button.ca-help-btn')
    expect(root.exists()).toBe(true)
    expect(button.exists()).toBe(true)
    expect(button.text()).toBe('?')
    expect(button.attributes('type')).toBe('button')
    expect(button.attributes('aria-label')).toBe('查看说明：测试说明')
    expect(wrapper.find('.ca-sr-only').text()).toBe('这是一段帮助说明文本')

    const tooltip = wrapper.findComponent(ElTooltip)
    expect(tooltip.exists()).toBe(true)
    expect(tooltip.props('content')).toBe('这是一段帮助说明文本')
    expect(tooltip.props('placement')).toBe('top')
    expect(tooltip.props('popperClass')).toBe('ca-help-tooltip')
    expect(tooltip.props('visible')).toBe(false)

    await root.trigger('mouseenter')
    expect(tooltip.props('visible')).toBe(true)
    await root.trigger('mouseleave')
    expect(tooltip.props('visible')).toBe(false)

    await button.trigger('focus')
    expect(tooltip.props('visible')).toBe(true)
    await button.trigger('blur')
    expect(tooltip.props('visible')).toBe(false)

    await button.trigger('click')
    expect(tooltip.props('visible')).toBe(true)
    await button.trigger('keydown', { key: 'Escape' })
    expect(tooltip.props('visible')).toBe(false)

    await button.trigger('keydown', { key: 'Enter' })
    expect(tooltip.props('visible')).toBe(true)
    await button.trigger('keydown', { key: ' ' })
    expect(tooltip.props('visible')).toBe(false)
  })

  it('支持自定义标签、位置与默认标签说明', async () => {
    const wrapper = mount(CaHelpTip, {
      props: { text: '底部说明', placement: 'bottom' },
      global: { plugins: [ElementPlus] }
    })
    expect(wrapper.find('button.ca-help-btn').attributes('aria-label')).toBe('查看说明：说明')
    expect(wrapper.findComponent(ElTooltip).props('placement')).toBe('bottom')
    expect(wrapper.text()).toContain('底部说明')
  })
})
