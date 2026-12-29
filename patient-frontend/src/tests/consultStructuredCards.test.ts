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
