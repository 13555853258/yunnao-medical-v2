import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import OnlineConsult from '../views/doctor/OnlineConsultView.vue'
import { gateway } from '../api/online'

vi.mock('vue-router', () => ({ useRouter: () => ({}) }))
vi.mock('../api/online', async (importOriginal) => ({
  ...(await importOriginal()),
  gateway: vi.fn(),
}))

beforeEach(() => gateway.mockReset())

it('keeps drafts separate and only accepts decisions on the doctor turn', async () => {
  const rows = ['A', 'B'].map((id) => ({
    session_id: id,
    patient_id: 'P' + id,
    fsm_state: 'S_WAIT_DOCTOR',
  }))
  gateway.mockImplementation(async (path) => {
    if (path === '/doctor/drugs/specs?match=fuzzy&names=amxl') {
      return { drugs: [{ drug_id: 1, name: '测试药', stock: 3, status: 1, unit_price_cents: 200 }] }
    }
    if (path === '/doctor/me') return { doctor: { online_status: 1 } }
    if (path === '/doctor/sessions') return { sessions: rows }
    if (path === '/doctor/sessions/A/decide') {
      rows[0] = { ...rows[0], fsm_state: 'S1_CONSULTING' }
      return {}
    }
    return rows.find((row) => path === '/doctor/sessions/' + row.session_id)
  })
  const wrapper = mount(OnlineConsult, {
    global: {
      stubs: { ElButton: { template: '<button type="button"><slot /></button>' }, ElAlert: true, ElEmpty: true, ElDialog: true, OnlineThread: true },
    },
  })
  try {
    await flushPromises()
    const select = async (i) => {
      await wrapper.findAll('button.patient')[i].trigger('click')
      await flushPromises()
    }
    await wrapper.get('input[type="search"]').setValue('pb')
    expect(wrapper.findAll('tbody .patient')).toHaveLength(1)
    expect(wrapper.get('tbody').text()).toContain('PB')
    await wrapper.get('input[type="search"]').setValue('')
    await select(0)
    const action = (label) =>
      wrapper.findAll('form .actions button').find((button) => button.text() === label).trigger('click')
    await action('开具处方')
    await wrapper.get('.lookup input').setValue('amxl')
    await wrapper.get('.lookup input').trigger('keydown.enter')
    await flushPromises()
    await wrapper.get('.result button').trigger('click')
    expect(wrapper.get('form b').text()).toBe('测试药')
    await select(1)
    await action('开具处方')
    expect(wrapper.get('.lookup input').element.value).toBe('')
    expect(wrapper.find('form b').exists()).toBe(false)
    await action('追问')
    await select(0)
    expect(wrapper.get('.lookup input').element.value).toBe('amxl')
    expect(wrapper.get('form b').text()).toBe('测试药')
    await action('追问')
    await wrapper.get('textarea').setValue('A 的追问')
    await select(1)
    expect(wrapper.get('textarea').element.value).toBe('')
    await select(0)
    expect(wrapper.get('textarea').element.value).toBe('A 的追问')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(gateway).toHaveBeenCalledWith(
      '/doctor/sessions/A/decide',
      expect.objectContaining({
        method: 'POST',
        data: { action_kind: 'ASK', question: 'A 的追问' },
      }),
    )
    await select(0)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('等待患者回复')
  } finally {
    wrapper.unmount()
  }
})

it('suggests in-hospital exams while keeping custom and multiple exam advice items', async () => {
  const row = { session_id: 'A', patient_id: 'PA', fsm_state: 'S_WAIT_DOCTOR' }
  gateway.mockImplementation(async (path) => {
    if (path === '/doctor/sessions') return { sessions: [row] }
    if (path === '/ai-triage/doctor/exam-catalog') {
      return { items: [{ code: 'CBC', name: '血常规', price_cents: 2000 }] }
    }
    if (path === '/doctor/sessions/A/decide') return {}
    return row
  })
  const wrapper = mount(OnlineConsult, {
    global: {
      stubs: {
        ElButton: { template: '<button type="button"><slot /></button>' },
        ElAlert: true,
        ElEmpty: true,
        ElDialog: true,
        OnlineThread: true,
      },
    },
  })
  try {
    await flushPromises()
    await wrapper.findAll('button.patient')[0].trigger('click')
    await flushPromises()
    const action = (label) =>
      wrapper.findAll('form .actions button').find((button) => button.text() === label).trigger('click')
    await action('建议检查')
    const exam = wrapper.get('.exam-field input')
    await exam.setValue('自定义检查，血')
    await flushPromises()
    expect(wrapper.get('.option').text()).toBe('血常规￥20.00')
    await wrapper.get('.option').trigger('click')
    expect(exam.element.value).toBe('自定义检查，血常规')
    await wrapper.get('form > fieldset > label input').setValue('待查')
    await wrapper.get('form textarea').setValue('按需复查')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(gateway).toHaveBeenCalledWith(
      '/doctor/sessions/A/decide',
      expect.objectContaining({
        method: 'POST',
        data: {
          action_kind: 'ADVISE_EXAM',
          exam_advice: {
            preliminary_judgment: '待查',
            suggested_exams: ['自定义检查', '血常规'],
            advice: '按需复查',
          },
        },
      }),
    )
  } finally {
    wrapper.unmount()
  }
})
