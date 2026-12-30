import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import Home from '@/pages/index/index.vue'
const lifecycle = vi.hoisted(() => ({ show: () => {}, hide: () => {} }))
vi.mock('@dcloudio/uni-app', () => ({
  onShow: (callback: () => void) => { lifecycle.show = callback },
  onHide: (callback: () => void) => { lifecycle.hide = callback },
}))
const feature = vi.hoisted(() => vi.fn())
vi.mock('@/pages/index/teammate-patient-ui', async () => {
  const { ref } = await import('vue')
  return { useTeammatePatientUi: () => ({ view: ref('home'), feedbackCandidates: ref([]), homeSearchText: ref(''), homeServiceResults: ref([]), quickServices: [{ name: '检查导航', desc: '检查路线', mark: '⌖' }, { name: '院内导航', desc: '常规路线', mark: '⌖' }], openFeature: feature }) }
})
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(uni, { getWindowInfo: () => ({ windowWidth: 375, windowHeight: 800, statusBarHeight: 24 }), getSystemInfoSync: () => ({ statusBarHeight: 24 }) })
})
describe('original patient homepage', () => {
  it('renders the original patient interface without a layout feature flag', () => {
    const page = mount(Home)
    expect(page.text()).toContain('核心服务')
    expect(page.text()).toContain('在线就诊')
    expect(page.text()).toContain('AI 导诊')
    expect(page.text()).toContain('便捷服务')
    expect(page.text()).toContain('门诊/问诊病历')
    expect(page.text()).not.toContain('电子病历')
    expect(page.text()).toContain('我的')
    page.unmount()
  })
  it('displays the consultation inbox only while the home page is visible', async () => {
    const page = mount(Home, { global: { stubs: { ConsultInbox: { template: '<aside class="inbox" />' } } } })
    lifecycle.show()
    await page.vm.$nextTick()
    expect(page.find('.inbox').exists()).toBe(true)
    lifecycle.hide()
    await page.vm.$nextTick()
    expect(page.find('.inbox').exists()).toBe(false)
    page.unmount()
  })
  it('keeps both navigation entries inside original quick services', async () => {
    const page = mount(Home)
    for (const name of ['检查导航', '院内导航']) {
      await page.findAll('.quick-item').find(button => button.text().includes(name))!.trigger('tap')
      expect(feature).toHaveBeenLastCalledWith(name)
    }
    page.unmount()
  })
})
