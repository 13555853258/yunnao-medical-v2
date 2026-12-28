import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

import { useCaseAssistantStore } from '@/stores/caseAssistant'
import { doctorProfileKey, doctorProfileTokenKey, doctorTokenKey } from '@/api/caseAssistantGateway'

const route = vi.hoisted(() => ({ path: '/workbench', query: {} }))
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

function mountLayout(path, query = {}) {
  route.path = path
  route.query = query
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

const NAV_LABELS = ['病案列表', '预入院与床位', '归档检索', '住院统计', '智能体任务', '医生通知']

describe('统一医生工作站导航', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    setActivePinia(createPinia())
    replace.mockReset()
    replace.mockResolvedValue(undefined)
  })

  it('普通工作台页面不显示病历助手二级导航', async () => {
    const wrapper = mountLayout('/workbench')
    await flushPromises()
    expect(wrapper.find('.portal-top-nav').text()).toContain('病历助手')
    expect(wrapper.find('.portal-sub-nav').exists()).toBe(false)
  })

  it('进入病历助手后在顶栏下显示分组二级导航并保持一级导航激活', async () => {
    const wrapper = mountLayout('/case-assistant/cases')
    await flushPromises()
    const nav = wrapper.find('.portal-sub-nav-wrap .ca-assistant-nav')
    expect(nav.exists()).toBe(true)
    expect(nav.attributes('aria-label')).toBe('病历助手导航')
    const groups = nav.findAll('.ca-assistant-nav-group')
    expect(groups).toHaveLength(3)
    expect(groups.map((group) => group.find('.ca-assistant-nav-label').text())).toEqual([
      '病案与入院',
      '归档与统计',
      '助手与提醒'
    ])
    const links = nav.findAll('a')
    expect(links.map((link) => link.text())).toEqual(NAV_LABELS)
    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/case-assistant/cases',
      '/case-assistant/admissions',
      '/case-assistant/archives',
      '/case-assistant/statistics',
      '/case-assistant/agent-tasks',
      '/case-assistant/notifications'
    ])
    expect(links[0].classes()).toContain('active')
    expect(links[0].attributes('aria-current')).toBe('page')
    expect(links.filter((link) => link.attributes('aria-current')).length).toBeGreaterThanOrEqual(1)
    expect(wrapper.find('.portal-top-nav a.active').text()).toBe('病历助手')
  })

  it('切换病历助手二级页面时二级导航高亮与 aria-current 跟随', async () => {
    const cases = [
      { path: '/case-assistant/archives', index: 2 },
      { path: '/case-assistant/statistics', index: 3 },
      { path: '/case-assistant/agent-tasks', index: 4 },
      { path: '/case-assistant/notifications', index: 5 },
      { path: '/case-assistant/admissions', index: 1 },
      { path: '/case-assistant/cases/CASE_1', index: 0 }
    ]
    for (const item of cases) {
      const wrapper = mountLayout(item.path)
      await flushPromises()
      const links = wrapper.findAll('.portal-sub-nav-wrap a')
      links.forEach((link, index) => {
        if (index === item.index) {
          expect(link.classes(), item.path).toContain('active')
          expect(link.attributes('aria-current'), item.path).toBe('page')
        } else {
          expect(link.classes(), item.path).not.toContain('active')
          expect(link.attributes('aria-current'), item.path).toBeUndefined()
        }
      })
      wrapper.unmount()
    }
  })

  it('住院工作台与文书页根据 query.from 高亮所属导航分组', async () => {
    const expectations = [
      { path: '/case-assistant/encounters/ENC_1', query: { from: 'admissions' }, index: 1 },
      { path: '/case-assistant/encounters/ENC_1/documents/DOC_1', query: { from: 'archives' }, index: 2 },
      { path: '/case-assistant/encounters/ENC_1', query: { from: 'notifications' }, index: 5 },
      { path: '/case-assistant/encounters/ENC_1', query: { from: 'agent-tasks' }, index: 4 },
      { path: '/case-assistant/encounters/ENC_1', query: { from: 'case' }, index: 0 },
      { path: '/case-assistant/encounters/ENC_1', query: {}, index: 0 }
    ]
    for (const item of expectations) {
      const wrapper = mountLayout(item.path, item.query)
      await flushPromises()
      const links = wrapper.findAll('.portal-sub-nav-wrap a')
      const active = links.filter((link) => link.classes().includes('active'))
      expect(active).toHaveLength(1)
      expect(active[0].text()).toBe(NAV_LABELS[item.index])
      expect(active[0].attributes('aria-current')).toBe('page')
      wrapper.unmount()
    }
  })

  it('退出统一工作台时同步清理病历助手的会话缓存与内存医生身份', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_A', name: '医生甲' }))
    const wrapper = mountLayout('/case-assistant/cases')
    await flushPromises()
    const store = useCaseAssistantStore()
    expect(store.doctorId).toBe('DOC_A')

    await wrapper.find('.portal-links button').trigger('click')
    await flushPromises()

    expect(replace).toHaveBeenCalledWith('/login')
    expect(sessionStorage.getItem(doctorTokenKey)).toBeNull()
    expect(sessionStorage.getItem(doctorProfileKey)).toBeNull()
    expect(sessionStorage.getItem(doctorProfileTokenKey)).toBeNull()
    expect(store.isAuthenticated).toBe(false)
    expect(store.doctorId).toBe('')
  })
})
