import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestGateway } from '@/utils/request'
import RecordsList from '@/pages/medical-records/list.vue'
import RecordDetail from '@/pages/medical-records/detail.vue'

vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'patient' }))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn(), showError: vi.fn() }))
vi.mock('@dcloudio/uni-app', () => ({
  onShow: vi.fn(),
  onLoad: (load: (query: { id: string }) => void) => load({ id: 'SES%5FABC27' }),
}))

const gateway = vi.mocked(requestGateway)
const stubs = { 'scroll-view': { template: '<div><slot /></div>' } }

afterEach(() => gateway.mockReset())

describe('患者端联合病历', () => {
  it('列表标题与空状态统一使用门诊/问诊病历命名', async () => {
    gateway.mockResolvedValueOnce({ items: [], total: 0 })
    const wrapper = mount(RecordsList, { global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('门诊/问诊病历')
    expect(wrapper.text()).toContain('暂无门诊/问诊病历')
    expect(wrapper.text()).not.toContain('电子病历')
    wrapper.unmount()
  })

  it('用会话编号进入详情并按网关偏移量加载下一页', async () => {
    const sessions = Array.from({ length: 11 }, (_, index) => ({
      session_id: `SES_${index}`,
      diagnosis_summary: '',
      chief_complaint: `问诊主诉 ${index + 1}`,
      doctor_name: '王医生',
      consult_mode: 'HUMAN',
      final_state: 'S_WAIT_DOCTOR',
      created_at_ms: Date.UTC(2026, 11, 19),
    }))
    gateway.mockResolvedValueOnce({ items: [], total: 0 })
      .mockResolvedValueOnce({ sessions }).mockResolvedValueOnce({ sessions: sessions.slice(10) })
    const wrapper = mount(RecordsList, { global: { stubs } })
    await flushPromises()
    expect(gateway).toHaveBeenNthCalledWith(1, { url: '/v1/ai-triage/outpatient-records', data: { limit: 10, offset: 0 } })
    await wrapper.findAll('.record-types button')[1].trigger('tap')
    await flushPromises()

    expect(gateway).toHaveBeenNthCalledWith(2, { url: '/v1/records/me', data: { limit: 11, offset: 0 } })
    expect(wrapper.findAll('.record-card')).toHaveLength(10)
    expect(wrapper.find('.record-card').attributes('url')).toBe('/pages/medical-records/detail?id=SES_0&type=consult')
    expect(wrapper.text()).toContain('等待医生')
    expect(wrapper.get('.resume-link').attributes('url')).toBe('/pages/consult/index?sessionId=SES_0')
    expect(wrapper.text()).not.toContain('病历总数')

    await wrapper.find('.load-more').trigger('tap')
    await flushPromises()

    expect(gateway).toHaveBeenNthCalledWith(3, { url: '/v1/records/me', data: { limit: 11, offset: 10 } })
    expect(wrapper.findAll('.record-card')).toHaveLength(11)
    expect(wrapper.find('.load-more').exists()).toBe(false)
    wrapper.unmount()
  })

  it('使用解码后的会话 ID 请求详情并显示对话', async () => {
    gateway.mockResolvedValueOnce({
      session_id: 'SES_ABC27',
      final_state: 'S4_COMPLETED',
      consult_mode: 'HUMAN',
      doctor_name: '王医生',
      diagnosis: '演示诊断',
      advice: '演示医嘱',
      messages: [
        { turn_no: 1, role: 'patient', content: '演示主诉', media_ids: ['IMG_123'] },
        { turn_no: 1, role: 'assistant', content: '演示回复', media_ids: null },
        { turn_no: 2, role: 'tool', content: '内部附加数据', media_ids: null },
      ],
    })
    const wrapper = mount(RecordDetail, { global: { stubs } })
    await flushPromises()

    expect(gateway).toHaveBeenCalledWith({ url: '/v1/consult/sessions/SES_ABC27' })
    expect(wrapper.text()).toContain('SES_ABC27')
    expect(wrapper.text()).toContain('演示医嘱')
    expect(wrapper.findAll('.consultation-message')).toHaveLength(2)
    expect(wrapper.text()).toContain('图片附件 1 张')
    wrapper.unmount()
  })
})
