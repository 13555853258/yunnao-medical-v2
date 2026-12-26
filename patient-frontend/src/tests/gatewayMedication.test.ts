import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MedicationAssistant from '@/pages/medication-assistant/index.vue'
import {
  askMedicineQuestion,
  recognizeMedicinePhoto,
  searchPublishedMedicines,
} from '@/api/gateway-medication'

const request = vi.hoisted(() => vi.fn())

vi.mock('@/utils/request', () => ({
  API_BASE_URL: '',
  requestGateway: request,
}))
vi.mock('@/utils/patient-api-config', () => ({
  USE_UNIFIED_GATEWAY: true,
  PATIENT_TOKEN_KEY: 'patient-token',
}))
vi.mock('@dcloudio/uni-app', () => ({
  onShow: (callback: () => void) => callback(),
}))

const medicine = {
  id: 'MED_DEMO_PARACETAMOL',
  version: 1,
  generic_name: '对乙酰氨基酚片',
  brand_names: ['演示品牌A'],
  aliases: ['扑热息痛'],
  ingredient: '对乙酰氨基酚',
  strength: '演示规格',
  dosage_form: '片剂',
  route: '口服',
  common_uses: ['演示退热用途', '演示镇痛用途'],
  directions: '请按药品说明书或医生、药师指导使用。',
  pediatric_guidance: '儿童资料未提供。',
  contraindications: '对本品成分过敏者禁用。',
  adverse_reactions: '样例不良反应说明。',
  precautions: '不要自行叠加含相同成分的药品。',
  storage: '按说明书要求保存。',
  interaction_notes: '合用前请咨询医生或药师。',
  source_title: '演示药品资料',
  source_url: 'https://example.com/medicine',
  source_note: '虚构演示资料',
  updated_at_ms: 1797609600000,
  demo: true,
}

describe('药品知识网关 API', () => {
  beforeEach(() => {
    request.mockReset()
    vi.mocked(uni.getStorageSync).mockReset()
    vi.mocked(uni.removeStorageSync).mockReset()
    vi.mocked(uni.uploadFile).mockReset()
    request.mockImplementation(async ({ url }: { url: string }) => {
      if (url === '/v1/ai-triage/medicines') return { items: [medicine] }
      if (url === `/v1/ai-triage/medicines/${medicine.id}`) return medicine
      return {
        answer: '请以已审核资料和医生、药师指导为准。',
        answer_status: 'INSUFFICIENT_EVIDENCE',
        sources: [{ medicine_id: medicine.id, version: 1, generic_name: medicine.generic_name, title: medicine.source_title, url: null, note: medicine.source_note }],
      }
    })
  })

  it('trims the medicine search and question before calling the gateway', async () => {
    request.mockResolvedValue({ items: [medicine] })
    await searchPublishedMedicines('  对乙酰氨基酚  ')
    expect(request).toHaveBeenCalledWith({
      url: '/v1/ai-triage/medicines',
      data: { q: '对乙酰氨基酚' },
    })

    request.mockResolvedValue({ answer: '请查阅已审核资料。', answer_status: 'ANSWERED', sources: [] })
    await askMedicineQuestion([medicine.id], '  需要饭前还是饭后？ ')
    expect(request).toHaveBeenCalledWith({
      url: '/v1/ai-triage/medicines/questions',
      method: 'POST',
      data: { medicine_ids: [medicine.id], question: '需要饭前还是饭后？' },
    })
  })

  it('parses recognition candidates and clears an expired patient token', async () => {
    vi.mocked(uni.getStorageSync).mockReturnValue('patient-token')
    vi.mocked(uni.uploadFile).mockImplementation((options: any) => {
      options.success({ statusCode: 200, data: JSON.stringify({
        code: 0,
        data: { status: 'CANDIDATES', message: '请确认药品', candidates: [{ id: medicine.id, generic_name: medicine.generic_name }] },
      }) })
      return {} as any
    })

    await expect(recognizeMedicinePhoto('/tmp/box.jpg')).resolves.toMatchObject({
      status: 'CANDIDATES',
      candidates: [{ id: medicine.id, generic_name: medicine.generic_name }],
    })
    expect(uni.uploadFile).toHaveBeenCalledWith(expect.objectContaining({
      url: '/v1/ai-triage/medicines/recognitions', filePath: '/tmp/box.jpg', name: 'file',
    }))

    vi.mocked(uni.uploadFile).mockImplementation((options: any) => {
      options.success({ statusCode: 401, data: JSON.stringify({ code: 40101, msg: '登录过期' }) })
      return {} as any
    })
    await expect(recognizeMedicinePhoto('/tmp/box.jpg')).rejects.toThrow('登录已过期')
    expect(uni.removeStorageSync).toHaveBeenCalledWith('patient-token')
  })
})

