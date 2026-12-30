import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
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
import DocumentActionsCard from '@/views/case-assistant/document-workspace/DocumentActionsCard.vue'
import DocumentGenerationTaskCard from '@/views/case-assistant/document-workspace/DocumentGenerationTaskCard.vue'
import DocumentQualityCard from '@/views/case-assistant/document-workspace/DocumentQualityCard.vue'
import QualityDefectList from '@/views/case-assistant/components/QualityDefectList.vue'
import { useDocumentActions } from '@/views/case-assistant/document-workspace/useDocumentActions'
import { useDocumentQuality } from '@/views/case-assistant/document-workspace/useDocumentQuality'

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
  documentVersionId = '',
  deterministicStatus = 'PASS',
  status,
  blockerCount = 0,
  defectCount = 0,
  createdAtMs = 1700000000000,
  ...extra
} = {}) {
  return {
    run_id: runId,
    encounter_no: 'ENC_001',
    document_id: 'DOC_001',
    document_version: documentVersion,
    ...(documentVersionId ? { document_version_id: documentVersionId } : {}),
    status: status ?? (aiStatus === 'NOT_REQUESTED' ? 'COMPLETED' : 'PROCESSING'),
    deterministic_status: deterministicStatus,
    ai_status: aiStatus,
    blocker_count: blockerCount,
    defect_count: defectCount,
    created_at_ms: createdAtMs,
    ...extra
  }
}

async function mountWorkspace(routeLocation = {
  name: 'CaseAssistantDocument',
  params: { encounterNo: 'ENC_001', documentId: 'DOC_001' }
}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/case-assistant/encounters/:encounterNo',
        name: 'CaseAssistantEncounter',
        component: { template: '<div />' }
      },
      {
        path: '/case-assistant/encounters/:encounterNo/documents/:documentId',
        name: 'CaseAssistantDocument',
        component: DocumentWorkspace,
        props: true
      }
    ]
  })
  await router.push(routeLocation)
  return mount(RouterView, { global: { plugins: [pinia, ElementPlus, router] } })
}

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

function findDialog(wrapper, title) {
  return wrapper.findAll('.el-dialog').find((dialog) => {
    const titleNode = dialog.find('.el-dialog__title')
    return titleNode.exists() && titleNode.text().trim() === title
  })
}

function findDialogInput(root, label) {
  const formItem = root.findAll('.el-form-item').find((item) =>
    item.find('.el-form-item__label').text().trim() === label
  )
  if (!formItem) throw new Error(`找不到表单项：${label}`)
  return formItem.find('input')
}

