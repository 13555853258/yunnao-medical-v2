import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import OnlineConsult from '../views/doctor/OnlineConsultView.vue'
import { gateway } from '../api/online'

vi.mock('vue-router', () => ({ useRouter: () => ({}) }))
vi.mock('../api/online', async (importOriginal) => ({
  ...(await importOriginal()),
  gateway: vi.fn(),
}))

beforeEach(() => { gateway.mockReset() })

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
      return { session_id: 'A', fsm_state: 'S1_CONSULTING', action_kind: 'ASK', reply_text: 'A 的追问' }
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
    expect(wrapper.find('.queue').exists()).toBe(false)
    expect(wrapper.get('.desk [role=status]').text()).toContain('等待患者回复')
    expect(wrapper.getComponent({ name: 'OnlineThread' }).props('detail').messages.at(-1).content).toBe('A 的追问')
    expect(wrapper.find('form').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})

it('suggests in-hospital exams while keeping custom and multiple exam advice items', async () => {
  let row = { session_id: 'A', patient_id: 'PA', fsm_state: 'S_WAIT_DOCTOR' }
  gateway.mockImplementation(async (path) => {
    if (path === '/doctor/sessions') return { sessions: row.fsm_state === 'S_WAIT_DOCTOR' ? [row] : [] }
    if (path === '/ai-triage/doctor/exam-catalog') {
      return { items: [{ code: 'CBC', name: '血常规', price_cents: 2000 }] }
    }
    if (path === '/doctor/sessions/A/decide') {
      row = { ...row, fsm_state: 'S_WAIT_EXAM' }
      return { ...row, action_kind: 'ADVISE_EXAM', reply_text: '请检查' }
    }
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
    expect(wrapper.get('.desk [role=status]').text()).toContain('回传报告')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.findAll('.patient')).toHaveLength(0)
    row = { ...row, fsm_state: 'S_WAIT_DOCTOR', messages: [{ role: 'exam_upload', content: '报告已到' }] }
    await wrapper.get('.desk aside header button').trigger('click')
    await flushPromises()
    expect(wrapper.get('form textarea').element.value).toBe('')
    expect(wrapper.getComponent({ name: 'OnlineThread' }).props('detail').messages[0].content).toBe('报告已到')
  } finally {
    wrapper.unmount()
  }
})

it('keeps the draft on failure and stays on the completed visit until explicit return', async () => {
  const row = { session_id: 'A', patient_id: 'PA', fsm_state: 'S_WAIT_DOCTOR' }
  const requests = []
  gateway.mockImplementation(async (path, options) => {
    if (path === '/doctor/sessions') return { sessions: requests.length < 2 ? [row] : [] }
    if (path.endsWith('/decide')) {
      requests.push(options.requestId)
      if (requests.length === 1) throw Error('请求失败')
      return { session_id: 'A', fsm_state: 'S4_COMPLETED', reply_text: '医嘱示例' }
    }
    return row
  })
  const wrapper = mount(OnlineConsult, {
    global: { stubs: {
      ElButton: { template: '<button type="button"><slot /></button>' },
      ElAlert: true, ElDialog: true, ElImage: true, DoctorAssist: true,
    } },
  })
  try {
    await flushPromises()
    await wrapper.get('.patient').trigger('click')
    await flushPromises()
    await wrapper.findAll('.actions button').find(button => button.text() === '结束问诊').trigger('click')
    await wrapper.get('form input').setValue('示例')
    await wrapper.get('form textarea').setValue('医嘱示例')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('form textarea').element.value).toBe('医嘱示例')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(requests).toHaveLength(2)
    expect(requests[1]).toBe(requests[0])
    expect(wrapper.get('.desk [role=status]').text()).toContain('问诊已完成')
    expect(wrapper.get('article').text()).toContain('医嘱示例')
    expect(wrapper.find('form').exists()).toBe(false)
    await wrapper.get('.business-page-heading button').trigger('click')
    expect(wrapper.find('.queue').exists()).toBe(true)
  } finally {
    wrapper.unmount()
  }
})

it('preserves reading position per patient and offers a jump when a reply arrives', async () => {
  const rows = ['A', 'B'].map(session_id => ({ session_id, patient_id: 'P' + session_id, fsm_state: 'S1_CONSULTING' }))
  gateway.mockImplementation(async path => {
    if (path === '/doctor/sessions') return { sessions: [...rows] }
    return { ...rows.find(row => path.endsWith('/' + row.session_id)) }
  })
  const wrapper = mount(OnlineConsult, { global: { stubs: {
    ElButton: { template: '<button type="button"><slot /></button>' },
    ElDialog: true, ElAlert: true, OnlineThread: true, DoctorAssist: true,
  } } })
  try {
    await flushPromises()
    const select = async index => {
      await wrapper.findAll('button.patient')[index].trigger('click')
      await flushPromises()
    }
    await select(0)
    const thread = wrapper.get('.thread').element
    Object.defineProperties(thread, { scrollHeight: { value: 1600 }, clientHeight: { value: 550 } })
    thread.scrollTop = 200
    rows[0] = { ...rows[0], fsm_state: 'S_WAIT_DOCTOR', messages: [{ role: 'patient', content: '新回复' }] }
    await wrapper.get('.desk aside header button').trigger('click')
    await flushPromises()
    expect(thread.scrollTop).toBe(200)
    expect(wrapper.get('.latest').text()).toContain('查看新消息')
    await select(1)
    expect(thread.scrollTop).toBeGreaterThanOrEqual(1050)
    expect(wrapper.find('.latest').exists()).toBe(false)
    await select(0)
    expect(thread.scrollTop).toBe(200)
    await wrapper.get('.latest').trigger('click')
    expect(thread.scrollTop).toBeGreaterThanOrEqual(1050)
    expect(wrapper.find('.latest').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})

it('restores the draft only for the current doctor, patient and message turn', async () => {
  const { ref } = await import('vue')
  const doctor = ref({ doctor_id: 'DOC_A' })
  const row = { session_id: 'S', patient_id: 'P', fsm_state: 'S_WAIT_DOCTOR', messages: [] }
  gateway.mockImplementation(async path => path === '/doctor/sessions' ? { sessions: [{ ...row }] } : { ...row })
  async function open() {
    const page = mount(OnlineConsult, { global: {
      provide: { onlineDoctor: doctor },
      stubs: { ElButton: { template: '<button type="button"><slot /></button>' },
        ElAlert: true, ElDialog: true, OnlineThread: true, DoctorAssist: true },
    } })
    await flushPromises()
    await page.get('.patient').trigger('click')
    await flushPromises()
    return page
  }
  let page = await open()
  await page.get('textarea').setValue('本轮问题')
  page.unmount()
  doctor.value = { doctor_id: 'DOC_B' }
  page = await open()
  expect(page.get('textarea').element.value).toBe('')
  page.unmount()
  doctor.value = { doctor_id: 'DOC_A' }
  page = await open()
  expect(page.get('textarea').element.value).toBe('本轮问题')
  row.messages = [{ role: 'patient', content: '下一轮', created_at_ms: 200 }]
  await page.get('.desk aside header button').trigger('click')
  await flushPromises()
  expect(page.get('textarea').element.value).toBe('')
  page.unmount()
})
