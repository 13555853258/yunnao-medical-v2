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

const NAV_LABELS = ['工作台', '门诊接诊', '在线接诊', '门诊历史', '库存管理', '住院管理']
const NAV_HREFS = ['/workbench', '/outpatient', '/online', '/history', '/inventory', '/inpatient']

describe('统一医生工作站导航', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    setActivePinia(createPinia())
    replace.mockReset()
    replace.mockResolvedValue(undefined)
  })

  it('顶栏只保留一个「住院管理」一级入口，且不渲染旧版多组二级导航', async () => {
    const wrapper = mountLayout('/workbench')
    await flushPromises()
    const links = wrapper.findAll('.portal-top-nav a')
    expect(links.map((link) => link.text())).toEqual(NAV_LABELS)
    expect(links.map((link) => link.attributes('href'))).toEqual(NAV_HREFS)
    expect(wrapper.find('.portal-sub-nav-wrap').exists()).toBe(false)
    expect(wrapper.find('.ca-assistant-nav').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('病案列表')
    expect(wrapper.text()).not.toContain('归档检索')
    expect(wrapper.text()).not.toContain('智能体任务')
  })

  it('进入住院管理或旧住院路径时只高亮「住院管理」一级入口', async () => {
    const paths = [
      '/inpatient',
      '/inpatient/ENC_1?tab=records',
      '/inpatient/ENC_1/documents/DOC_1',
      '/case-assistant/cases',
      '/case-assistant/archives'
    ]
    for (const path of paths) {
      const wrapper = mountLayout(path)
      await flushPromises()
      const active = wrapper.findAll('.portal-top-nav a.active')
      expect(active, path).toHaveLength(1)
      expect(active[0].text(), path).toBe('住院管理')
      expect(active[0].attributes('href'), path).toBe('/inpatient')
      expect(wrapper.find('.portal-sub-nav-wrap').exists(), path).toBe(false)
      wrapper.unmount()
    }
  })

  it('退出统一工作台时同步清理住院管理的会话缓存与内存医生身份', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_A', name: '医生甲' }))
    const wrapper = mountLayout('/inpatient')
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
