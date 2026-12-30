import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ConsultStructuredCard from '@/components/ConsultStructuredCard.vue'
import Consult from '@/pages/consult/index.vue'
import { buildConsultHistory, syncStepCard, type ConsultTurn } from '@/utils/consult-message-cards'
import { requestGateway } from '@/utils/request'

const pageQuery = vi.hoisted(() => ({ sessionId: '' }))
vi.mock('@/utils/request', () => ({ API_BASE_URL: '', requestGateway: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isLoggedIn: () => true }) }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: (q: typeof pageQuery) => Promise<void>) => { void load(pageQuery) },
  onShow: vi.fn(), onHide: vi.fn(), onUnload: vi.fn(),
}))

const request = vi.mocked(requestGateway)
const prescription = {
  prescription_id: 'RX_1', total_amount_cents: 2460,
  diagnosis: '急性上呼吸道感染', advice: '多饮水，按时服药', pay_status: 'UNPAID', pay_order_no: 'ORD_1',
  items: [{
    drug_id: 1, drug_name: '测试药品', spec: '10mg×12片', boxes: 2, unit_price_cents: 1230,
    dosage: '每次1片', frequency: '每日3次', duration: '3天',
  }],
}
const examAdvice = {
  preliminary_judgment: '需排除肺炎',
  suggested_exams: ['血常规', '胸部CT'],
  advice: '检查前保持空腹',
}
const stubs = {
  navigator: { template: '<a><slot /></a>' },
  'scroll-view': { template: '<div><slot /></div>' },
  picker: { template: '<div><slot /></div>' },
}
const waiting = { session_id: 'SES_1', doctor_name: '张医生', fsm_state: 'S_WAIT_DOCTOR' }
const directory = { doctors: [{ doctor_id: 'DOC_1', name: '张医生', department: '全科', specialties: ['咳嗽'] }] }

beforeEach(() => {
  request.mockReset()
  pageQuery.sessionId = ''
  vi.mocked(uni.getStorageSync).mockReturnValue('patient-token')
})