function findDialogTextarea(root, label) {
  const formItem = root.findAll('.el-form-item').find((item) =>
    item.find('.el-form-item__label').text().trim() === label
  )
  if (!formItem) throw new Error(`找不到表单项：${label}`)
  return formItem.find('textarea')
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
    api.listDocumentQualityRuns.mockResolvedValue({ runs: [] })
    api.listDocumentTemplates.mockResolvedValue({ templates: [] })
  })

  it('病案首页投影在普通文书工作区只读并引导前往病案首页维护', async () => {
    api.getDocument.mockResolvedValue({
      document: {
        ...makeDocument({ documentId: 'HOME_ENC_001' }),
        doc_type: 'HOMEPAGE',
        title: '病案首页'
      }
    })
    const wrapper = await mountWorkspace({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'HOME_ENC_001' }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('病案首页由「首页与归档 → 病案首页」统一维护，这里只能查看')
    expect(wrapper.find('.doc-editor').exists()).toBe(false)
    expect(findButton(wrapper, '保存为新草稿版本')).toBeFalsy()
    expect(findButton(wrapper, '提交文书')).toBeFalsy()
    expect(findButton(wrapper, '提交并签署')).toBeFalsy()
    expect(findButton(wrapper, 'AI 生成初稿')).toBeFalsy()
    expect(findButton(wrapper, 'AI 生成修订稿')).toBeFalsy()
    expect(findButton(wrapper, '删除草稿')).toBeFalsy()
    expect(findButton(wrapper, '前往病案首页')).toBeTruthy()
  }, 30000)

  it('编辑章节并保存为新草稿版本后刷新为最新版本', async () => {
    api.updateDocumentVersion.mockResolvedValue({
      document: makeDocument({
        version: 2,
        sections: { '主观资料': '发热 3 天', '客观检查': '体温 37.8℃' }
      })
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(wrapper.text()).toContain(
      '每保存一次都会生成一个新版本，旧版本和已签署内容都会被保留、不会被覆盖。保存后系统会自动检查这一版；旧版本“已通过”的结果不会沿用到新版本，需要重新检查。'
    )
    expect(wrapper.text()).toContain('这次修改了什么（必填）')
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
    expect(ElMessage.success).toHaveBeenCalledWith(expect.stringContaining('第 2 版'))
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
    expect(wrapper.text()).not.toContain('系统已有新版本')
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
    expect(wrapper.text()).toContain('系统已有新版本 v2')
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

    expect(wrapper.text()).toContain('待修改（检查未通过）')
    expect(wrapper.text()).toContain('文书检查（当前版本）')
    expect(wrapper.text()).toContain('提交前，当前版本必须先通过文书检查')
    expect(findButton(wrapper, '刷新问题列表')).toBeTruthy()
    expect(findButton(wrapper, '提交文书')).toBeFalsy()
    expect(findButton(wrapper, 'AI 生成初稿')).toBeFalsy()

    await findButton(wrapper, '检查当前版本').trigger('click')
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

    await findButton(wrapper, '刷新问题列表').trigger('click')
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
    await findButton(wrapper, '刷新问题列表').trigger('click')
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

  it('已有进行中检查时只刷新状态不重复创建，旧响应迟到不覆盖新运行也不残留轮询', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const run1 = makeQualityRun({
        runId: 'QRUN_1',
        aiStatus: 'PROCESSING',
        documentVersion: 1,
        documentVersionId: 'VER_1'
      })
      const run2 = makeQualityRun({
        runId: 'QRUN_2',
        aiStatus: 'READY',
        documentVersion: 1,
        documentVersionId: 'VER_1',
        status: 'COMPLETED'
      })
      api.createQualityRun.mockResolvedValueOnce({ run: run1 })
      api.getQualityRun.mockRejectedValueOnce(new Error('查询质控状态失败'))
      const wrapper = await mountWorkspace()
      await flushPromises()

      api.listDocumentQualityRuns.mockResolvedValueOnce({ runs: [run1] })
      await findButton(wrapper, '检查当前版本').trigger('click')
      await flushPromises()
      expect(api.createQualityRun).toHaveBeenCalledTimes(1)
      expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_1')
      expect(findButton(wrapper, '刷新状态')).toBeTruthy()
      expect(findButton(wrapper, '检查当前版本')).toBeFalsy()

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
      expect(api.createQualityRun).toHaveBeenCalledTimes(1)

      // 旧刷新请求挂起期间，列表已出现新的当前检查
      api.listDocumentQualityRuns.mockResolvedValue({ runs: [run2] })
      await findButton(wrapper, '刷新问题列表').trigger('click')
      await flushPromises()
      expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_2')
      expect(wrapper.find('.quality-current-run').text()).not.toContain('QRUN_1')
      expect(wrapper.find('.quality-summary').text()).toContain('AI 检查完成')
      expect(findButton(wrapper, '刷新状态')).toBeFalsy()

      // 旧的刷新响应迟到：不得覆盖当前运行编号或重新启动旧轮询
      resolveOldRefresh({ run: run1 })
      await flushPromises()
      expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_2')
      expect(wrapper.find('.quality-current-run').text()).not.toContain('QRUN_1')
      expect(findButton(wrapper, '刷新状态')).toBeFalsy()
      const qualityCalls = api.getQualityRun.mock.calls.length
      await vi.advanceTimersByTimeAsync(5000)
      await flushPromises()
      expect(api.getQualityRun.mock.calls.length).toBe(qualityCalls)
      expect(api.createQualityRun).toHaveBeenCalledTimes(1)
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
    expect(wrapper.text()).toContain('系统已有新版本 v3')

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
    expect(wrapper.text()).toContain('系统已有新版本 v3')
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
    expect(wrapper.text()).toContain('文书已被更新')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('我的本地修改')

    // 第一次点击：重新请求最新版本失败，不得用旧内容清掉冲突并丢弃草稿
    await findButton(wrapper, '放弃我的修改并载入最新版本内容').trigger('click')
    await flushPromises()
    expect(api.getDocument).toHaveBeenCalledTimes(3)
    expect(wrapper.text()).toContain('文书已被更新')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('我的本地修改')
    expect(ElMessage.error).toHaveBeenCalledWith('仍然无法连接')

    // 服务恢复后再次点击：真正载入服务端最新版本内容并清除冲突提示
    await findButton(wrapper, '放弃我的修改并载入最新版本内容').trigger('click')
    await flushPromises()
    expect(api.getDocument).toHaveBeenCalledTimes(4)
    expect(wrapper.text()).toContain('当前版本 v2')
    expect(wrapper.text()).not.toContain('文书已被更新')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('最新版本内容')
  }, 30000)

  it('已提交文书仍有未保存草稿时禁用医生签署并展示提示', async () => {
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument({ status: 'DRAFT' }) })
      .mockResolvedValue({ document: makeDocument({ status: 'SUBMITTED' }) })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await wrapper.findAll('.doc-editor textarea')[0].setValue('本地未保存修改')
    await findButton(wrapper, '刷新问题列表').trigger('click')
    await flushPromises()

    const signButton = findButton(wrapper, '医生签署')
    expect(signButton).toBeTruthy()
    expect(signButton.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('当前有未保存的修改，或文书已被更新；请先保存或载入最新内容后再签署。')
    await signButton.trigger('click')
    await flushPromises()
    expect(findButton(wrapper, '确认签署')).toBeFalsy()
  }, 30000)

  it('有未保存修改、旧版本内容或版本冲突时不允许打开签署弹窗', () => {
    const makeActions = ({ dirty = false, editorStale = false, versionConflict = false } = {}) => {
      const document = ref(makeDocument({ status: 'SUBMITTED' }))
      return useDocumentActions({
        props: { documentId: 'DOC_001' },
        document,
        editor: {
          dirty: ref(dirty),
          editorStale: ref(editorStale),
          versionConflict: ref(versionConflict),
          handleMutationVersionConflict: vi.fn()
        },
        quality: { stopQualityPolling: vi.fn(), clearQualityRun: vi.fn() },
        loadVersions: vi.fn(),
        refreshDefects: vi.fn(),
        isDisposed: () => false
      })
    }

    const cases = [
      { dirty: true },
      { editorStale: true },
      { versionConflict: true }
    ]
    for (const condition of cases) {
      ElMessage.warning.mockClear()
      const actions = makeActions(condition)
      actions.openSignDialog()
      expect(actions.signVisible.value).toBe(false)
      expect(ElMessage.warning).toHaveBeenCalledTimes(1)
    }

    ElMessage.warning.mockClear()
    const cleanActions = makeActions()
    cleanActions.openSignDialog()
    expect(cleanActions.signVisible.value).toBe(true)
    expect(ElMessage.warning).not.toHaveBeenCalled()
  })

  it('病案已归档时质控缺陷只读并隐藏缺陷操作按钮', async () => {
    api.getEncounter.mockResolvedValue({ encounter: { encounter_no: 'ENC_001', status: 'ARCHIVED' } })
    api.listQualityDefects.mockResolvedValue({
      defects: [
        {
          defect_id: 'DEF_001',
          document_id: 'DOC_001',
          document_version_id: 'VER_1',
          source: 'AI',
          status: 'NEEDS_DOCTOR_DECISION',
          severity: 'WARNING',
          blocking: false,
          message: 'AI 质控缺陷示例'
        }
      ]
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(api.getEncounter).toHaveBeenCalledWith('ENC_001')
    expect(wrapper.text()).toContain('住院病案已归档，检查结果和问题列表只读。')
    expect(wrapper.text()).toContain('AI 质控缺陷示例')
    expect(findButton(wrapper, '提交修改说明')).toBeFalsy()
    expect(findButton(wrapper, '医生确认')).toBeFalsy()
    const checkButton = findButton(wrapper, '检查当前版本')
    expect(checkButton.attributes('disabled')).toBeDefined()
    await checkButton.trigger('click')
    await flushPromises()
    expect(api.createQualityRun).not.toHaveBeenCalled()
    expect(findButton(wrapper, '删除草稿')).toBeFalsy()
  }, 30000)

  it('快速切换文书时较早请求的迟到响应不会覆盖当前文书内容', async () => {
    let resolveFirst
    api.getDocument.mockReset()
    api.getDocument
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve }))
      .mockResolvedValue({
        document: makeDocument({
          documentId: 'DOC_002',
          sections: { '主观资料': '第二份文书内容', '客观检查': '生命体征平稳' }
        })
      })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await wrapper.vm.$router.push({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'DOC_002' }
    })
    await flushPromises()
    expect(api.getDocument).toHaveBeenCalledWith('DOC_002')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('第二份文书内容')

    resolveFirst({ document: makeDocument() })
    await flushPromises()
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('第二份文书内容')
    expect(wrapper.text()).not.toContain('发热 2 天')
  }, 30000)

  it('切换文书后旧文书的版本历史与缺陷迟到响应不会覆盖新文书数据', async () => {
    let resolveOldVersions
    let resolveOldDefects
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument() })
      .mockResolvedValue({
        document: makeDocument({
          documentId: 'DOC_002',
          version: 2,
          sections: { '主观资料': '第二份文书内容', '客观检查': '生命体征平稳' }
        })
      })
    api.listDocumentVersions.mockImplementation((documentId) => {
      if (documentId === 'DOC_001') {
        return new Promise((resolve) => { resolveOldVersions = resolve })
      }
      return Promise.resolve({
        versions: [
          { version_id: 'VER_2', version_no: 2, source_type: 'MANUAL', sections: {}, created_at_ms: 1700000000000 }
        ]
      })
    })
    api.listQualityDefects.mockImplementation(({ document_id: documentId }) => {
      if (documentId === 'DOC_001') {
        return new Promise((resolve) => { resolveOldDefects = resolve })
      }
      return Promise.resolve({
        defects: [
          {
            defect_id: 'DEF_NEW',
            document_id: 'DOC_002',
            document_version_id: 'VER_2',
            source: 'DETERMINISTIC',
            status: 'OPEN',
            severity: 'WARNING',
            blocking: false,
            message: '新文书缺陷'
          }
        ]
      })
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await wrapper.vm.$router.push({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'DOC_002' }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('新文书缺陷')
    expect(wrapper.text()).not.toContain('旧文书缺陷')
    expect(wrapper.text()).toContain('v2')

    resolveOldVersions({
      versions: [
        { version_id: 'VER_OLD', version_no: 9, source_type: 'MANUAL', sections: {}, created_at_ms: 1700000000000 }
      ]
    })
    resolveOldDefects({
      defects: [
        {
          defect_id: 'DEF_OLD',
          document_id: 'DOC_001',
          source: 'AI',
          status: 'OPEN',
          severity: 'WARNING',
          message: '旧文书缺陷'
        }
      ]
    })
    await flushPromises()
    expect(wrapper.text()).not.toContain('旧文书缺陷')
    expect(wrapper.text()).not.toContain('v9')
    expect(wrapper.text()).toContain('新文书缺陷')
    expect(wrapper.text()).toContain('v2')
  }, 30000)

  it('返回患者页时保留来源参数', async () => {
    const wrapper = await mountWorkspace({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'DOC_001' },
      query: { from: 'archives' }
    })
    await flushPromises()

    await findButton(wrapper, '← 返回患者页').trigger('click')
    await flushPromises()

    const current = wrapper.vm.$router.currentRoute.value
    expect(current.name).toBe('CaseAssistantEncounter')
    expect(current.query).toEqual({ tab: 'documents', from: 'archives' })
  }, 30000)

  it('未带来源参数返回患者页时仅保留文书页签', async () => {
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '← 返回患者页').trigger('click')
    await flushPromises()

    const current = wrapper.vm.$router.currentRoute.value
    expect(current.name).toBe('CaseAssistantEncounter')
    expect(current.query).toEqual({ tab: 'documents' })
  }, 30000)

  it('AI 状态未就绪时禁用 AI 生成草稿并展示人工兜底与质控提示', async () => {
    api.getAssistantAiStatus.mockResolvedValue({
      document_generation: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: 'openai-compatible', model: '' },
      quality_ai: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: 'openai-compatible-qc', model: '' }
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(api.getAssistantAiStatus).toHaveBeenCalled()
    const aiButton = findButton(wrapper, 'AI 生成初稿')
    expect(aiButton).toBeTruthy()
    expect(aiButton.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('AI 生成不可用')
    expect(wrapper.text()).toContain('仍可新建文书草稿')
    expect(wrapper.text()).toContain('AI 检查不可用')
    expect(wrapper.text()).toContain('基础规则检查仍然有效')
  }, 30000)

  it('AI 状态接口失败时 AI 生成草稿保持可点，不阻塞文书工作区', async () => {
    api.getAssistantAiStatus.mockRejectedValueOnce(new Error('status service failed'))
    const wrapper = await mountWorkspace()
    await flushPromises()

    const aiButton = findButton(wrapper, 'AI 生成初稿')
    expect(aiButton.attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).not.toContain('status service failed')
    expect(wrapper.text()).not.toContain('AI 生成不可用')
  }, 30000)

  it('创建 AI 生成任务失败的 toast 翻译为中文，不暴露原始英文', async () => {
    api.createDocumentGenerationTask.mockRejectedValueOnce(
      Object.assign(new Error('document model is disabled'), {
        rawMessage: 'document model is disabled'
      })
    )
    const wrapper = await mountWorkspace()
    await flushPromises()
    await findButton(wrapper, 'AI 生成初稿').trigger('click')
    await flushPromises()
    await findButton(wrapper, '开始生成').trigger('click')
    await flushPromises()

    expect(ElMessage.error).toHaveBeenCalled()
    const toast = ElMessage.error.mock.calls.at(-1)[0]
    expect(toast).toContain('未配置或已停用')
    expect(toast).not.toMatch(/document model/i)
  }, 30000)

  it('英文模板章节键在编辑区和历史版本预览中显示为中文标题', async () => {
    api.getDocument.mockResolvedValue({
      document: makeDocument({
        sections: { chief_complaint: '咳嗽两天', physical_exam: '咽部充血' }
      })
    })
    api.listDocumentVersions.mockResolvedValue({
      versions: [
        {
          version_id: 'VER_1',
          version_no: 1,
          source_type: 'MANUAL',
          sections: { chief_complaint: '历史主诉' },
          created_at_ms: 1700000000000
        }
      ]
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(wrapper.text()).toContain('主诉')
    expect(wrapper.text()).toContain('体格检查')
    expect(wrapper.text()).not.toContain('chief_complaint')
    expect(wrapper.find('.doc-editor textarea').attributes('placeholder')).toBe('请输入“主诉”内容')

    await findButton(wrapper, '查看').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('历史主诉')
    expect(wrapper.text()).not.toContain('chief_complaint')
  }, 30000)
})

describe('文书卡片信息展示', () => {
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
    api.listDocumentQualityRuns.mockResolvedValue({ runs: [] })
    api.listDocumentTemplates.mockResolvedValue({ templates: [] })
  })

  it('当前版本信息将技术字段收纳到技术信息并用中文展示引用章节', () => {
    const base = makeDocument({
      signed: true,
      signature: {
        signer_id: 'DOC_001',
        signed_at_ms: 1700000001000,
        statement: '已核对',
        content_hash: 'h'.repeat(64)
      }
    })
    const doc = {
      ...base,
      template_id: 'TPL_001',
      template_version: 3,
      current: {
        ...base.current,
        model_provider: 'provider-x',
        model_name: 'model-y',
        prompt_version: 'pv1',
        generation_task_id: 'GEN_TASK_1',
        citations: [{ field: 'chief_complaint', evidence_id: 'EV_1', quote: '咳嗽两天' }]
      }
    }
    const wrapper = mount(DocumentActionsCard, {
      props: { document: doc },
      global: { plugins: [ElementPlus] }
    })

    expect(wrapper.text()).toContain('工号 DOC_001')
    const citation = wrapper.find('.citation-item')
    expect(citation.text()).toContain('主诉')
    expect(citation.text()).toContain('咳嗽两天')
    expect(citation.text()).not.toContain('chief_complaint')
    expect(citation.text()).not.toContain('EV_1')

    const tech = wrapper.find('details.ca-tech-details')
    expect(tech.exists()).toBe(true)
    expect(tech.attributes('open')).toBeUndefined()
    expect(tech.text()).toContain('VER_1')
    expect(tech.text()).toContain('TPL_001')
    expect(tech.text()).toContain('provider-x')
    expect(tech.text()).toContain('model-y')
    expect(tech.text()).toContain('GEN_TASK_1')
    expect(tech.text()).toContain('h'.repeat(64))
    expect(tech.text()).toContain('chief_complaint')
    expect(tech.text()).toContain('EV_1')
  })

  it('AI 生成任务卡片使用中文状态并将技术字段收纳到技术信息', () => {
    const ready = mount(DocumentGenerationTaskCard, {
      props: {
        generationTask: {
          task_id: 'TASK_9',
          doc_type: 'DAILY_PROGRESS_NOTE',
          status: 'READY',
          result_document_id: 'DOC_9',
          result_version_id: 'VER_9',
          model_provider: 'provider-x',
          model_name: 'model-y'
        }
      },
      global: { plugins: [ElementPlus] }
    })
    expect(ready.text()).toContain('已生成')
    expect(ready.text()).not.toContain('READY')
    expect(ready.find('.ca-hint').text()).toContain('AI 已写好初稿并保存为新版本，请核对内容后再检查、提交和签署')
    expect(ready.find('.ca-hint').text()).not.toContain('DOC_9')
    const readyTech = ready.find('details.ca-tech-details')
    expect(readyTech.attributes('open')).toBeUndefined()
    expect(readyTech.text()).toContain('TASK_9')
    expect(readyTech.text()).toContain('DOC_9')
    expect(readyTech.text()).toContain('VER_9')
    expect(readyTech.text()).toContain('provider-x')

    const failed = mount(DocumentGenerationTaskCard, {
      props: {
        generationTask: {
          task_id: 'TASK_10',
          doc_type: 'DAILY_PROGRESS_NOTE',
          status: 'FAILED',
          error_code: 'E_MODEL_TIMEOUT',
          error_message: '模型响应超时'
        }
      },
      global: { plugins: [ElementPlus] }
    })
    expect(failed.find('.ca-warn').text()).toContain('生成失败：模型响应超时')
    expect(failed.find('.ca-warn').text()).not.toContain('E_MODEL_TIMEOUT')
    expect(failed.find('details.ca-tech-details').text()).toContain('E_MODEL_TIMEOUT')
  })

  it('AI 生成任务 MODEL_DISABLED 失败展示中文引导，原始错误码与英文消息仅保留在技术信息', () => {
    const failed = mount(DocumentGenerationTaskCard, {
      props: {
        generationTask: {
          task_id: 'TASK_11',
          doc_type: 'DAILY_PROGRESS_NOTE',
          status: 'FAILED',
          error_code: 'MODEL_DISABLED',
          error_message: 'document model is disabled or not configured'
        }
      },
      global: { plugins: [ElementPlus] }
    })
    const warn = failed.find('.ca-warn')
    expect(warn.text()).toContain('生成失败：AI 模型未配置或已停用')
    expect(warn.text()).toContain('本次未生成内容、未创建新版本')
    expect(warn.text()).toContain('仍可人工新建/编辑文书')
    expect(warn.text()).toContain('请联系管理员配置模型后重试')
    expect(warn.text()).not.toContain('document model is disabled')

    const tech = failed.find('details.ca-tech-details')
    expect(tech.attributes('open')).toBeUndefined()
    expect(tech.text()).toContain('MODEL_DISABLED')
    expect(tech.text()).toContain('document model is disabled or not configured')
  })

  it('AI 检查失败且 ai_error_code=MODEL_DISABLED 时展示中文引导，技术信息保留原始错误码', () => {
    const wrapper = mount(DocumentQualityCard, {
      props: {
        document: makeDocument({ status: 'GENERATED' }),
        qualityRun: {
          ...makeQualityRun({ runId: 'QRUN_FAIL', aiStatus: 'FAILED' }),
          status: 'FAILED',
          ai_error_code: 'MODEL_DISABLED',
          ai_error_message: 'quality model is disabled'
        },
        defects: []
      },
      global: { plugins: [ElementPlus], stubs: { QualityDefectList: true } }
    })
    const warn = wrapper.find('.ai-quality-failure')
    expect(warn.text()).toContain('AI 检查未配置或已停用')
    expect(warn.text()).toContain('基础规则检查结果仍然有效')
    expect(warn.text()).toContain('人工文书可以继续编辑')
    expect(warn.text()).toContain('AI 检查就绪')
    expect(warn.text()).toContain('联系管理员配置模型')
    expect(warn.text()).not.toContain('quality model is disabled')

    const tech = wrapper.find('details.ca-tech-details')
    expect(tech.attributes('open')).toBeUndefined()
    expect(tech.text()).toContain('MODEL_DISABLED')
    expect(tech.text()).toContain('quality model is disabled')
  })

  it('AI 检查失败但缺少错误码时给出改良兜底说明而非只提示重试', () => {
    const wrapper = mount(DocumentQualityCard, {
      props: {
        document: makeDocument({ status: 'GENERATED' }),
        qualityRun: { ...makeQualityRun({ runId: 'QRUN_NO_CODE', aiStatus: 'FAILED' }), status: 'FAILED' },
        defects: []
      },
      global: { plugins: [ElementPlus], stubs: { QualityDefectList: true } }
    })
    const warn = wrapper.find('.ai-quality-failure')
    expect(warn.text()).toContain('不能视为检查通过')
    expect(warn.text()).toContain('基础规则检查结果仍然有效')
    expect(warn.text()).toContain('AI 检查就绪')
    expect(warn.text()).toContain('联系管理员')
  })

  it('提交并签署一键流程按提交→签署顺序执行并在成功后关闭弹窗', async () => {
    const statement = '本人已核对内容并同意电子签署。'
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

    const submitSignButton = findButton(wrapper, '提交并签署')
    expect(submitSignButton).toBeTruthy()
    expect(submitSignButton.classes()).toContain('el-button--primary')
    expect(findButton(wrapper, '提交文书')).toBeTruthy()
    expect(wrapper.find('.actions-title-row .ca-help-btn').exists()).toBe(true)

    await submitSignButton.trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '提交并签署')
    expect(dialog).toBeTruthy()
    expect(dialog.text()).toContain('签署后当前版本内容将锁定，不能再直接编辑。系统会先提交文书，再用你的签署声明完成签署。')
    expect(dialog.text()).toContain('提交原因（必填）')
    expect(dialog.text()).toContain('签署声明（必填，最多 500 字）')
    const reasonInput = findDialogInput(dialog, '提交原因（必填）')
    expect(reasonInput.element.value).toBe('提交审签')
    await reasonInput.setValue('完成今日查房记录')
    const statementInput = findDialogTextarea(dialog, '签署声明（必填，最多 500 字）')
    await statementInput.setValue(statement)

    await findButton(dialog, '确认提交并签署').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledTimes(1)
    expect(api.submitDocument).toHaveBeenCalledWith('DOC_001', {
      expected_version: 1,
      reason: '完成今日查房记录'
    })
    expect(api.signDocument).toHaveBeenCalledTimes(1)
    expect(api.signDocument).toHaveBeenCalledWith('DOC_001', {
      expected_version: 1,
      statement
    })
    expect(api.submitDocument.mock.invocationCallOrder[0]).toBeLessThan(api.signDocument.mock.invocationCallOrder[0])
    expect(ElMessage.success).toHaveBeenCalledWith('文书已提交并签署')
    expect(wrapper.find('h1').text()).toContain('已签署')
    expect(findDialog(wrapper, '提交并签署')).toBeFalsy()
    expect(findButton(wrapper, '发起修订')).toBeTruthy()
    expect(api.listDocumentVersions.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(api.listQualityDefects.mock.calls.length).toBeGreaterThanOrEqual(2)
  }, 30000)

  it('提交并签署在提交响应缺失或状态未确认时不继续签署且保留弹窗', async () => {
    api.submitDocument.mockResolvedValueOnce({})
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交并签署').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '提交并签署')
    await findButton(dialog, '确认提交并签署').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledTimes(1)
    expect(api.signDocument).not.toHaveBeenCalled()
    expect(findDialog(wrapper, '提交并签署')).toBeTruthy()
    expect(findButton(findDialog(wrapper, '提交并签署'), '确认提交并签署')).toBeTruthy()
    expect(ElMessage.error).toHaveBeenCalledWith('提交结果未确认，请刷新后核对文书状态')
    expect(wrapper.text()).not.toContain('已提交')
  }, 30000)

  it('提交并签署在提交被门禁拒绝时只调提交并保留弹窗可重试', async () => {
    api.submitDocument.mockRejectedValueOnce(
      Object.assign(new Error('当前文书版本尚未通过质控，请等待或发起质控'), { code: 40001 })
    )
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交并签署').trigger('click')
    await flushPromises()
    await findButton(findDialog(wrapper, '提交并签署'), '确认提交并签署').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledTimes(1)
    expect(api.signDocument).not.toHaveBeenCalled()
    expect(ElMessage.error).toHaveBeenCalledWith('当前文书版本尚未通过质控，请等待或发起质控')
    expect(findDialog(wrapper, '提交并签署')).toBeTruthy()
    expect(findButton(findDialog(wrapper, '提交并签署'), '确认提交并签署')).toBeTruthy()
  }, 30000)

  it('提交并签署在提交遇到 40901 版本冲突时关闭弹窗并刷新最新文书', async () => {
    api.submitDocument.mockRejectedValueOnce(Object.assign(new Error('version conflict'), { code: 40901 }))
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument({ version: 1 }) })
      .mockResolvedValue({ document: makeDocument({ version: 2 }) })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交并签署').trigger('click')
    await flushPromises()
    await findButton(findDialog(wrapper, '提交并签署'), '确认提交并签署').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledTimes(1)
    expect(api.signDocument).not.toHaveBeenCalled()
    expect(findDialog(wrapper, '提交并签署')).toBeFalsy()
    expect(api.getDocument).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('当前版本 v2')
    expect(ElMessage.warning).toHaveBeenCalledWith('文书已被更新，已刷新最新内容，请核对后重新操作')
  }, 30000)

  it('提交成功但签署普通失败时停留在 SIGN_PENDING，重试只调用签署并完成', async () => {
    api.submitDocument.mockResolvedValue({ document: makeDocument({ status: 'SUBMITTED' }) })
    api.signDocument
      .mockRejectedValueOnce(new Error('签署服务繁忙'))
      .mockResolvedValue({
        document: makeDocument({
          status: 'SIGNED',
          signed: true,
          signature: {
            signature_id: 'SIG_2',
            signer_id: 'DOC_001',
            statement: '本人已核对文书内容，确认内容真实、准确，并同意签署。',
            content_hash: 'b'.repeat(64),
            signed_at_ms: 1700000002000
          }
        })
      })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交并签署').trigger('click')
    await flushPromises()
    await findButton(findDialog(wrapper, '提交并签署'), '确认提交并签署').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledTimes(1)
    expect(api.signDocument).toHaveBeenCalledTimes(1)
    expect(ElMessage.error).toHaveBeenCalledWith('文书已提交成功，但签署未完成：签署服务繁忙')

    const pendingDialog = findDialog(wrapper, '提交并签署')
    expect(pendingDialog).toBeTruthy()
    expect(pendingDialog.text()).toContain('文书已提交，签署尚未完成，请点击“重试签署”完成。')
    expect(findButton(pendingDialog, '重试签署')).toBeTruthy()
    expect(findButton(pendingDialog, '确认提交并签署')).toBeFalsy()
    expect(findDialogInput(pendingDialog, '提交原因（必填）').attributes('disabled')).toBeDefined()
    expect(wrapper.find('h1').text()).toContain('已提交')

    await findButton(pendingDialog, '重试签署').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledTimes(1)
    expect(api.signDocument).toHaveBeenCalledTimes(2)
    expect(api.signDocument).toHaveBeenLastCalledWith('DOC_001', {
      expected_version: 1,
      statement: '本人已核对文书内容，确认内容真实、准确，并同意签署。'
    })
    expect(ElMessage.success).toHaveBeenCalledWith('文书已提交并签署')
    expect(findDialog(wrapper, '提交并签署')).toBeFalsy()
    expect(wrapper.find('h1').text()).toContain('已签署')
  }, 30000)

  it('提交成功但签署响应未确认时提示并留在 SIGN_PENDING 供重试', async () => {
    api.submitDocument.mockResolvedValue({ document: makeDocument({ status: 'SUBMITTED' }) })
    api.signDocument.mockResolvedValueOnce({})
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交并签署').trigger('click')
    await flushPromises()
    await findButton(findDialog(wrapper, '提交并签署'), '确认提交并签署').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledTimes(1)
    expect(api.signDocument).toHaveBeenCalledTimes(1)
    expect(ElMessage.warning).toHaveBeenCalledWith('已提交，但签署结果未确认，请刷新后核对')
    const pendingDialog = findDialog(wrapper, '提交并签署')
    expect(pendingDialog).toBeTruthy()
    expect(findButton(pendingDialog, '重试签署')).toBeTruthy()
    expect(wrapper.find('h1').text()).toContain('已提交')
  }, 30000)

  it('提交成功但签署遇到 40901 版本冲突时关闭弹窗并刷新为已提交状态', async () => {
    api.submitDocument.mockResolvedValue({ document: makeDocument({ status: 'SUBMITTED' }) })
    api.signDocument.mockRejectedValueOnce(Object.assign(new Error('version conflict'), { code: 40901 }))
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument({ status: 'DRAFT' }) })
      .mockResolvedValue({ document: makeDocument({ status: 'SUBMITTED' }) })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交并签署').trigger('click')
    await flushPromises()
    await findButton(findDialog(wrapper, '提交并签署'), '确认提交并签署').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledTimes(1)
    expect(api.signDocument).toHaveBeenCalledTimes(1)
    expect(findDialog(wrapper, '提交并签署')).toBeFalsy()
    expect(api.getDocument).toHaveBeenCalledTimes(2)
    expect(ElMessage.warning).toHaveBeenCalledWith('文书已被更新，已刷新最新内容，请核对后重新操作')
    expect(wrapper.find('h1').text()).toContain('已提交')
  }, 30000)

  it('提交并签署按钮在有未保存修改时禁用并显示提示，QC_BLOCKED 不显示提交入口', async () => {
    const dirtyWrapper = await mountWorkspace()
    await flushPromises()
    expect(findButton(dirtyWrapper, '提交并签署').attributes('disabled')).toBeUndefined()
    await dirtyWrapper.findAll('.doc-editor textarea')[0].setValue('本地未保存修改')
    expect(findButton(dirtyWrapper, '提交并签署').attributes('disabled')).toBeDefined()
    expect(findButton(dirtyWrapper, '提交文书').attributes('disabled')).toBeDefined()
    expect(dirtyWrapper.text()).toContain('当前有未保存的修改，或文书已被更新；请先保存或载入最新内容后再提交。')
    await findButton(dirtyWrapper, '提交并签署').trigger('click')
    await flushPromises()
    expect(findDialog(dirtyWrapper, '提交并签署')).toBeFalsy()

    api.getDocument.mockResolvedValue({ document: makeDocument({ status: 'QC_BLOCKED' }) })
    const blockedWrapper = await mountWorkspace()
    await flushPromises()
    expect(findButton(blockedWrapper, '提交并签署')).toBeFalsy()
    expect(findButton(blockedWrapper, '提交文书')).toBeFalsy()
  }, 30000)

  it('openSubmitAndSignDialog 复用未保存/旧版本/版本冲突三重拦截并初始化默认值', () => {
    const makeActions = ({ dirty = false, editorStale = false, versionConflict = false } = {}) => {
      const document = ref(makeDocument({ status: 'DRAFT' }))
      return useDocumentActions({
        props: { documentId: 'DOC_001' },
        document,
        editor: {
          dirty: ref(dirty),
          editorStale: ref(editorStale),
          versionConflict: ref(versionConflict),
          handleMutationVersionConflict: vi.fn()
        },
        quality: { stopQualityPolling: vi.fn(), clearQualityRun: vi.fn() },
        loadVersions: vi.fn(),
        refreshDefects: vi.fn(),
        isDisposed: () => false
      })
    }

    for (const condition of [{ dirty: true }, { editorStale: true }, { versionConflict: true }]) {
      ElMessage.warning.mockClear()
      const actions = makeActions(condition)
      actions.openSubmitAndSignDialog()
      expect(actions.submitSignVisible.value).toBe(false)
      expect(ElMessage.warning).toHaveBeenCalledTimes(1)
    }

    ElMessage.warning.mockClear()
    const actions = makeActions()
    actions.openSubmitAndSignDialog()
    expect(actions.submitSignVisible.value).toBe(true)
    expect(actions.submitSignPhase.value).toBe('SUBMIT')
    expect(actions.submitSignReason.value).toBe('提交审签')
    expect(actions.submitSignStatement.value).toBe('本人已核对文书内容，确认内容真实、准确，并同意签署。')
    expect(ElMessage.warning).not.toHaveBeenCalled()

    actions.submitSignPhase.value = 'SIGN_PENDING'
    actions.submitSignReason.value = '已改原因'
    actions.submitSignStatement.value = '已改声明'
    actions.resetForDocument()
    expect(actions.submitSignVisible.value).toBe(false)
    expect(actions.submitSignPhase.value).toBe('SUBMIT')
    expect(actions.submitSignReason.value).toBe('提交审签')
    expect(actions.submitSignStatement.value).toBe('本人已核对文书内容，确认内容真实、准确，并同意签署。')
  })

  it('已签署文书可发起 AI 生成修订稿，READY 后生成下一版本并刷新版本历史', async () => {
    const signedDoc = makeDocument({ status: 'SIGNED', version: 1, signed: true })
    signedDoc.current.signature = {
      signature_id: 'SIG_1',
      signer_id: 'DOC_001',
      statement: '本人已核对',
      content_hash: 'a'.repeat(64),
      signed_at_ms: 1700000001000
    }
    const nextDoc = makeDocument({ status: 'GENERATED', version: 2 })
    nextDoc.current.revision_of_version = 1
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: signedDoc })
      .mockResolvedValue({ document: nextDoc })
    api.listDocumentVersions.mockReset()
    api.listDocumentVersions
      .mockResolvedValueOnce({
        versions: [
          { version_id: 'VER_1', version_no: 1, source_type: 'MANUAL', sections: {}, signed: true, created_at_ms: 1700000000000 }
        ]
      })
      .mockResolvedValue({
        versions: [
          { version_id: 'VER_1', version_no: 1, source_type: 'MANUAL', sections: {}, signed: true, created_at_ms: 1700000000000 },
          { version_id: 'VER_2', version_no: 2, source_type: 'AI', revision_of_version: 1, sections: {}, signed: false, created_at_ms: 1700000005000 }
        ]
      })
    api.createDocumentGenerationTask.mockResolvedValue({
      task: { task_id: 'GEN_REV_1', status: 'PENDING', doc_type: 'DAILY_PROGRESS_NOTE' }
    })
    api.getDocumentGenerationTask.mockResolvedValue({
      task: {
        task_id: 'GEN_REV_1',
        status: 'READY',
        doc_type: 'DAILY_PROGRESS_NOTE',
        result_document_id: 'DOC_001',
        result_version_id: 'VER_2',
        result_version_no: 2
      }
    })

    const wrapper = await mountWorkspace()
    await flushPromises()

    const revisionAiButton = findButton(wrapper, 'AI 生成修订稿')
    expect(revisionAiButton).toBeTruthy()
    expect(revisionAiButton.attributes('disabled')).toBeUndefined()
    expect(findButton(wrapper, '发起修订')).toBeTruthy()
    expect(findButton(wrapper, 'AI 生成初稿')).toBeFalsy()

    await revisionAiButton.trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, 'AI 生成修订稿')
    expect(dialog).toBeTruthy()
    expect(dialog.text()).toContain('AI 会基于已授权资料重新生成下一版本（第 2 版）修订稿；原已签署版本会保留，生成后请核对、检查、提交并重新签署')
    expect(dialog.text()).toContain('想补充给 AI 的要点（选填）')
    await findDialogTextarea(dialog, '想补充给 AI 的要点（选填）').setValue('补充今日查房要点')
    await findButton(dialog, '开始生成修订稿').trigger('click')
    await flushPromises()

    expect(api.createDocumentGenerationTask).toHaveBeenCalledTimes(1)
    expect(api.createDocumentGenerationTask).toHaveBeenCalledWith({
      encounter_no: 'ENC_001',
      document_id: 'DOC_001',
      doc_type: 'DAILY_PROGRESS_NOTE',
      clinician_notes: '补充今日查房要点'
    })
    expect(ElMessage.success).toHaveBeenCalledWith('AI 修订任务已提交，完成后会生成下一版本')
    expect(wrapper.text()).toContain('AI 正在生成修订稿')
    expect(findButton(wrapper, '发起修订').attributes('disabled')).toBeDefined()
    expect(findDialog(wrapper, 'AI 生成修订稿')).toBeFalsy()

    await findButton(wrapper, '刷新状态').trigger('click')
    await flushPromises()

    expect(api.getDocumentGenerationTask).toHaveBeenCalledWith('GEN_REV_1')
    expect(api.getDocument).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('当前版本 v2')
    expect(wrapper.text()).toContain('修订自')
    expect(ElMessage.success).toHaveBeenCalledWith('AI 修订稿已生成（第 2 版），请核对后重新检查、提交、签署')
    expect(wrapper.text()).toContain('AI 已生成修订稿（第 2 版）并保存为新版本，请核对后重新检查、提交和签署。')
    const versions = wrapper.findAll('.version-item')
    expect(versions).toHaveLength(2)
    expect(versions.map((item) => item.text()).join(' ')).toContain('第 1 版')
    expect(versions.map((item) => item.text()).join(' ')).toContain('第 2 版')
    expect(wrapper.text()).not.toContain('第 3 版')
  }, 30000)

  it('AI 生成修订稿在 AI 状态未就绪时禁用并提示', async () => {
    api.getDocument.mockResolvedValue({
      document: makeDocument({ status: 'SIGNED', signed: true })
    })
    api.getAssistantAiStatus.mockResolvedValue({
      document_generation: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: 'openai-compatible', model: '' },
      quality_ai: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: 'openai-compatible-qc', model: '' }
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    const revisionAiButton = findButton(wrapper, 'AI 生成修订稿')
    expect(revisionAiButton).toBeTruthy()
    expect(revisionAiButton.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('AI 生成不可用')
    await revisionAiButton.trigger('click')
    await flushPromises()
    expect(api.createDocumentGenerationTask).not.toHaveBeenCalled()
  }, 30000)

  it('已归档病案不提供 AI 修订并说明需使用归档后修订', async () => {
    api.getDocument.mockResolvedValue({
      document: makeDocument({ status: 'ARCHIVED', signed: true })
    })
    api.getEncounter.mockResolvedValue({ encounter: { encounter_no: 'ENC_001', status: 'ARCHIVED' } })
    const wrapper = await mountWorkspace()
    await flushPromises()

    const revisionAiButton = findButton(wrapper, 'AI 生成修订稿')
    expect(revisionAiButton).toBeTruthy()
    expect(revisionAiButton.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('归档病案不可 AI 修订，请使用“归档后修订”。')
    const archivedRevision = findButton(wrapper, '归档后修订')
    expect(archivedRevision).toBeTruthy()
    expect(archivedRevision.attributes('disabled')).toBeUndefined()
    await revisionAiButton.trigger('click')
    await flushPromises()
    expect(api.createDocumentGenerationTask).not.toHaveBeenCalled()
  }, 30000)

  it('草稿 AI 生成任务进行中隐藏删除草稿入口', async () => {
    api.createDocumentGenerationTask.mockResolvedValue({
      task: { task_id: 'GEN_DRAFT_1', status: 'PENDING', doc_type: 'DAILY_PROGRESS_NOTE' }
    })
    const wrapper = await mountWorkspace()
    await flushPromises()
    expect(findButton(wrapper, '删除草稿')).toBeTruthy()

    await findButton(wrapper, 'AI 生成初稿').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, 'AI 生成文书初稿')
    await findButton(dialog, '开始生成').trigger('click')
    await flushPromises()

    expect(api.createDocumentGenerationTask).toHaveBeenCalledTimes(1)
    expect(findButton(wrapper, '删除草稿')).toBeFalsy()
  }, 30000)

  it('useDocumentQuality 按当前版本文档拆分当前与历史缺陷', () => {
    const document = ref(makeDocument({ version: 2 }))
    const quality = useDocumentQuality({
      document,
      isDisposed: () => false,
      refreshDocumentState: vi.fn()
    })
    quality.qualityRun.value = {
      run_id: 'RUN_1',
      document_version: 1,
      document_version_id: 'VER_1',
      deterministic_status: 'PASS',
      ai_status: 'READY'
    }
    quality.defects.value = [
      { defect_id: 'D_CUR', document_version_id: 'VER_2', run_id: 'RUN_2', message: '当前版本问题' },
      { defect_id: 'D_OLD', document_version_id: 'VER_1', run_id: 'RUN_1', message: '历史版本问题' },
      { defect_id: 'D_LEGACY', run_id: 'RUN_1', message: '旧检查缺少版本号' },
      { defect_id: 'D_ORPHAN', message: '无版本无运行问题' }
    ]
    expect(quality.currentVersionId.value).toBe('VER_2')
    expect(quality.isRunCurrent.value).toBe(false)
    expect(quality.currentVersionDefects.value.map((item) => item.defect_id)).toEqual(['D_CUR', 'D_LEGACY'])
    expect(quality.historicalDefects.value.map((item) => item.defect_id)).toEqual(['D_OLD', 'D_ORPHAN'])
    expect(quality.defects.value).toHaveLength(4)

    quality.qualityRun.value = { run_id: 'RUN_2', document_version: 2, document_version_id: 'VER_2' }
    expect(quality.isRunCurrent.value).toBe(true)
    expect(quality.currentVersionDefects.value.map((item) => item.defect_id)).toEqual(['D_CUR', 'D_LEGACY'])
    expect(quality.historicalDefects.value.map((item) => item.defect_id)).toEqual(['D_OLD', 'D_ORPHAN'])

    quality.qualityRun.value = { run_id: 'LEGACY_RUN', document_version: 2 }
    expect(quality.isRunCurrent.value).toBe(true)
    quality.defects.value = [
      { defect_id: 'D_RUN', run_id: 'LEGACY_RUN', message: '按运行编号归属当前' },
      { defect_id: 'D_OTHER', run_id: 'OTHER_RUN', message: '其他运行' }
    ]
    expect(quality.currentVersionDefects.value.map((item) => item.defect_id)).toEqual(['D_RUN'])
    expect(quality.historicalDefects.value.map((item) => item.defect_id)).toEqual(['D_OTHER'])
  })

  it('切换新版本后旧检查运行与旧缺陷收进默认折叠的历史区域，当前区不展示旧问题', () => {
    const document = makeDocument({ version: 2, status: 'GENERATED' })
    const oldRun = {
      ...makeQualityRun({ runId: 'QRUN_OLD', documentVersion: 1, aiStatus: 'READY', deterministicStatus: 'PASS' }),
      document_version_id: 'VER_1',
      status: 'COMPLETED'
    }
    const oldDefect = {
      defect_id: 'DEF_OLD',
      document_id: 'DOC_001',
      document_version_id: 'VER_1',
      run_id: 'QRUN_OLD',
      source: 'AI',
      status: 'NEEDS_DOCTOR_DECISION',
      severity: 'WARNING',
      blocking: true,
      message: '旧版本阻断问题'
    }
    const currentDefect = {
      defect_id: 'DEF_CUR',
      document_id: 'DOC_001',
      document_version_id: 'VER_2',
      run_id: 'QRUN_NEW',
      source: 'DETERMINISTIC',
      status: 'OPEN',
      severity: 'WARNING',
      blocking: false,
      message: '当前版本规则提示'
    }
    const wrapper = mount(DocumentQualityCard, {
      props: { document, qualityRun: oldRun, defects: [oldDefect, currentDefect] },
      global: { plugins: [ElementPlus] }
    })

    expect(wrapper.find('.quality-summary').text()).toContain('当前版本还没有检查记录')
    const historyRun = wrapper.find('details.quality-history-run')
    expect(historyRun.exists()).toBe(true)
    expect(historyRun.attributes('open')).toBeUndefined()
    expect(historyRun.find('summary').text()).toBe('历史版本检查（第 1 版）')
    expect(historyRun.text()).toContain('旧版本，已失效')
    expect(wrapper.find('.quality-current-defects').text()).toContain('当前版本规则提示')
    expect(wrapper.find('.quality-current-defects').text()).not.toContain('旧版本阻断问题')
    const historyDefects = wrapper.find('details.quality-history-defects')
    expect(historyDefects.exists()).toBe(true)
    expect(historyDefects.attributes('open')).toBeUndefined()
    expect(historyDefects.find('summary').text()).toBe('历史版本问题（1）')
    expect(historyDefects.text()).toContain('旧版本阻断问题')
    expect(historyDefects.text()).not.toContain('当前版本规则提示')
    expect(historyDefects.text()).toContain('历史版本，仅供查看')
    expect(historyDefects.text()).not.toContain('AI 误报，忽略此条')
    expect(historyDefects.text()).not.toContain('已修改，确认解决')
    expect(historyDefects.text()).not.toContain('必须先改（阻断提交）')
    expect(wrapper.text()).toContain('当前版本还没有检查记录。保存新版本或 AI 生成完成后会自动检查；也可以点击“检查当前版本”。')
  })

  it('当前版本检查卡片展示摘要、可收起展开，并在切换版本后重置为展开', async () => {
    const document = makeDocument({ version: 2, status: 'GENERATED' })
    const currentRun = {
      ...makeQualityRun({ runId: 'QRUN_CUR', documentVersion: 2, aiStatus: 'READY', deterministicStatus: 'PASS' }),
      document_version_id: 'VER_2',
      status: 'COMPLETED',
      blocker_count: 1,
      defect_count: 2
    }
    const currentDefect = {
      defect_id: 'DEF_CURRENT_AI',
      document_id: 'DOC_001',
      document_version_id: 'VER_2',
      run_id: 'QRUN_CUR',
      source: 'AI',
      status: 'NEEDS_DOCTOR_DECISION',
      severity: 'WARNING',
      blocking: true,
      message: '当前版本AI阻断问题'
    }
    const oldDefect = {
      defect_id: 'DEF_OLD_ONE',
      document_id: 'DOC_001',
      document_version_id: 'VER_1',
      run_id: 'QRUN_OLD',
      source: 'AI',
      status: 'NEEDS_DOCTOR_DECISION',
      severity: 'WARNING',
      blocking: true,
      message: '历史版本旧问题'
    }
    const wrapper = mount(DocumentQualityCard, {
      props: { document, qualityRun: currentRun, defects: [currentDefect, oldDefect] },
      global: { plugins: [ElementPlus] }
    })

    const summary = wrapper.find('.quality-summary')
    expect(summary.text()).toContain('基础规则检查通过')
    expect(summary.text()).toContain('AI 检查完成')
    expect(summary.text()).toContain('必须先改 1 · 问题 2')
    expect(wrapper.find('details.quality-history-run').exists()).toBe(false)
    expect(wrapper.find('.quality-current-defects').text()).toContain('当前版本AI阻断问题')
    expect(wrapper.find('.quality-current-defects').text()).not.toContain('历史版本旧问题')
    expect(wrapper.find('details.quality-history-defects summary').text()).toBe('历史版本问题（1）')
    expect(wrapper.find('details.quality-history-defects').attributes('open')).toBeUndefined()
    expect(findButton(wrapper, '收起')).toBeTruthy()

    await findButton(wrapper, '收起').trigger('click')
    expect(findButton(wrapper, '展开')).toBeTruthy()
    expect(wrapper.find('.quality-current-defects').exists()).toBe(false)
    expect(wrapper.find('.quality-summary').text()).toContain('基础规则检查通过')

    await findButton(wrapper, '展开').trigger('click')
    expect(wrapper.find('.quality-current-defects').exists()).toBe(true)

    await findButton(wrapper, '收起').trigger('click')
    expect(findButton(wrapper, '展开')).toBeTruthy()
    await wrapper.setProps({
      document: makeDocument({ version: 3, status: 'GENERATED' }),
      qualityRun: { ...currentRun, document_version: 2, document_version_id: 'VER_2' }
    })
    await flushPromises()
    expect(findButton(wrapper, '收起')).toBeTruthy()
    expect(wrapper.find('.quality-current-defects').exists()).toBe(true)
    expect(wrapper.find('details.quality-history-run').exists()).toBe(true)
    expect(wrapper.find('.quality-summary').text()).toContain('当前版本还没有检查记录')
  })

  it('刷新到新版本后工作区把旧运行和旧缺陷收进历史折叠，当前摘要显示尚未检查', async () => {
    api.createQualityRun.mockResolvedValue({
      run: {
        run_id: 'QRUN_V1',
        encounter_no: 'ENC_001',
        document_id: 'DOC_001',
        document_version: 1,
        document_version_id: 'VER_1',
        status: 'COMPLETED',
        deterministic_status: 'PASS',
        ai_status: 'NOT_REQUESTED',
        blocker_count: 0,
        defect_count: 0,
        created_at_ms: 1700000000000
      }
    })
    api.listQualityDefects.mockResolvedValue({
      defects: [
        {
          defect_id: 'DEF_V1',
          document_id: 'DOC_001',
          document_version_id: 'VER_1',
          run_id: 'QRUN_V1',
          source: 'AI',
          status: 'NEEDS_DOCTOR_DECISION',
          severity: 'WARNING',
          blocking: true,
          message: '旧版本缺陷不应出现在当前区'
        }
      ]
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '检查当前版本').trigger('click')
    await flushPromises()
    expect(wrapper.find('.quality-current-defects').text()).toContain('旧版本缺陷不应出现在当前区')

    api.getDocument.mockResolvedValue({ document: makeDocument({ version: 2, status: 'GENERATED' }) })
    api.listDocumentVersions.mockResolvedValue({
      versions: [
        { version_id: 'VER_1', version_no: 1, source_type: 'MANUAL', sections: {}, created_at_ms: 1700000000000 },
        { version_id: 'VER_2', version_no: 2, source_type: 'AI', sections: {}, created_at_ms: 1700000005000 }
      ]
    })
    await findButton(wrapper, '刷新').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('当前版本 v2')
    expect(wrapper.find('.quality-summary').text()).toContain('当前版本还没有检查记录')
    const historyRun = wrapper.find('details.quality-history-run')
    expect(historyRun.exists()).toBe(true)
    expect(historyRun.attributes('open')).toBeUndefined()
    expect(historyRun.find('summary').text()).toBe('更早的检查记录（1）')
    expect(historyRun.text()).toContain('旧版本，已失效')
    expect(wrapper.find('.quality-current-defects').text()).not.toContain('旧版本缺陷不应出现在当前区')
    const historyDefects = wrapper.find('details.quality-history-defects')
    expect(historyDefects.exists()).toBe(true)
    expect(historyDefects.attributes('open')).toBeUndefined()
    expect(historyDefects.text()).toContain('旧版本缺陷不应出现在当前区')
    expect(historyDefects.text()).toContain('历史版本，仅供查看')
    expect(historyDefects.text()).not.toContain('AI 误报，忽略此条')
  }, 30000)

  it('草稿详情显示删除入口，校验原因后确认调用删除接口并返回患者页文书页签', async () => {
    api.deleteDocumentDraft.mockResolvedValue({ document_id: 'DOC_001', deleted_version: 1 })
    const wrapper = await mountWorkspace({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'DOC_001' },
      query: { from: 'archives' }
    })
    await flushPromises()

    const deleteButton = findButton(wrapper, '删除草稿')
    expect(deleteButton).toBeTruthy()
    expect(wrapper.text()).toContain('危险操作')
    await deleteButton.trigger('click')
    await flushPromises()

    const dialog = findDialog(wrapper, '删除文书草稿')
    expect(dialog).toBeTruthy()
    expect(dialog.text()).toContain('确定删除《今日病程》（日常病程记录，第 1 版）的草稿吗？')
    expect(dialog.text()).toContain('删除后该文书的所有版本、检查记录与 AI 生成记录都会一并清除且无法恢复。已提交、已签署或已归档的文书不能删除，只能发起修订。')

    await findButton(dialog, '确认删除').trigger('click')
    await flushPromises()
    expect(ElMessage.warning).toHaveBeenCalledWith('请填写删除原因')
    expect(api.deleteDocumentDraft).not.toHaveBeenCalled()

    await findDialogTextarea(dialog, '删除原因（必填，最多 500 字）').setValue('重复创建的草稿')
    await findButton(dialog, '确认删除').trigger('click')
    await flushPromises()

    expect(api.deleteDocumentDraft).toHaveBeenCalledWith('DOC_001', {
      expected_version: 1,
      reason: '重复创建的草稿'
    })
    expect(ElMessage.success).toHaveBeenCalledWith('已删除文书草稿')
    const current = wrapper.vm.$router.currentRoute.value
    expect(current.name).toBe('CaseAssistantEncounter')
    expect(current.params.encounterNo).toBe('ENC_001')
    expect(current.query).toEqual({ tab: 'documents', from: 'archives' })
  }, 30000)

  it('已提交、已签署和已归档文书不显示删除草稿入口', async () => {
    for (const status of ['SUBMITTED', 'SIGNED', 'ARCHIVED']) {
      api.getDocument.mockResolvedValue({
        document: makeDocument({ status, signed: status !== 'SUBMITTED' })
      })
      api.getEncounter.mockResolvedValue({
        encounter: { encounter_no: 'ENC_001', status: status === 'ARCHIVED' ? 'ARCHIVED' : 'IN_HOSPITAL' }
      })
      const wrapper = await mountWorkspace()
      await flushPromises()
      expect(findButton(wrapper, '删除草稿'), status).toBeFalsy()
      wrapper.unmount()
    }
  }, 30000)

  it('删除草稿失败时展示中文指引并保留弹窗核对，409 版本冲突关闭弹窗并刷新', async () => {
    api.deleteDocumentDraft.mockRejectedValueOnce(
      Object.assign(new Error('document has signed historical versions'), {
        rawMessage: 'document has signed historical versions'
      })
    )
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '删除草稿').trigger('click')
    await flushPromises()
    await findDialogTextarea(findDialog(wrapper, '删除文书草稿'), '删除原因（必填，最多 500 字）').setValue('清理草稿')
    await findButton(findDialog(wrapper, '删除文书草稿'), '确认删除').trigger('click')
    await flushPromises()

    expect(ElMessage.error).toHaveBeenLastCalledWith('该文书包含已签署的历史版本，不能删除；请继续修订并重新提交签署。')
    const failedDialog = findDialog(wrapper, '删除文书草稿')
    expect(failedDialog).toBeTruthy()
    expect(failedDialog.text()).toContain('该文书包含已签署的历史版本，不能删除；请继续修订并重新提交签署。')
    expect(api.getDocument.mock.calls.length).toBeGreaterThanOrEqual(2)

    api.deleteDocumentDraft.mockRejectedValueOnce(Object.assign(new Error('version conflict'), { code: 40901 }))
    await findButton(failedDialog, '取消').trigger('click')
    await flushPromises()
    await findButton(wrapper, '删除草稿').trigger('click')
    await flushPromises()
    const secondDialog = findDialog(wrapper, '删除文书草稿')
    await findDialogTextarea(secondDialog, '删除原因（必填，最多 500 字）').setValue('清理草稿')
    await findButton(secondDialog, '确认删除').trigger('click')
    await flushPromises()

    expect(ElMessage.error).toHaveBeenLastCalledWith(expect.stringContaining('版本冲突'))
    expect(findDialog(wrapper, '删除文书草稿')).toBeFalsy()
    expect(api.getDocument.mock.calls.length).toBeGreaterThanOrEqual(3)
  }, 30000)

  it('进入工作区自动加载当前版本最新检查，旧版本与同版本更早运行收进折叠历史', async () => {
    const currentRun = makeQualityRun({
      runId: 'QRUN_NEW',
      aiStatus: 'READY',
      documentVersion: 1,
      documentVersionId: 'VER_1',
      status: 'COMPLETED',
      blockerCount: 1,
      defectCount: 2,
      createdAtMs: 1700000003000
    })
    const earlierSameVersion = makeQualityRun({
      runId: 'QRUN_SAME_OLD',
      aiStatus: 'FAILED',
      documentVersion: 1,
      documentVersionId: 'VER_1',
      status: 'FAILED',
      deterministicStatus: 'FAIL',
      createdAtMs: 1700000002000
    })
    const olderVersion = makeQualityRun({
      runId: 'QRUN_V0',
      aiStatus: 'READY',
      documentVersion: 0,
      documentVersionId: 'VER_0',
      status: 'COMPLETED',
      createdAtMs: 1700000001000
    })
    api.listDocumentQualityRuns.mockResolvedValue({ runs: [currentRun, earlierSameVersion, olderVersion] })
    api.listQualityDefects.mockResolvedValue({
      defects: [
        {
          defect_id: 'DEF_1',
          document_version_id: 'VER_1',
          run_id: 'QRUN_NEW',
          source: 'AI',
          status: 'NEEDS_DOCTOR_DECISION',
          severity: 'WARNING',
          blocking: true,
          message: '当前阻断问题'
        },
        {
          defect_id: 'DEF_2',
          document_version_id: 'VER_1',
          run_id: 'QRUN_NEW',
          source: 'AI',
          status: 'OPEN',
          severity: 'INFO',
          blocking: false,
          message: '当前提示问题'
        }
      ]
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(api.listDocumentQualityRuns).toHaveBeenCalledWith('DOC_001', { limit: 20, offset: 0 })
    const summary = wrapper.find('.quality-summary')
    expect(summary.findAll('.el-tag')).toHaveLength(2)
    expect(summary.text()).toContain('基础规则检查通过')
    expect(summary.text()).toContain('AI 检查完成')
    expect(summary.text()).toContain('必须先改 1 · 问题 2')
    const currentCard = wrapper.find('.quality-current-run')
    expect(currentCard.text()).toContain('当前版本 · 第 1 版')
    // 展开区不再重复摘要标签与计数
    expect(currentCard.findAll('.el-tag')).toHaveLength(0)
    expect(currentCard.text()).not.toContain('基础规则检查通过')
    expect(currentCard.text()).not.toContain('必须先改')
    expect(currentCard.text()).toContain('AI 检查已完成，下方是发现的问题')
    const tech = currentCard.find('details.ca-tech-details')
    expect(tech.attributes('open')).toBeUndefined()
    expect(tech.text()).toContain('QRUN_NEW')
    expect(summary.text()).not.toContain('QRUN_NEW')

    const historyRun = wrapper.find('details.quality-history-run')
    expect(historyRun.exists()).toBe(true)
    expect(historyRun.attributes('open')).toBeUndefined()
    expect(historyRun.find('summary').text()).toBe('更早的检查记录（2）')
    expect(historyRun.text()).toContain('QRUN_SAME_OLD')
    expect(historyRun.text()).toContain('QRUN_V0')
    expect(historyRun.text()).toContain('第 1 版')
    expect(historyRun.text()).toContain('第 0 版（旧版本，已失效）')
    expect(historyRun.text()).toContain('旧版本，已失效')
    expect(findButton(wrapper, '检查当前版本')).toBeFalsy()
    expect(findButton(wrapper, '刷新状态')).toBeFalsy()
    expect(findButton(wrapper, '重新检查')).toBeFalsy()
    expect(findButton(wrapper, '刷新问题列表')).toBeTruthy()
    expect(wrapper.find('.quality-current-defects').text()).toContain('当前阻断问题')
    expect(wrapper.find('.quality-current-defects').text()).toContain('当前提示问题')
  }, 30000)

  it('当前版本运行缺少 document_version_id 时按 document_version 匹配并取列表第一条最新记录', async () => {
    const first = makeQualityRun({
      runId: 'QRUN_FIRST',
      aiStatus: 'READY',
      documentVersion: 1,
      status: 'COMPLETED',
      deterministicStatus: 'PASS'
    })
    const second = makeQualityRun({
      runId: 'QRUN_SECOND',
      aiStatus: 'FAILED',
      documentVersion: 1,
      status: 'FAILED',
      deterministicStatus: 'FAIL'
    })
    api.listDocumentQualityRuns.mockResolvedValue({ runs: [first, second] })
    const wrapper = await mountWorkspace()
    await flushPromises()

    const summary = wrapper.find('.quality-summary')
    expect(summary.text()).toContain('基础规则检查通过')
    expect(summary.text()).toContain('AI 检查完成')
    expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_FIRST')
    expect(wrapper.find('.quality-current-run').text()).not.toContain('QRUN_SECOND')
    const historyRun = wrapper.find('details.quality-history-run')
    expect(historyRun.find('summary').text()).toBe('更早的检查记录（1）')
    expect(historyRun.text()).toContain('QRUN_SECOND')
    expect(historyRun.text()).not.toContain('旧版本，已失效')
  }, 30000)

  it('当前版本 AI 检查进行中时自动轮询，完成后刷新状态与缺陷并停止轮询', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const pendingRun = makeQualityRun({
        runId: 'QRUN_AUTO',
        aiStatus: 'PENDING',
        documentVersion: 1,
        documentVersionId: 'VER_1'
      })
      const readyRun = { ...pendingRun, ai_status: 'READY', status: 'COMPLETED' }
      const defect = {
        defect_id: 'DEF_AUTO',
        document_version_id: 'VER_1',
        run_id: 'QRUN_AUTO',
        source: 'AI',
        status: 'NEEDS_DOCTOR_DECISION',
        severity: 'WARNING',
        blocking: true,
        message: '自动检查发现的阻断问题'
      }
      api.listDocumentQualityRuns
        .mockResolvedValueOnce({ runs: [pendingRun] })
        .mockResolvedValue({ runs: [readyRun] })
      api.getQualityRun.mockResolvedValue({ run: readyRun })
      api.listQualityDefects
        .mockResolvedValueOnce({ defects: [] })
        .mockResolvedValue({ defects: [defect] })
      api.getDocument
        .mockResolvedValueOnce({ document: makeDocument({ status: 'QC_BLOCKED' }) })
        .mockResolvedValue({ document: makeDocument({ status: 'READY_TO_SUBMIT' }) })
      const wrapper = await mountWorkspace()
      await flushPromises()

      expect(wrapper.find('.quality-summary').text()).toContain('AI 检查排队中')
      expect(wrapper.find('.quality-current-run').text()).toContain('AI 检查进行中，完成后会自动显示结果…')
      expect(findButton(wrapper, '刷新状态')).toBeTruthy()
      expect(findButton(wrapper, '检查当前版本')).toBeFalsy()
      expect(api.getQualityRun).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()

      expect(api.getQualityRun).toHaveBeenCalledWith('QRUN_AUTO')
      expect(api.getDocument).toHaveBeenCalledTimes(2)
      expect(api.listQualityDefects.mock.calls.length).toBeGreaterThanOrEqual(2)
      expect(api.listDocumentQualityRuns.mock.calls.length).toBeGreaterThanOrEqual(2)
      expect(wrapper.find('.quality-summary').text()).toContain('AI 检查完成')
      expect(wrapper.find('.quality-current-defects').text()).toContain('自动检查发现的阻断问题')
      expect(wrapper.text()).toContain('检查通过，可提交')
      expect(findButton(wrapper, '提交文书')).toBeTruthy()

      const callsAfterDone = api.getQualityRun.mock.calls.length
      await vi.advanceTimersByTimeAsync(6000)
      await flushPromises()
      expect(api.getQualityRun.mock.calls.length).toBe(callsAfterDone)
    } finally {
      vi.useRealTimers()
    }
  }, 30000)

  it('忽略问题后已处理缺陷从当前列表消失，摘要计数减少并收进已处理的问题', async () => {
    const currentRun = makeQualityRun({
      runId: 'QRUN_READY',
      aiStatus: 'READY',
      documentVersion: 1,
      documentVersionId: 'VER_1',
      status: 'COMPLETED',
      blockerCount: 1,
      defectCount: 1
    })
    const activeDefect = {
      defect_id: 'DEF_AI_IGNORE',
      document_id: 'DOC_001',
      document_version_id: 'VER_1',
      run_id: 'QRUN_READY',
      source: 'AI',
      status: 'NEEDS_DOCTOR_DECISION',
      severity: 'WARNING',
      blocking: true,
      message: '需要医生判断的 AI 问题'
    }
    const dismissedDefect = {
      ...activeDefect,
      status: 'DISMISSED',
      doctor_decision: 'DISMISS',
      doctor_reason: 'AI 误报',
      closed_at_ms: 1700000005000
    }
    api.listDocumentQualityRuns.mockResolvedValue({ runs: [currentRun] })
    api.listQualityDefects
      .mockResolvedValueOnce({ defects: [activeDefect] })
      .mockResolvedValue({ defects: [dismissedDefect] })
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(wrapper.find('.quality-summary').text()).toContain('必须先改 1 · 问题 1')
    expect(wrapper.find('.quality-current-defects').text()).toContain('需要医生判断的 AI 问题')
    expect(wrapper.find('details.quality-closed-defects').exists()).toBe(false)

    // 模拟 QualityDefectList 完成忽略/解决后触发 updated 事件
    const defectList = wrapper.findComponent(QualityDefectList)
    expect(defectList.exists()).toBe(true)
    defectList.vm.$emit('updated')
    await flushPromises()

    expect(api.listQualityDefects.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(api.listDocumentQualityRuns.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(wrapper.find('.quality-summary').text()).toContain('必须先改 0 · 问题 0')
    expect(wrapper.find('.quality-current-defects').text()).not.toContain('需要医生判断的 AI 问题')
    expect(wrapper.find('.quality-current-defects').text()).toContain('暂无检查问题')
    const closed = wrapper.find('details.quality-closed-defects')
    expect(closed.exists()).toBe(true)
    expect(closed.attributes('open')).toBeUndefined()
    expect(closed.find('summary').text()).toBe('已处理的问题（1）')
    expect(closed.text()).toContain('以下问题由你确认忽略或解决后自动收进这里，仅供查看，不影响提交和计数。')
    expect(closed.text()).toContain('需要医生判断的 AI 问题')
    expect(closed.text()).toContain('已驳回')
  }, 30000)

  it('当前版本检查失败时可重新检查并创建新运行，旧失败运行进入历史记录', async () => {
    const failedRun = makeQualityRun({
      runId: 'QRUN_FAILED',
      aiStatus: 'FAILED',
      documentVersion: 1,
      documentVersionId: 'VER_1',
      status: 'FAILED',
      deterministicStatus: 'PASS'
    })
    const retryRun = makeQualityRun({
      runId: 'QRUN_RETRY',
      aiStatus: 'READY',
      documentVersion: 1,
      documentVersionId: 'VER_1',
      status: 'COMPLETED',
      deterministicStatus: 'PASS'
    })
    api.listDocumentQualityRuns.mockResolvedValue({ runs: [failedRun] })
    api.createQualityRun.mockResolvedValue({ run: retryRun })
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(wrapper.find('.quality-summary').text()).toContain('AI 检查失败（不能视为检查通过）')
    const failedCard = wrapper.find('.quality-current-run')
    expect(failedCard.find('.ai-quality-failure').exists()).toBe(true)
    expect(failedCard.text()).toContain('AI 检查未完成（不能视为检查通过）')
    expect(findButton(wrapper, '重新检查')).toBeTruthy()
    expect(findButton(wrapper, '检查当前版本')).toBeFalsy()
    expect(findButton(wrapper, '刷新状态')).toBeFalsy()

    await findButton(wrapper, '重新检查').trigger('click')
    await flushPromises()

    expect(api.createQualityRun).toHaveBeenCalledWith({ encounter_no: 'ENC_001', document_id: 'DOC_001' })
    expect(api.createQualityRun).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.quality-summary').text()).toContain('AI 检查完成')
    expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_RETRY')
    const historyRun = wrapper.find('details.quality-history-run')
    expect(historyRun.exists()).toBe(true)
    expect(historyRun.find('summary').text()).toBe('更早的检查记录（1）')
    expect(historyRun.text()).toContain('QRUN_FAILED')
    expect(findButton(wrapper, '重新检查')).toBeFalsy()
    expect(findButton(wrapper, '检查当前版本')).toBeFalsy()
  }, 30000)

  it('startDocumentQuality 在当前检查进行中或已完成时不会重复创建运行', async () => {
    const document = ref(makeDocument({ version: 1 }))
    const quality = useDocumentQuality({
      document,
      isDisposed: () => false,
      refreshDocumentState: vi.fn()
    })
    api.listDocumentQualityRuns.mockResolvedValue({ runs: [] })
    api.getQualityRun.mockResolvedValue({
      run: makeQualityRun({
        runId: 'QRUN_ACTIVE',
        aiStatus: 'PROCESSING',
        documentVersion: 1,
        documentVersionId: 'VER_1'
      })
    })
    quality.qualityRun.value = makeQualityRun({
      runId: 'QRUN_ACTIVE',
      aiStatus: 'PENDING',
      documentVersion: 1,
      documentVersionId: 'VER_1'
    })
    await quality.startDocumentQuality()
    expect(api.createQualityRun).not.toHaveBeenCalled()
    expect(api.getQualityRun).toHaveBeenCalledWith('QRUN_ACTIVE')
    quality.stopQualityPolling()

    api.getQualityRun.mockClear()
    quality.qualityRun.value = makeQualityRun({
      runId: 'QRUN_DONE',
      aiStatus: 'READY',
      documentVersion: 1,
      documentVersionId: 'VER_1',
      status: 'COMPLETED'
    })
    await quality.startDocumentQuality()
    expect(api.createQualityRun).not.toHaveBeenCalled()
    expect(api.getQualityRun).not.toHaveBeenCalled()
    expect(api.listQualityDefects).toHaveBeenCalled()
    expect(api.listDocumentQualityRuns).toHaveBeenCalledWith('DOC_001', { limit: 20, offset: 0 })
    quality.stopQualityPolling()
  })

  it('startDocumentQuality 不被旧版本遗留的已完成运行阻止创建当前版本检查', async () => {
    const document = ref(makeDocument({ version: 2 }))
    const quality = useDocumentQuality({
      document,
      isDisposed: () => false,
      refreshDocumentState: vi.fn()
    })
    api.listQualityDefects.mockResolvedValue({ defects: [] })
    api.listDocumentQualityRuns.mockResolvedValue({ runs: [] })
    const freshRun = makeQualityRun({
      runId: 'QRUN_V2',
      aiStatus: 'PROCESSING',
      documentVersion: 2,
      documentVersionId: 'VER_2'
    })
    api.createQualityRun.mockResolvedValue({ run: freshRun })
    quality.qualityRun.value = makeQualityRun({
      runId: 'QRUN_V1',
      aiStatus: 'READY',
      documentVersion: 1,
      documentVersionId: 'VER_1',
      status: 'COMPLETED'
    })
    await quality.startDocumentQuality()
    expect(api.createQualityRun).toHaveBeenCalledWith({
      encounter_no: 'ENC_001',
      document_id: 'DOC_001'
    })
    expect(quality.qualityRun.value.run_id).toBe('QRUN_V2')
    quality.stopQualityPolling()
  })

  it('保存新版本后自动加载后端已创建的检查运行，不再清空为未检查', async () => {
    api.updateDocumentVersion.mockResolvedValue({
      document: makeDocument({
        version: 2,
        sections: { '主观资料': '发热 3 天', '客观检查': '体温 37.8℃' }
      })
    })
    const autoRun = makeQualityRun({
      runId: 'QRUN_AUTO_V2',
      aiStatus: 'PROCESSING',
      documentVersion: 2,
      documentVersionId: 'VER_2'
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    api.listDocumentQualityRuns.mockResolvedValue({ runs: [autoRun] })
    await wrapper.findAll('.doc-editor textarea')[0].setValue('发热 3 天')
    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()

    expect(api.listDocumentQualityRuns).toHaveBeenLastCalledWith('DOC_001', { limit: 20, offset: 0 })
    expect(wrapper.find('.quality-summary').text()).toContain('AI 检查中')
    expect(wrapper.find('.quality-summary').text()).not.toContain('当前版本还没有检查记录')
    expect(wrapper.find('.quality-current-run').text()).toContain('当前版本 · 第 2 版')
    expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_AUTO_V2')
    expect(findButton(wrapper, '刷新状态')).toBeTruthy()
    expect(findButton(wrapper, '检查当前版本')).toBeFalsy()
  }, 30000)

  it('AI 生成完成后自动加载后端检查运行，首次列表为空时短暂重试后展示', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const nextDoc = makeDocument({
        version: 2,
        status: 'GENERATED',
        sections: { '主观资料': 'AI 生成的病程', '客观检查': '体温 36.8℃' }
      })
      const autoRun = makeQualityRun({
        runId: 'QRUN_AI_AUTO',
        aiStatus: 'READY',
        documentVersion: 2,
        documentVersionId: 'VER_2',
        status: 'COMPLETED'
      })
      api.getDocument
        .mockResolvedValueOnce({ document: makeDocument() })
        .mockResolvedValue({ document: nextDoc })
      api.listDocumentVersions.mockResolvedValue({
        versions: [
          { version_id: 'VER_1', version_no: 1, source_type: 'MANUAL', sections: {}, created_at_ms: 1700000000000 },
          { version_id: 'VER_2', version_no: 2, source_type: 'AI', sections: {}, created_at_ms: 1700000005000 }
        ]
      })
      api.createDocumentGenerationTask.mockResolvedValue({
        task: {
          task_id: 'GEN_AUTO_1',
          status: 'READY',
          doc_type: 'DAILY_PROGRESS_NOTE',
          result_document_id: 'DOC_001',
          result_version_id: 'VER_2',
          result_version_no: 2
        }
      })
      api.listDocumentQualityRuns
        .mockResolvedValueOnce({ runs: [] })
        .mockResolvedValueOnce({ runs: [] })
        .mockResolvedValue({ runs: [autoRun] })
      const wrapper = await mountWorkspace()
      await flushPromises()

      await findButton(wrapper, 'AI 生成初稿').trigger('click')
      await flushPromises()
      await findButton(findDialog(wrapper, 'AI 生成文书初稿'), '开始生成').trigger('click')
      await flushPromises()

      expect(api.listDocumentQualityRuns).toHaveBeenCalledTimes(2)
      // 首次列表为空时提示正在同步，不误报为“还没有检查记录”
      expect(wrapper.find('.quality-summary').text()).toContain('正在同步检查结果…')

      await vi.advanceTimersByTimeAsync(500)
      await flushPromises()

      expect(api.listDocumentQualityRuns).toHaveBeenCalledTimes(3)
      expect(wrapper.find('.quality-summary').text()).toContain('AI 检查完成')
      expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_AI_AUTO')
      expect(wrapper.find('.quality-current-run').text()).toContain('当前版本 · 第 2 版')
      expect(findButton(wrapper, '检查当前版本')).toBeFalsy()
    } finally {
      vi.useRealTimers()
    }
  }, 30000)

  it('切换文书后旧文书的检查记录迟到响应不会覆盖新文书', async () => {
    let resolveOldRuns
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument() })
      .mockResolvedValue({
        document: makeDocument({
          documentId: 'DOC_002',
          version: 2,
          sections: { '主观资料': '第二份文书内容', '客观检查': '生命体征平稳' }
        })
      })
    api.listDocumentQualityRuns.mockImplementation((documentId) => {
      if (documentId === 'DOC_001') {
        return new Promise((resolve) => { resolveOldRuns = resolve })
      }
      return Promise.resolve({
        runs: [
          makeQualityRun({
            runId: 'QRUN_DOC2',
            aiStatus: 'READY',
            documentVersion: 2,
            documentVersionId: 'VER_2',
            status: 'COMPLETED'
          })
        ]
      })
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await wrapper.vm.$router.push({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'DOC_002' }
    })
    await flushPromises()
    expect(wrapper.find('.quality-summary').text()).toContain('AI 检查完成')
    expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_DOC2')

    resolveOldRuns({
      runs: [
        makeQualityRun({
          runId: 'QRUN_OLD_DOC',
          aiStatus: 'READY',
          documentVersion: 1,
          documentVersionId: 'VER_1',
          status: 'COMPLETED'
        })
      ]
    })
    await flushPromises()
    expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_DOC2')
    expect(wrapper.text()).not.toContain('QRUN_OLD_DOC')
  }, 30000)

  it('归档后检查失败仍只读，重新检查按钮禁用且不触发检查', async () => {
    const wrapper = mount(DocumentQualityCard, {
      props: {
        document: makeDocument({ status: 'ARCHIVED', signed: true }),
        qualityRun: makeQualityRun({ runId: 'QRUN_ARCHIVED_FAIL', aiStatus: 'FAILED', status: 'FAILED' }),
        archived: true,
        defects: []
      },
      global: { plugins: [ElementPlus], stubs: { QualityDefectList: true } }
    })
    const retryButton = findButton(wrapper, '重新检查')
    expect(retryButton).toBeTruthy()
    expect(retryButton.attributes('disabled')).toBeDefined()
    await retryButton.trigger('click')
    expect(wrapper.emitted('start-quality')).toBeFalsy()
    expect(wrapper.text()).toContain('住院病案已归档，检查结果和问题列表只读。')
  })

  it('当前检查卡片只保留一处摘要，历史检查记录折叠展示，摘要优先使用活跃计数', () => {
    const document = makeDocument({ version: 2 })
    const currentRun = makeQualityRun({
      runId: 'QRUN_CUR',
      aiStatus: 'READY',
      documentVersion: 2,
      documentVersionId: 'VER_2',
      status: 'COMPLETED',
      blockerCount: 3,
      defectCount: 4
    })
    const olderRun = makeQualityRun({
      runId: 'QRUN_OLD',
      aiStatus: 'FAILED',
      documentVersion: 2,
      documentVersionId: 'VER_2',
      status: 'FAILED',
      deterministicStatus: 'FAIL'
    })
    const wrapper = mount(DocumentQualityCard, {
      props: {
        document,
        qualityRun: currentRun,
        qualityRunHistory: [olderRun],
        activeBlockerCount: 0,
        activeDefectCount: 0,
        activeCurrentDefects: [],
        closedCurrentDefects: [],
        historicalDefects: []
      },
      global: { plugins: [ElementPlus], stubs: { QualityDefectList: true } }
    })

    const summary = wrapper.find('.quality-summary')
    expect(summary.findAll('.el-tag')).toHaveLength(2)
    expect(summary.text()).toContain('基础规则检查通过')
    expect(summary.text()).toContain('AI 检查完成')
    expect(summary.text()).toContain('必须先改 0 · 问题 0')
    const currentCard = wrapper.find('.quality-current-run')
    expect(currentCard.findAll('.el-tag')).toHaveLength(0)
    expect(currentCard.text()).not.toContain('基础规则检查通过')
    expect(currentCard.text()).not.toContain('必须先改')
    expect(currentCard.text()).toContain('AI 检查已完成，下方是发现的问题')
    expect(currentCard.find('details.ca-tech-details').text()).toContain('QRUN_CUR')

    const history = wrapper.find('details.quality-history-run')
    expect(history.exists()).toBe(true)
    expect(history.attributes('open')).toBeUndefined()
    expect(history.find('summary').text()).toBe('更早的检查记录（1）')
    expect(history.text()).toContain('基础规则检查未通过')
    expect(history.text()).toContain('AI 检查失败（不能视为检查通过）')
    expect(history.text()).toContain('QRUN_OLD')
  })

  it('检查记录加载失败时行内中文提示且不阻塞文书工作区，刷新后恢复', async () => {
    api.listDocumentQualityRuns.mockRejectedValueOnce(new Error('quality runs service failed'))
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(wrapper.text()).toContain('检查记录加载失败')
    expect(wrapper.text()).toContain('请点击“刷新问题列表”重试')
    expect(wrapper.text()).not.toContain('quality runs service failed')
    expect(wrapper.find('.doc-editor').exists()).toBe(true)
    expect(findButton(wrapper, '检查当前版本')).toBeTruthy()

    api.listDocumentQualityRuns.mockResolvedValueOnce({
      runs: [
        makeQualityRun({
          runId: 'QRUN_RECOVER',
          aiStatus: 'READY',
          documentVersion: 1,
          documentVersionId: 'VER_1',
          status: 'COMPLETED'
        })
      ]
    })
    await findButton(wrapper, '刷新问题列表').trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('检查记录加载失败')
    expect(wrapper.find('.quality-summary').text()).toContain('AI 检查完成')
    expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_RECOVER')
  }, 30000)

  it('直接传入旧 currentVersionDefects 时也会把终态缺陷拆入已处理的问题', () => {
    const wrapper = mount(DocumentQualityCard, {
      props: {
        document: makeDocument({ version: 1 }),
        qualityRun: makeQualityRun({
          runId: 'QRUN_SPLIT',
          aiStatus: 'READY',
          documentVersion: 1,
          documentVersionId: 'VER_1',
          status: 'COMPLETED',
          blockerCount: 1,
          defectCount: 2
        }),
        currentVersionDefects: [
          {
            defect_id: 'D_OPEN',
            document_version_id: 'VER_1',
            source: 'AI',
            status: 'NEEDS_DOCTOR_DECISION',
            severity: 'WARNING',
            blocking: true,
            message: '未处理问题'
          },
          {
            defect_id: 'D_DONE',
            document_version_id: 'VER_1',
            source: 'AI',
            status: 'RESOLVED',
            severity: 'WARNING',
            blocking: true,
            message: '已解决问题'
          }
        ]
      },
      global: { plugins: [ElementPlus] }
    })
    expect(wrapper.find('.quality-current-defects').text()).toContain('未处理问题')
    expect(wrapper.find('.quality-current-defects').text()).not.toContain('已解决问题')
    const closed = wrapper.find('details.quality-closed-defects')
    expect(closed.exists()).toBe(true)
    expect(closed.attributes('open')).toBeUndefined()
    expect(closed.find('summary').text()).toBe('已处理的问题（1）')
    expect(closed.text()).toContain('已解决问题')
    expect(closed.text()).not.toContain('未处理问题')
  })

})

