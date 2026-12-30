import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { gateway } from '../api/online'
import { ElMessageBox } from 'element-plus'
import Queue from '../views/doctor/OutpatientQueue.vue'
import Visit from '../views/doctor/OutpatientVisit.vue'
import Workbench from '../views/doctor/WorkbenchUnified.vue'

const { route, push } = vi.hoisted(() => ({
  route: { path: '/outpatient', params: { id: 'ENC_1' }, query: {} },
  push: vi.fn(),
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push }),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}))
vi.mock('../api/online', async (importOriginal) => ({
  ...(await importOriginal()),
  gateway: vi.fn(),
}))

const root = '/ai-triage/doctor'
const path = root + '/encounters/ENC_1'
const encounter = {
  patient_id: 'P1',
  encounter_id: 'ENC_1',
  version: 0,
  status: 'IN_PROGRESS',
  triage_summary: '来自导诊的摘要',
  doctor_name: '演示医生',
}
const chart = { record: { patient_id: 'P1', gender: '女', allergies: ['青霉素'] } }
let wrapper
async function render(page) {
  wrapper = mount(page, {
    global: {
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        ElButton: {
          props: ['nativeType'],
          template: '<button :type="nativeType || \'button\'"><slot /></button>',
        },
        ElAlert: { template: '<div><slot /></div>' },
        ElPagination: true,
        OutpatientExams: true,
        PatientPrevisit: true,
      },
    },
  })
  await flushPromises()
}

beforeEach(() => {
  gateway.mockReset()
  push.mockReset()
  route.path = '/outpatient'
  route.query = {}
})
afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('keeps unavailable workbench metrics distinct from empty queues', async () => {
  gateway
    .mockResolvedValueOnce({ total: 0 })
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({
      sessions: [{ fsm_state: 'S_WAIT_DOCTOR' }, { fsm_state: 'S1_CONSULTING' }],
    })
  await render(Workbench)
  expect(wrapper.findAll('.metrics a').map((item) => item.text())).toEqual([
    '今日预约0 人次',
    '未结门诊（含往日）读取失败，请刷新',
    '在线待回复1 人次',
  ])
})

it('only starts checked-in appointments and reuses the request ID after a lost response', async () => {
  gateway
    .mockResolvedValueOnce({
      total: 2,
      appointments: [
        { appointment_id: 'APPT_1', status: 'BOOKED' },
        { appointment_id: 'APPT_2', status: 'BOOKED', checked_in_at_ms: 1000 },
      ],
    })
    .mockResolvedValueOnce({ items: [] })
    .mockRejectedValueOnce(Error('timeout'))
    .mockResolvedValueOnce(encounter)
  await render(Queue)
  expect(wrapper.findAll('td button')).toHaveLength(1)
  await wrapper.get('td button').trigger('click')
  await flushPromises()
  expect(push).not.toHaveBeenCalled()
  await wrapper.get('td button').trigger('click')
  await flushPromises()
  expect(gateway.mock.calls[2]).toEqual([
    root + '/appointments/APPT_2/start',
    { method: 'POST', requestId: expect.any(String) },
  ])
  expect(gateway.mock.calls[3]).toEqual(gateway.mock.calls[2])
  expect(push).toHaveBeenCalledWith('/outpatient/ENC_1')
})

it('opens a previous encounter without starting a new appointment', async () => {
  route.query = { scope: 'active' }
  gateway
    .mockResolvedValueOnce({ total: 1, appointments: [encounter] })
    .mockResolvedValueOnce({ items: [] })
  await render(Queue)
  await wrapper.get('td button').trigger('click')
  expect(gateway).toHaveBeenCalledWith(root + '/appointments?scope=active&limit=20&offset=0')
  expect(gateway).toHaveBeenCalledWith(root + '/call-queue')
  expect(push).toHaveBeenCalledWith('/outpatient/ENC_1')
})

