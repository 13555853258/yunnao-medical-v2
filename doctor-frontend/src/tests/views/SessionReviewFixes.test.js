import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

const mockRoute = { path: '/workbench', fullPath: '/workbench', query: {} }
const mockPush = vi.fn()
const mockReplace = vi.fn()
const mockRouter = { push: mockPush, replace: mockReplace }

vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => mockRouter
}))

const mockConfirm = vi.fn()
vi.mock('element-plus', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
    ElMessageBox: { confirm: (...args) => mockConfirm(...args) }
  }
})

vi.mock('@element-plus/icons-vue', async (importOriginal) => {
  const actual = await importOriginal()
  const iconStub = { template: '<i class="el-icon-stub" />' }
  return {
    ...actual,
    Bell: iconStub,
    Calendar: iconStub,
    ArrowDown: iconStub,
    SwitchButton: iconStub
  }
})

const mockGetDoctorInfo = vi.fn()
const mockGetTodayRegistrations = vi.fn()
const mockStartConsultation = vi.fn()
const mockGetRegistrationDetail = vi.fn()
vi.mock('@/api/doctor', () => ({
  getDoctorInfo: (...args) => mockGetDoctorInfo(...args),
  getTodayRegistrations: (...args) => mockGetTodayRegistrations(...args),
  startConsultation: (...args) => mockStartConsultation(...args),
  getRegistrationDetail: (...args) => mockGetRegistrationDetail(...args)
}))

const mockGetDoctorMe = vi.fn()
const mockDoctorLogin = vi.fn()
vi.mock('@/api/caseAssistant', () => ({
  getDoctorMe: (...args) => mockGetDoctorMe(...args),
  doctorLogin: (...args) => mockDoctorLogin(...args)
}))

import {
  CASE_ASSISTANT_UNAUTHORIZED_EVENT,
  doctorProfileKey,
  doctorProfileTokenKey,
  doctorTokenKey
} from '@/api/caseAssistantGateway'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import LayoutView from '@/views/doctor/LayoutView.vue'
import CaseAssistantLayout from '@/views/case-assistant/CaseAssistantLayout.vue'

const routerLinkStub = {
  props: ['to'],
  template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>'
}

const layoutStubs = {
  RouterLink: routerLinkStub,
  RouterView: { template: '<div />' },
  ElDropdown: { template: '<div><slot /><slot name="dropdown" /></div>' },
  ElDropdownMenu: { template: '<div><slot /></div>' },
  ElDropdownItem: {
    inheritAttrs: false,
    template: '<button type="button" v-bind="$attrs"><slot /></button>'
  },
  ElDrawer: {
    props: ['modelValue'],
    template: '<div v-if="modelValue"><slot /></div>'
  }
}

const caseAssistantStubs = {
  RouterLink: routerLinkStub,
  RouterView: { template: '<div />' }
}

let pinia

function mountLayoutView() {
  return mount(LayoutView, {
    global: {
      plugins: [pinia, ElementPlus],
      stubs: layoutStubs
    }
  })
}