describe('文书历史版本恢复', () => {
  let confirmSpy

  function makeVersion(versionNo, extra = {}) {
    return {
      version_id: `VER_${versionNo}`,
      version_no: versionNo,
      source_type: 'MANUAL',
      sections: { '主观资料': `第 ${versionNo} 版内容`, '客观检查': '体温 36.8℃' },
      narrative: '',
      created_at_ms: 1700000000000 + versionNo * 1000,
      ...extra
    }
  }

  function findVersionItem(wrapper, versionNo) {
    return wrapper.findAll('.version-item').find((item) => {
      const title = item.find('.version-head strong')
      return title.exists() && title.text().trim() === `第 ${versionNo} 版`
    })
  }

  function findRestoreButton(wrapper, versionNo) {
    const item = findVersionItem(wrapper, versionNo)
    if (!item) return null
    return item.findAll('button').find((button) => button.text().trim() === '恢复此版本') || null
  }

  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    Object.values(api).forEach((fn) => {
      if (typeof fn?.mockReset === 'function') fn.mockReset()
    })
    ElMessage.error.mockClear()
    ElMessage.success.mockClear()
    ElMessage.warning.mockClear()
    ElMessage.info.mockClear()
    api.getDocument.mockResolvedValue({ document: makeDocument() })
    api.listDocumentVersions.mockResolvedValue({ versions: [makeVersion(1)] })
    api.listQualityDefects.mockResolvedValue({ defects: [] })
    api.listDocumentQualityRuns.mockResolvedValue({ runs: [] })
    api.listDocumentTemplates.mockResolvedValue({ templates: [] })
    confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  })

  afterEach(() => {
    confirmSpy?.mockRestore()
    vi.unstubAllGlobals()
  })

  it('可编辑文书的非当前版本显示恢复此版本按钮，当前版本不显示', async () => {
    api.getDocument.mockResolvedValue({ document: makeDocument({ version: 2 }) })
    api.listDocumentVersions.mockResolvedValue({ versions: [makeVersion(1), makeVersion(2)] })
    const wrapper = await mountWorkspace()
    await flushPromises()

    expect(findRestoreButton(wrapper, 2)).toBeNull()
    const restoreButton = findRestoreButton(wrapper, 1)
    expect(restoreButton).toBeTruthy()
    expect(restoreButton.attributes('disabled')).toBeUndefined()
    expect(restoreButton.attributes('title')).toBe('把这一版的内容恢复为一个新版本，旧版本都会保留')
  }, 30000)

  it('已签署、已归档或病案首页投影时不显示恢复按钮', async () => {
    const cases = [
      { status: 'SIGNED', docId: 'DOC_001', signed: true },
      { status: 'ARCHIVED', docId: 'DOC_001', signed: true },
      { status: 'DRAFT', docId: 'HOME_ENC_001', homepage: true }
    ]
    for (const item of cases) {
      const doc = item.homepage
        ? { ...makeDocument({ documentId: item.docId, version: 2 }), doc_type: 'HOMEPAGE', title: '病案首页' }
        : makeDocument({ status: item.status, signed: item.signed, version: 2 })
      api.getDocument.mockResolvedValue({ document: doc })
      api.getEncounter.mockResolvedValue({
        encounter: { encounter_no: 'ENC_001', status: item.status === 'ARCHIVED' ? 'ARCHIVED' : 'IN_HOSPITAL' }
      })
      api.listDocumentVersions.mockResolvedValue({ versions: [makeVersion(1), makeVersion(2)] })
      const wrapper = await mountWorkspace({
        name: 'CaseAssistantDocument',
        params: { encounterNo: 'ENC_001', documentId: item.docId }
      })
      await flushPromises()
      expect(findRestoreButton(wrapper, 1), `${item.status}:${item.docId}`).toBeNull()
      wrapper.unmount()
    }
  }, 30000)

  it('AI 生成任务进行中时不显示恢复按钮', async () => {
    api.getDocument.mockResolvedValue({ document: makeDocument({ version: 2, status: 'DRAFT' }) })
    api.listDocumentVersions.mockResolvedValue({ versions: [makeVersion(1), makeVersion(2)] })
    api.createDocumentGenerationTask.mockResolvedValue({
      task: { task_id: 'GEN_PENDING_1', status: 'PENDING', doc_type: 'DAILY_PROGRESS_NOTE' }
    })
    const wrapper = await mountWorkspace()
    await flushPromises()
    expect(findRestoreButton(wrapper, 1)).toBeTruthy()

    await findButton(wrapper, 'AI 生成初稿').trigger('click')
    await flushPromises()
    await findButton(findDialog(wrapper, 'AI 生成文书初稿'), '开始生成').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('AI 生成初稿（正在生成）')
    expect(findRestoreButton(wrapper, 1)).toBeNull()
  }, 30000)

  it('有未保存修改时恢复按钮禁用并提示先保存或放弃', async () => {
    api.getDocument.mockResolvedValue({ document: makeDocument({ version: 2 }) })
    api.listDocumentVersions.mockResolvedValue({ versions: [makeVersion(1), makeVersion(2)] })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await wrapper.findAll('.doc-editor textarea')[0].setValue('本地未保存修改')
    const restoreButton = findRestoreButton(wrapper, 1)
    expect(restoreButton).toBeTruthy()
    expect(restoreButton.attributes('disabled')).toBeDefined()
    expect(restoreButton.attributes('title')).toBe('当前有未保存的修改，请先保存或放弃修改后再恢复')
    await restoreButton.trigger('click')
    await flushPromises()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(api.updateDocumentVersion).not.toHaveBeenCalled()
  }, 30000)

  it('编辑区仍是旧版本时恢复按钮禁用并提示先载入最新版本内容', async () => {
    const v2 = makeDocument({
      version: 2,
      sections: { '主观资料': 'v2 初始内容', '客观检查': '体温 38.2℃' }
    })
    const v3 = makeDocument({
      version: 3,
      sections: { '主观资料': '其他人更新的 v3 内容', '客观检查': '体温 36.5℃' }
    })
    let resolveSave
    api.updateDocumentVersion.mockReturnValueOnce(new Promise((resolve) => { resolveSave = resolve }))
    api.getDocument.mockReset()
    api.getDocument.mockResolvedValueOnce({ document: v2 }).mockResolvedValue({ document: v3 })
    api.listDocumentVersions.mockResolvedValue({
      versions: [makeVersion(1), makeVersion(2), makeVersion(3)]
    })
    const wrapper = await mountWorkspace()
    await flushPromises()

    await wrapper.findAll('.doc-editor textarea')[0].setValue('我的保存内容')
    await findButton(wrapper, '保存为新草稿版本').trigger('click')
    await flushPromises()
    await findButton(wrapper, '刷新').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('当前版本 v3')
    expect(wrapper.text()).toContain('系统已有新版本 v3')

    resolveSave({
      document: makeDocument({
        version: 2,
        sections: { '主观资料': '我的保存内容', '客观检查': '体温 38.2℃' }
      })
    })
    await flushPromises()

    expect(wrapper.text()).toContain('当前版本 v3')
    expect(wrapper.text()).toContain('系统已有新版本 v3')
    expect(wrapper.text()).not.toContain('有未保存修改')
    const restoreButton = findRestoreButton(wrapper, 1)
    expect(restoreButton).toBeTruthy()
    expect(restoreButton.attributes('disabled')).toBeDefined()
    expect(restoreButton.attributes('title')).toBe('编辑区还不是最新版本，请先载入最新版本内容后再恢复')
    const saveCalls = api.updateDocumentVersion.mock.calls.length
    await restoreButton.trigger('click')
    await flushPromises()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(api.updateDocumentVersion.mock.calls.length).toBe(saveCalls)
  }, 30000)

  it('发生版本冲突时恢复按钮禁用并提示先刷新最新内容', async () => {
    api.getDocument.mockReset()
    api.getDocument
      .mockResolvedValueOnce({ document: makeDocument({ status: 'READY_TO_SUBMIT', version: 2 }) })
      .mockRejectedValueOnce(new Error('刷新失败'))
    api.listDocumentVersions.mockResolvedValue({ versions: [makeVersion(1), makeVersion(2)] })
    api.submitDocument.mockRejectedValueOnce(
      Object.assign(new Error('文书版本已变化，请刷新后重试'), { code: 40901 })
    )
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findButton(wrapper, '提交文书').trigger('click')
    await flushPromises()
    await findButton(findDialog(wrapper, '提交文书'), '确认提交').trigger('click')
    await flushPromises()

    expect(api.submitDocument).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('文书已被更新')
    const restoreButton = findRestoreButton(wrapper, 1)
    expect(restoreButton).toBeTruthy()
    expect(restoreButton.attributes('disabled')).toBeDefined()
    expect(restoreButton.attributes('title')).toBe('文书已被更新，请先刷新最新内容后再恢复')
    await restoreButton.trigger('click')
    await flushPromises()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(api.updateDocumentVersion).not.toHaveBeenCalled()
  }, 30000)

  it('点击恢复弹出确认，取消不调用接口；确认后保存为新版本并刷新编辑区与检查记录', async () => {
    const v2 = makeDocument({
      version: 2,
      sections: { '主观资料': '第二版内容', '客观检查': '体温 37.5℃' }
    })
    const v3 = makeDocument({
      version: 3,
      sections: { '主观资料': '第一版恢复内容', '客观检查': '体温 38.2℃' },
      narrative: '第一版补充说明'
    })
    const version1 = makeVersion(1, {
      sections: { '主观资料': '第一版恢复内容', '客观检查': '体温 38.2℃' },
      narrative: '第一版补充说明',
      reason: '首次书写'
    })
    const version2 = makeVersion(2, {
      sections: { '主观资料': '第二版内容', '客观检查': '体温 37.5℃' }
    })
    const version3 = makeVersion(3, {
      sections: { '主观资料': '第一版恢复内容', '客观检查': '体温 38.2℃' },
      narrative: '第一版补充说明',
      reason: '恢复第 1 版内容'
    })
    api.getDocument.mockResolvedValue({ document: v2 })
    api.listDocumentVersions
      .mockResolvedValueOnce({ versions: [version1, version2] })
      .mockResolvedValue({ versions: [version1, version2, version3] })
    api.updateDocumentVersion.mockResolvedValue({ document: v3 })
    const autoRun = makeQualityRun({
      runId: 'QRUN_RESTORE_V3',
      aiStatus: 'READY',
      documentVersion: 3,
      documentVersionId: 'VER_3',
      status: 'COMPLETED'
    })
    api.listDocumentQualityRuns
      .mockResolvedValueOnce({ runs: [] })
      .mockResolvedValue({ runs: [autoRun] })

    const wrapper = await mountWorkspace()
    await flushPromises()
    const initialQualityCalls = api.listDocumentQualityRuns.mock.calls.length

    confirmSpy.mockRejectedValueOnce('cancel')
    const restoreButton = findRestoreButton(wrapper, 1)
    expect(restoreButton).toBeTruthy()
    await restoreButton.trigger('click')
    await flushPromises()

    expect(confirmSpy).toHaveBeenCalledWith(
      '将把第 1 版的内容保存为新的第 3 版，当前版本不会丢失（历史版本都会保留）。是否继续？',
      '恢复历史版本',
      { confirmButtonText: '恢复此版本', cancelButtonText: '取消', type: 'warning' }
    )
    expect(api.updateDocumentVersion).not.toHaveBeenCalled()

    await findRestoreButton(wrapper, 1).trigger('click')
    await flushPromises()

    expect(api.updateDocumentVersion).toHaveBeenCalledTimes(1)
    expect(api.updateDocumentVersion).toHaveBeenCalledWith('DOC_001', {
      expected_version: 2,
      sections: { '主观资料': '第一版恢复内容', '客观检查': '体温 38.2℃' },
      narrative: '第一版补充说明',
      reason: '恢复第 1 版内容'
    })
    expect(ElMessage.success).toHaveBeenCalledWith('已将第 1 版内容恢复为新版本（第 3 版）')
    expect(wrapper.text()).toContain('当前版本 v3')
    const textareas = wrapper.findAll('.doc-editor textarea')
    expect(textareas).toHaveLength(3)
    expect(textareas[0].element.value).toBe('第一版恢复内容')
    expect(textareas[1].element.value).toBe('体温 38.2℃')
    expect(textareas[2].element.value).toBe('第一版补充说明')
    expect(wrapper.text()).not.toContain('有未保存修改')

    const items = wrapper.findAll('.version-item')
    expect(items).toHaveLength(3)
    expect(items[0].text()).toContain('第 3 版')
    expect(items[0].text()).toContain('当前版本')
    expect(items[0].text()).toContain('恢复第 1 版内容')
    expect(findRestoreButton(wrapper, 1)).toBeTruthy()
    expect(findRestoreButton(wrapper, 3)).toBeNull()

    expect(api.listDocumentQualityRuns.mock.calls.length).toBeGreaterThan(initialQualityCalls)
    expect(api.listDocumentQualityRuns).toHaveBeenLastCalledWith('DOC_001', { limit: 20, offset: 0 })
    expect(api.listQualityDefects.mock.calls.length).toBeGreaterThan(1)
    expect(wrapper.find('.quality-current-run').text()).toContain('QRUN_RESTORE_V3')
    expect(ElMessage.error).not.toHaveBeenCalled()
  }, 30000)

  it('恢复请求进行中时对应按钮禁用，其它版本按钮也禁用并提示正在恢复', async () => {
    let resolveRestore
    api.getDocument.mockResolvedValue({ document: makeDocument({ version: 3 }) })
    api.listDocumentVersions.mockResolvedValue({
      versions: [makeVersion(1), makeVersion(2), makeVersion(3)]
    })
    api.updateDocumentVersion.mockReturnValueOnce(new Promise((resolve) => { resolveRestore = resolve }))
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findRestoreButton(wrapper, 1).trigger('click')
    await flushPromises()

    const button1 = findRestoreButton(wrapper, 1)
    const button2 = findRestoreButton(wrapper, 2)
    expect(button1.attributes('disabled')).toBeDefined()
    expect(button1.attributes('title')).toBe('正在恢复版本，请稍候')
    expect(button2.attributes('disabled')).toBeDefined()
    expect(button2.attributes('title')).toBe('正在恢复版本，请稍候')

    resolveRestore({
      document: makeDocument({
        version: 4,
        sections: { '主观资料': '第 1 版内容', '客观检查': '体温 36.8℃' }
      })
    })
    await flushPromises()
    expect(wrapper.text()).toContain('当前版本 v4')
  }, 30000)

  it('恢复接口失败时展示中文错误、重置状态且页面不崩', async () => {
    api.getDocument.mockResolvedValue({ document: makeDocument({ version: 2 }) })
    api.listDocumentVersions.mockResolvedValue({ versions: [makeVersion(1), makeVersion(2)] })
    api.updateDocumentVersion.mockRejectedValueOnce(new Error('恢复服务暂时不可用'))
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findRestoreButton(wrapper, 1).trigger('click')
    await flushPromises()

    expect(api.updateDocumentVersion).toHaveBeenCalledTimes(1)
    expect(ElMessage.error).toHaveBeenCalledWith('恢复服务暂时不可用')
    expect(wrapper.text()).toContain('当前版本 v2')
    const restoreButton = findRestoreButton(wrapper, 1)
    expect(restoreButton.attributes('disabled')).toBeUndefined()
    expect(restoreButton.attributes('title')).toBe('把这一版的内容恢复为一个新版本，旧版本都会保留')
  }, 30000)

  it('恢复遇到 40901 冲突时提示已刷新最新内容并同步最新版本', async () => {
    const v2 = makeDocument({
      version: 2,
      sections: { '主观资料': '第二版内容', '客观检查': '体温 37.5℃' }
    })
    const v3 = makeDocument({
      version: 3,
      sections: { '主观资料': '其他医生更新的内容', '客观检查': '体温 36.8℃' }
    })
    api.getDocument.mockReset()
    api.getDocument.mockResolvedValueOnce({ document: v2 }).mockResolvedValue({ document: v3 })
    api.listDocumentVersions
      .mockResolvedValueOnce({ versions: [makeVersion(1), makeVersion(2)] })
      .mockResolvedValue({ versions: [makeVersion(1), makeVersion(2), makeVersion(3)] })
    api.updateDocumentVersion.mockRejectedValueOnce(
      Object.assign(new Error('文书版本已变化，请刷新后重试'), { code: 40901 })
    )
    const wrapper = await mountWorkspace()
    await flushPromises()

    await findRestoreButton(wrapper, 1).trigger('click')
    await flushPromises()

    expect(api.updateDocumentVersion).toHaveBeenCalledTimes(1)
    expect(ElMessage.warning).toHaveBeenCalledWith('文书已被更新，已刷新最新内容，请重新确认后再恢复')
    expect(wrapper.text()).toContain('当前版本 v3')
    expect(wrapper.findAll('.doc-editor textarea')[0].element.value).toBe('其他医生更新的内容')
    expect(api.getDocument).toHaveBeenCalledTimes(2)
    expect(api.listDocumentVersions).toHaveBeenLastCalledWith('DOC_001', { limit: 100, offset: 0 })
    expect(ElMessage.error).not.toHaveBeenCalled()
  }, 30000)
})
