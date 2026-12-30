import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { callExam, performExam, statuses } from '@/api/unified'
import UnifiedLab from '@/views/UnifiedLab.vue'

const paid = {
  exam_id: 'EXAM_abc',
  patient_id: 'P1',
  doctor_name: '演示医生',
  department: '呼吸内科',
  name: '血常规',
  status: 'PAID',
  note: '',
  paid_at_ms: 2000,
}
const success = (data: object) => ({
  ok: true,
  status: 200,
  json: async () => ({ code: 0, data }),
})
const failure = (message: string) => ({
  ok: true,
  status: 200,
  json: async () => ({ code: 40001, message }),
})

function buttonWithText(scope: { findAll: (selector: string) => any[] }, label: string) {
  return scope.findAll('button').find((button) => button.text().trim() === label)
}

function tabWithText(scope: { findAll: (selector: string) => any[] }, label: string) {
  return scope.findAll('.el-tabs__item').find((tab) => tab.text().trim() === label)
}

function rowWithText(scope: { findAll: (selector: string) => any[] }, text: string) {
  return scope.findAll('tbody tr').find((row) => row.text().includes(text))
}

function metaValue(scope: { findAll: (selector: string) => any[] }, label: string) {
  const item = scope
    .findAll('.detail-meta > div')
    .find((element) => element.find('span').text() === label)
  return item?.find('strong').text()
}