describe('consult structured cards', () => {
  it('renders prescription details, payment state and the order link', () => {
    const wrapper = mount(ConsultStructuredCard, { props: { prescription }, global: { stubs } })
    expect(wrapper.get('.prescription-section').text()).toContain('医生处方')
    expect(wrapper.get('.prescription-section').text()).toContain('急性上呼吸道感染')
    expect(wrapper.get('.prescription-section').text()).toContain('多饮水，按时服药')
    expect(wrapper.get('.prescription-section').text()).toContain('测试药品')
    expect(wrapper.get('.prescription-section').text()).toContain('每次1片，每日3次，3天')
    expect(wrapper.get('.prescription-section').text()).toContain('¥24.60')
    expect(wrapper.get('.status-tag').text()).toBe('待缴费')
    expect(wrapper.get('.order-link').attributes('url')).toBe('/pages/billing/detail?orderNo=ORD_1')
  })

  it('renders exam judgment, suggested items and instructions', () => {
    const wrapper = mount(ConsultStructuredCard, { props: { examAdvice }, global: { stubs } })
    expect(wrapper.get('.exam-section').text()).toContain('医生检查建议')
    expect(wrapper.get('.exam-section').text()).toContain('需排除肺炎')
    expect(wrapper.get('.exam-section').text()).toContain('血常规')
    expect(wrapper.get('.exam-section').text()).toContain('胸部CT')
    expect(wrapper.get('.exam-section').text()).toContain('检查前保持空腹')
    expect(wrapper.find('.prescription-section').exists()).toBe(false)
  })

  it('restores cards from structured detail fields without parsing or duplicating archived text', () => {
    const detail = {
      session_id: 'SES_1', final_state: 'S4_WAIT_PAY' as const, consult_mode: 'HUMAN' as const, doctor_name: '张医生',
      messages: [
        { turn_no: 1, role: 'patient', content: '咳嗽', media_ids: null },
        { turn_no: 2, role: 'assistant', content: '需排除肺炎\n血常规、胸部CT\n检查前保持空腹', media_ids: null },
        { turn_no: 3, role: 'patient', content: '[]', media_ids: ['IMG_1'] },
        { turn_no: 3, role: 'exam_upload', content: '[{"exam_name":"血常规","summary":"正常"}]', media_ids: ['IMG_1'] },
        { turn_no: 4, role: 'assistant', content: '急性上呼吸道感染\n多饮水，按时服药', media_ids: null },
      ],
      prescription, order_status: 'PICKED_UP',
      exam_advice: examAdvice,
    }
    const turns = buildConsultHistory(detail)
    expect(turns).toHaveLength(4)
    expect(turns[1].card?.examAdvice).toEqual(examAdvice)
    expect(turns[1].text).toBe('')
    expect(turns[3].card?.prescription).toEqual({ ...prescription, pay_status: 'PICKED_UP' })
    expect(turns[3].text).toBe('')
    expect(turns.map(turn => turn.text)).not.toContain('需排除肺炎\n血常规、胸部CT\n检查前保持空腹')
    expect(turns.map(turn => turn.text)).not.toContain('急性上呼吸道感染\n多饮水，按时服药')

    const plain = buildConsultHistory({ ...detail, prescription: null, exam_advice: undefined })
    expect(plain[1].card).toBeUndefined()
    expect(plain[1].text).toContain('血常规、胸部CT')
  })

  it('refreshes the latest structured card instead of appending duplicates', () => {
    let turns: ConsultTurn[] = [{ from: '接诊', text: '需排除肺炎\n血常规、胸部CT\n检查前保持空腹' }]
    turns = syncStepCard(turns, { reply_text: turns[0].text, exam_advice: examAdvice })
    turns = syncStepCard(turns, { reply_text: '需排除肺炎\n血常规、胸部CT\n检查前保持空腹', exam_advice: examAdvice })
    expect(turns).toHaveLength(1)
    expect(turns[0].text).toBe('')
    expect(turns[0].card?.examAdvice).toEqual(examAdvice)

    const paid = { ...prescription, pay_order_no: 'ORD_2', pay_status: 'PAID' }
    turns = syncStepCard(turns, { reply_text: '急性上呼吸道感染\n多饮水，按时服药', prescription: paid })
    turns = syncStepCard(turns, { reply_text: '急性上呼吸道感染\n多饮水，按时服药', prescription: paid })
    expect(turns).toHaveLength(2)
    expect(turns[1].card?.prescription?.pay_order_no).toBe('ORD_2')
    expect(turns[1].card?.prescription?.pay_status).toBe('PAID')

    turns = syncStepCard(turns, {
      reply_text: '急性上呼吸道感染\n多饮水，按时服药',
      prescription: { ...paid, pay_order_no: 'ORD_3' },
    })
    expect(turns).toHaveLength(2)
    expect(turns[1].card?.prescription?.pay_order_no).toBe('ORD_3')
  })

  it('replaces a live doctor text turn with one structured card and never keeps the duplicate bubble', async () => {
    request.mockResolvedValueOnce(directory).mockResolvedValueOnce(waiting)
      .mockResolvedValueOnce({
        ...waiting, fsm_state: 'S_WAIT_EXAM', reply_text: '需排除肺炎\n血常规、胸部CT\n检查前保持空腹',
        exam_advice: examAdvice,
      })
    const page = mount(Consult, { global: { stubs } })
    await flushPromises()
    await page.get('.manual').trigger('tap')
    await page.get('.option').trigger('tap')
    await page.get('.complaint').setValue('咳嗽')
    await page.get('.primary').trigger('tap')
    await flushPromises()
    await page.get('.waiting .link').trigger('tap')
    await flushPromises()

    expect(page.findAll('.consult-card')).toHaveLength(1)
    expect(page.get('.consult-card').text()).toContain('胸部CT')
    expect(page.findAll('.bubble').map(item => item.text())).toEqual(['咳嗽'])
    page.unmount()
  })

  it('renders archived exam and prescription cards from detail without repeating their raw messages', async () => {
    pageQuery.sessionId = 'SES_1'
    request.mockResolvedValueOnce({
      ...waiting, final_state: 'S4_WAIT_PAY', consult_mode: 'HUMAN',
      messages: [
        { turn_no: 1, role: 'patient', content: '咳嗽', media_ids: null },
        { turn_no: 2, role: 'assistant', content: '需排除肺炎\n血常规、胸部CT\n检查前保持空腹', media_ids: null },
        { turn_no: 3, role: 'patient', content: '[]', media_ids: ['IMG_1'] },
        { turn_no: 3, role: 'exam_upload', content: '[{"exam_name":"血常规","summary":"正常"}]', media_ids: ['IMG_1'] },
        { turn_no: 4, role: 'assistant', content: '急性上呼吸道感染\n多饮水，按时服药', media_ids: null },
      ],
      prescription, order_status: 'PICKED_UP',
      exam_advice: examAdvice,
    })
    const page = mount(Consult, { global: { stubs } })
    await flushPromises()

    expect(page.findAll('.consult-card')).toHaveLength(2)
    expect(page.findAll('.consult-card')[0].text()).toContain('血常规')
    expect(page.findAll('.consult-card')[1].text()).toContain('测试药品')
    expect(page.get('.status-tag').text()).toBe('已取药')
    expect(page.findAll('.bubble').map(item => item.text())).toEqual(['咳嗽', '血常规　正常'])
    page.unmount()
  })
})

