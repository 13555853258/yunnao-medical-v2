import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/caseAssistant'
import AssistantDocumentActionDialog from '@/views/case-assistant/components/AssistantDocumentActionDialog.vue'

const docsFixture = [
  {
    document_id: 'DOC_DAILY_DRAFT',
    encounter_no: 'ENC_001',
    doc_type: 'DAILY_PROGRESS_NOTE',
    title: '今日查房',
    current_version: 1,
    status: 'DRAFT'
  },
  {
    document_id: 'DOC_DAILY_SIGNED',
    encounter_no: 'ENC_001',
    doc_type: 'DAILY_PROGRESS_NOTE',
    title: '日常病程记录',
    current_version: 2,
    status: 'SIGNED'
  },
  {
    document_id: 'DOC_DAILY_ARCHIVED',
    encounter_no: 'ENC_001',
    doc_type: 'DAILY_PROGRESS_NOTE',
    title: '旧病程',
    current_version: 1,
    status: 'ARCHIVED'
  },
  {
    document_id: 'DOC_ADMISSION_DRAFT',
    encounter_no: 'ENC_001',
    doc_type: 'ADMISSION_RECORD',
    title: '入院记录',
    current_version: 1,
    status: 'DRAFT'
  },
  {
    document_id: 'HOME_ENC_001',
    encounter_no: 'ENC_001',
    doc_type: 'HOMEPAGE',
    title: '病案首页',
    current_version: 1,
    status: 'DRAFT'
  }
]

const DialogStub = {
  props: ['modelValue', 'title'],
  emits: ['update:modelValue'],
  template: `
    <div v-if="modelValue" class="test-dialog">
      <div class="test-dialog-title">{{ title }}</div>
      <slot />
      <slot name="footer" />
    </div>
  `
}

const SelectStub = {
  props: ['modelValue', 'disabled'],
  emits: ['update:modelValue', 'change'],
  template: `
    <select
      :value="modelValue"
      :disabled="disabled"
      @change="$emit('update:modelValue', $event.target.value); $emit('change', $event.target.value)"
    ><slot /></select>
  `
}

const OptionStub = {
  props: ['label', 'value'],
  template: '<option :value="value">{{ label }}</option>'
}

const mountedWrappers = []

function mountDialog(props = {}) {
  const wrapper = mount(AssistantDocumentActionDialog, {
    props: {
      modelValue: true,
      mode: 'generate',
      initialEncounterNo: '',
      aiStatus: null,
      ...props
    },
    global: {
      plugins: [ElementPlus],
      stubs: {
        ElDialog: DialogStub,
        ElSelect: SelectStub,
        ElOption: OptionStub
      }
    }
  })
  mountedWrappers.push(wrapper)
  return wrapper
}

function findButton(root, text) {
  return root.findAll('button').find((button) => button.text().trim() === text)
}

function findFormItem(root, labelKeyword) {
  const item = root.findAll('.el-form-item').find((formItem) => {
    const label = formItem.find('.el-form-item__label')
    return label.exists() && label.text().trim().includes(labelKeyword)
  })
  if (!item) throw new Error(`找不到表单项：${labelKeyword}`)
  return item
}

function findInput(root, labelKeyword) {
  return findFormItem(root, labelKeyword).find('input')
}

function findTextarea(root, labelKeyword) {
  return findFormItem(root, labelKeyword).find('textarea')
}

function findSelect(root, labelKeyword) {
  return findFormItem(root, labelKeyword).find('select')
}

function optionTexts(select) {
  return select.findAll('option').map((option) => option.text().trim())
}

function optionValues(select) {
  return select.findAll('option').map((option) => option.element.value)
}

function dialogText(wrapper) {
  return wrapper.find('.test-dialog').text()
}

enableAutoUnmount(afterEach)

