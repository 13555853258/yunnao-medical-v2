import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import Consult from '@/pages/consult/index.vue'
import { trackResponse, unreadConsults } from '@/utils/consult-inbox'
import { patientTranscript } from '@/api/gateway-records'
import { requestGateway } from '@/utils/request'

const pageQuery = vi.hoisted(() => ({ sessionId: '' }))
vi.mock('@/utils/request', () => ({ API_BASE_URL: '', requestGateway: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isLoggedIn: () => true }) }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: (q: typeof pageQuery) => Promise<void>) => { void load(pageQuery) },
  onShow: vi.fn(), onHide: vi.fn(), onUnload: vi.fn(),
}))

const request = vi.mocked(requestGateway)
const directory = { doctors: [{ doctor_id: 'DOC_1', name: '张医生', department: '全科', specialties: ['咳嗽'] }] }
const waiting = { session_id: 'SES_1', doctor_name: '张医生', fsm_state: 'S_WAIT_DOCTOR' }
const render = () => mount(Consult, { global: { stubs: {
  'scroll-view': { template: '<div><slot /></div>' },
  picker: { template: '<div><slot /></div>' },
  navigator: { template: '<a><slot /></a>' },
} } })

beforeEach(() => {
  request.mockReset()
  pageQuery.sessionId = ''
  vi.mocked(uni.getStorageSync).mockReturnValue('patient-token')
})

it('shows the online directory and sends the selected doctor, then enables replies only on the patient turn', async () => {
  request.mockResolvedValueOnce(directory).mockResolvedValueOnce(waiting)
    .mockResolvedValueOnce({ ...waiting, fsm_state: 'S1_CONSULTING', reply_text: '持续多久了？' })
    .mockResolvedValueOnce({ ...waiting, fsm_state: 'S_WAIT_EXAM', reply_text: '请提交报告' })
    .mockResolvedValueOnce(waiting)
  const page = render()
  await flushPromises()
  await page.get('.manual').trigger('tap')
  expect(page.get('.option').text()).toContain('咳嗽')
  await page.get('.option').trigger('tap')
  await page.get('.complaint').setValue('咳嗽')
  await page.get('.primary').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenCalledWith(expect.objectContaining({
    data: { chief_complaint: '咳嗽', consult_mode: 'HUMAN', doctor_id: 'DOC_1' },
  }))
  expect(page.get('.doctor-bar .avatar image').attributes('src')).toBe('/static/teammate/icons/line-icon-020.svg')
  expect(page.get('.record-link .navigator-inline').text()).toBe('问诊记录')
  expect(page.find('.answer').exists()).toBe(false)
  await page.get('.waiting .link').trigger('tap')
  await flushPromises()
  expect(page.text()).toContain('持续多久了？')
  await page.get('.answer').setValue('两天')
  await page.get('.send').trigger('tap')
  await flushPromises()
  await page.get('.report-toggle').trigger('tap')
  await page.get('.exam input').setValue('检查项目')
  await page.get('.report').setValue('演示结果')
  await page.get('.exam .primary').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/v1/consult/sessions/SES_1/exam-results' }))
  expect(page.text()).toContain('演示结果')
  expect(page.find('.waiting').exists()).toBe(true)
  page.unmount()
})

it('only offers refresh in the expanded picker and keeps the list open on refresh', async () => {
  request.mockResolvedValueOnce(directory).mockResolvedValueOnce(directory)
  const page = render()
  await flushPromises()
  expect(page.find('.refresh').exists()).toBe(false)
  await page.get('.manual').trigger('tap')
  await page.get('.refresh').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenCalledTimes(2)
  expect(page.get('.option .avatar').text()).toBe('')
  expect(page.find('.option .avatar image').exists()).toBe(true)
  await page.get('.toggle').trigger('tap')
  expect(page.find('.refresh').exists()).toBe(false)
  page.unmount()
})

