import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage } from 'element-plus'

const mockRoute = {
  path: '/case-assistant/encounters/ENC_001/documents/DOC_001',
  fullPath: '/case-assistant/encounters/ENC_001/documents/DOC_001',
  query: {}
}
const mockRouter = { push: vi.fn(), replace: vi.fn() }
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => mockRouter,
  onBeforeRouteLeave: () => {}
}))

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/caseAssistant'
import DocumentWorkspace from '@/views/case-assistant/DocumentWorkspace.vue'

function makeDocument({
  status = 'DRAFT',
  version = 1,
  sections = { '主观资料': '发热 2 天', '客观检查': '体温 38.2℃' },
  narrative = '',
  signed = false,
  signature = null
} = {}) {
  return {
    document_id: 'DOC_001',
    encounter_no: 'ENC_001',
    case_no: 'CASE_001',
    patient_id: 'P10001',
    doc_type: 'DAILY_PROGRESS_NOTE',
    title: '今日病程',
    template_id: 'TPL_001',
    template_version: 1,
    occurred_at_ms: 1700000000000,
    current_version: version,
    status,
    current: {
      version_id: `VER_${version}`,
      document_id: 'DOC_001',
      version_no: version,
      sections,
      narrative,
      source_type: 'MANUAL',
      author_id: 'DOC_001',
      signed,
      signature,
      created_at_ms: 1700000000000
    }
  }
}

function mountWorkspace() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(DocumentWorkspace, {
    props: { encounterNo: 'ENC_001', documentId: 'DOC_001' },
    global: { plugins: [pinia, ElementPlus] }
  })
}

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

