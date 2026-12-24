import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import Consult from '@/pages/consult/index.vue'
import { requestGateway } from '@/utils/request'

vi.mock('@/utils/request', () => ({ requestGateway: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isLoggedIn: () => true }) }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: () => Promise<void>) => { void load() },
  onShow: vi.fn(), onHide: vi.fn(), onUnload: vi.fn(),
}))

const request = vi.mocked(requestGateway)
const directory = { doctors: [{ doctor_id: 'DOC_1', name: '张医生', department: '全科', specialties: ['咳嗽'] }] }
const waiting = { session_id: 'SES_1', doctor_name: '张医生', fsm_state: 'S_WAIT_DOCTOR' }
const render = () => mount(Consult, { global: { stubs: {
  'scroll-view': { template: '<div><slot /></div>' },
  picker: { template: '<div><slot /></div>' },
  navigator: { template: '<a><slot /></a>' },
} } })

beforeEach(() => request.mockReset())

it('shows the online directory and sends the selected doctor, then enables replies only on the patient turn', async () => {
  request.mockResolvedValueOnce(directory).mockResolvedValueOnce(waiting)
    .mockResolvedValueOnce({ ...waiting, fsm_state: 'S1_CONSULTING', reply_text: '持续多久了？' })
    .mockResolvedValueOnce({ ...waiting, fsm_state: 'S_WAIT_EXAM', reply_text: '请提交报告' })
    .mockResolvedValueOnce(waiting)
  const page = render()
  await flushPromises()
  await page.get('.manual').trigger('tap')
  expect(page.get('.option').text()).toContain('咳嗽')
  await page.get('.option').trigger('tap')
  await page.get('.complaint').setValue('咳嗽')
  await page.get('.primary').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenCalledWith(expect.objectContaining({
    data: { chief_complaint: '咳嗽', consult_mode: 'HUMAN', doctor_id: 'DOC_1' },
  }))
  expect(page.find('.answer').exists()).toBe(false)
  await page.get('.waiting .link').trigger('tap')
  await flushPromises()
  expect(page.text()).toContain('持续多久了？')
  await page.get('.answer').setValue('两天')
  await page.get('.send').trigger('tap')
  await flushPromises()
  await page.get('.exam input').setValue('检查项目')
  await page.get('.report').setValue('演示结果')
  await page.get('.exam button').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/v1/consult/sessions/SES_1/exam-results' }))
  expect(page.text()).toContain('演示结果')
  expect(page.find('.waiting').exists()).toBe(true)
  page.unmount()
})

it('keeps the complaint when the online list is refreshed and never starts without a doctor online', async () => {
  request.mockResolvedValueOnce({ doctors: [] }).mockResolvedValueOnce(directory).mockResolvedValueOnce(waiting)
  const page = render()
  await flushPromises()
  await page.get('.complaint').setValue('演示主诉')
  expect(page.get('.primary').attributes('disabled')).toBeDefined()
  await page.get('.link').trigger('tap')
  await flushPromises()
  await page.get('.primary').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({
    data: { chief_complaint: '演示主诉', consult_mode: 'HUMAN', doctor_id: undefined },
  }))
  page.unmount()
})