it('keeps the complaint when the online list is refreshed and never starts without a doctor online', async () => {
  request.mockResolvedValueOnce({ doctors: [] }).mockResolvedValueOnce(directory).mockResolvedValueOnce(waiting)
  const page = render()
  await flushPromises()
  await page.get('.complaint').setValue('演示主诉')
  expect(page.get('.primary').attributes('disabled')).toBeDefined()
  await page.get('.link').trigger('tap')
  await flushPromises()
  await page.get('.primary').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({
    data: { chief_complaint: '演示主诉', consult_mode: 'HUMAN', doctor_id: undefined },
  }))
  page.unmount()
})

it('starts AI even without human doctors, attaches an authenticated image and never submits a doctor id', async () => {
  request.mockResolvedValueOnce({ doctors: [] })
    .mockResolvedValueOnce({ ...waiting, consult_mode: 'AI', fsm_state: 'S1_CONSULTING', reply_text: '何时出现？' })
  vi.mocked(uni.chooseImage).mockImplementationOnce(options => options?.success?.({
    tempFilePaths: ['tmp://one'], tempFiles: [{ path: 'tmp://one', size: 42 }], errMsg: 'chooseImage:ok',
  }))
  vi.mocked(uni.uploadFile).mockImplementationOnce(options => {
    options.success?.({ statusCode: 200, data: JSON.stringify({ code: 0, data: { media_id: 'IMG_1' } }), errMsg: 'uploadFile:ok' })
    return {} as UniApp.UploadTask
  })
  const page = render()
  await flushPromises()
  await page.get('.ai').trigger('tap')
  await page.get('.complaint').setValue('演示主诉')
  await page.get('.add').trigger('tap')
  await flushPromises()
  expect(uni.uploadFile).toHaveBeenCalledWith(expect.objectContaining({
    name: 'file', filePath: 'tmp://one', header: { Authorization: 'Bearer patient-token' },
  }))
  await page.get('.primary').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({
    data: { consult_mode: 'AI', chief_complaint: '演示主诉', media_ids: ['IMG_1'], doctor_id: undefined },
  }))
  expect(page.text()).toContain('AI 问诊')
  expect(page.text()).toContain('何时出现？')
  page.unmount()
})

it('restores a doctor reply without duplicating the archived turn and keeps attachments', async () => {
  pageQuery.sessionId = 'SES_1'
  request.mockResolvedValueOnce({
    ...waiting, final_state: 'S1_CONSULTING', consult_mode: 'HUMAN',
    messages: [
      { turn_no: 1, role: 'patient', content: '演示主诉', media_ids: ['IMG_A'] },
      { turn_no: 2, role: 'assistant', content: '回复已收到' },
    ],
  }).mockResolvedValueOnce({ ...waiting, fsm_state: 'S1_CONSULTING', reply_text: '回复已收到' })
  const page = render()
  await flushPromises()
  expect(request).toHaveBeenNthCalledWith(1, { url: '/v1/consult/sessions/SES_1' })
  expect(request).toHaveBeenNthCalledWith(2, { url: '/v1/consult/sessions/SES_1/live' })
  expect(page.findAll('.turn')).toHaveLength(2)
  expect(page.text()).toContain('图片附件 1 张')
  expect(page.find('.answer').exists()).toBe(true)
  page.unmount()
})

it('allows snapshot recovery only for exam follow-up, not expired chats', async () => {
  pageQuery.sessionId = 'SES_1'
  for (const final_state of ['S_WAIT_EXAM', 'S1_CONSULTING']) {
    request.mockResolvedValueOnce({ ...waiting, final_state, messages: [] })
      .mockRejectedValueOnce(Object.assign(Error('会话不存在'), { code: 40401 }))
    const page = render()
    await flushPromises()
    expect(page.find('.report-toggle').exists()).toBe(final_state === 'S_WAIT_EXAM')
    expect(page.find('.answer').exists()).toBe(false)
    if (final_state === 'S1_CONSULTING') expect(page.text()).toContain('失效')
    page.unmount()
  }
})