describe('文书工作区交互', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    mockRouter.push.mockReset()
    mockRouter.replace.mockReset()
    Object.values(api).forEach((fn) => {
      if (typeof fn?.mockReset === 'function') fn.mockReset()
    })
    api.getDocument.mockResolvedValue({ document: makeDocument() })
    api.listDocumentVersions.mockResolvedValue({
      versions: [
        { version_id: 'VER_1', version_no: 1, source_type: 'MANUAL', sections: {}, created_at_ms: 1700000000000 }
      ]
    })
    api.listQualityDefects.mockResolvedValue({ defects: [] })
    api.listDocumentTemplates.mockResolvedValue({ templates: [] })
  })

  it('编辑章节并保存为新草稿版本后刷新为最新版本', async () => {
    api.updateDocumentVersion.mockResolvedValue({
      document: makeDocument({
        version: 2,
        sections: { '主观资料': '发热 3 天', '客观检查': '体温 37.8℃' }
      })
    })
    const wrapper = mountWorkspace()
    await flushPromises()

    const textareas = wrapper.findAll('.doc-editor textarea')
    expect(textareas.length).toBe(3)
    await textareas[0].setValue('发热 3 天')
    await textareas[1].setValue('体温 37.8℃')
    await wrapper.find('.doc-editor input').setValue('补充今日查房')

    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()

    expect(api.updateDocumentVersion).toHaveBeenCalledWith('DOC_001', {
      expected_version: 1,
      sections: { '主观资料': '发热 3 天', '客观检查': '体温 37.8℃' },
      narrative: '',
      reason: '补充今日查房'
    })
    expect(wrapper.text()).toContain('当前版本 v2')
    expect(ElMessage.success).toHaveBeenCalledWith(expect.stringContaining('v2'))
  }, 30000)

  it('保存遇到 40901 版本冲突后保留输入，载入最新版本后可重新保存', async () => {
    const v2 = makeDocument({
      version: 2,
      sections: { '主观资料': '来自其他医生的修改', '客观检查': '体温 38.2℃' }
    })
    const v3 = makeDocument({
      version: 3,
      sections: { '主观资料': '患者自述症状改善（基于 v2）', '客观检查': '体温 38.2℃' }
    })
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument() })
      .mockResolvedValue({ document: v2 })
    api.updateDocumentVersion.mockRejectedValueOnce(
      Object.assign(new Error('文书版本已变化，请刷新后重试'), { code: 40901 })
    )
    const wrapper = mountWorkspace()
    await flushPromises()

    await wrapper.findAll('.doc-editor textarea')[0].setValue('患者自述症状改善')
    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()

    // 409 后取得最新版本：保留用户输入、显示旧版本提示，并暂停保存
    expect(api.updateDocumentVersion).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('服务端已有新版本 v2')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('患者自述症状改善')

    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()
    expect(api.updateDocumentVersion).toHaveBeenCalledTimes(1)

    // 载入最新版本后才能继续编辑保存（expected_version 使用最新版本 2）
    const loadLatest = wrapper.findAll('button').find((button) => button.text().includes('载入最新版本内容'))
    expect(loadLatest).toBeTruthy()
    await loadLatest.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('来自其他医生的修改')

    api.updateDocumentVersion.mockResolvedValueOnce({ document: v3 })
    await wrapper.findAll('.doc-editor textarea')[0].setValue('患者自述症状改善（基于 v2）')
    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()
    expect(api.updateDocumentVersion).toHaveBeenLastCalledWith('DOC_001', {
      expected_version: 2,
      sections: { '主观资料': '患者自述症状改善（基于 v2）', '客观检查': '体温 38.2℃' },
      narrative: '',
      reason: '人工修订文书内容'
    })
    expect(wrapper.text()).toContain('当前版本 v3')
  }, 30000)

  it('质控通过后刷新文书状态，出现提交文书按钮', async () => {
    const blockedDoc = makeDocument({ status: 'QC_BLOCKED' })
    const readyDoc = makeDocument({ status: 'READY_TO_SUBMIT' })
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: blockedDoc })
      .mockResolvedValue({ document: readyDoc })
    api.createQualityRun.mockResolvedValue({
      run: {
        run_id: 'QRUN_1',
        encounter_no: 'ENC_001',
        document_id: 'DOC_001',
        document_version: 1,
        status: 'COMPLETED',
        deterministic_status: 'PASS',
        ai_status: 'NOT_REQUESTED',
        blocker_count: 0,
        defect_count: 0,
        created_at_ms: 1700000000000
      }
    })
    const wrapper = mountWorkspace()
    await flushPromises()

    expect(wrapper.text()).toContain('质控阻断')
    expect(findButton(wrapper, '提交文书')).toBeFalsy()
    expect(findButton(wrapper, 'AI 生成草稿')).toBeFalsy()

    await findButton(wrapper, '对当前版本发起质控').trigger('click')
    await flushPromises()

    expect(api.createQualityRun).toHaveBeenCalledWith({
      encounter_no: 'ENC_001',
      document_id: 'DOC_001'
    })
    expect(wrapper.text()).toContain('可提交')
    expect(findButton(wrapper, '提交文书')).toBeTruthy()
  }, 30000)

  it('文书写满后可提交，再由医生声明签署', async () => {
    const statement = '本人已核对文书内容，确认内容真实、准确，并同意签署。'
    api.submitDocument.mockResolvedValue({ document: makeDocument({ status: 'SUBMITTED' }) })
    api.signDocument.mockResolvedValue({
      document: makeDocument({
        status: 'SIGNED',
        signed: true,
        signature: {
          signature_id: 'SIG_1',
          signer_id: 'DOC_001',
          statement,
          content_hash: 'a'.repeat(64),
          signed_at_ms: 1700000001000
        }
      })
    })
    const wrapper = mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交文书').trigger('click')
    await flushPromises()
    await findButton(wrapper, '确认提交').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledWith('DOC_001', {
      expected_version: 1,
      reason: '提交审签'
    })
    expect(wrapper.text()).toContain('已提交')

    const signButton = findButton(wrapper, '医生签署')
    expect(signButton).toBeTruthy()
    await signButton.trigger('click')
    await flushPromises()
    await findButton(wrapper, '确认签署').trigger('click')
    await flushPromises()

    expect(api.signDocument).toHaveBeenCalledWith('DOC_001', {
      expected_version: 1,
      statement
    })
    expect(wrapper.text()).toContain('签署声明')
    expect(wrapper.text()).toContain('已签署')
    expect(findButton(wrapper, '发起修订')).toBeTruthy()
  }, 30000)

  it('提交被质控门禁拒绝时展示后端原因', async () => {
    api.submitDocument.mockRejectedValueOnce(
      Object.assign(new Error('当前文书版本尚未通过质控，请等待或发起质控'), { code: 40001 })
    )
    const wrapper = mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交文书').trigger('click')
    await flushPromises()
    await findButton(wrapper, '确认提交').trigger('click')
    await flushPromises()

    expect(ElMessage.error).toHaveBeenCalledWith('当前文书版本尚未通过质控，请等待或发起质控')
  }, 30000)
})
