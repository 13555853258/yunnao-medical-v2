import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ElMessageBox } from 'element-plus'
import { exams, LabAuthError } from '@/api/unified'
import UnifiedLab from '@/views/UnifiedLab.vue'

const paid = {
  exam_id: 'EXAM_abc',
  patient_id: 'P1',
  name: '演示项目',
  status: 'PAID',
  paid_at_ms: 2000,
}
const success = (data: object) => ({ ok: true, status: 200, json: async () => ({ code: 0, data }) })
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('signs into a dedicated queue, samples, publishes, and releases operator state', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
    'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
  )
  const accepted = { ...paid, status: 'ACCEPTED' }
  const performed = { ...accepted, status: 'PERFORMED', performed_at_ms: 3000 }
  const published = { ...paid, status: 'PUBLISHED', summary: '联调', report_text: '模拟内容' }
  const send = vi
    .fn()
    .mockResolvedValueOnce(success({ items: [paid], total: 1 }))
    .mockResolvedValueOnce(success(accepted))
    .mockResolvedValueOnce(success({ items: [accepted], total: 1 }))
    .mockResolvedValueOnce(success(performed))
    .mockResolvedValueOnce(success({ items: [performed], total: 1 }))
    .mockResolvedValueOnce(success(published))
    .mockResolvedValueOnce(success({ items: [published], total: 1 }))
  vi.stubGlobal('fetch', send)
  const page = mount(UnifiedLab, {
    global: { stubs: { ElButton: { template: '<button type="button"><slot /></button>' } } },
  })
  try {
    await page.get('input').setValue('lab-token')
    await page.get('form').trigger('submit')
    await flushPromises()
    expect(send.mock.calls[0][1].headers.Authorization).toBe('Bearer lab-token')
    const acceptButton = page
      .findAll('tbody button')
      .find((button) => button.text().trim() === '受理')
    await acceptButton!.trigger('click')
    await flushPromises()
    expect(send.mock.calls[1][0]).toBe('/v1/ai-triage/lab/exam-orders/EXAM_abc/accept')
    expect(page.text()).toContain('完成采样后方可录入报告')
    const performButton = page
      .findAll('.detail button')
      .find((button) => button.text().trim() === '完成采样')
    await performButton!.trigger('click')
    await flushPromises()
    expect(send.mock.calls[3][0]).toBe('/v1/ai-triage/lab/exam-orders/EXAM_abc/perform')
    expect(send.mock.calls[3][1].body).toBeUndefined()
    await page.findAll('textarea')[0].setValue('联调')
    await page.findAll('textarea')[1].setValue('模拟内容')
    await page.get('form').trigger('submit')
    await flushPromises()
    expect(send.mock.calls[5][0]).toBe('/v1/ai-triage/lab/exam-orders/EXAM_abc/publish')
    expect(JSON.parse(send.mock.calls[5][1].body)).toEqual({ summary: '联调', report_text: '模拟内容' })
    expect(page.text()).toContain('模拟内容')
    await page.get('.strip button').trigger('click')
    expect(page.text()).not.toContain('模拟内容')
    expect(page.get('input').element.value).toBe('')
  } finally {
    page.unmount()
  }
})

it('rejects invalid lab credentials before rendering records', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 401, json: async () => ({}) }))
  await expect(exams('invalid', 'ALL', 20, 0)).rejects.toThrow(LabAuthError)
})
