import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import Previsit from '@/components/PrevisitForm.vue'
import { requestGateway } from '@/utils/request'

vi.mock('@/utils/request', () => ({ requestGateway: vi.fn() }))
const request = vi.mocked(requestGateway)
const path = '/v1/ai-triage/appointments/APPT_1/previsit'
const render = () => mount(Previsit, { props: { appointmentId: 'APPT_1' } })

beforeEach(() => {
  uni.showModal = vi.fn()
  vi.mocked(uni.getStorageSync).mockReturnValue('patient-token')
  request.mockReset().mockResolvedValueOnce({ version: 0, summary: '', confirmed_at_ms: null })
})

it('does not submit generated text until the patient adopts, edits and confirms it', async () => {
  vi.mocked(uni.showModal).mockImplementationOnce(options => {
    options?.success?.({ confirm: true, cancel: false })
  })
  request.mockResolvedValueOnce({ summary: '整理稿', questions: ['具体何时开始？'], ai_generated: true })
    .mockResolvedValueOnce({ summary: '患者修订', confirmed_at_ms: 123, version: 1 })
  const page = render()
  expect(request).not.toHaveBeenCalled()
  await page.get('.toggle').trigger('tap')
  await flushPromises()
  await page.get('textarea').setValue('测试自述')
  await page.get('.actions button:last-child').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenLastCalledWith({ url: path + '/suggest', method: 'POST',
    data: { symptoms: '测试自述', duration: '', medication: '' } })
  expect(page.text()).toContain('具体何时开始？')
  expect(page.get('.submit').attributes('disabled')).toBeDefined()
  await page.get('.draft button').trigger('tap')
  await page.get('.summary').setValue('患者修订')
  expect(request).toHaveBeenCalledTimes(2)
  await page.get('.submit').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenLastCalledWith({ url: path, method: 'PUT', data: { version: 0, summary: '患者修订' } })
  expect(page.text()).toContain('已确认过摘要')
  page.unmount()
})

it('submits manually edited text without contacting AI', async () => {
  request.mockResolvedValueOnce({ summary: '直接手填', version: 1 })
  const page = render()
  await page.get('.toggle').trigger('tap')
  await flushPromises()
  await page.get('.summary').setValue('直接手填')
  await page.get('.submit').trigger('tap')
  await flushPromises()
  expect(request.mock.calls.map(([options]) => options.url)).toEqual([path, path])
  expect(request).toHaveBeenLastCalledWith({ url: path, method: 'PUT', data: { version: 0, summary: '直接手填' } })
  page.unmount()
})
