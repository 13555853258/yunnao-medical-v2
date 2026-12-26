import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requestGateway } from '@/utils/request'
import HelpPage from '@/pages/ai/service.vue'
import HealthTimeline from '@/pages/profile/health-timeline.vue'

vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'patient-token' }))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn(), showError: vi.fn() }))
vi.mock('@dcloudio/uni-app', () => ({ onShow: (load: () => void) => load() }))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    loadProfile: vi.fn().mockResolvedValue(undefined),
    gatewayProfile: { chronic_diseases: ['演示慢性病'], allergies: ['演示过敏史'] },
  }),
}))

const gateway = vi.mocked(requestGateway)
const date = Date.UTC(2026, 11, 18, 16, 30)
const knowledge = '/v1/ai-triage/knowledge'
const examPath = '/v1/ai-triage/examinations'
const ctArticle = {
  id: 'KN_CT', version: 3, category: 'EXAM_PREPARATION', exam_name: 'CT',
  question: 'CT 检查准备', answer: '按检查单说明准备。', source_title: '演示检查单',
  source_note: '虚构检查流程', updated_at_ms: date, demo: true,
}
const ctOrder = {
  id: 'EX_CT', item_name: 'CT检查', status: 'PENDING', created_at_ms: date, demo: true,
}

beforeEach(() => {
  gateway.mockReset()
  vi.mocked(uni.getStorageSync).mockReturnValue('demo-token')
})

describe('医院知识库', () => {
  it('空腹问题先明确项目，检查单在审核说明之前，反馈附带知识版本', async () => {
    gateway.mockImplementation(async ({ url }) => {
      if (url === examPath) return { items: [ctOrder], total: 1 }
      if (url === `${knowledge}/KN_CT/feedback`) return { recorded: true }
      return { items: [ctArticle] }
    })
    const page = mount(HelpPage)
    await flushPromises()
    await page.get('input').setValue('检查前需要空腹吗？')
    await page.get('.search-button').trigger('tap')
    await flushPromises()

    expect(page.text()).toContain('请选择具体检查项目')
    expect(page.find('.article').exists()).toBe(false)
    expect(page.get('.order-link').attributes('url')).toBe('/pages/reports/detail?id=EX_CT')

    await page.get('.exam-options button').trigger('tap')
    await flushPromises()
    expect(page.get('.order-link').attributes('url')).toBe('/pages/reports/detail?id=EX_CT')
    expect(page.text().indexOf('我的检查单')).toBeLessThan(page.text().indexOf(ctArticle.question))
    expect(page.text()).toContain('2026-12-19')
    await page.get('.source button').trigger('tap')
    expect(page.text()).toContain(ctArticle.source_note)
    await page.get('.feedback button').trigger('tap')
    await flushPromises()
    expect(gateway).toHaveBeenCalledWith({
      url: `${knowledge}/KN_CT/feedback`, method: 'POST', data: { version: 3, helpful: true },
    })
    expect(page.text()).toContain('已收到你的反馈')
    page.unmount()
  })
})

describe('健康档案时间线', () => {
  it('合并不同记录并保持日期顺序，检查加载失败时仍显示其他记录', async () => {
    let failExaminations = true
    gateway.mockImplementation(async ({ url }) => {
      if (url === '/v1/records/me') return { sessions: [] }
      if (url === examPath) {
        if (failExaminations) throw new Error('暂时无法加载')
        return { items: [{ ...ctOrder, status: 'COMPLETED', completed_at_ms: date + 60_000 }], total: 1 }
      }
      if (url.endsWith('/prescriptions')) return {
        items: [{ id: 'RX_X', status: 'DISPENSED', created_at_ms: date, drugs: [{ name: '演示药品' }] }], total: 1,
      }
      return { items: [{ id: 'MR_X', diagnosis: '演示门诊', created_at_ms: date - 3_600_000 }], total: 1 }
    })
    const page = mount(HealthTimeline)
    await flushPromises()

    expect(page.text()).toContain('检查报告暂时无法加载')
    expect(page.text()).toContain('演示慢性病')
    expect(page.text()).toContain('演示过敏史')
    expect(page.get('.medication-link').attributes('url')).toBe('/pages/prescriptions/detail?id=RX_X')
    expect(page.findAll('.date').map(item => item.text())).toEqual(['2026-12-19', '2026-12-18'])
    expect(page.findAll('.event').map(item => item.attributes('url'))).toEqual([
      '/pages/prescriptions/detail?id=RX_X', '/pages/medical-records/detail?id=MR_X&type=outpatient',
    ])

    failExaminations = false
    await page.get('.error-state button').trigger('tap')
    await flushPromises()
    expect(page.find('.error-state').exists()).toBe(false)
    expect(page.findAll('.event').map(item => item.attributes('url'))).toEqual([
      '/pages/reports/detail?id=EX_CT', '/pages/prescriptions/detail?id=RX_X',
      '/pages/medical-records/detail?id=MR_X&type=outpatient',
    ])
    expect(gateway.mock.calls.filter(([call]) => call.url === '/v1/records/me')).toHaveLength(1)
    page.unmount()
  })
})