it('starts a checked-in booked appointment even when a preloaded encounter already exists', async () => {
  gateway
    .mockResolvedValueOnce({ total: 1, appointments: [{ appointment_id: 'APPT_SEEDED',
      encounter_id: 'ENC_1', status: 'BOOKED', checked_in_at_ms: 1000 }] })
    .mockResolvedValueOnce({ items: [] })
    .mockResolvedValueOnce(encounter)
  await render(Queue)
  await wrapper.get('td button').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledWith(root + '/appointments/APPT_SEEDED/start', {
    method: 'POST', requestId: expect.any(String),
  })
  expect(push).toHaveBeenCalledWith('/outpatient/ENC_1')
})

it('submits all six fields at the saved version and locks signed records', async () => {
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  gateway
    .mockResolvedValueOnce(encounter)
    .mockResolvedValueOnce(chart)
    .mockResolvedValueOnce({ ...encounter, chief_complaint: '主诉内容', version: 1 })
    .mockResolvedValueOnce({ ...encounter, status: 'COMPLETED', version: 2, treatment: '医嘱内容' })
  await render(Visit)
  expect(wrapper.text()).toContain('青霉素')
  expect(wrapper.text()).toContain('女')
  expect(wrapper.text()).toContain('来自导诊的摘要')
  await wrapper.get('footer button:last-child').trigger('click')
  expect(confirm).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('签署前请填写主诉、诊断、医嘱')
  await wrapper.get('[name=chief_complaint]').setValue('主诉内容')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  const draft = {
    version: 0,
    chief_complaint: '主诉内容',
    present_illness: '',
    past_history: '',
    physical_examination: '',
    diagnosis: '',
    treatment: '',
  }
  expect(gateway).toHaveBeenCalledWith(path + '/draft', {
    method: 'PUT',
    requestId: expect.any(String),
    data: draft,
  })
  await wrapper.get('[name=diagnosis]').setValue('诊断内容')
  await wrapper.get('[name=treatment]').setValue('医嘱内容')
  await wrapper.get('footer button:last-child').trigger('click')
  await flushPromises()
  expect(confirm).toHaveBeenCalledOnce()
  expect(gateway).toHaveBeenCalledWith(path + '/sign', {
    method: 'POST',
    requestId: expect.any(String),
    data: { ...draft, version: 1, diagnosis: '诊断内容', treatment: '医嘱内容' },
  })
  expect(wrapper.find('form').exists()).toBe(false)
  expect(wrapper.text()).toContain('已签署')
  expect(wrapper.text()).not.toContain('青霉素')
})

it('keeps conflicting input alongside the server version and distinguishes unavailable history', async () => {
  gateway
    .mockResolvedValueOnce(encounter)
    .mockRejectedValueOnce(Error('timeout'))
    .mockRejectedValueOnce(Object.assign(Error('conflict'), { code: 40901 }))
    .mockResolvedValueOnce({ ...encounter, version: 1, chief_complaint: '最新内容' })
  await render(Visit)
  expect(wrapper.text()).toContain('过敏史尚未核实')
  await wrapper.get('[name=chief_complaint]').setValue('本地内容')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(wrapper.get('[name=chief_complaint]').element.value).toBe('本地内容')
  expect(wrapper.text()).toContain('最新内容')
  expect(wrapper.get('fieldset').element.disabled).toBe(true)
})

it('never asks for a current chart when reviewing completed records', async () => {
  gateway.mockResolvedValueOnce({ ...encounter, status: 'COMPLETED' })
  await render(Visit)
  expect(gateway).toHaveBeenCalledExactlyOnceWith(path)
  expect(wrapper.find('form').exists()).toBe(false)
})

const drug = {
  drug_id: 1,
  name: '演示药物',
  spec: '测试规格',
  stock: 3,
  status: 1,
  unit_price_cents: 750,
}
const initialNote = { chief_complaint: '主诉', diagnosis: '诊断', treatment: '医嘱' }
const signedNote = {
  ...encounter,
  ...initialNote,
  status: 'COMPLETED',
  version: 1,
  prescription: {
    status: 'PENDING',
    prescription_id: 'RX_1',
    total_amount_cents: 1500,
    items: [
      {
        ...drug,
        drug_name: drug.name,
        boxes: 2,
        dosage: '测试用量',
        frequency: '测试频次',
        duration: '测试疗程',
      },
    ],
  },
}

