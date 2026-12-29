import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const auth = vi.hoisted(() => ({
  loading: false,
  patient: null,
  gatewayProfile: { patient_id: 'P10001', is_initialized: true, gender: '女', age: 32, chronic_diseases: [], allergies: [] },
  gatewayContact: { display_name: '测试患者', phone: '13800000000', avatar_media_id: '' },
  gatewayUsername: 'patient',
  gatewayAvatarUrl: '',
  isLoggedIn: () => true,
  loadProfile: vi.fn(),
  loadGatewayContact: vi.fn(),
  logout: vi.fn(),
  login: vi.fn(),
}))

vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true }))
vi.mock('@/utils/request', () => ({ API_BASE_URL: 'http://localhost:8080', showError: vi.fn() }))
vi.mock('@/utils/patient-health-profile', () => ({ getPatientHealthInfo: vi.fn(() => ({})) }))
vi.mock('@dcloudio/uni-app', () => ({ onShow: (fn: () => void) => fn() }))

import ProfilePage from '@/pages/profile/index.vue'
import rawPagesConfig from '@/pages.json'

interface PageConfig {
  path: string
  style?: { navigationBarTitleText?: string }
}

const pagesConfig = rawPagesConfig as { pages: PageConfig[] }

function pageTitle(path: string) {
  return pagesConfig.pages.find(page => page.path === path)?.style?.navigationBarTitleText
}

function profileRows(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('.card > view').map(row => ({
    title: row.find('text').text().trim(),
    row,
  }))
}

describe('患者端入口收口与命名', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(uni, { navigateTo: vi.fn() })
    auth.loadProfile.mockResolvedValue(undefined)
    auth.loadGatewayContact.mockResolvedValue(undefined)
  })

  it('个人中心只保留一个住院服务入口，不再单列归档病案入口', async () => {
    const wrapper = mount(ProfilePage)
    await flushPromises()

    const rows = profileRows(wrapper)
    const titles = rows.map(row => row.title)
    expect(titles.filter(title => title === '住院服务')).toHaveLength(1)
    expect(titles.filter(title => title === '归档病案')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('归档病案')

    await rows.find(row => row.title === '住院服务')!.row.trigger('tap')
    expect(uni.navigateTo).toHaveBeenCalledWith({ url: '/pages/inpatient/index' })
    wrapper.unmount()
  })

  it('个人中心与页面路由使用门诊/问诊病历命名，不再出现电子病历', async () => {
    const wrapper = mount(ProfilePage)
    await flushPromises()

    const rows = profileRows(wrapper)
    expect(rows.map(row => row.title)).toContain('门诊/问诊病历')
    expect(rows.map(row => row.title)).not.toContain('电子病历')
    expect(wrapper.text()).not.toContain('电子病历')

    await rows.find(row => row.title === '门诊/问诊病历')!.row.trigger('tap')
    expect(uni.navigateTo).toHaveBeenCalledWith({ url: '/pages/medical-records/list' })

    expect(pageTitle('pages/medical-records/list')).toBe('门诊/问诊病历')
    expect(pageTitle('pages/medical-records/detail')).toBe('门诊/问诊病历详情')
    expect(JSON.stringify(pagesConfig)).not.toContain('电子病历')
    expect(pageTitle('pages/inpatient/index')).toBe('住院服务')
    expect(pagesConfig.pages.some(page => page.path.includes('archive'))).toBe(false)
    wrapper.unmount()
  })
})