function mountAssistantLayout() {
  return mount(CaseAssistantLayout, {
    global: {
      plugins: [pinia, ElementPlus],
      stubs: caseAssistantStubs
    }
  })
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  vi.stubGlobal('WebSocket', class {
    static OPEN = 1
    constructor(url) {
      this.url = url
      this.readyState = 0
    }
    close() {
      this.readyState = 3
    }
    send() {}
  })
  pinia = createPinia()
  setActivePinia(pinia)
  mockConfirm.mockReset().mockResolvedValue('confirm')
  mockPush.mockReset()
  mockReplace.mockReset()
  mockGetDoctorInfo.mockReset().mockResolvedValue({
    data: { id: 'DOC_A', name: '医生甲', departmentName: '呼吸内科', title: '主治医师' }
  })
  mockGetTodayRegistrations.mockReset().mockResolvedValue({ data: [] })
  mockStartConsultation.mockReset()
  mockGetRegistrationDetail.mockReset()
  mockGetDoctorMe.mockReset()
  mockDoctorLogin.mockReset()
  mockRoute.path = '/workbench'
  mockRoute.fullPath = '/workbench'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('旧 /api 模式退出登录清理病历助手会话（M10）', () => {
  function seedDoctorASession() {
    localStorage.setItem('token', 'legacy-doctor-a')
    sessionStorage.setItem(doctorTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({
      doctor_id: 'DOC_A',
      name: '医生甲',
      department: '呼吸内科'
    }))
  }

  it('确认退出后、跳转前清空 sessionStorage 三个键与 Pinia 状态，下一位医生进入病历助手不会沿用旧资料', async () => {
    seedDoctorASession()
    const store = useCaseAssistantStore()
    expect(store.isAuthenticated).toBe(true)
    expect(store.doctorName).toBe('医生甲')

    let storageAtNavigation = null
    mockPush.mockImplementation(() => {
      storageAtNavigation = {
        legacyToken: localStorage.getItem('token'),
        doctorToken: sessionStorage.getItem(doctorTokenKey),
        doctorProfile: sessionStorage.getItem(doctorProfileKey),
        doctorProfileToken: sessionStorage.getItem(doctorProfileTokenKey)
      }
    })

    const wrapper = mountLayoutView()
    await flushPromises()
    const logoutButton = wrapper.findAll('button').find((button) => button.text().includes('退出登录'))
    expect(logoutButton).toBeTruthy()
    await logoutButton.trigger('click')
    await flushPromises()

    expect(mockConfirm).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/login')
    expect(storageAtNavigation).toEqual({
      legacyToken: null,
      doctorToken: null,
      doctorProfile: null,
      doctorProfileToken: null
    })
    expect(localStorage.getItem('token')).toBeNull()
    expect(sessionStorage.getItem(doctorTokenKey)).toBeNull()
    expect(sessionStorage.getItem(doctorProfileKey)).toBeNull()
    expect(sessionStorage.getItem(doctorProfileTokenKey)).toBeNull()
    expect(store.isAuthenticated).toBe(false)
    expect(store.doctor).toBeNull()
    expect(store.doctorId).toBe('')
    wrapper.unmount()

    // 医生 B 登录旧门诊（只写旧 localStorage token），进入病历助手时不能沿用医生 A 的会话与资料。
    localStorage.setItem('token', 'legacy-doctor-b')
    mockRoute.path = '/case-assistant/cases'
    mockRoute.fullPath = '/case-assistant/cases'
    const assistant = mountAssistantLayout()
    await flushPromises()

    expect(mockGetDoctorMe).not.toHaveBeenCalled()
    expect(assistant.text()).not.toContain('医生甲')
    expect(mockReplace).toHaveBeenCalledWith({
      path: '/case-assistant/login',
      query: { next: '/case-assistant/cases' }
    })
    assistant.unmount()
  })

  it('取消退出确认时保留病历助手会话且不跳转', async () => {
    seedDoctorASession()
    mockConfirm.mockRejectedValue('cancel')
    const store = useCaseAssistantStore()
    const wrapper = mountLayoutView()
    await flushPromises()

    const logoutButton = wrapper.findAll('button').find((button) => button.text().includes('退出登录'))
    await logoutButton.trigger('click')
    await flushPromises()

    expect(mockPush).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(doctorTokenKey)).toBe('doctor-a-token')
    expect(sessionStorage.getItem(doctorProfileTokenKey)).toBe('doctor-a-token')
    expect(JSON.parse(sessionStorage.getItem(doctorProfileKey)).doctor_id).toBe('DOC_A')
    expect(store.isAuthenticated).toBe(true)
    expect(store.doctorId).toBe('DOC_A')
    wrapper.unmount()
  })
})

