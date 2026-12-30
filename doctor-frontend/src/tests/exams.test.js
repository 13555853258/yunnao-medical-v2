import { mount, flushPromises } from '@vue/test-utils'
import { it, expect, vi, afterEach } from 'vitest'
import { ElMessageBox } from 'element-plus'
import Exams from '../components/OutpatientExams.vue'
import { gateway } from '../api/online'
import { inbox } from '../api/outpatient-exams'

vi.mock('../api/online', () => ({ gateway: vi.fn() }))
const root = '/ai-triage/doctor'
const item = { name: '演示项目', code: 'CBC', price_cents: 1500 }
const exam = { ...item, exam_id: 'EXAM_1', status: 'UNPAID' }
const props = { encounterId: 'ENC_a' }
const stubs = { ElButton: { template: '<button><slot /></button>' } }
let view
afterEach(() => {
  view?.unmount()
  vi.restoreAllMocks()
  gateway.mockReset()
})

it('orders a validated catalog code, reuses the request id on timeout, then allows unpaid cancellation', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  const empty = { total: 0, items: [] }
  gateway
    .mockResolvedValueOnce(empty)
    .mockResolvedValueOnce({ items: [item] })
    .mockRejectedValueOnce(Error('暂时不可用'))
    .mockResolvedValueOnce(exam)
    .mockResolvedValueOnce({ total: 1, items: [exam] })
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({ total: 1, items: [{ ...exam, status: 'CANCELLED' }] })
  view = mount(Exams, { props, global: { stubs } })
  await flushPromises()
  await view.get('select').setValue('CBC')
  await view.get('input').setValue('检查备注')
  await view.get('fieldset button').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('暂时不可用')
  await view.get('fieldset button').trigger('click')
  await flushPromises()
  expect(gateway.mock.calls[2]).toEqual(gateway.mock.calls[3])
  expect(gateway.mock.calls[2]).toEqual([
    root + '/encounters/ENC_a/exams',
    {
      data: { code: 'CBC', note: '检查备注' },
      method: 'POST',
      requestId: expect.any(String),
    },
  ])
  expect(view.emitted('blocked').at(-1)).toEqual([true])
  await view.get('article button').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledWith(root + '/exam-orders/EXAM_1/cancel', { method: 'POST' })
  expect(view.text()).toContain('已撤销')
  expect(view.emitted('blocked').at(-1)).toEqual([false])
})

it('requires review of each report and keeps completed encounters read-only', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  const report = { ...exam, status: 'PUBLISHED', report_text: '正文', summary: '摘要' }
  gateway
    .mockResolvedValueOnce({ items: [report], total: 1 })
    .mockResolvedValueOnce({ items: [item] })
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({ items: [{ ...report, status: 'REVIEWED' }], total: 1 })
  view = mount(Exams, { props, global: { stubs } })
  await flushPromises()
  expect(view.text()).toContain('正文')
  await view.get('article button').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledWith(root + '/exam-orders/EXAM_1/review', { method: 'POST' })
  expect(view.text()).toContain('已阅报告')
  await view.setProps({ readonly: true })
  expect(view.find('fieldset').exists()).toBe(false)
  await inbox(20, 0)
  expect(gateway).toHaveBeenLastCalledWith(root + '/exam-orders?status=PUBLISHED&limit=20&offset=0')
})
