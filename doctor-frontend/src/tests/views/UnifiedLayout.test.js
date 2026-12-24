import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'

const route = vi.hoisted(() => ({ path: '/workbench' }))
const replace = vi.hoisted(() => vi.fn())

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace })
}))

vi.mock('@/api/online', () => ({
  gateway: vi.fn(async () => ({
    doctor: { doctor_id: 'DOC_001', name: '张文远', title: '主任医师', department: '全科/呼吸内科', online_status: 1 }
  })),
  tokenKey: 'yunnao_online_doctor'
}))

import UnifiedLayout from '@/views/doctor/UnifiedLayout.vue'

function mountLayout(path) {
  route.path = path
  return mount(UnifiedLayout, {
    global: {
      plugins: [ElementPlus],
      stubs: {
        RouterLink: {
          props: ['to'],
          template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>'
        },
        RouterView: { template: '<div class="router-view-stub" />' }
      }
    }
  })
}

describe('统一医生工作站导航', () => {
  beforeEach(() => {
    replace.mockReset()
  })

  it('普通工作台页面不显示病历助手二级导航', async () => {
    const wrapper = mountLayout('/workbench')
    await flushPromises()
    expect(wrapper.find('.portal-top-nav').text()).toContain('病历助手')
    expect(wrapper.find('.portal-sub-nav').exists()).toBe(false)
  })

  it('进入病历助手后在顶栏下显示二级导航并保持一级导航激活', async () => {
    const wrapper = mountLayout('/case-assistant/cases')
    await flushPromises()
    const links = wrapper.findAll('.portal-sub-nav a')
    expect(links.map((link) => link.text())).toEqual(['住院病案', '归档检索', '住院统计'])
    expect(links[0].attributes('href')).toBe('/case-assistant/cases')
    expect(links[1].attributes('href')).toBe('/case-assistant/archives')
    expect(links[2].attributes('href')).toBe('/case-assistant/statistics')
    expect(links[0].classes()).toContain('active')
    expect(wrapper.find('.portal-top-nav a.active').text()).toBe('病历助手')
  })

  it('切换病历助手二级页面时二级导航高亮跟随', async () => {
    const wrapper = mountLayout('/case-assistant/archives')
    await flushPromises()
    expect(wrapper.findAll('.portal-sub-nav a')[0].classes()).not.toContain('active')
    expect(wrapper.findAll('.portal-sub-nav a')[1].classes()).toContain('active')

    const stats = mountLayout('/case-assistant/statistics')
    await flushPromises()
    expect(stats.findAll('.portal-sub-nav a')[2].classes()).toContain('active')
  })
})
