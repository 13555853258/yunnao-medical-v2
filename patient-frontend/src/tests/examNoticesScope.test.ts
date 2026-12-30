import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ExamNotices from '@/components/ExamNotices.vue'
import { listExamOrders, type ExamOrder } from '@/api/gateway-exams'

vi.mock('@/api/gateway-exams', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/gateway-exams')>(), listExamOrders: vi.fn(),
}))

const current = { exam_id: 'CURRENT_EXAM', encounter_id: 'ENC_CURRENT', appointment_id: 'APPT_CURRENT',
  status: 'PAID', name: '本次检查' } as ExamOrder
let wrapper: ReturnType<typeof mount> | undefined
beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(uni.getStorageSync).mockReturnValue('token')
  vi.mocked(listExamOrders).mockReset()
})
afterEach(() => { wrapper?.unmount(); vi.useRealTimers() })

it('scopes both reminder reads and their visible results to the selected visit', async () => {
  vi.mocked(listExamOrders).mockResolvedValue({ items: [current,
    { ...current, exam_id: 'OLD', encounter_id: 'ENC_OLD' },
    { ...current, exam_id: 'OTHER', appointment_id: 'APPT_OTHER' },
  ], total: 3 })
  wrapper = mount(ExamNotices, { props: { patient: 'PATIENT', encounterId: 'ENC_CURRENT', appointmentId: 'APPT_CURRENT' } })
  await flushPromises()
  expect(listExamOrders).toHaveBeenCalledWith('ENC_CURRENT', 0)
  expect(wrapper.text()).toContain('1 项检查待完成')
  expect(wrapper.findAll('navigator')[0].attributes('url')).toBe('/pages/reports/list?encounterId=ENC_CURRENT')
})

it('does not query patient-wide examinations without a selected encounter', async () => {
  wrapper = mount(ExamNotices, { props: { patient: 'PATIENT', encounterId: '', appointmentId: '' } })
  await flushPromises()
  expect(listExamOrders).not.toHaveBeenCalled()
  expect(wrapper.find('.exam-notices').exists()).toBe(false)
})

it('discards a previous visit response and prompt when the selected visit changes', async () => {
  let finish!: (value: { items: ExamOrder[]; total: number }) => void
  vi.mocked(listExamOrders).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    .mockResolvedValue({ items: [], total: 0 })
  wrapper = mount(ExamNotices, { props: { patient: 'PATIENT', encounterId: 'ENC_CURRENT', appointmentId: 'APPT_CURRENT' } })
  await wrapper.setProps({ encounterId: 'ENC_NEXT', appointmentId: 'APPT_NEXT' })
  finish({ items: [current], total: 1 })
  await flushPromises()
  expect(listExamOrders).toHaveBeenLastCalledWith('ENC_NEXT', 0)
  expect(wrapper.find('.exam-notices').exists()).toBe(false)
})