async function selectDrug() {
  await wrapper.get('.lookup input').setValue(drug.name)
  await wrapper.get('.lookup button').trigger('click')
  await flushPromises()
  await wrapper.get('.result button').trigger('click')
}

it('checks pharmacy availability, persists the selected medication, and signs the confirmed payload with the saved version', async () => {
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  gateway
    .mockResolvedValueOnce({ ...encounter, ...initialNote })
    .mockResolvedValueOnce(chart)
    .mockResolvedValueOnce({
      drugs: [drug, { ...drug, drug_id: 2, stock: 0 }, { ...drug, drug_id: 3, status: 0 }],
    })
    .mockImplementationOnce(async (url, { data }) => ({ ...encounter, ...data, version: 1 }))
    .mockRejectedValueOnce(Object.assign(Error('禁忌过敏原：青霉素'), { code: 40001 }))
    .mockResolvedValueOnce(signedNote)
    .mockResolvedValueOnce({
      ...signedNote,
      prescription: { ...signedNote.prescription, status: 'ORDERED', order_no: 'ORD_1' },
    })
  await render(Visit)
  await selectDrug()
  expect(gateway).toHaveBeenCalledWith('/doctor/drugs/specs?match=fuzzy&names=' + encodeURIComponent(drug.name))
  expect(wrapper.findAll('.result button').every((button) => button.element.disabled)).toBe(true)
  const sign = async () => {
    await wrapper.get('footer button:last-child').trigger('click')
    await flushPromises()
  }
  await sign()
  expect(confirm).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('用量、频次和疗程')
  const fields = wrapper.findAll('.fields input')
  await fields[0].setValue('4')
  await sign()
  expect(confirm).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('1 至 3')
  await fields[0].setValue('2')
  await fields[1].setValue(' 测试用量 ')
  await fields[2].setValue('测试频次')
  await fields[3].setValue('测试疗程')
  await wrapper.get('[name=present_illness]').setValue('已填写')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(gateway.mock.calls.at(-1)[1].data.rx_items).toMatchObject([
    { drug_id: 1, drug_name: '演示药物', boxes: 2, duration: '测试疗程', spec: '测试规格' },
  ])
  expect(wrapper.text()).toContain('药品随病历草稿保存')
  await sign()
  expect(confirm.mock.calls[0][0]).toContain('￥15.00')
  expect(wrapper.text()).toContain('禁忌过敏原：青霉素')
  expect(wrapper.find('.item').exists()).toBe(true)
  expect(gateway.mock.calls.at(-1)[1].data).toMatchObject({ version: 1 })
  expect(gateway.mock.calls.at(-1)[1].data.rx_items).toEqual([
    {
      drug_id: 1,
      boxes: 2,
      unit_price_cents: 750,
      dosage: '测试用量',
      frequency: '测试频次',
      duration: '测试疗程',
    },
  ])
  await sign()
  expect(gateway.mock.calls.at(-1)).toEqual(gateway.mock.calls.at(-2))
  expect(wrapper.text()).toContain('RX_1')
  expect(wrapper.text()).toContain('正在生成订单')
  expect(wrapper.find('form').exists()).toBe(false)
  await wrapper.get('.signed-rx button').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledWith(path)
  expect(gateway).toHaveBeenLastCalledWith(path + '/order-status')
  expect(wrapper.text()).toContain('ORD_1')
  expect(wrapper.text()).not.toContain('已支付')
})

