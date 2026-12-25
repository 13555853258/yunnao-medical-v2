import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage } from 'element-plus'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'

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
  documentId = 'DOC_001',
  status = 'DRAFT',
  version = 1,
  sections = { '主观资料': '发热 2 天', '客观检查': '体温 38.2℃' },
  narrative = '',
  signed = false,
  signature = null
} = {}) {
  return {
    document_id: documentId,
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
      document_id: documentId,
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

function makeQualityRun({
  runId = 'QRUN_1',
  aiStatus = 'PROCESSING',
  documentVersion = 1,
  deterministicStatus = 'PASS'
} = {}) {
  return {
    run_id: runId,
    encounter_no: 'ENC_001',
    document_id: 'DOC_001',
    document_version: documentVersion,
    status: aiStatus === 'NOT_REQUESTED' ? 'COMPLETED' : 'PROCESSING',
    deterministic_status: deterministicStatus,
    ai_status: aiStatus,
    blocker_count: 0,
    defect_count: 0,
    created_at_ms: 1700000000000
  }
}

async function mountWorkspace() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/case-assistant/encounters/:encounterNo/documents/:documentId',
        name: 'CaseAssistantDocument',
        component: DocumentWorkspace,
        props: true
      }
    ]
  })
  await router.push({ name: 'CaseAssistantDocument', params: { encounterNo: 'ENC_001', documentId: 'DOC_001' } })
  return mount(RouterView, { global: { plugins: [pinia, ElementPlus, router] } })
}

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

enableAutoUnmount(afterEach)

