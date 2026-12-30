import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ElMessageBox } from 'element-plus'
import { gateway } from '../api/online'
import DoctorAssist from '../components/DoctorAssist.vue'

vi.mock('../api/online', () => ({ gateway: vi.fn() }))

function render() {
  return mount(DoctorAssist, {
    props: {
      visit: { encounter_id: 'ENC_1', version: 2, patient_id: 'P01' },
      form: { chief_complaint: '测试主诉', present_illness: '测试记录' },
      fields: [
        { key: 'chief_complaint', label: '主诉' },
        { key: 'present_illness', label: '现病史' },
      ],
      medicines: [{ name: '测试药品', stock: 1 }],
      chart: { patient_id: 'P01', allergies: ['演示过敏史'], past_visits: ['不发送'] },
    },
    global: { stubs: { ElButton: { template: '<button><slot /></button>' } } },
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  gateway.mockReset()
})

it('only sends selected clinical data after confirmation and applies explicitly selected fields', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel').mockResolvedValueOnce('confirm')
  const page = render()
  await page.get('button').trigger('click')
  await flushPromises()
  expect(gateway).not.toHaveBeenCalled()
  gateway.mockResolvedValueOnce({
    draft: { chief_complaint: '整理后的主诉', present_illness: '另一条建议', prescription: '忽略' },
    questions: ['补充什么？'],
    medication_risks: ['请核对过敏史'],
  })
  await page.get('button').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledExactlyOnceWith('/ai-triage/doctor/encounters/ENC_1/assist', {
    method: 'POST',
    data: {
      chief_complaint: '测试主诉',
      present_illness: '测试记录',
      version: 2,
      allergies: ['演示过敏史'],
      chronic_diseases: [],
      medicines: [{ drug_name: '测试药品' }],
    },
  })
  expect(page.text()).toContain('请核对过敏史')
  expect(page.emitted('apply')).toBeUndefined()
  await page.get('input').setValue(true)
  await page.get('.body button').trigger('click')
  expect(page.emitted('apply')).toEqual([[{ chief_complaint: '整理后的主诉' }]])
  expect(page.props('form').chief_complaint).toBe('测试主诉')
  page.unmount()
})

it('suppresses stale suggestions after the physician changes the note', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  gateway.mockResolvedValue({ draft: { chief_complaint: '建议' } })
  const page = render()
  await page.get('button').trigger('click')
  await flushPromises()
  await page.setProps({ form: { chief_complaint: '新内容' } })
  expect(page.text()).toContain('已更新')
  expect(page.find('input').exists()).toBe(false)
  page.unmount()
})

it('requests online suggestions without submitting client identity, transcript or clinical decisions', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  gateway.mockResolvedValue({ questions: ['有多久？'], draft: { diagnosis: '不自动应用' } })
  const page = render()
  await page.setProps({
    visit: { session_id: 'SES_1', patient_id: 'P01', messages: [{ content: '隐私' }] },
  })
  await page.get('button').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledExactlyOnceWith('/doctor/sessions/SES_1/assist', {
    method: 'POST',
    data: { medicines: [{ drug_name: '测试药品' }] },
  })
  expect(page.text()).toContain('有多久？')
  expect(page.text()).not.toContain('不自动应用')
  expect(page.emitted('apply')).toBeUndefined()
  page.unmount()
})