it('coalesces archived exam events and removes tool messages', () => {
  const messages = [
    { turn_no: 1, role: 'patient', content: '[]', media_ids: ['IMG_A'] },
    { turn_no: 1, role: 'assistant', content: '收到报告', media_ids: null },
    { turn_no: 1, role: 'tool', content: 'debug', media_ids: null },
    { turn_no: 1, role: 'exam_upload', content: '[{"exam_name":"项目一","summary":"结果一"}]', media_ids: ['IMG_A'] },
  ]
  const lines = patientTranscript({ ...waiting, messages, consult_mode: 'AI', final_state: 'S_WAIT_EXAM' })
  expect(lines.map(row => row.content)).toEqual(['项目一　结果一', '收到报告'])
  expect(lines[0].media_ids).toEqual(['IMG_A'])
})

it('shows new replies only for the original patient and clears read notifications', () => {
  const storage = new Map()
  vi.mocked(uni.setStorageSync).mockImplementation((key, value) => { storage.set(key, value) })
  vi.mocked(uni.getStorageSync).mockImplementation(key => storage.get(key))
  vi.mocked(uni.removeStorageSync).mockImplementation(key => { storage.delete(key) })
  const row = { ...waiting, consult_mode: 'HUMAN' as const, chief_complaint: '隐私主诉', created_at_ms: 0, diagnosis_summary: '', final_state: 'S1_CONSULTING' as const }
  trackResponse('P1', 'SES_1', true)
  expect(unreadConsults('P2', [row])).toEqual([])
  expect(unreadConsults('P1', [row])[0].url).toBe('/pages/consult/index?sessionId=SES_1')
  expect([...storage.values()]).toEqual([['SES_1']])
  trackResponse('P1', 'SES_1', false)
  expect(unreadConsults('P1', [row])).toEqual([])
})

it('keeps the AI session unchanged on cancel and sends only reviewed patient text and selected original images to a new doctor session', async () => {
  pageQuery.sessionId = 'SES_AI'
  const prior = { session_id: 'SES_AI', consult_mode: 'AI', final_state: 'S1_CONSULTING', messages: [
    { turn_no: 1, role: 'patient', content: '原始主诉', media_ids: ['IMG_1', 'IMG_2'] },
    { turn_no: 2, role: 'assistant', content: 'AI 建议不能当作主诉', media_ids: ['IMG_PRIVATE'] },
    { turn_no: 3, role: 'patient', content: '补充信息', media_ids: ['IMG_3', 'IMG_4'] },
  ] }
  request.mockResolvedValueOnce(prior)
    .mockResolvedValueOnce({ ...prior, fsm_state: prior.final_state, reply_text: '' })
    .mockResolvedValueOnce(directory).mockResolvedValueOnce(directory)
    .mockRejectedValueOnce(Object.assign(Error('timeout'), { code: 50401 }))
    .mockResolvedValueOnce({ ...waiting, session_id: 'SES_NEW', consult_mode: 'HUMAN' })
  const modal = vi.fn()
  const originalUni = uni
  vi.stubGlobal('uni', { ...uni, showModal: modal })
  const page = render()
  try {
    await flushPromises()
    await page.get('.transfer').trigger('tap')
    await flushPromises()
    expect(page.findAll('.select-image')).toHaveLength(4)
    expect((page.get('.summary').element as HTMLTextAreaElement).value).toBe('原始主诉\n补充信息')
    expect(page.get('.confirm').attributes('disabled')).toBeDefined()
    await page.get('.handoff .header button').trigger('tap')
    expect(page.text()).toContain('AI 建议不能当作主诉')
    expect(request).toHaveBeenCalledTimes(3)
    await page.get('.transfer').trigger('tap')
    await flushPromises()
    await page.get('.summary').setValue('患者已核对')
    await page.get('.doctor').trigger('tap')
    await page.findAll('.select-image')[1].trigger('tap')
    await page.get('.confirm').trigger('tap')
    expect(modal.mock.calls[0][0].content).toContain('张医生')
    expect(request).toHaveBeenCalledTimes(4)
    modal.mock.calls[0][0].success({ confirm: true })
    modal.mock.calls[0][0].complete()
    await flushPromises()
    expect(page.text()).toContain('超时')
    expect((page.get('.summary').element as HTMLTextAreaElement).value).toBe('患者已核对')
    await page.get('.confirm').trigger('tap')
    modal.mock.calls[1][0].success({ confirm: true })
    await flushPromises()
    expect(request.mock.calls[4][0].requestId).toBe(request.mock.calls[5][0].requestId)
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({
      url: '/v1/consult/sessions', method: 'POST', data: {
        chief_complaint: '患者已核对', consult_mode: 'HUMAN', doctor_id: 'DOC_1', media_ids: ['IMG_2'],
      },
    }))
    expect(page.get('.origin').attributes('url')).toBe('/pages/medical-records/detail?id=SES_AI&type=consult')
    expect(page.find('.transfer').exists()).toBe(false)
    expect(page.text()).not.toContain('AI 建议不能当作主诉')
    expect(page.text()).toContain('患者已核对')
  } finally {
    page.unmount()
    vi.stubGlobal('uni', originalUni)
  }
})