async function mountLab(send: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', send)
  const page = mount(UnifiedLab, {
    global: { plugins: [ElementPlus] },
  })
  await page.get('input').setValue('lab-token')
  await page.get('form').trigger('submit')
  await flushPromises()
  return page
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('calls and performs sampling with empty POST bodies and returns the Exam DTO', async () => {
  const called = { ...paid, called_at_ms: 2500 }
  const performed = { ...called, status: 'PERFORMED', performed_at_ms: 3500 }
  const send = vi.fn().mockResolvedValueOnce(success(called)).mockResolvedValueOnce(success(performed))
  vi.stubGlobal('fetch', send)
  await expect(callExam('lab-token', 'EXAM_abc')).resolves.toEqual(called)
  await expect(performExam('lab-token', 'EXAM_abc')).resolves.toEqual(performed)
  expect(send.mock.calls[0][0]).toBe('/v1/ai-triage/lab/exam-orders/EXAM_abc/call')
  expect(send.mock.calls[1][0]).toBe('/v1/ai-triage/lab/exam-orders/EXAM_abc/perform')
  expect(send.mock.calls[0][1]).toMatchObject({
    method: 'POST',
    headers: { Authorization: 'Bearer lab-token' },
  })
  expect(send.mock.calls[0][1].body).toBeUndefined()
  expect(send.mock.calls[1][1].body).toBeUndefined()
})

it('lets the lab call a paid patient without changing the paid status and labels recalls', async () => {
  const called = { ...paid, called_at_ms: 2500 }
  const send = vi
    .fn()
    .mockResolvedValueOnce(success({ items: [paid], total: 1 }))
    .mockResolvedValueOnce(success(called))
    .mockResolvedValueOnce(success({ items: [called], total: 1 }))
  const page = await mountLab(send)
  try {
    const call = buttonWithText(page.find('tbody'), '叫号')
    await call.trigger('click')
    await flushPromises()
    expect(send.mock.calls[1][0]).toBe('/v1/ai-triage/lab/exam-orders/EXAM_abc/call')
    expect(send.mock.calls[1][1].body).toBeUndefined()
    expect(page.text()).toContain('待受理')
    expect(page.text()).toContain('叫号')
    expect(buttonWithText(page.find('tbody'), '重呼')).toBeTruthy()
  } finally {
    page.unmount()
  }
})

it('requires perform before report entry and keeps published and reviewed history viewable', async () => {
  const accepted = { ...paid, status: 'ACCEPTED' }
  const published = {
    ...paid,
    status: 'PUBLISHED',
    summary: '已发布摘要',
    report_text: '已发布报告全文',
    published_at_ms: 5000,
  }
  const reviewed = { ...published, status: 'REVIEWED' }
  const send = vi
    .fn()
    .mockResolvedValueOnce(success({ items: [], total: 0 }))
    .mockResolvedValueOnce(success({ items: [accepted], total: 1 }))
    .mockResolvedValueOnce(success({ items: [published, reviewed], total: 2 }))
  const page = await mountLab(send)
  try {
    await tabWithText(page, '检验中').trigger('click')
    await flushPromises()
    expect(page.find('textarea').exists()).toBe(false)
    expect(buttonWithText(page.find('tbody'), '完成采样')).toBeTruthy()
    expect(buttonWithText(page.find('tbody'), '录入报告')).toBeUndefined()

    await tabWithText(page, '已发布').trigger('click')
    await flushPromises()
    expect(page.text()).toContain('已发布')
    expect(page.text()).toContain('医生已阅')
    const viewReport = buttonWithText(page.find('tbody'), '查看报告')
    await viewReport.trigger('click')
    expect(page.text()).toContain('已发布报告全文')
  } finally {
    page.unmount()
  }
})

it('shows a sampling failure without opening the report form', async () => {
  const accepted = { ...paid, status: 'ACCEPTED' }
  const send = vi
    .fn()
    .mockResolvedValueOnce(success({ items: [paid], total: 1 }))
    .mockResolvedValueOnce(success(accepted))
    .mockResolvedValueOnce(success({ items: [accepted], total: 1 }))
    .mockResolvedValueOnce(failure('样本条码无效'))
  const page = await mountLab(send)
  try {
    await buttonWithText(page.find('tbody'), '受理').trigger('click')
    await flushPromises()
    const perform = buttonWithText(page.find('.detail'), '完成采样')
    await perform.trigger('click')
    await flushPromises()
    expect(page.text()).toContain('样本条码无效')
    expect(page.find('textarea').exists()).toBe(false)
  } finally {
    page.unmount()
  }
})

it('maps exam statuses to lab queue labels', () => {
  expect(statuses).toEqual({
    PAID: '待受理',
    ACCEPTED: '检验中',
    PERFORMED: '已采样',
    PUBLISHED: '已发布',
    REVIEWED: '医生已阅',
  })
})

it('shows inpatient source and encounter number, and runs the full workflow with IREC ids', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
    'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
  )
  const inpatient = {
    exam_id: 'IREC_001',
    encounter_id: 'ZY2024001',
    patient_id: 'P2',
    code: 'LAB001',
    name: '肝功能',
    status: 'PAID',
    created_at_ms: 1700000000000,
    source: 'INPATIENT',
  }
  const called = { ...inpatient, called_at_ms: 1700000001000 }
  const accepted = { ...called, status: 'ACCEPTED' }
  const performed = { ...accepted, status: 'PERFORMED', performed_at_ms: 1700000002000 }
  const published = {
    ...performed,
    status: 'PUBLISHED',
    summary: '住院报告摘要',
    report_text: '住院报告全文',
    published_at_ms: 1700000003000,
  }
  const send = vi
    .fn()
    .mockResolvedValueOnce(success({ items: [paid, inpatient], total: 2 }))
    .mockResolvedValueOnce(success(called))
    .mockResolvedValueOnce(success({ items: [paid, called], total: 2 }))
    .mockResolvedValueOnce(success(accepted))
    .mockResolvedValueOnce(success({ items: [accepted], total: 1 }))
    .mockResolvedValueOnce(success(performed))
    .mockResolvedValueOnce(success({ items: [performed], total: 1 }))
    .mockResolvedValueOnce(success(published))
    .mockResolvedValueOnce(success({ items: [published], total: 1 }))
  const page = await mountLab(send)
  try {
    expect(page.text()).toContain('检验检查队列')
    expect(page.text()).toContain('呼吸内科')
    const inpatientRow = rowWithText(page.find('tbody'), 'ZY2024001')
    expect(inpatientRow.text()).toContain('住院')
    expect(inpatientRow.text()).toContain(
      new Date(1700000000000).toLocaleString('zh-CN', {
        timeZone: 'Asia/Shanghai',
        hour12: false,
      }),
    )
    expect(inpatientRow.text()).not.toContain('Invalid Date')
    expect(inpatientRow.text()).toContain('—')

    await buttonWithText(inpatientRow, '叫号').trigger('click')
    await flushPromises()
    expect(send.mock.calls[1][0]).toBe('/v1/ai-triage/lab/exam-orders/IREC_001/call')
    expect(send.mock.calls[1][1].body).toBeUndefined()
    expect(buttonWithText(rowWithText(page.find('tbody'), 'ZY2024001'), '重呼')).toBeTruthy()

    await buttonWithText(rowWithText(page.find('tbody'), 'ZY2024001'), '受理').trigger('click')
    await flushPromises()
    expect(send.mock.calls[3][0]).toBe('/v1/ai-triage/lab/exam-orders/IREC_001/accept')
    expect(send.mock.calls[3][1].body).toBeUndefined()
    expect(page.find('.detail-head').text()).toContain('住院')
    expect(metaValue(page, '来源')).toBe('住院')
    expect(metaValue(page, '住院号')).toBe('ZY2024001')
    expect(metaValue(page, '开单医生')).toBe('—')
    expect(metaValue(page, '开单科室')).toBe('—')

    await buttonWithText(page.find('.detail'), '完成采样').trigger('click')
    await flushPromises()
    expect(send.mock.calls[5][0]).toBe('/v1/ai-triage/lab/exam-orders/IREC_001/perform')
    expect(send.mock.calls[5][1].body).toBeUndefined()

    await page.findAll('textarea')[0].setValue('住院报告摘要')
    await page.findAll('textarea')[1].setValue('住院报告全文')
    await page.find('.detail form').trigger('submit')
    await flushPromises()
    expect(send.mock.calls[7][0]).toBe('/v1/ai-triage/lab/exam-orders/IREC_001/publish')
    expect(JSON.parse(send.mock.calls[7][1].body)).toEqual({
      summary: '住院报告摘要',
      report_text: '住院报告全文',
    })
    expect(page.text()).toContain('住院报告全文')
  } finally {
    page.unmount()
  }
})