it('prevents prescribing until the patient chart can be verified', async () => {
  const confirm = vi.spyOn(ElMessageBox, 'confirm')
  gateway
    .mockResolvedValueOnce({ ...encounter, ...initialNote })
    .mockRejectedValueOnce(Error('网络中断'))
    .mockResolvedValueOnce({ drugs: [drug] })
  await render(Visit)
  await selectDrug()
  await wrapper.get('footer button:last-child').trigger('click')
  await flushPromises()
  expect(confirm).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('请先读取健康档案')
  await wrapper.get('.item button').trigger('click')
  expect(wrapper.find('.item').exists()).toBe(false)
})

it('shows failed billing on the immutable signed prescription without initiating another order', async () => {
  gateway.mockResolvedValueOnce({
    ...signedNote,
    prescription: { ...signedNote.prescription, status: 'FAILED', error_message: '药品已售罄' },
  })
  await render(Visit)
  expect(wrapper.text()).toContain('药品已售罄')
  expect(wrapper.find('.signed-rx button').exists()).toBe(false)
  expect(gateway).toHaveBeenCalledExactlyOnceWith(path)
})

it('allows prescription-only drafts with unfinished directions and restores them after reopening', async () => {
  gateway
    .mockResolvedValueOnce(encounter)
    .mockResolvedValueOnce(chart)
    .mockResolvedValueOnce({ drugs: [drug] })
    .mockImplementationOnce(async (url, { data }) => ({ ...encounter, ...data, version: 1 }))
  await render(Visit)
  await selectDrug()
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  const draft = gateway.mock.calls.at(-1)[1].data
  expect(draft.rx_items).toEqual([
    {
      drug_id: drug.drug_id,
      drug_name: drug.name,
      spec: drug.spec,
      boxes: 1,
      unit_price_cents: drug.unit_price_cents,
      dosage: '',
      frequency: '',
      duration: '',
    },
  ])
  wrapper.unmount()
  gateway.mockResolvedValueOnce({ ...encounter, ...draft, version: 1 }).mockResolvedValueOnce(chart)
  await render(Visit)
  expect(wrapper.get('.item').text()).toContain(drug.name)
  await wrapper.get('.item button').trigger('click')
  gateway.mockResolvedValueOnce({ ...encounter, version: 2, rx_items: [] })
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(gateway.mock.calls.at(-1)[1].data.rx_items).toEqual([])
})

const paidNote = {
  ...signedNote,
  prescription: { ...signedNote.prescription, status: 'ORDERED', order_no: 'ORD_1' },
}
const paidStatus = {
  prescription_id: 'RX_1',
  order_status: 'PAID',
  order_no: 'ORD_1',
  total_amount_cents: 1500,
}
it('shows the refund warning, withdraws the current signed prescription and can reissue without changing the note', async () => {
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  const withdrawn = {
    ...paidNote,
    version: 2,
    prescription: null,
    prescription_history: [
      { prescription: paidNote.prescription, withdrawn_at_ms: 1798100000000, reason: '需要重新开方' },
    ],
  }
  gateway
    .mockResolvedValueOnce(paidNote)
    .mockResolvedValueOnce(paidStatus)
    .mockResolvedValueOnce(withdrawn)
    .mockResolvedValueOnce({ drugs: [drug] })
    .mockResolvedValueOnce({
      ...withdrawn,
      version: 3,
      prescription: { ...signedNote.prescription, prescription_id: 'RX_2' },
    })
  await render(Visit)
  expect(wrapper.text()).toContain('已付款，待取药')
  await wrapper.get('[aria-label=撤方原因]').setValue('需要重新开方')
  await wrapper.get('.rx-actions input + button').trigger('click')
  await flushPromises()
  expect(confirm.mock.calls.at(-1)[0]).toContain('退款')
  expect(gateway).toHaveBeenLastCalledWith(path + '/withdraw', {
    method: 'POST',
    requestId: expect.any(String),
    data: { version: 1, prescription_id: 'RX_1', reason: '需要重新开方' },
  })
  expect(wrapper.get('details').text()).toContain('需要重新开方')
  await selectDrug()
  for (const field of wrapper.findAll('.fields input').slice(1)) await field.setValue('示例')
  await wrapper.get('.rx-actions form').trigger('submit')
  await flushPromises()
  expect(gateway).toHaveBeenLastCalledWith(path + '/reissue', {
    method: 'POST',
    requestId: expect.any(String),
    data: {
      version: 2,
      rx_items: [
        {
          drug_id: 1,
          boxes: 1,
          unit_price_cents: 750,
          dosage: '示例',
          frequency: '示例',
          duration: '示例',
        },
      ],
    },
  })
  expect(wrapper.text()).toContain('RX_2')
  expect(wrapper.text()).toContain('RX_1')
  expect(wrapper.find('form').exists()).toBe(false)
})