it('restores a custom exam from the archived advice when the live session has expired', async () => {
  pageQuery.sessionId = waiting.session_id
  request.mockResolvedValueOnce({
    ...waiting, consult_mode: 'HUMAN', final_state: 'S_WAIT_EXAM',
    messages: [{ turn_no: 1, role: 'assistant', content: '初步判断\n血常规、院外项目\n提示' }],
    exam_advice: { preliminary_judgment: '初步判断', suggested_exams: ['血常规', '院外项目'], advice: '提示' },
  }).mockRejectedValueOnce(Object.assign(Error('会话不存在'), { code: 40401 }))
    .mockResolvedValueOnce(waiting)
  const page = render()
  await flushPromises()
  expect(page.get('.messages').text().match(/院外项目/g)).toHaveLength(1)
  await page.get('.report-toggle').trigger('tap')
  await page.get('.exam input').trigger('focus')
  const option = page.findAll('.exam [role="option"]').find(item => item.text() === '院外项目')
  expect(option).toBeDefined()
  await option!.trigger('tap')
  await page.get('.report').setValue('报告内容')
  await page.get('.exam .primary').trigger('tap')
  await flushPromises()
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({
    url: '/v1/consult/sessions/SES_1/exam-results',
    data: { exam_results: [expect.objectContaining({ exam_name: '院外项目', summary: '报告内容' })] },
  }))
  page.unmount()
})

it('groups the handoff directory, filters by specialty and collapses after selection', async () => {
  pageQuery.sessionId = 'SES_AI'
  const prior = { session_id: 'SES_AI', consult_mode: 'AI', final_state: 'S1_CONSULTING', messages: [
    { turn_no: 1, role: 'patient', content: '原始主诉', media_ids: [] },
  ] }
  const doctors = Array.from({ length: 60 }, (_, i) => ({
    doctor_id: 'D' + i, name: '医生' + i, department: '科室' + Math.floor(i / 6),
    specialties: [i === 59 ? '皮疹' : '咳嗽'],
  }))
  request.mockResolvedValueOnce(prior)
    .mockResolvedValueOnce({ ...prior, fsm_state: prior.final_state, reply_text: '' })
    .mockResolvedValueOnce({ doctors })
    .mockResolvedValueOnce({ doctors: doctors.slice(0, 59) })
  const page = render()
  await flushPromises()
  await page.get('.transfer').trigger('tap')
  await flushPromises()
  expect(page.findAll('.department')).toHaveLength(10)
  expect(page.findAll('.doctor')).toHaveLength(0)
  await page.get('.department').trigger('tap')
  expect(page.findAll('.doctor')).toHaveLength(6)
  await page.findAll('.department')[1].trigger('tap')
  expect(page.findAll('.doctor')).toHaveLength(6)
  expect(page.get('.doctor').text()).toContain('医生6')
  await page.get('.search input').setValue('皮疹')
  expect(page.findAll('.doctor')).toHaveLength(1)
  await page.get('.doctor').trigger('tap')
  expect(page.get('.chosen').text()).toContain('医生59')
  expect(page.find('.directory').exists()).toBe(false)
  expect(page.get('.confirm').attributes('disabled')).toBeUndefined()
  await page.get('.chosen').trigger('tap')
  expect(page.get('.confirm').attributes('disabled')).toBeDefined()
  expect(page.findAll('.doctor')).toHaveLength(6)
  await page.get('.handoff .panel .link').trigger('tap')
  await flushPromises()
  expect(page.find('.chosen').exists()).toBe(false)
  expect(page.get('.confirm').attributes('disabled')).toBeDefined()
  page.unmount()
})

