import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import OnlineConsult from '../views/doctor/OnlineConsultView.vue'
import { gateway } from '../api/online'

vi.mock('vue-router', () => ({ useRouter: () => ({}) }))
vi.mock('../api/online', async (importOriginal) => ({
  ...(await importOriginal()),
  gateway: vi.fn(),
}))

it('keeps drafts separate and only accepts decisions on the doctor turn', async () => {
  const rows = ['A', 'B'].map((id) => ({
    session_id: id,
    patient_id: 'P' + id,
    fsm_state: 'S_WAIT_DOCTOR',
  }))
  gateway.mockImplementation(async (path) => {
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