it('renders inpatient rows with all optional fields missing without blank or invalid text', async () => {
  const minimal = {
    exam_id: 'IREC_002',
    patient_id: 'P3',
    name: '心电图',
    status: 'PAID',
    source: 'INPATIENT',
  }
  const send = vi
    .fn()
    .mockResolvedValueOnce(success({ items: [minimal], total: 1 }))
    .mockResolvedValueOnce(success({ ...minimal, status: 'ACCEPTED' }))
    .mockResolvedValueOnce(
      success({ items: [{ ...minimal, status: 'ACCEPTED' }], total: 1 }),
    )
  const page = await mountLab(send)
  try {
    const row = page.find('tbody tr')
    expect(row.text()).toContain('住院')
    expect(row.text()).toContain('—')
    expect(row.text()).not.toContain('Invalid Date')
    expect(row.text()).toContain('待受理')

    await buttonWithText(row, '受理').trigger('click')
    await flushPromises()
    expect(page.find('.detail-head').text()).toContain('住院')
    expect(metaValue(page, '来源')).toBe('住院')
    expect(metaValue(page, '住院号')).toBe('—')
    expect(metaValue(page, '开单医生')).toBe('—')
    expect(metaValue(page, '开单科室')).toBe('—')
    expect(metaValue(page, '检查备注')).toBe('无')
  } finally {
    page.unmount()
  }
})