it('restores a new H5 consult only in its own history entry after remount without resending', async () => {
  const previous = window.location.href
  const state = window.history.state
  window.history.replaceState({ position: 1 }, '', '#/pages/consult/index')
  const step = { ...waiting, consult_mode: 'AI', fsm_state: 'S1_CONSULTING', reply_text: '什么时候开始的？' }
  request.mockResolvedValueOnce(directory).mockResolvedValueOnce(step)
    .mockResolvedValueOnce({ ...step, final_state: step.fsm_state, messages: [
      { turn_no: 1, role: 'patient', content: '原始主诉' },
      { turn_no: 2, role: 'assistant', content: step.reply_text },
    ] }).mockResolvedValueOnce(step).mockResolvedValueOnce(directory)
  let page = render()
  try {
    await flushPromises()
    await page.get('.ai').trigger('tap')
    await page.get('.complaint').setValue('原始主诉')
    await page.get('.primary').trigger('tap')
    await flushPromises()
    expect(window.history.state).toEqual({ position: 1, consultSessionId: step.session_id })
    page.unmount()
    page = render()
    await flushPromises()
    expect(page.findAll('.bubble').map(row => row.text())).toEqual(['原始主诉', step.reply_text])
    expect(request.mock.calls.filter(([options]) => options.method === 'POST')).toHaveLength(1)
    page.unmount()
    window.history.replaceState({ position: 2 }, '', '#/pages/consult/index')
    page = render()
    await flushPromises()
    expect(page.find('.complaint').exists()).toBe(true)
  } finally {
    page.unmount()
    window.history.replaceState(state, '', previous)
  }
})

it('keeps the reading position on a remote reply until the patient jumps to the latest message', async () => {
  pageQuery.sessionId = waiting.session_id
  request.mockResolvedValueOnce({
    ...waiting, final_state: waiting.fsm_state, consult_mode: 'HUMAN',
    messages: [{ turn_no: 1, role: 'patient', content: '原始主诉' }],
  }).mockResolvedValueOnce(waiting)
    .mockResolvedValueOnce({ ...waiting, fsm_state: 'S1_CONSULTING', reply_text: '医生回复' })
  const page = render()
  await flushPromises()
  const list = page.get('.messages')
  expect(list.attributes('scroll-into-view')).toBe('messages-end')
  list.element.dispatchEvent(new CustomEvent('scroll', { detail: { deltaY: 120, scrollTop: 50, scrollHeight: 900 } }))
  await page.get('.waiting .link').trigger('tap')
  await flushPromises()
  expect(list.attributes('scroll-into-view')).toBe('')
  expect(page.text()).toContain('医生回复')
  await page.get('.new-messages button').trigger('tap')
  await flushPromises()
  expect(list.attributes('scroll-into-view')).toBe('messages-end')
  expect(page.find('.new-messages').exists()).toBe(false)
  page.unmount()
})