it('never offers withdrawal after pickup and refreshes status before printing', async () => {
  const print = vi.fn()
  vi.stubGlobal('print', print)
  gateway
    .mockResolvedValueOnce(paidNote)
    .mockResolvedValueOnce({ ...paidStatus, order_status: 'PICKED_UP' })
    .mockResolvedValueOnce({ ...paidStatus, order_status: 'REFUNDED' })
  await render(Visit)
  expect(wrapper.find('[aria-label=撤方原因]').exists()).toBe(false)
  expect(wrapper.text()).toContain('已取药')
  await wrapper.get('.rx-actions .row button:last-child').trigger('click')
  await flushPromises()
  expect(print).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('已退款')
})

it('disables signing but leaves draft editing available for outstanding lab orders', async () => {
  gateway.mockResolvedValueOnce(encounter).mockResolvedValueOnce(chart)
  await render(Visit)
  wrapper.findComponent({ name: 'OutpatientExams' }).vm.$emit('blocked', true)
  await flushPromises()
  expect(wrapper.get('footer button:last-child').element.disabled).toBe(true)
  await wrapper.get('[name=diagnosis]').setValue('待复核')
  expect(wrapper.get('footer button:first-child').element.disabled).toBe(false)
})

it('prints only the refreshed prescription and removes the temporary print copy', async () => {
  const print = vi.fn(() => {
    const copy = document.body.querySelector(':scope > .print-copy')
    expect(copy.textContent).toContain('RX_1')
    expect(copy.textContent).not.toContain('撤销处方')
    expect(copy.textContent).not.toContain('来自导诊的摘要')
  })
  vi.stubGlobal('print', print)
  gateway.mockResolvedValueOnce(paidNote).mockResolvedValueOnce(paidStatus).mockResolvedValueOnce(paidStatus)
  await render(Visit)
  await wrapper.get('.rx-actions .row button:last-child').trigger('click')
  await flushPromises()
  expect(print).toHaveBeenCalledOnce()
  expect(document.body.querySelector('.print-copy')).toBeNull()
})

it('creates a follow-up only on explicitly selected signature, never on draft', async () => {
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  const note = { ...encounter, chief_complaint: '症状', diagnosis: '诊断', treatment: '记录' }
  gateway.mockResolvedValueOnce(note).mockResolvedValueOnce(chart)
    .mockResolvedValueOnce({ ...note, treatment: '医嘱', version: 1 })
    .mockResolvedValueOnce({ ...note, version: 2, status: 'COMPLETED', follow_up_due_at_ms: 1800000000000 })
  await render(Visit)
  await wrapper.get('.follow-up input').setValue(true)
  await wrapper.get('[name=treatment]').setValue('医嘱')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(gateway.mock.calls.at(-1)[1].data).not.toHaveProperty('follow_up')
  await wrapper.get('footer button:last-child').trigger('click')
  await flushPromises()
  expect(confirm.mock.calls[0][0]).toContain('安排一次 7 天随访')
  expect(gateway.mock.calls.at(-1)[1].data.follow_up).toBe(true)
  expect(wrapper.text()).toContain('随访时间')
})

function noteStream(...events) {
  const bytes = new TextEncoder().encode([...events, { done: true }].map(row => JSON.stringify(row) + '\n').join(''))
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
      controller.close()
    },
  })
}