describe('用药助手页面', () => {
  beforeEach(() => {
    request.mockReset()
    request.mockImplementation(async ({ url }: { url: string }) => {
      if (url === '/v1/ai-triage/medicines') return { items: [medicine] }
      if (url === `/v1/ai-triage/medicines/${medicine.id}`) return medicine
      return {
        answer: '请以已审核资料和医生、药师指导为准。',
        answer_status: 'INSUFFICIENT_EVIDENCE',
        sources: [{ medicine_id: medicine.id, version: 1, generic_name: medicine.generic_name, title: medicine.source_title, url: medicine.source_url, note: medicine.source_note }],
      }
    })
    vi.mocked(uni.getStorageSync).mockReturnValue('patient-token')
  })

  it('shows a selected candidate, the primary dosage, and the evidence status of an answer', async () => {
    const page = mount(MedicationAssistant)
    await page.get('.search-input').setValue('对乙酰氨基酚')
    await page.get('.search-button').trigger('tap')
    await flushPromises()
    expect(page.text()).toContain(medicine.generic_name)

    await page.get('.select-button').trigger('tap')
    await flushPromises()
    expect(page.text()).toContain('用法用量')
    expect(page.text()).toContain(medicine.directions)
    const sections = page.findAll('.detail-item')
    expect(sections.map(item => item.get('.detail-toggle').text())).toEqual([
      '常见用途', '不良反应', '用药禁忌', '注意事项', '儿童用药', '储存要求', '药物相互作用',
    ])
    const adverse = sections[1]
    await adverse.get('.detail-toggle').trigger('tap')
    expect(adverse.get('.detail-content').text()).toBe(medicine.adverse_reactions)
    const uses = page.get('.detail-item')
    expect(uses.get('.detail-content').findAll('text').map(line => line.text()))
      .toEqual(medicine.common_uses.map(line => '• ' + line))
    await uses.get('.detail-toggle').trigger('tap')
    expect(uses.find('.detail-content').exists()).toBe(false)

    await page.get('.question-input').setValue('5 岁孩子能不能使用？')
    await page.get('.send-button').trigger('tap')
    await flushPromises()
    expect(request).toHaveBeenCalledWith({
      url: '/v1/ai-triage/medicines/questions',
      method: 'POST',
      data: { medicine_ids: [medicine.id], question: '5 岁孩子能不能使用？' },
    })
    expect(page.text()).toContain('已审核资料不足')
    expect(page.text()).toContain('请以已审核资料和医生、药师指导为准。')
    expect(page.text()).not.toContain(medicine.source_title)
    expect(page.text()).not.toContain('资料来源')
    expect(page.text()).not.toContain('回答来源')
    page.unmount()
  })

  it('uses photo candidates only after the patient explicitly confirms one', async () => {
    vi.mocked(uni.chooseImage).mockImplementation((options: any) => {
      options.success({ tempFilePaths: ['/tmp/medicine-box.jpg'] })
      return {} as any
    })
    vi.mocked(uni.uploadFile).mockImplementation((options: any) => {
      options.success({ statusCode: 200, data: JSON.stringify({
        code: 0,
        data: {
          status: 'CANDIDATES',
          message: '请核对候选药品名称和规格。',
          candidates: [{
            id: medicine.id,
            generic_name: medicine.generic_name,
            brand_names: medicine.brand_names,
            strength: medicine.strength,
            dosage_form: medicine.dosage_form,
          }],
        },
      }) })
      return {} as any
    })

    const page = mount(MedicationAssistant)
    await page.get('.photo-button').trigger('tap')
    await flushPromises()

    expect(page.get('.result-heading').text()).toBe('识别候选')
    expect(page.text()).toContain('请核对候选药品名称和规格。')
    expect(page.text()).toContain(medicine.generic_name)
    expect(request).not.toHaveBeenCalledWith(expect.objectContaining({ url: `/v1/ai-triage/medicines/${medicine.id}` }))

    await page.get('.select-button').trigger('tap')
    await flushPromises()
    expect(request).toHaveBeenCalledWith({ url: `/v1/ai-triage/medicines/${medicine.id}` })
    expect(page.text()).toContain(medicine.directions)
    page.unmount()
  })

  it('keeps the existing results while selecting or uploading a photo and replaces them when recognition completes', async () => {
    const message = '照片上识别到「芬必得 布洛芬缓释胶囊」，知识库暂无对应资料。'
    vi.mocked(uni.chooseImage).mockReset()
    vi.mocked(uni.uploadFile).mockReset()
    const page = mount(MedicationAssistant)
    await page.get('.search-input').setValue('对乙酰氨基酚')
    await page.get('.search-button').trigger('tap')
    await flushPromises()
    expect(page.get('.result-heading').text()).toBe('搜索结果')

    const photo = page.get('.photo-button')
    await photo.trigger('tap')
    await photo.trigger('tap')
    expect(uni.chooseImage).toHaveBeenCalledTimes(1)
    vi.mocked(uni.chooseImage).mock.lastCall![0]?.fail?.({ errMsg: 'chooseImage:fail cancel' })
    await flushPromises()
    expect(page.get('.result-heading').text()).toBe('搜索结果')
    expect(uni.uploadFile).not.toHaveBeenCalled()

    await photo.trigger('tap')
    vi.mocked(uni.chooseImage).mock.lastCall![0]?.success?.({
      tempFilePaths: ['/tmp/medicine-box.jpg'],
      tempFiles: [{ path: '/tmp/medicine-box.jpg', size: 42 }],
      errMsg: 'chooseImage:ok',
    })
    await flushPromises()
    expect(photo.text()).toBe('正在识别…')
    expect(page.get('.result-heading').text()).toBe('搜索结果')
    const upload = vi.mocked(uni.uploadFile).mock.lastCall![0]
    upload.success?.({ statusCode: 200, data: JSON.stringify({
      code: 0,
      data: { status: 'NO_MATCH', message, candidates: [] },
    }), errMsg: 'uploadFile:ok' })
    await flushPromises()
    expect(photo.text()).toBe('拍药盒识别')
    expect(page.get('.recognition-message').text()).toBe(message)
    expect(page.find('.select-button').exists()).toBe(false)
    expect(page.find('.empty-copy').exists()).toBe(false)

    await page.get('.search-button').trigger('tap')
    await flushPromises()
    expect(page.find('.recognition-message').exists()).toBe(false)
    expect(page.get('.result-heading').text()).toBe('搜索结果')
    page.unmount()
  })
})
