import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requestGateway } from '@/utils/request'

const page = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  show: () => {},
}))

vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'patient' }))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn(), showError: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isLoggedIn: () => true }) }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: (query: Record<string, string>) => void) => load(page.query),
  onShow: (show: () => void) => { page.show = show; show() },
  onHide: vi.fn(),
  onUnload: vi.fn(),
}))

import RecordDetail from '@/pages/medical-records/detail.vue'

const api = vi.mocked(requestGateway)
const stubs = { 'scroll-view': { template: '<div><slot /></div>' } }
const visit = {
  id: 'ENC_1',
  appointment_id: 'APPT_1',
  demo: false,
  created_at_ms: 1798070400000,
  diagnosis: '门诊诊断',
  doctor_name: '林医生',
}
const portalCall = {
  url: '/v1/patient/inpatient/portal',
  timeout: 15000,
  timeoutMessage: '查询住院信息超时，请稍后重试',
}

function preAdmission(overrides: Record<string, unknown> = {}) {
  return {
    pre_admission_no: 'PRE_1',
    case_no: 'CASE_1',
    patient_id: 'P1',
    source_encounter_id: 'ENC_1',
    status: 'WAITING',
    ...overrides,
  }
}

function portal(preAdmissions: unknown[]) {
  return { portal: { patient_id: 'P1', pre_admissions: preAdmissions } }
}

beforeEach(() => {
  api.mockReset()
  page.query = { id: 'ENC_1', type: 'outpatient' }
  vi.mocked(uni.getStorageSync).mockReturnValue('token')
})

describe('门诊病历住院联动提示', () => {
  it('shows the pre-admission notice and inpatient link for a matching visit', async () => {
    api.mockResolvedValueOnce(visit).mockResolvedValueOnce(portal([
      preAdmission({ pre_admission_no: 'PRE_OTHER', source_encounter_id: 'ENC_OTHER' }),
      preAdmission({ pre_admission_no: 'PRE_1', status: 'WAITING' }),
    ]))
    const wrapper = mount(RecordDetail, { global: { stubs } })
    await flushPromises()

    expect(api).toHaveBeenCalledWith(portalCall)
    const notice = wrapper.get('.admission-notice')
    expect(notice.text()).toContain('已登记住院')
    expect(notice.text()).toContain('预入院号')
    expect(notice.text()).toContain('PRE_1')
    expect(notice.text()).toContain('等待床位')
    expect(notice.text()).not.toContain('PRE_OTHER')
    expect(notice.text()).not.toContain('已办理入院')
    const link = notice.findAll('navigator').find(item => item.attributes('url') === '/pages/inpatient/index')
    expect(link?.text()).toContain('查看住院服务')
    expect(wrapper.text()).toContain('门诊诊断')
    wrapper.unmount()
  })

  it('uses admitted wording when the pre-admission already has an encounter', async () => {
    api.mockResolvedValueOnce(visit).mockResolvedValueOnce(portal([
      preAdmission({ pre_admission_no: 'PRE_2', status: 'ADMITTED', encounter_no: 'ENC_IP_1' }),
    ]))
    const wrapper = mount(RecordDetail, { global: { stubs } })
    await flushPromises()

    const notice = wrapper.get('.admission-notice')
    expect(notice.text()).toContain('已办理入院')
    expect(notice.text()).toContain('PRE_2')
    expect(notice.text()).toContain('已入院')
    expect(notice.text()).not.toContain('已登记住院')
    expect(notice.findAll('navigator').some(item => item.attributes('url') === '/pages/inpatient/index')).toBe(true)
    wrapper.unmount()
  })

  it('treats an encounter number as admitted even when the pre-admission status lags behind', async () => {
    api.mockResolvedValueOnce(visit).mockResolvedValueOnce(portal([
      preAdmission({ pre_admission_no: 'PRE_3', status: 'RESERVED', encounter_no: 'ENC_IP_2' }),
    ]))
    const wrapper = mount(RecordDetail, { global: { stubs } })
    await flushPromises()

    const notice = wrapper.get('.admission-notice')
    expect(notice.text()).toContain('已办理入院')
    expect(notice.text()).toContain('已预留床位')
    wrapper.unmount()
  })

  it('hides the notice when there is no active matching pre-admission', async () => {
    api.mockResolvedValueOnce(visit).mockResolvedValueOnce(portal([
      preAdmission({ pre_admission_no: 'PRE_C', status: 'CANCELLED' }),
      preAdmission({ pre_admission_no: 'PRE_E', status: 'EXPIRED' }),
      preAdmission({ pre_admission_no: 'PRE_OTHER', source_encounter_id: 'ENC_OTHER', status: 'RESERVED' }),
    ]))
    const wrapper = mount(RecordDetail, { global: { stubs } })
    await flushPromises()

    expect(wrapper.find('.admission-notice').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('查看住院服务')
    expect(wrapper.text()).toContain('门诊诊断')
    wrapper.unmount()
  })

  it('keeps the record usable and silent when the inpatient portal request fails', async () => {
    api.mockResolvedValueOnce(visit).mockRejectedValueOnce(new Error('network down'))
    const wrapper = mount(RecordDetail, { global: { stubs } })
    await flushPromises()

    expect(wrapper.find('.admission-notice').exists()).toBe(false)
    expect(wrapper.text()).toContain('门诊诊断')
    expect(wrapper.text()).not.toContain('network down')
    expect(wrapper.text()).not.toContain('加载病历失败')
    wrapper.unmount()
  })

  it('skips the inpatient portal for demo records', async () => {
    api.mockResolvedValueOnce({ ...visit, demo: true })
    const wrapper = mount(RecordDetail, { global: { stubs } })
    await flushPromises()

    expect(api).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.admission-notice').exists()).toBe(false)
    wrapper.unmount()
  })

  it('ignores a portal response that arrives after the signed-in account changes', async () => {
    let resolvePortal: (value: unknown) => void = () => {}
    api.mockResolvedValueOnce(visit)
      .mockImplementationOnce(() => new Promise(resolve => { resolvePortal = resolve }) as never)
    const wrapper = mount(RecordDetail, { global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('门诊诊断')

    vi.mocked(uni.getStorageSync).mockReturnValue('other-token')
    resolvePortal(portal([preAdmission({ pre_admission_no: 'PRE_SWITCH', status: 'WAITING' })]))
    await flushPromises()

    expect(wrapper.find('.admission-notice').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('PRE_SWITCH')
    wrapper.unmount()
  })
})