it('授权后才预填，分包候选不写入草稿，支持逐项采纳、撤销和忽略', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel').mockResolvedValue('confirm')
  gateway.mockResolvedValueOnce(encounter).mockResolvedValueOnce(chart)
    .mockResolvedValueOnce(noteStream(
      { field: 'chief_complaint', text: '干咳3天', source: 'triage', quote: '干咳3天' },
      { field: 'past_history', text: '过敏史：青霉素', source: 'profile', quote: '青霉素' },
      { field: 'diagnosis', text: '不能采纳', source: 'triage', quote: '干咳' },
    ))
  await render(Visit)
  const toggle = wrapper.get('[role=switch]')
  await toggle.trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledTimes(2)
  await toggle.trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenLastCalledWith(path + '/completions', expect.objectContaining({
    method: 'POST', stream: true, data: expect.objectContaining({ version: 0 }),
  }))
  expect(wrapper.findAll('.ghost')).toHaveLength(2)
  expect(wrapper.text()).not.toContain('有未保存的修改')
  const chief = wrapper.get('[name=chief_complaint]')
  expect(chief.element.value).toBe('')
  await chief.setValue('干')
  await chief.trigger('keydown', { key: 'Tab' })
  expect(chief.element.value).toBe('干咳3天')
  expect(wrapper.get('[name=past_history]').element.value).toBe('')
  await wrapper.get('[name=past_history]').trigger('keydown', { key: 'Escape' })
  expect(wrapper.find('.ghost').exists()).toBe(false)
  await chief.trigger('keydown', { key: 'z', ctrlKey: true })
  expect(chief.element.value).toBe('干')
  await toggle.trigger('click')
  expect(toggle.attributes('aria-checked')).toBe('false')
})

it('编辑后丢弃迟到的流，时长矛盾必须点击核对替换，Tab 不覆盖原文', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  let finish
  gateway.mockResolvedValueOnce({ ...encounter, chief_complaint: '干咳3天', present_illness: '患者干咳3天。' })
    .mockResolvedValueOnce(chart).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await render(Visit)
  await wrapper.get('[role=switch]').trigger('click')
  await flushPromises()
  await wrapper.get('[name=chief_complaint]').setValue('干咳天')
  await wrapper.get('[name=chief_complaint]').setValue('干咳5天')
  finish(noteStream({ field: 'present_illness', text: '过时建议', source: 'triage', quote: '旧记录' }))
  await flushPromises()
  expect(wrapper.text()).not.toContain('过时建议')
  const note = wrapper.get('[name=present_illness]')
  await note.trigger('keydown', { key: 'Tab' })
  expect(note.element.value).toBe('患者干咳3天。')
  await wrapper.get('.hint button').trigger('click')
  expect(note.element.value).toBe('患者干咳5天。')
})

it('报告阅毕后刷新候选，版本过期会清空所有建议并关闭自动请求', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  gateway.mockResolvedValueOnce(encounter).mockResolvedValueOnce(chart)
    .mockResolvedValueOnce(noteStream())
    .mockResolvedValueOnce(noteStream({ field: 'present_illness', source: 'report_0', quote: '示例结果', text: '已阅示例结果' }))
    .mockResolvedValueOnce(noteStream({ error: 'stale' }))
  await render(Visit)
  const toggle = wrapper.get('[role=switch]')
  await toggle.trigger('click')
  await flushPromises()
  vi.useFakeTimers()
  try {
    wrapper.findComponent({ name: 'OutpatientExams' }).vm.$emit('reviewed', 'EX_1')
    await vi.advanceTimersByTimeAsync(600)
    expect(wrapper.text()).toContain('本次已阅报告')
    await wrapper.get('.pilot-tools button:last-child').trigger('click')
    await vi.advanceTimersByTimeAsync(1)
    expect(wrapper.find('.ghost').exists()).toBe(false)
    expect(toggle.attributes('aria-checked')).toBe('false')
    expect(wrapper.text()).toContain('版本已变更')
  } finally {
    vi.useRealTimers()
  }
})