it('keeps earlier requests and questions when another exam is ordered after upload', () => {
  const turns = buildConsultHistory({
    session_id: 'SES_2', final_state: 'S_WAIT_EXAM', consult_mode: 'HUMAN', doctor_name: '张医生',
    messages: [
      { turn_no: 1, role: 'assistant', content: '第一次检查', media_ids: null },
      { turn_no: 2, role: 'exam_upload', content: '上次报告', media_ids: null },
      { turn_no: 3, role: 'assistant', content: '还有其他症状吗？', media_ids: null },
      { turn_no: 4, role: 'assistant', content: '需排除肺炎\n血常规、胸部CT\n检查前保持空腹', media_ids: null },
    ],
    exam_advice: examAdvice,
  })
  expect(turns.map(turn => turn.text)).toEqual(['第一次检查', '上次报告', '还有其他症状吗？', ''])
  expect(turns[3].card?.examAdvice).toEqual(examAdvice)
})

it('renders the same summary from ADVICE_ONLY and the archived diagnosis, without duplicate text', () => {
  const summary = { diagnosis: '示例判断', advice: '一、判断依据：示例依据\n二、日常护理：示例护理\n三、观察要点与复诊指征（出现以下情况请及时就医）：\n提示内容' }
  const reply = [summary.diagnosis, summary.advice].join('\n')
  const live = syncStepCard([], { action_kind: 'ADVICE_ONLY', reply_text: reply })
  const archived = buildConsultHistory({
    session_id: 'SES_1', final_state: 'S4_COMPLETED', consult_mode: 'AI', doctor_name: 'AI', ...summary,
    messages: [{ turn_no: 1, role: 'assistant', content: reply, media_ids: null }],
  })
  expect(live).toHaveLength(1)
  expect(archived).toHaveLength(1)
  expect(live[0].card?.summary).toEqual(summary)
  expect(archived[0].card?.summary).toEqual(summary)
  const card = mount(ConsultStructuredCard, { props: { summary, ai: true } })
  expect(card.text()).toContain('AI 问诊小结')
  expect(card.findAll('.summary-part .field-value').map(row => row.text())).toEqual(['示例依据', '示例护理', '提示内容'])
})

it('hands off AI suggestions for review without exposing an order button', async () => {
  pageQuery.sessionId = 'SES_1'
  request.mockResolvedValueOnce({
    ...waiting, consult_mode: 'AI', final_state: 'S_WAIT_EXAM', messages: [], exam_advice: examAdvice,
  }).mockResolvedValueOnce({ ...waiting, fsm_state: 'S_WAIT_EXAM', consult_mode: 'AI', exam_advice: examAdvice })
    .mockResolvedValueOnce({ turn_no: 4, items: [{ code: 'CBC', name: '血常规', price_cents: 2000 }], orders: [] })
    .mockResolvedValueOnce(directory)
  const page = mount(Consult, { global: { stubs } })
  await flushPromises()
  await page.get('.online-exams .actions button').trigger('tap')
  await flushPromises()
  expect(page.text()).toContain('¥20.00')
  expect(page.text()).not.toContain('确认开单')
  await page.get('.online-exams .primary').trigger('tap')
  await flushPromises()
  expect((page.get('.handoff .summary').element as HTMLTextAreaElement).value).toContain('请医生复核 AI 建议的检查项目：血常规、胸部CT')
  expect(request.mock.calls.some(([options]) => options.method === 'POST')).toBe(false)
  page.unmount()
})