beforeEach(() => {
  Object.values(api).forEach((fn) => {
    if (typeof fn?.mockReset === 'function') fn.mockReset()
  })
  api.listDocuments.mockResolvedValue({ documents: [] })
  api.listQualityDefects.mockResolvedValue({ defects: [] })
  vi.mocked(ElMessage.info).mockReset()
  vi.mocked(ElMessage.warning).mockReset()
  vi.mocked(ElMessage.error).mockReset()
  vi.mocked(ElMessage.success).mockReset()
})

afterEach(() => {
  while (mountedWrappers.length) mountedWrappers.pop().unmount()
})

describe('AssistantDocumentActionDialog generate 模式', () => {
  it('预填住院号自动读取文书，未选草稿时传 create_new_document 且不含 document_id，轮询到 READY 后可打开文书', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      api.listDocuments.mockResolvedValue({ documents: docsFixture })
      api.createDocumentGenerationTask.mockResolvedValue({
        task: {
          task_id: 'TASK_GEN_1',
          encounter_no: 'ENC_001',
          doc_type: 'DAILY_PROGRESS_NOTE',
          status: 'PENDING'
        }
      })
      api.getDocumentGenerationTask.mockResolvedValue({
        task: {
          task_id: 'TASK_GEN_1',
          status: 'READY',
          result_document_id: 'DOC_RESULT_1',
          result_version_no: 3
        }
      })

      const wrapper = mountDialog({ mode: 'generate', initialEncounterNo: 'ENC_001' })
      await flushPromises()

      expect(dialogText(wrapper)).toContain('AI 写文书初稿')
      expect(api.listDocuments).toHaveBeenCalledWith({ encounter_no: 'ENC_001', limit: 100, offset: 0 })
      expect(findInput(wrapper, '住院号').element.value).toBe('ENC_001')

      // 文书类型共 7 类，默认日常病程记录
      const typeSelect = findSelect(wrapper, '文书类型')
      expect(typeSelect.findAll('option')).toHaveLength(7)
      expect(typeSelect.element.value).toBe('DAILY_PROGRESS_NOTE')
      expect(optionTexts(typeSelect)).toContain('日常病程记录')

      // 基于已有草稿：仅同类型的草稿 / AI 初稿，排除其他类型、已签署、已归档与首页投影
      const draftSelect = findSelect(wrapper, '基于已有草稿')
      expect(optionValues(draftSelect)).toEqual(['DOC_DAILY_DRAFT'])
      expect(optionTexts(draftSelect)[0]).toContain('日常病程记录')
      expect(optionTexts(draftSelect)[0]).toContain('今日查房')

      expect(dialogText(wrapper)).toContain('不选已有草稿时，AI 会新建一份独立的文书初稿（草稿），不会修改已有文书')
      expect(dialogText(wrapper)).toContain('生成失败不会产生新文书')
      expect(draftSelect.attributes('placeholder')).toBe('不选则新建一份独立文书；选择后会在该文书上生成下一版')

      await findTextarea(wrapper, '想补充给 AI 的要点').setValue('  今日体温正常，继续观察  ')
      await findButton(wrapper, '开始写初稿').trigger('click')
      await flushPromises()

      const payload = api.createDocumentGenerationTask.mock.calls[0][0]
      expect(payload).toEqual({
        encounter_no: 'ENC_001',
        doc_type: 'DAILY_PROGRESS_NOTE',
        create_new_document: true,
        clinician_notes: '今日体温正常，继续观察'
      })
      expect(payload).not.toHaveProperty('document_id')
      expect(ElMessage.success).toHaveBeenCalledWith('已开始写初稿')
      expect(dialogText(wrapper)).toContain('排队中')

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()

      expect(api.getDocumentGenerationTask).toHaveBeenCalledWith('TASK_GEN_1')
      const text = dialogText(wrapper)
      expect(text).toContain('已新建文书并生成初稿（第 3 版），请核对后检查、提交、签署')
      expect(text).not.toContain('READY')
      expect(text).not.toContain('PENDING')

      const openButton = findButton(wrapper, '打开这份文书')
      expect(openButton).toBeTruthy()
      await openButton.trigger('click')
      expect(wrapper.emitted('openDocument')[0][0]).toEqual({
        encounterNo: 'ENC_001',
        documentId: 'DOC_RESULT_1'
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('选择已有草稿时展示下一版提示并只传 document_id，切换文书类型会清空已选草稿；READY 直接展示成功文案', async () => {
    api.listDocuments.mockResolvedValue({ documents: docsFixture })
    api.createDocumentGenerationTask.mockResolvedValue({
      task: {
        task_id: 'TASK_DOC',
        status: 'READY',
        result_document_id: 'DOC_ADMISSION_DRAFT',
        result_version_no: 2
      }
    })
    const wrapper = mountDialog({ mode: 'generate', initialEncounterNo: 'ENC_001' })
    await flushPromises()

    await findSelect(wrapper, '基于已有草稿').setValue('DOC_DAILY_DRAFT')
    await flushPromises()
    expect(findSelect(wrapper, '基于已有草稿').element.value).toBe('DOC_DAILY_DRAFT')
    let text = dialogText(wrapper)
    expect(text).toContain('已选择基于《日常病程记录 · 今日查房》生成下一版（第 2 版）')
    expect(text).toContain('旧版本保留在版本历史中，但这份文书的当前版本会切换为新版本')

    await findSelect(wrapper, '文书类型').setValue('ADMISSION_RECORD')
    await flushPromises()
    expect(findSelect(wrapper, '基于已有草稿').element.value).toBe('')
    expect(optionValues(findSelect(wrapper, '基于已有草稿'))).toEqual(['DOC_ADMISSION_DRAFT'])
    expect(dialogText(wrapper)).not.toContain('已选择基于')

    await findSelect(wrapper, '基于已有草稿').setValue('DOC_ADMISSION_DRAFT')
    await flushPromises()
    expect(dialogText(wrapper)).toContain('已选择基于《入院记录》生成下一版（第 2 版）')
    await findButton(wrapper, '开始写初稿').trigger('click')
    await flushPromises()

    expect(api.createDocumentGenerationTask).toHaveBeenCalledWith({
      encounter_no: 'ENC_001',
      doc_type: 'ADMISSION_RECORD',
      document_id: 'DOC_ADMISSION_DRAFT',
      clinician_notes: undefined
    })
    expect(api.createDocumentGenerationTask.mock.calls[0][0]).not.toHaveProperty('create_new_document')
    expect(api.getDocumentGenerationTask).not.toHaveBeenCalled()
    expect(dialogText(wrapper)).toContain('初稿已生成（第 2 版），请核对后检查、提交、签署')
  })

  it('读取后没有同类型草稿或 AI 初稿时提示可直接新建独立文书', async () => {
    api.listDocuments.mockResolvedValue({
      documents: [
        {
          document_id: 'DOC_DAILY_SIGNED',
          encounter_no: 'ENC_001',
          doc_type: 'DAILY_PROGRESS_NOTE',
          title: '日常病程记录',
          current_version: 2,
          status: 'SIGNED'
        }
      ]
    })
    const wrapper = mountDialog({ mode: 'generate', initialEncounterNo: 'ENC_001' })
    await flushPromises()

    const text = dialogText(wrapper)
    expect(text).toContain('当前没有同类型的草稿或 AI 初稿；不选即可新建一份独立文书，不会改动已有文书。')
    expect(text).not.toContain('已选择基于')
    expect(findSelect(wrapper, '基于已有草稿').findAll('option')).toHaveLength(0)
  })

  it('任务失败时把 MODEL_DISABLED 等错误码转成中文提示', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      api.createDocumentGenerationTask.mockResolvedValue({
        task: { task_id: 'TASK_FAIL', status: 'PENDING' }
      })
      api.getDocumentGenerationTask.mockResolvedValue({
        task: {
          task_id: 'TASK_FAIL',
          status: 'FAILED',
          error_code: 'MODEL_DISABLED',
          error_message: 'model is disabled'
        }
      })
      const wrapper = mountDialog({ mode: 'generate', initialEncounterNo: 'ENC_FAIL' })
      await flushPromises()
      await findButton(wrapper, '开始写初稿').trigger('click')
      await flushPromises()
      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()

      const text = dialogText(wrapper)
      expect(text).toContain('生成失败：AI 模型未配置或已停用')
      expect(text).not.toContain('MODEL_DISABLED')
      expect(text).not.toContain('model is disabled')
      expect(findButton(wrapper, '打开这份文书')).toBeFalsy()
      expect(findButton(wrapper, '刷新状态')).toBeFalsy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('提交接口失败时提示中文错误且展示行内错误', async () => {
    api.createDocumentGenerationTask.mockRejectedValueOnce(
      Object.assign(new Error('document model is disabled or not configured'), {
        rawMessage: 'document model is disabled or not configured'
      })
    )
    const wrapper = mountDialog({ mode: 'generate', initialEncounterNo: 'ENC_001' })
    await flushPromises()
    await findButton(wrapper, '开始写初稿').trigger('click')
    await flushPromises()

    expect(ElMessage.error).toHaveBeenCalledWith('AI 模型未配置或已停用')
    expect(dialogText(wrapper)).toContain('AI 模型未配置或已停用')
    expect(findButton(wrapper, '打开这份文书')).toBeFalsy()
  })

  it('AI 生成未就绪时显示原因并禁用提交', async () => {
    const wrapper = mountDialog({
      mode: 'generate',
      aiStatus: {
        document_generation: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: '', model: '' },
        quality_ai: { enabled: true, ready: true, reason: 'READY', provider: '', model: '' }
      }
    })
    await flushPromises()

    const text = dialogText(wrapper)
    expect(text).toContain('AI 生成不可用')
    expect(text).toContain('模型未配置或未启用')
    expect(findButton(wrapper, '开始写初稿').attributes('disabled')).toBeDefined()
    expect(api.listDocuments).not.toHaveBeenCalled()
  })

  it('超过 90 次轮询后停止并提示刷新，点击刷新状态可继续拿到结果', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      api.createDocumentGenerationTask.mockResolvedValue({
        task: { task_id: 'TASK_LONG', status: 'PENDING' }
      })
      api.getDocumentGenerationTask.mockResolvedValue({
        task: { task_id: 'TASK_LONG', status: 'PROCESSING' }
      })
      const wrapper = mountDialog({ mode: 'generate', initialEncounterNo: 'ENC_LONG' })
      await flushPromises()
      await findButton(wrapper, '开始写初稿').trigger('click')
      await flushPromises()

      for (let i = 0; i < 90; i += 1) {
        await vi.advanceTimersByTimeAsync(2000)
      }
      await flushPromises()
      expect(api.getDocumentGenerationTask).toHaveBeenCalledTimes(90)
      expect(ElMessage.info).toHaveBeenCalledWith('还在处理中，请点击“刷新状态”查看最新结果')
      expect(dialogText(wrapper)).toContain('还在处理中，请点击“刷新状态”查看最新结果')

      await vi.advanceTimersByTimeAsync(4000)
      expect(api.getDocumentGenerationTask).toHaveBeenCalledTimes(90)

      api.getDocumentGenerationTask.mockResolvedValueOnce({
        task: { task_id: 'TASK_LONG', status: 'READY', result_document_id: 'DOC_LONG', result_version_no: 4 }
      })
      await findButton(wrapper, '刷新状态').trigger('click')
      await flushPromises()

      expect(api.getDocumentGenerationTask).toHaveBeenCalledTimes(91)
      const text = dialogText(wrapper)
      expect(text).toContain('已新建文书并生成初稿（第 4 版），请核对后检查、提交、签署')
      expect(text).not.toContain('还在处理中')
      expect(findButton(wrapper, '打开这份文书')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('AssistantDocumentActionDialog quality 模式', () => {
  it('选择文书后调用 createQualityRun，轮询终态后展示基础规则、AI 状态与缺陷并可打开文书', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      api.listDocuments.mockResolvedValue({ documents: docsFixture })
      api.createQualityRun.mockResolvedValue({
        run: {
          run_id: 'RUN_1',
          document_id: 'DOC_DAILY_DRAFT',
          deterministic_status: 'FAIL',
          ai_status: 'PROCESSING',
          blocker_count: 1,
          defect_count: 2
        }
      })
      api.getQualityRun.mockResolvedValue({
        run: {
          run_id: 'RUN_1',
          document_id: 'DOC_DAILY_DRAFT',
          deterministic_status: 'FAIL',
          ai_status: 'READY',
          blocker_count: 1,
          defect_count: 2
        }
      })
      api.listQualityDefects.mockResolvedValue({
        defects: [
          {
            defect_id: 'DEF_1',
            message: '主诉缺少持续时间',
            source: 'DETERMINISTIC',
            severity: 'BLOCKER',
            status: 'OPEN',
            suggestion: '请补充主诉持续时间'
          },
          {
            defect_id: 'DEF_2',
            message: '病程记录缺少上级医师查房意见',
            source: 'AI',
            severity: 'WARNING',
            status: 'OPEN'
          }
        ]
      })

      const wrapper = mountDialog({ mode: 'quality', initialEncounterNo: 'ENC_001' })
      await flushPromises()

      expect(dialogText(wrapper)).toContain('AI 检查文书')
      const docSelect = findSelect(wrapper, '选择文书')
      // 排除已归档文书与病案首页投影
      expect(optionValues(docSelect)).toEqual(['DOC_DAILY_DRAFT', 'DOC_DAILY_SIGNED', 'DOC_ADMISSION_DRAFT'])
      expect(optionTexts(docSelect)).toContain('日常病程记录 · 今日查房（草稿，第 1 版）')
      expect(optionTexts(docSelect)).toContain('日常病程记录（已签署，第 2 版）')

      await docSelect.setValue('DOC_DAILY_DRAFT')
      await findButton(wrapper, '开始检查').trigger('click')
      await flushPromises()

      expect(api.createQualityRun).toHaveBeenCalledWith({
        encounter_no: 'ENC_001',
        document_id: 'DOC_DAILY_DRAFT'
      })
      expect(ElMessage.success).toHaveBeenCalledWith('已开始检查')
      let text = dialogText(wrapper)
      expect(text).toContain('基础规则检查未通过')
      expect(text).toContain('AI 检查中')
      expect(text).toContain('必须先改 1 项 · 共发现 2 项问题')

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()

      expect(api.getQualityRun).toHaveBeenCalledWith('RUN_1')
      expect(api.listQualityDefects).toHaveBeenCalledWith({
        document_id: 'DOC_DAILY_DRAFT',
        limit: 100,
        offset: 0
      })
      text = dialogText(wrapper)
      expect(text).toContain('AI 检查完成')
      expect(text).toContain('主诉缺少持续时间')
      expect(text).toContain('参考建议：请补充主诉持续时间')
      expect(text).toContain('病程记录缺少上级医师查房意见')
      expect(text).toContain('基础规则检查')
      expect(text).toContain('AI 检查')
      expect(text).toContain('待处理')
      expect(text).toContain('必须先改')
      expect(text).toContain('建议修改')
      expect(text).not.toContain('DEF_1')
      expect(text).not.toContain('DEF_2')
      expect(findButton(wrapper, '刷新状态')).toBeFalsy()

      await findButton(wrapper, '打开这份文书处理问题').trigger('click')
      expect(wrapper.emitted('openDocument')[0][0]).toEqual({
        encounterNo: 'ENC_001',
        documentId: 'DOC_DAILY_DRAFT'
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('AI 检查未就绪时显示提示但开始检查仍可用；未读取与无可用文书有对应空提示', async () => {
    const wrapper = mountDialog({
      mode: 'quality',
      aiStatus: {
        document_generation: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: '', model: '' },
        quality_ai: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: '', model: '' }
      }
    })
    await flushPromises()

    let text = dialogText(wrapper)
    expect(text).toContain('AI 检查不可用')
    expect(text).toContain('模型未配置或未启用')
    expect(text).toContain('请先输入住院号')
    expect(findButton(wrapper, '开始检查').attributes('disabled')).toBeUndefined()

    // 已读取但只有已归档 / 病案首页投影文书
    api.listDocuments.mockResolvedValueOnce({
      documents: [
        {
          document_id: 'DOC_ARCHIVED',
          encounter_no: 'ENC_003',
          doc_type: 'DAILY_PROGRESS_NOTE',
          title: '旧病程',
          current_version: 1,
          status: 'ARCHIVED'
        },
        {
          document_id: 'HOME_ENC_003',
          encounter_no: 'ENC_003',
          doc_type: 'HOMEPAGE',
          title: '病案首页',
          current_version: 1,
          status: 'DRAFT'
        }
      ]
    })
    await findInput(wrapper, '住院号').setValue('ENC_003')
    await findButton(wrapper, '读取患者文书').trigger('click')
    await flushPromises()

    expect(api.listDocuments).toHaveBeenLastCalledWith({ encounter_no: 'ENC_003', limit: 100, offset: 0 })
    text = dialogText(wrapper)
    expect(text).toContain('这位患者还没有可检查的文书')
    expect(findSelect(wrapper, '选择文书').findAll('option')).toHaveLength(0)
    expect(findButton(wrapper, '开始检查').attributes('disabled')).toBeUndefined()
  })

  it('读取文书失败时展示错误信息', async () => {
    api.listDocuments.mockRejectedValueOnce(new Error('读取文书接口异常'))
    const wrapper = mountDialog({ mode: 'quality', initialEncounterNo: 'ENC_ERR' })
    await flushPromises()

    expect(dialogText(wrapper)).toContain('读取文书接口异常')
  })

  it('run 直接返回终态时立即加载缺陷，空列表显示未发现需要处理的问题', async () => {
    api.listDocuments.mockResolvedValue({ documents: docsFixture })
    api.createQualityRun.mockResolvedValue({
      run: {
        run_id: 'RUN_EMPTY',
        document_id: 'DOC_DAILY_DRAFT',
        deterministic_status: 'PASS',
        ai_status: 'NOT_REQUESTED',
        blocker_count: 0,
        defect_count: 0
      }
    })
    api.listQualityDefects.mockResolvedValue({ defects: [] })
    const wrapper = mountDialog({ mode: 'quality', initialEncounterNo: 'ENC_001' })
    await flushPromises()

    await findSelect(wrapper, '选择文书').setValue('DOC_DAILY_DRAFT')
    await findButton(wrapper, '开始检查').trigger('click')
    await flushPromises()

    expect(api.getQualityRun).not.toHaveBeenCalled()
    expect(api.listQualityDefects).toHaveBeenCalledWith({
      document_id: 'DOC_DAILY_DRAFT',
      limit: 100,
      offset: 0
    })
    const text = dialogText(wrapper)
    expect(text).toContain('基础规则检查通过')
    expect(text).toContain('未进行 AI 检查')
    expect(text).toContain('必须先改 0 项 · 共发现 0 项问题')
    expect(text).toContain('未发现需要处理的问题')
  })

  it('AI 检查失败时提示不能视为检查通过，并说明基础规则结果仍然有效', async () => {
    api.listDocuments.mockResolvedValue({ documents: docsFixture })
    api.createQualityRun.mockResolvedValue({
      run: {
        run_id: 'RUN_FAIL',
        document_id: 'DOC_DAILY_DRAFT',
        deterministic_status: 'PASS',
        ai_status: 'FAILED',
        ai_error_code: 'QC_MODEL_DISABLED',
        ai_error_message: 'quality model is disabled',
        blocker_count: 0,
        defect_count: 0
      }
    })
    const wrapper = mountDialog({ mode: 'quality', initialEncounterNo: 'ENC_001' })
    await flushPromises()

    await findSelect(wrapper, '选择文书').setValue('DOC_DAILY_DRAFT')
    await findButton(wrapper, '开始检查').trigger('click')
    await flushPromises()

    const text = dialogText(wrapper)
    expect(text).toContain('AI 检查未完成：AI 检查未配置或已停用（不能视为检查通过）')
    expect(text).toContain('基础规则检查结果仍然有效')
    expect(text).toContain('由医生人工核对')
    expect(text).not.toContain('QC_MODEL_DISABLED')
    expect(text).not.toContain('quality model is disabled')
  })

  it('AI 检查失败且缺少错误详情时给出简化失败提示', async () => {
    api.listDocuments.mockResolvedValue({ documents: docsFixture })
    api.createQualityRun.mockResolvedValue({
      run: {
        run_id: 'RUN_FAIL_EMPTY',
        document_id: 'DOC_DAILY_DRAFT',
        deterministic_status: 'PASS',
        ai_status: 'FAILED',
        blocker_count: 0,
        defect_count: 0
      }
    })
    const wrapper = mountDialog({ mode: 'quality', initialEncounterNo: 'ENC_001' })
    await flushPromises()

    await findSelect(wrapper, '选择文书').setValue('DOC_DAILY_DRAFT')
    await findButton(wrapper, '开始检查').trigger('click')
    await flushPromises()

    expect(dialogText(wrapper)).toContain('AI 检查未完成（不能视为检查通过）')
  })
})

describe('AssistantDocumentActionDialog revise 模式', () => {
  it('只列出已签署文书，提交载荷包含 document_id 与对应 doc_type，READY 后提示旧签名保留', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      api.listDocuments.mockResolvedValue({ documents: docsFixture })
      api.createDocumentGenerationTask.mockResolvedValue({
        task: {
          task_id: 'TASK_REV_1',
          encounter_no: 'ENC_001',
          doc_type: 'DAILY_PROGRESS_NOTE',
          status: 'PROCESSING'
        }
      })
      api.getDocumentGenerationTask.mockResolvedValue({
        task: {
          task_id: 'TASK_REV_1',
          status: 'READY',
          result_document_id: 'DOC_DAILY_SIGNED',
          result_version_no: 3
        }
      })
      const wrapper = mountDialog({ mode: 'revise', initialEncounterNo: 'ENC_001' })
      await flushPromises()

      expect(dialogText(wrapper)).toContain('AI 修订已签署文书')
      expect(dialogText(wrapper)).toContain('旧版本和签名会保留')

      const select = findSelect(wrapper, '选择已签署文书')
      expect(optionValues(select)).toEqual(['DOC_DAILY_SIGNED'])

      // 未选文书时校验拦截
      await findButton(wrapper, '生成修订稿').trigger('click')
      await flushPromises()
      expect(ElMessage.warning).toHaveBeenCalledWith('请选择要修订的已签署文书')
      expect(api.createDocumentGenerationTask).not.toHaveBeenCalled()

      await select.setValue('DOC_DAILY_SIGNED')
      await findTextarea(wrapper, '补充修订要求').setValue('  请补充今日查房情况  ')
      await findButton(wrapper, '生成修订稿').trigger('click')
      await flushPromises()

      expect(api.createDocumentGenerationTask).toHaveBeenCalledWith({
        encounter_no: 'ENC_001',
        document_id: 'DOC_DAILY_SIGNED',
        doc_type: 'DAILY_PROGRESS_NOTE',
        clinician_notes: '请补充今日查房情况'
      })
      expect(ElMessage.success).toHaveBeenCalledWith('AI 修订任务已提交，完成后会生成下一版')
      expect(dialogText(wrapper)).toContain('生成中')

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()

      const text = dialogText(wrapper)
      expect(text).toContain('修订稿已生成（第 3 版），旧签名保留，请核对后重新检查、提交、签署')
      const openButton = findButton(wrapper, '打开这份文书')
      expect(openButton).toBeTruthy()
      await openButton.trigger('click')
      expect(wrapper.emitted('openDocument')[0][0]).toEqual({
        encounterNo: 'ENC_001',
        documentId: 'DOC_DAILY_SIGNED'
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('没有已签署文书时显示空提示', async () => {
    api.listDocuments.mockResolvedValue({
      documents: [
        {
          document_id: 'DOC_DRAFT',
          encounter_no: 'ENC_001',
          doc_type: 'DAILY_PROGRESS_NOTE',
          title: '日常病程记录',
          current_version: 1,
          status: 'DRAFT'
        }
      ]
    })
    const wrapper = mountDialog({ mode: 'revise', initialEncounterNo: 'ENC_001' })
    await flushPromises()

    expect(dialogText(wrapper)).toContain(
      '这位患者还没有已签署的文书。已签署的文书才能用 AI 修订，请先完成签署。'
    )
    expect(findSelect(wrapper, '选择已签署文书').findAll('option')).toHaveLength(0)
  })

  it('AI 生成未就绪时显示原因并禁用生成修订稿', async () => {
    const wrapper = mountDialog({
      mode: 'revise',
      initialEncounterNo: 'ENC_001',
      aiStatus: {
        document_generation: {
          enabled: true,
          ready: false,
          reason: 'MODEL_CONFIG_INCOMPLETE',
          provider: 'openai-compatible',
          model: ''
        },
        quality_ai: { enabled: true, ready: true, reason: 'READY', provider: '', model: '' }
      }
    })
    await flushPromises()

    const text = dialogText(wrapper)
    expect(text).toContain('AI 生成不可用')
    expect(text).toContain('模型配置不完整')
    expect(findButton(wrapper, '生成修订稿').attributes('disabled')).toBeDefined()
  })
})

describe('AssistantDocumentActionDialog 表单校验', () => {
  it('未填住院号时阻止提交并提示请填写住院号', async () => {
    const wrapper = mountDialog({ mode: 'generate' })
    await flushPromises()

    await findButton(wrapper, '开始写初稿').trigger('click')
    await flushPromises()

    expect(ElMessage.warning).toHaveBeenCalledWith('请填写住院号')
    expect(api.createDocumentGenerationTask).not.toHaveBeenCalled()
    expect(dialogText(wrapper)).toContain('请填写住院号')
  })

  it('quality 未选文书时阻止提交并提示请选择要检查的文书', async () => {
    api.listDocuments.mockResolvedValue({ documents: docsFixture })
    const wrapper = mountDialog({ mode: 'quality', initialEncounterNo: 'ENC_001' })
    await flushPromises()

    await findButton(wrapper, '开始检查').trigger('click')
    await flushPromises()

    expect(ElMessage.warning).toHaveBeenCalledWith('请选择要检查的文书')
    expect(api.createQualityRun).not.toHaveBeenCalled()
    expect(dialogText(wrapper)).toContain('请选择要检查的文书')
  })

  it('未填住院号时点击读取患者文书不请求接口并提示', async () => {
    const wrapper = mountDialog({ mode: 'quality' })
    await flushPromises()

    await findButton(wrapper, '读取患者文书').trigger('click')
    await flushPromises()

    const dialog = wrapper.find('.test-dialog')
    expect(api.listDocuments).not.toHaveBeenCalled()
    expect(dialog.text()).toContain('请填写住院号')
  })
})