describe('病历助手布局恢复身份的令牌切换与卸载处理（M11）', () => {
  beforeEach(() => {
    mockRoute.path = '/case-assistant/cases'
    mockRoute.fullPath = '/case-assistant/cases'
  })

  it('等待期间令牌已切到 token-b 时，旧请求返回 null 不跳登录页并按新令牌重试', async () => {
    let resolveOld
    mockGetDoctorMe
      .mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve }))
      .mockResolvedValueOnce({
        doctor: { doctor_id: 'DOC_B', name: '医生乙', department: '消化内科' }
      })
    sessionStorage.setItem(doctorTokenKey, 'token-a')

    const wrapper = mountAssistantLayout()
    expect(mockGetDoctorMe).toHaveBeenCalledTimes(1)

    sessionStorage.setItem(doctorTokenKey, 'token-b')
    resolveOld({ doctor: { doctor_id: 'DOC_A', name: '医生甲' } })
    await flushPromises()

    expect(mockGetDoctorMe).toHaveBeenCalledTimes(2)
    expect(mockReplace).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('医生乙')
    expect(wrapper.text()).not.toContain('医生甲')
    expect(JSON.parse(sessionStorage.getItem(doctorProfileKey)).doctor_id).toBe('DOC_B')
    expect(sessionStorage.getItem(doctorProfileTokenKey)).toBe('token-b')
    wrapper.unmount()
  })

  it('组件已卸载后恢复请求返回 null 不触发跳转', async () => {
    let resolvePending
    mockGetDoctorMe.mockReturnValueOnce(new Promise((resolve) => { resolvePending = resolve }))
    sessionStorage.setItem(doctorTokenKey, 'token-a')

    const wrapper = mountAssistantLayout()
    expect(mockGetDoctorMe).toHaveBeenCalledTimes(1)
    wrapper.unmount()

    resolvePending(null)
    await flushPromises()

    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('当前确实没有医生令牌时仍跳转登录页', async () => {
    const wrapper = mountAssistantLayout()
    await flushPromises()

    expect(mockGetDoctorMe).not.toHaveBeenCalled()
    expect(mockReplace).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenCalledWith({
      path: '/case-assistant/login',
      query: { next: '/case-assistant/cases' }
    })
    wrapper.unmount()
  })

  it('并发 401 事件已跳转后，挂起恢复请求返回被丢弃且不二次跳转', async () => {
    let resolvePending
    mockGetDoctorMe.mockReturnValueOnce(new Promise((resolve) => { resolvePending = resolve }))
    sessionStorage.setItem(doctorTokenKey, 'token-a')
    const wrapper = mountAssistantLayout()
    expect(mockGetDoctorMe).toHaveBeenCalledTimes(1)

    // 另一个并发请求先返回 401：清理会话并触发过期跳转
    sessionStorage.removeItem(doctorTokenKey)
    sessionStorage.removeItem(doctorProfileKey)
    sessionStorage.removeItem(doctorProfileTokenKey)
    window.dispatchEvent(new CustomEvent(CASE_ASSISTANT_UNAUTHORIZED_EVENT, {
      detail: { path: '/case-assistant/cases' }
    }))
    await flushPromises()
    expect(mockReplace).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenLastCalledWith({
      path: '/case-assistant/login',
      query: { next: '/case-assistant/cases', expired: '1' }
    })

    resolvePending({ doctor: { doctor_id: 'DOC_A', name: '医生甲' } })
    await flushPromises()
    expect(mockReplace).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('令牌过期（401）时只按过期提示跳转一次登录页', async () => {
    sessionStorage.setItem(doctorTokenKey, 'expired-token')
    mockGetDoctorMe.mockImplementationOnce(async () => {
      sessionStorage.removeItem(doctorTokenKey)
      window.dispatchEvent(new CustomEvent(CASE_ASSISTANT_UNAUTHORIZED_EVENT, {
        detail: { path: '/case-assistant/cases' }
      }))
      throw Object.assign(new Error('登录已过期'), { code: 40101, httpStatus: 401 })
    })

    const wrapper = mountAssistantLayout()
    await flushPromises()

    expect(mockReplace).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenCalledWith({
      path: '/case-assistant/login',
      query: { next: '/case-assistant/cases', expired: '1' }
    })
    wrapper.unmount()
  })
})