describe('文书工作区交互', () => {
  afterEach(() => vi.unstubAllGlobals())

  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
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
    const wrapper = await mountWorkspace()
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

  it('保存期间禁用编辑并在响应返回时保留请求期间输入，不覆盖草稿', async () => {
    let resolveSave
    api.updateDocumentVersion.mockReturnValueOnce(new Promise((resolve) => { resolveSave = resolve }))
    const wrapper = await mountWorkspace()
    await flushPromises()

    const textareas = wrapper.findAll('.doc-editor textarea')
    await textareas[0].setValue('发热 3 天')
    await wrapper.find('.doc-editor input').setValue('补充今日查房')
    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()

    expect(api.updateDocumentVersion).toHaveBeenCalledTimes(1)
    // 保存请求未返回前禁用输入，避免医生在请求期间输入后被服务端响应覆盖
    const pendingTextareas = wrapper.findAll('.doc-editor textarea')
    expect(pendingTextareas[0].attributes('disabled')).toBeDefined()
    expect(pendingTextareas[1].attributes('disabled')).toBeDefined()
    expect(wrapper.find('.doc-editor input').attributes('disabled')).toBeDefined()

    // 模拟禁用属性生效前仍进入的输入：保存响应回来时不得覆盖这段新文字
    pendingTextareas[0].element.disabled = false
    await pendingTextareas[0].setValue('发热 4 天（请求期间输入）')
    pendingTextareas[0].element.disabled = true

    resolveSave({
      document: makeDocument({
        version: 2,
        sections: { '主观资料': '发热 3 天', '客观检查': '体温 38.2℃' }
      })
    })
    await flushPromises()

    expect(wrapper.findAll('.doc-editor textarea')[0].attributes('disabled')).toBeUndefined()
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('发热 4 天（请求期间输入）')
    expect(wrapper.text()).toContain('有未保存修改')
    expect(wrapper.text()).toContain('当前版本 v2')

    api.updateDocumentVersion.mockResolvedValueOnce({
      document: makeDocument({
        version: 3,
        sections: { '主观资料': '发热 4 天（请求期间输入）', '客观检查': '体温 38.2℃' }
      })
    })
    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()
    expect(api.updateDocumentVersion).toHaveBeenLastCalledWith('DOC_001', {
      expected_version: 2,
      sections: { '主观资料': '发热 4 天（请求期间输入）', '客观检查': '体温 38.2℃' },
      narrative: '',
      reason: '人工修订文书内容'
    })
  }, 30000)

  it('保存挂起期间切换到另一份文书，旧保存响应不得污染新文书编辑状态', async () => {
    let resolveSave
    api.updateDocumentVersion.mockReturnValueOnce(new Promise((resolve) => { resolveSave = resolve }))
    const doc2 = makeDocument({
      documentId: 'DOC_002',
      version: 1,
      sections: { '主观资料': '第二份文书内容', '客观检查': '生命体征平稳' }
    })
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument() })
      .mockResolvedValue({ document: doc2 })

    const wrapper = await mountWorkspace()
    await flushPromises()
    await wrapper.findAll('.doc-editor textarea')[0].setValue('第一份文书修改')
    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()
    expect(api.updateDocumentVersion).toHaveBeenCalledTimes(1)

    vi.stubGlobal('confirm', () => true)
    await wrapper.vm.$router.push({ name: 'CaseAssistantDocument', params: { documentId: 'DOC_002' } })
    await flushPromises()
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('第二份文书内容')

    resolveSave({
      document: makeDocument({
        documentId: 'DOC_001',
        version: 2,
        sections: { '主观资料': '第一份文书修改', '客观检查': '体温 38.2℃' }
      })
    })
    await flushPromises()

    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('第二份文书内容')
    expect(wrapper.text()).not.toContain('第一份文书修改')
    expect(wrapper.text()).not.toContain('有未保存修改')
    expect(wrapper.text()).not.toContain('服务端已有新版本')
    expect(wrapper.find('.doc-editor textarea').attributes('disabled')).toBeUndefined()
    expect(findButton(wrapper, '保存为新草稿版本').attributes('disabled')).toBeUndefined()
  }, 30000)

  it('同路由切换文书时取消离开保留草稿，确认后加载另一份文书', async () => {
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument() })
      .mockResolvedValueOnce({
        document: makeDocument({
          documentId: 'DOC_002',
          sections: { '主观资料': '第二份文书内容' }
        })
      })
    const wrapper = await mountWorkspace()
    await flushPromises()

    const router = wrapper.vm.$router
    const otherDocument = { name: 'CaseAssistantDocument', params: { documentId: 'DOC_002' } }
    const confirmLeave = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm', confirmLeave)

    await wrapper.findAll('.doc-editor textarea')[0].setValue('第一份文书未保存的修改')
    await router.push({ query: { preview: '1' } })
    expect(confirmLeave).not.toHaveBeenCalled()

    await router.push(otherDocument)
    await flushPromises()
    expect(confirmLeave).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.params.documentId).toBe('DOC_001')
    expect(api.getDocument).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('第一份文书未保存的修改')

    await router.push(otherDocument)
    await flushPromises()
    expect(confirmLeave).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.params.documentId).toBe('DOC_002')
    expect(api.getDocument).toHaveBeenLastCalledWith('DOC_002')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('第二份文书内容')
    expect(wrapper.text()).not.toContain('有未保存修改')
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
    const wrapper = await mountWorkspace()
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
    const wrapper = await mountWorkspace()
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
    const wrapper = await mountWorkspace()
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
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交文书').trigger('click')
    await flushPromises()
    await findButton(wrapper, '确认提交').trigger('click')
    await flushPromises()

    expect(ElMessage.error).toHaveBeenCalledWith('当前文书版本尚未通过质控，请等待或发起质控')
  }, 30000)

  it('首次加载在模板返回前不渲染编辑区，模板返回后以服务端内容初始化草稿', async () => {
    let resolveTemplates
    api.listDocumentTemplates.mockReturnValueOnce(
      new Promise((resolve) => { resolveTemplates = resolve })
    )
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(api.getDocument).toHaveBeenCalledTimes(1)
    expect(api.listDocumentTemplates).toHaveBeenCalledTimes(1)
    // 模板尚未返回时保持加载态，编辑区不可渲染，避免输入被后续同步覆盖
    expect(wrapper.text()).toContain('正在加载文书')
    expect(wrapper.find('.doc-editor').exists()).toBe(false)

    resolveTemplates({
      templates: [
        {
          template_id: 'TPL_001',
          version: 1,
          published: true,
          sections: ['主观资料', '客观检查', '辅助检查']
        }
      ]
    })
    await flushPromises()

    expect(wrapper.text()).not.toContain('正在加载文书')
    expect(wrapper.find('.doc-editor').exists()).toBe(true)
    const textareas = wrapper.findAll('.doc-editor textarea')
    expect(textareas.length).toBe(3)
    expect(textareas[0].element.value).toBe('发热 2 天')
    expect(textareas[1].element.value).toBe('体温 38.2℃')
    expect(textareas[2].element.value).toBe('')
  }, 30000)

  it('首次加载失败后展示错误并可重新加载，模板失败不阻塞编辑', async () => {
    api.listDocumentTemplates.mockRejectedValueOnce(new Error('模板服务不可用'))
    api.getDocument.mockReset()
    api.getDocument
      .mockRejectedValueOnce(new Error('加载文书失败'))
      .mockResolvedValue({ document: makeDocument() })
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(wrapper.text()).toContain('加载文书失败')
    expect(wrapper.find('.doc-editor').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('正在加载文书')

    const retry = findButton(wrapper, '重新加载')
    expect(retry).toBeTruthy()
    await retry.trigger('click')
    await flushPromises()

    expect(wrapper.text()).not.toContain('加载文书失败')
    expect(wrapper.text()).not.toContain('正在加载文书')
    expect(wrapper.find('.doc-editor').exists()).toBe(true)
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('发热 2 天')
  }, 30000)

  it('同版本状态变为不可编辑时保留未保存草稿并明确提示，离开保护仍生效', async () => {
    const draftDoc = makeDocument({ status: 'DRAFT', version: 1 })
    const submittedDoc = makeDocument({ status: 'SUBMITTED', version: 1 })
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: draftDoc })
      .mockResolvedValue({ document: submittedDoc })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await wrapper.findAll('.doc-editor textarea')[0].setValue('我的未保存草稿内容')
    expect(wrapper.text()).toContain('有未保存修改')

    await findButton(wrapper, '刷新缺陷').trigger('click')
    await flushPromises()

    // 状态同版本变为已提交（只读）：草稿不消失，页面明确提示并保留内容
    expect(wrapper.text()).toContain('已提交')
    expect(wrapper.find('.doc-editor').exists()).toBe(false)
    expect(wrapper.text()).toContain('未保存的草稿修改')
    expect(wrapper.text()).toContain('我的未保存草稿内容')
    expect(wrapper.text()).toContain('放弃未保存的草稿')

    // 页面关闭保护仍生效
    const beforeUnload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnload)
    expect(beforeUnload.defaultPrevented).toBe(true)

    await findButton(wrapper, '放弃未保存的草稿').trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('我的未保存草稿内容')
    expect(wrapper.text()).not.toContain('放弃未保存的草稿')
    const afterDiscard = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(afterDiscard)
    expect(afterDiscard.defaultPrevented).toBe(false)
  }, 30000)

  it('已签署文书的本地修改带入新修订草稿并可按新版本保存', async () => {
    const signedDocument = makeDocument({
      status: 'SIGNED',
      signed: true,
      sections: { '主观资料': '发热 2 天', '客观检查': '体温 37℃' }
    })
    const revisionSections = { '主观资料': '发热 2 天', '客观检查': '体温 37℃' }
    const savedSections = { ...revisionSections, '主观资料': '发热 3 天' }
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument() })
      .mockResolvedValue({ document: signedDocument })
    api.reviseDocument.mockResolvedValueOnce({
      document: makeDocument({ version: 2, sections: revisionSections })
    })
    api.updateDocumentVersion.mockResolvedValueOnce({
      document: makeDocument({ version: 3, sections: savedSections, narrative: '查房时补充的正文' })
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    const editor = wrapper.findAll('.doc-editor textarea')
    await editor[0].setValue('发热 3 天')
    await editor[2].setValue('查房时补充的正文')
    await findButton(wrapper, '刷新缺陷').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('已签署')
    expect(wrapper.text()).toContain('未保存的草稿内容')

    await findButton(wrapper, '发起修订').trigger('click')
    await flushPromises()
    await wrapper.get('input[placeholder="例如 更正文书中的书写错误"]').setValue('补充查房记录')
    await findButton(wrapper, '确认发起修订').trigger('click')
    await flushPromises()
    expect(api.reviseDocument).toHaveBeenCalledWith('DOC_001', {
      expected_version: 1,
      reason: '补充查房记录'
    })
    expect(wrapper.text()).toContain('当前版本 v2')
    expect(wrapper.text()).toContain('有未保存修改')
    expect(wrapper.findAll('.doc-editor textarea').map((field) => field.element.value)).toEqual([
      '发热 3 天',
      '体温 37℃',
      '查房时补充的正文'
    ])

    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()
    expect(api.updateDocumentVersion).toHaveBeenCalledWith('DOC_001', {
      expected_version: 2,
      sections: savedSections,
      narrative: '查房时补充的正文',
      reason: '人工修订文书内容'
    })
    expect(wrapper.text()).toContain('当前版本 v3')
    expect(wrapper.text()).not.toContain('有未保存修改')
  }, 30000)

  it('刷新质控运行期间发起新运行时，旧响应不覆盖新运行也不残留轮询', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      api.createQualityRun
        .mockResolvedValueOnce({ run: makeQualityRun({ runId: 'QRUN_1', aiStatus: 'PROCESSING' }) })
        .mockResolvedValueOnce({ run: makeQualityRun({ runId: 'QRUN_2', aiStatus: 'NOT_REQUESTED' }) })
      api.getQualityRun.mockRejectedValueOnce(new Error('查询质控状态失败'))
      const wrapper = await mountWorkspace()
      await flushPromises()

      await findButton(wrapper, '对当前版本发起质控').trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('QRUN_1')
      expect(findButton(wrapper, '刷新状态')).toBeTruthy()

      // 自动轮询查询失败后停止轮询，刷新按钮恢复可点击
      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(ElMessage.error).toHaveBeenCalledWith('查询质控状态失败')

      let resolveOldRefresh
      api.getQualityRun.mockReturnValueOnce(
        new Promise((resolve) => { resolveOldRefresh = resolve })
      )
      await findButton(wrapper, '刷新状态').trigger('click')
      await flushPromises()
      expect(api.getQualityRun).toHaveBeenLastCalledWith('QRUN_1')

      // 旧刷新请求挂起期间发起新的质控运行
      await findButton(wrapper, '对当前版本发起质控').trigger('click')
      await flushPromises()
      expect(api.createQualityRun).toHaveBeenCalledTimes(2)
      expect(wrapper.text()).toContain('QRUN_2')
      expect(wrapper.text()).not.toContain('QRUN_1')

      // 旧的刷新响应迟到：不得覆盖当前运行编号或重新启动旧轮询
      resolveOldRefresh({ run: makeQualityRun({ runId: 'QRUN_1', aiStatus: 'PROCESSING' }) })
      await flushPromises()
      expect(wrapper.text()).toContain('QRUN_2')
      expect(wrapper.text()).not.toContain('QRUN_1')
      expect(findButton(wrapper, '刷新状态')).toBeFalsy()
      const qualityCalls = api.getQualityRun.mock.calls.length
      await vi.advanceTimersByTimeAsync(5000)
      await flushPromises()
      expect(api.getQualityRun.mock.calls.length).toBe(qualityCalls)
    } finally {
      vi.useRealTimers()
    }
  }, 30000)

  it('保存响应迟到时不会把已刷新的新版本回退到旧保存结果', async () => {
    const v1 = makeDocument({ version: 1 })
    const v3 = makeDocument({
      version: 3,
      sections: { '主观资料': '其他人或 AI 的 v3 内容', '客观检查': '体温 36.5℃' }
    })
    let resolveSave
    api.updateDocumentVersion.mockReturnValueOnce(new Promise((resolve) => { resolveSave = resolve }))
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: v1 })
      .mockResolvedValue({ document: v3 })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await wrapper.findAll('.doc-editor textarea')[0].setValue('我的保存内容')
    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()
    expect(api.updateDocumentVersion).toHaveBeenCalledTimes(1)

    // 保存请求挂起期间刷新得到更新版本 v3
    await findButton(wrapper, '刷新').trigger('click')
    await flushPromises()
    expect(api.getDocument).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('当前版本 v3')
    expect(wrapper.text()).toContain('服务端已有新版本 v3')

    // 迟到的保存响应 v2 不得把文书版本与旧版本提示回退
    resolveSave({
      document: makeDocument({
        version: 2,
        sections: { '主观资料': '我的保存内容', '客观检查': '体温 38.2℃' }
      })
    })
    await flushPromises()

    expect(wrapper.text()).toContain('当前版本 v3')
    expect(wrapper.text()).not.toContain('当前版本 v2')
    expect(wrapper.text()).toContain('服务端已有新版本 v3')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('我的保存内容')
    expect(findButton(wrapper, '保存为新草稿版本').attributes('disabled')).toBeDefined()
  }, 30000)

  it('409 后刷新失败时，放弃修改并载入最新版本按钮会重新请求且失败保留冲突状态', async () => {
    const v1 = makeDocument({ version: 1 })
    const v2 = makeDocument({
      version: 2,
      sections: { '主观资料': '最新版本内容', '客观检查': '体温 37.0℃' }
    })
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: v1 })
      .mockRejectedValueOnce(new Error('刷新失败'))
      .mockRejectedValueOnce(new Error('仍然无法连接'))
      .mockResolvedValue({ document: v2 })
    api.updateDocumentVersion.mockRejectedValueOnce(
      Object.assign(new Error('文书版本已变化，请刷新后重试'), { code: 40901 })
    )
    const wrapper = await mountWorkspace()
    await flushPromises()

    await wrapper.findAll('.doc-editor textarea')[0].setValue('我的本地修改')
    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()

    expect(api.getDocument).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('文书版本已变化')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('我的本地修改')

    // 第一次点击：重新请求最新版本失败，不得用旧内容清掉冲突并丢弃草稿
    await findButton(wrapper, '放弃我的修改并载入最新版本内容').trigger('click')
    await flushPromises()
    expect(api.getDocument).toHaveBeenCalledTimes(3)
    expect(wrapper.text()).toContain('文书版本已变化')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('我的本地修改')
    expect(ElMessage.error).toHaveBeenCalledWith('仍然无法连接')

    // 服务恢复后再次点击：真正载入服务端最新版本内容并清除冲突提示
    await findButton(wrapper, '放弃我的修改并载入最新版本内容').trigger('click')
    await flushPromises()
    expect(api.getDocument).toHaveBeenCalledTimes(4)
    expect(wrapper.text()).toContain('当前版本 v2')
    expect(wrapper.text()).not.toContain('文书版本已变化')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('最新版本内容')
  }, 30000)
})