it('shows the pending AI turn once and restores the draft when a follow-up fails', async () => {
  let resolveStart!: (step: unknown) => void
  let rejectReply!: (error: Error) => void
  request.mockResolvedValueOnce(directory)
    .mockImplementationOnce(() => new Promise(resolve => { resolveStart = resolve }))
    .mockImplementationOnce(() => new Promise((_, reject) => { rejectReply = reject }))
  const page = render()
  await flushPromises()
  await page.get('.ai').trigger('tap')
  await page.get('.complaint').setValue('咳嗽')
  await page.get('.primary').trigger('tap')
  await flushPromises()
  expect(page.get('.thinking').text()).toContain('正在思考')
  expect(page.get('.mine .bubble').text()).toBe('咳嗽')
  resolveStart({ ...waiting, consult_mode: 'AI', fsm_state: 'S1_CONSULTING', reply_text: '多久了？' })
  await flushPromises()
  expect(page.findAll('.bubble').map(item => item.text())).toEqual(['咳嗽', '多久了？'])
  await page.get('.answer').setValue('两天')
  await page.get('.send').trigger('tap')
  await flushPromises()
  expect(page.get('.thinking').text()).toContain('正在思考')
  expect(page.findAll('.mine .bubble').map(item => item.text())).toEqual(['咳嗽', '两天'])
  rejectReply(Error('网络异常'))
  await flushPromises()
  expect(page.find('.thinking').exists()).toBe(false)
  expect(page.findAll('.mine .bubble')).toHaveLength(1)
  expect((page.get('.answer').element as HTMLTextAreaElement).value).toBe('两天')
  page.unmount()
})

it('groups doctors on direct intake and expands long results without a nested scroll view', async () => {
  const doctors = Array.from({ length: 12 }, (_, i) => ({
    doctor_id: 'D' + i, name: '医生' + i, department: i < 9 ? '全科' : '外科', specialties: ['专长' + i],
  }))
  request.mockResolvedValueOnce({ doctors }).mockResolvedValueOnce(waiting)
  const page = render()
  try {
    await flushPromises()
    await page.get('.manual').trigger('tap')
    expect(page.findAll('.department')).toHaveLength(2)
    expect(page.findAll('.option')).toHaveLength(0)
    await page.get('.department').trigger('tap')
    expect(page.findAll('.option')).toHaveLength(6)
    await page.get('.more').trigger('tap')
    expect(page.findAll('.option')).toHaveLength(9)
    await page.get('.search input').setValue('专长11')
    expect(page.findAll('.option')).toHaveLength(1)
    await page.get('.option').trigger('tap')
    expect(page.get('.manual').text()).toContain('医生11')
    expect(page.find('.directory').exists()).toBe(false)
    await page.get('.complaint').setValue('主诉')
    await page.get('.primary').trigger('tap')
    await flushPromises()
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({
      data: { chief_complaint: '主诉', doctor_id: 'D11', consult_mode: 'HUMAN' },
    }))
  } finally { page.unmount() }
})

it('requires a deliberate new choice after the selected doctor goes offline', async () => {
  request.mockResolvedValueOnce(directory)
    .mockResolvedValueOnce({ doctors: [{ ...directory.doctors[0], doctor_id: 'D_OTHER' }] })
    .mockResolvedValueOnce(waiting)
  const page = render()
  try {
    await flushPromises()
    await page.get('.manual').trigger('tap')
    await page.get('.option').trigger('tap')
    await page.get('.complaint').setValue('主诉')
    await page.get('.toggle').trigger('tap')
    await page.get('.refresh').trigger('tap')
    await flushPromises()
    await page.get('.toggle').trigger('tap')
    expect(page.find('.manual-auto .checked').exists()).toBe(false)
    expect(page.get('.primary').attributes('disabled')).toBeDefined()
    await page.get('.primary').trigger('tap')
    expect(request).toHaveBeenCalledTimes(2)
    await page.get('.manual-auto').trigger('tap')
    expect(page.get('.primary').attributes('disabled')).toBeUndefined()
  } finally { page.unmount() }
})