it('中文输入法选字期间不接管 Tab，关闭补全后不再自动请求', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  gateway.mockResolvedValueOnce(encounter).mockResolvedValueOnce(chart)
    .mockResolvedValueOnce(noteStream({ field: 'chief_complaint', text: '干咳3天', source: 'triage', quote: '干咳' }))
  await render(Visit)
  const toggle = wrapper.get('[role=switch]')
  await toggle.trigger('click')
  await flushPromises()
  const editor = wrapper.get('[name=chief_complaint]')
  await editor.trigger('compositionstart')
  await editor.trigger('keydown', { key: 'Tab' })
  expect(editor.element.value).toBe('')
  await editor.trigger('compositionend')
  await toggle.trigger('click')
  vi.useFakeTimers()
  try {
    await editor.setValue('新的主诉')
    await vi.advanceTimersByTimeAsync(800)
    expect(gateway).toHaveBeenCalledTimes(3)
  } finally {
    vi.useRealTimers()
  }
})

it('先采纳原始主诉时，后续现病史仍能从同一条流到达', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  let writer
  const stream = new ReadableStream({ start(c) { writer = c } })
  const send = event => writer.enqueue(new TextEncoder().encode(JSON.stringify(event) + '\n'))
  gateway.mockResolvedValueOnce(encounter).mockResolvedValueOnce(chart).mockResolvedValueOnce(stream)
  await render(Visit)
  await wrapper.get('[role=switch]').trigger('click')
  send({ field: 'chief_complaint', text: '测试主诉', quote: '测试主诉', source: 'triage' })
  await flushPromises()
  await wrapper.get('[name=chief_complaint]').trigger('keydown', { key: 'Tab' })
  send({ field: 'present_illness', text: '示例病史', quote: '示例', source: 'triage' })
  send({ done: true })
  await flushPromises()
  expect(wrapper.get('[name=chief_complaint]').element.value).toBe('测试主诉')
  expect(wrapper.get('.ghost').text()).toBe('示例病史')
  expect(gateway).toHaveBeenCalledTimes(3)
})

it('诊断变化触发医嘱建议，批量采纳病史不会写入医嘱', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  gateway.mockResolvedValueOnce(encounter).mockResolvedValueOnce(chart).mockResolvedValueOnce(noteStream())
    .mockResolvedValueOnce(noteStream(
      { field: 'chief_complaint', text: '测试主诉', source: 'triage', quote: '测试主诉' },
      { field: 'past_history', text: '测试病史', source: 'profile', quote: '测试病史' },
      { field: 'treatment', kind: 'education', text: '记录症状变化。', source: 'diagnosis', quote: '测试诊断' },
    ))
  await render(Visit)
  await wrapper.get('[role=switch]').trigger('click')
  await flushPromises()
  vi.useFakeTimers()
  try {
    const diagnosis = wrapper.get('[name=diagnosis]')
    const treatment = wrapper.get('[name=treatment]')
    await treatment.trigger('focus')
    expect(wrapper.text()).toContain('填写诊断后可生成医嘱建议')
    await diagnosis.setValue('测试诊断')
    await treatment.trigger('focus')
    await vi.advanceTimersByTimeAsync(600)
    expect(gateway).toHaveBeenLastCalledWith(path + '/completions', expect.objectContaining({
      data: expect.objectContaining({ active_field: 'treatment', fields: expect.objectContaining({
        diagnosis: '测试诊断', treatment: '', physical_examination: '',
      }) }),
    }))
    expect(wrapper.text()).toContain('医嘱建议，待核对')
    await wrapper.get('.pilot-tools button').trigger('click')
    expect(treatment.element.value).toBe('')
    await treatment.trigger('keydown', { key: 'Tab' })
    expect(treatment.element.value).toBe('记录症状变化。')
    await treatment.trigger('keydown', { key: 'z', ctrlKey: true })
    expect(treatment.element.value).toBe('')
  } finally {
    vi.useRealTimers()
  }
})