it('orders only after explicit confirmation and fills a published report for patient review', async () => {
  pageQuery.sessionId = 'SES_1'
  const item = { code: 'CBC', name: '血常规', price_cents: 2000 }
  const quote = { turn_no: 3, items: [item], orders: [] }
  const order = { ...item, exam_id: 'EXAM_1', status: 'UNPAID' }
  request.mockResolvedValueOnce({
    ...waiting, consult_mode: 'HUMAN', final_state: 'S_WAIT_EXAM', messages: [], exam_advice: examAdvice,
  }).mockResolvedValueOnce({ ...waiting, fsm_state: 'S_WAIT_EXAM', consult_mode: 'HUMAN', exam_advice: examAdvice })
    .mockResolvedValueOnce(quote).mockResolvedValueOnce({ ...quote, orders: [order] })
    .mockResolvedValueOnce({ ...quote, orders: [{ ...order, status: 'PUBLISHED', published_at_ms: 1798500000000, summary: '已发布摘要' }] })
  const modal = vi.fn()
  const original = uni
  vi.stubGlobal('uni', { ...uni, showModal: modal })
  const page = mount(Consult, { global: { stubs } })
  try {
    await flushPromises()
    await page.get('.online-exams .actions button').trigger('tap')
    await flushPromises()
    await page.get('.exam-item button').trigger('tap')
    modal.mock.calls[0][0].success({ confirm: false })
    expect(request).toHaveBeenCalledTimes(3)
    await page.get('.exam-item button').trigger('tap')
    modal.mock.calls[1][0].success({ confirm: true })
    await flushPromises()
    expect(request).toHaveBeenLastCalledWith({
      url: '/v1/consult/sessions/SES_1/exams', method: 'POST', data: { code: 'CBC', price_cents: 2000, turn_no: 3 },
    })
    expect(page.get('.exam-item .detail').attributes('url')).toBe('/pages/reports/detail?examId=EXAM_1')
    await page.get('.online-exams .actions button').trigger('tap')
    await flushPromises()
    await page.get('.exam-item button').trigger('tap')
    expect((page.get('.report').element as HTMLTextAreaElement).value).toBe('已发布摘要')
    expect(request.mock.calls.filter(([options]) => options.method === 'POST')).toHaveLength(1)
  } finally {
    page.unmount()
    vi.stubGlobal('uni', original)
  }
})

it('keeps two reports separate, preserves edits on repeated imports and submits both once', async () => {
  pageQuery.sessionId = 'SES_1'
  const items = examAdvice.suggested_exams.map((name, i) => ({ code: String(i), name, price_cents: 2000 }))
  const orders = items.map((item, i) => ({
    ...item, exam_id: 'E' + i, status: 'PUBLISHED', published_at_ms: 1798500000000, summary: '摘要' + i,
  }))
  const step = { ...waiting, consult_mode: 'HUMAN', fsm_state: 'S_WAIT_EXAM', exam_advice: examAdvice }
  request.mockResolvedValueOnce({ ...step, final_state: step.fsm_state, messages: [] })
    .mockResolvedValueOnce(step).mockResolvedValueOnce({ turn_no: 3, items, orders }).mockResolvedValueOnce(waiting)
  const page = mount(Consult, { global: { stubs } })
  try {
    await flushPromises()
    await page.get('.online-exams .actions button').trigger('tap')
    await flushPromises()
    const fill = page.findAll('.exam-item button')
    await fill[0].trigger('tap')
    expect(page.find('.exam input').exists()).toBe(false)
    await page.get('.report').setValue('补充信息')
    await fill[1].trigger('tap')
    await fill[0].trigger('tap')
    expect((page.get('.report').element as HTMLTextAreaElement).value).toBe('补充信息')
    expect(page.get('.exam .primary').text()).toContain('2 份报告')
    await page.get('.exam .primary').trigger('tap')
    await flushPromises()
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({
      data: { exam_results: [
        expect.objectContaining({ exam_name: '血常规', summary: '补充信息' }),
        expect.objectContaining({ exam_name: '胸部CT', summary: '摘要1' }),
      ] },
    }))
  } finally { page.unmount() }
})

it('selects a new manual report immediately and never edits the first report through it', async () => {
  pageQuery.sessionId = 'SES_1'
  const step = { ...waiting, consult_mode: 'HUMAN', fsm_state: 'S_WAIT_EXAM', exam_advice: examAdvice }
  request.mockResolvedValueOnce({ ...step, final_state: step.fsm_state, messages: [] }).mockResolvedValueOnce(step)
  const page = mount(Consult, { global: { stubs } })
  try {
    await flushPromises()
    await page.get('.report-toggle').trigger('tap')
    await page.get('.exam input').setValue('项目甲')
    await page.get('.report').setValue('第一项')
    await page.get('.tabs button:last-child').trigger('tap')
    expect((page.get('.report').element as HTMLTextAreaElement).value).toBe('')
    await page.get('.exam input').setValue('项目乙')
    expect(page.get('.exam .primary').attributes('disabled')).toBeDefined()
    await page.get('.report').setValue('第二项')
    await page.get('.tabs button').trigger('tap')
    expect((page.get('.report').element as HTMLTextAreaElement).value).toBe('第一项')
  } finally { page.unmount() }
})
