import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage } from 'element-plus'

const mockRouter = { push: vi.fn(), replace: vi.fn() }
const mockRoute = { path: '/case-assistant/cases', fullPath: '/case-assistant/cases', query: {} }
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => mockRouter,
  onBeforeRouteLeave: () => {},
  onBeforeRouteUpdate: () => {}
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
import EncounterDocuments from '@/views/case-assistant/components/EncounterDocuments.vue'

const encounterBase = {
  encounter_no: 'ENC_001',
  case_no: 'CASE_001',
  patient_id: 'P10001',
  status: 'DISCHARGED'
}

const dischargeSummary = {
  document_id: 'DOC_SUMMARY',
  encounter_no: 'ENC_001',
  doc_type: 'DISCHARGE_SUMMARY',
  title: '出院小结',
  current_version: 1,
  status: 'DRAFT',
  current: { source_type: 'MANUAL' }
}

const DialogStub = {
  props: ['modelValue'],
  template: '<div v-if="modelValue" class="test-dialog"><slot /><slot name="footer" /></div>'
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

function mountComponent(status, documents = [], templates = []) {
  api.listDocuments.mockResolvedValue({ documents })
  api.listDocumentTemplates.mockResolvedValue({ templates })
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(EncounterDocuments, {
    props: { encounter: { ...encounterBase, status } },
    global: {
      plugins: [pinia, ElementPlus],
      stubs: {
        CaPager: true,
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

function findDraftTypeSelect(dialog) {
  const formItem = dialog.findAll('.el-form-item').find((item) =>
    item.find('.el-form-item__label').text().trim() === '文书类型（必填）'
  )
  if (!formItem) throw new Error('找不到文书类型表单项')
  return formItem.find('select')
}

beforeEach(() => {
  Object.values(api).forEach((fn) => {
    if (typeof fn?.mockReset === 'function') fn.mockReset()
  })
  mockRouter.push.mockReset()
  mockRouter.replace.mockReset()
  mockRoute.query = {}
  vi.mocked(ElMessage.info).mockReset()
  vi.mocked(ElMessage.warning).mockReset()
  vi.mocked(ElMessage.error).mockReset()
  vi.mocked(ElMessage.success).mockReset()
})

afterEach(() => {
  while (mountedWrappers.length) mountedWrappers.pop().unmount()
})

describe('EncounterDocuments 待归档补建出院小结', () => {
  it('待归档仅允许人工创建出院小结，新建时固定展示并默认该类型', async () => {
    api.createDocumentDraft.mockResolvedValue({ document: { document_id: 'DOC_NEW' } })
    const wrapper = mountComponent('DISCHARGED')
    await flushPromises()

    expect(findButton(wrapper, '新建文书草稿').attributes('disabled')).toBeUndefined()
    expect(findButton(wrapper, 'AI 生成文书初稿').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('仅可人工补建缺失的出院小结')
    expect(wrapper.text()).toContain('不能新建其他类型文书或 AI 生成初稿')

    await findButton(wrapper, '新建文书草稿').trigger('click')
    await flushPromises()

    const dialog = wrapper.find('.test-dialog')
    expect(dialog.exists()).toBe(true)
    expect(dialog.text()).toContain('已出院待归档时，只能补建缺失的出院小结')
    expect(dialog.text()).toContain('如果当前页已有出院小结，会优先帮你打开')
    expect(dialog.text()).not.toContain('服务端会拦截重复创建')

    const typeSelect = findDraftTypeSelect(dialog)
    const options = typeSelect.findAll('option')
    expect(options).toHaveLength(1)
    expect(options[0].text()).toBe('出院小结')
    expect(options[0].element.value).toBe('DISCHARGE_SUMMARY')
    expect(typeSelect.element.value).toBe('DISCHARGE_SUMMARY')
    expect(typeSelect.attributes('disabled')).toBeDefined()

    await findButton(dialog, '创建草稿').trigger('click')
    await flushPromises()

    expect(api.createDocumentDraft).toHaveBeenCalledWith(expect.objectContaining({
      encounter_no: 'ENC_001',
      doc_type: 'DISCHARGE_SUMMARY',
      reason: '创建人工文书草稿'
    }))
    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'DOC_NEW' }
    })
  })

  it('当前页已有出院小结时优先打开已有文书，不进入新建弹窗', async () => {
    const wrapper = mountComponent('DISCHARGED', [dischargeSummary])
    await flushPromises()

    await findButton(wrapper, '新建文书草稿').trigger('click')
    await flushPromises()

    expect(wrapper.find('.test-dialog').exists()).toBe(false)
    expect(api.createDocumentDraft).not.toHaveBeenCalled()
    expect(ElMessage.info).toHaveBeenCalledWith('该住院记录已有出院小结，已为您打开已有文书')
    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'DOC_SUMMARY' }
    })
  })

  it('分页未展示已有出院小结时，后端重复拦截会给出明确提示', async () => {
    api.createDocumentDraft.mockRejectedValue({
      code: 40901,
      rawMessage: 'document already exists for this encounter and type',
      message: '数据版本已变化，请刷新后重新确认'
    })
    const wrapper = mountComponent('DISCHARGED')
    await flushPromises()

    await findButton(wrapper, '新建文书草稿').trigger('click')
    await flushPromises()
    const dialog = wrapper.find('.test-dialog')
    await findButton(dialog, '创建草稿').trigger('click')
    await flushPromises()

    expect(ElMessage.warning).toHaveBeenCalledWith(
      '该住院记录已有出院小结，不能重复创建。请关闭弹窗并在文书列表或分页中打开已有出院小结'
    )
    expect(ElMessage.error).not.toHaveBeenCalled()
    expect(wrapper.find('.test-dialog').exists()).toBe(true)
  })
})

describe('EncounterDocuments AI 生成任务与来源保留', () => {
  const readyTask = {
    task_id: 'TASK_GEN_1',
    encounter_no: 'ENC_001',
    doc_type: 'DAILY_PROGRESS_NOTE',
    status: 'READY',
    result_document_id: 'DOC_RESULT_1',
    result_version_id: 'VER_RESULT_1',
    document_id: 'DOC_LEGACY_IGNORED'
  }

  async function submitGenerationTask(task) {
    api.createDocumentGenerationTask.mockResolvedValue({ task })
    const wrapper = mountComponent('IN_HOSPITAL')
    await flushPromises()
    await findButton(wrapper, 'AI 生成文书初稿').trigger('click')
    await flushPromises()
    const dialog = wrapper.find('.test-dialog')
    await findButton(dialog, '开始生成').trigger('click')
    await flushPromises()
    return wrapper
  }

  it('未选已有文书时提交 create_new_document: true 且不传 document_id', async () => {
    const wrapper = await submitGenerationTask(readyTask)

    expect(api.createDocumentGenerationTask).toHaveBeenCalledWith({
      encounter_no: 'ENC_001',
      doc_type: 'DAILY_PROGRESS_NOTE',
      create_new_document: true,
      clinician_notes: undefined
    })
    expect(api.createDocumentGenerationTask.mock.calls[0][0]).not.toHaveProperty('document_id')
    expect(wrapper.text()).toContain('初稿已生成')
  })

  it('选择已有草稿时展示下一版提示，提交只传 document_id 且不传 create_new_document', async () => {
    const draft = {
      document_id: 'DOC_DAILY_DRAFT',
      encounter_no: 'ENC_001',
      doc_type: 'DAILY_PROGRESS_NOTE',
      title: '今日查房',
      current_version: 1,
      status: 'DRAFT',
      current: { source_type: 'MANUAL' }
    }
    api.createDocumentGenerationTask.mockResolvedValue({
      task: {
        ...readyTask,
        task_id: 'TASK_EXISTING',
        result_document_id: 'DOC_DAILY_DRAFT'
      }
    })
    const wrapper = mountComponent('IN_HOSPITAL', [draft])
    await flushPromises()
    await findButton(wrapper, 'AI 生成文书初稿').trigger('click')
    await flushPromises()
    const dialog = wrapper.find('.test-dialog')
    const formItem = dialog.findAll('.el-form-item').find((item) =>
      item.find('.el-form-item__label').text().trim() === '基于已有文书（可选）'
    )
    expect(formItem).toBeTruthy()
    const select = formItem.find('select')
    expect(select.attributes('placeholder')).toBe('不选则新建一份独立文书；选择后会在该文书上生成下一版')
    expect(select.findAll('option').map((option) => option.element.value)).toEqual(['DOC_DAILY_DRAFT'])

    await select.setValue('DOC_DAILY_DRAFT')
    await flushPromises()
    expect(dialog.text()).toContain('已选择基于《日常病程记录 · 今日查房》生成下一版（第 2 版）')
    expect(dialog.text()).toContain('旧版本保留在版本历史中，但这份文书的当前版本会切换为新版本')

    await findButton(dialog, '开始生成').trigger('click')
    await flushPromises()

    expect(api.createDocumentGenerationTask).toHaveBeenCalledWith({
      encounter_no: 'ENC_001',
      doc_type: 'DAILY_PROGRESS_NOTE',
      document_id: 'DOC_DAILY_DRAFT',
      clinician_notes: undefined
    })
    expect(api.createDocumentGenerationTask.mock.calls[0][0]).not.toHaveProperty('create_new_document')
  })

  it('READY 任务展示中文状态并使用 result_document_id 打开初稿文书', async () => {
    const wrapper = await submitGenerationTask(readyTask)

    expect(wrapper.text()).toContain('初稿已生成')
    expect(wrapper.text()).toContain('AI 已写好初稿并保存为新版本，请核对内容后再检查、提交和签署')
    expect(wrapper.text()).not.toContain('READY')
    expect(wrapper.text()).toContain('VER_RESULT_1')

    const openButton = findButton(wrapper, '打开初稿文书')
    expect(openButton).toBeTruthy()
    await openButton.trigger('click')
    await flushPromises()

    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'DOC_RESULT_1' }
    })
  })

  it('READY 任务缺少结果文书编号时不显示打开按钮', async () => {
    const wrapper = await submitGenerationTask({
      task_id: 'TASK_GEN_2',
      encounter_no: 'ENC_001',
      doc_type: 'DAILY_PROGRESS_NOTE',
      status: 'READY',
      result_document_id: '',
      result_version_id: '',
      document_id: ''
    })

    expect(wrapper.text()).toContain('AI 已写好初稿并保存为新版本，请核对内容后再检查、提交和签署')
    expect(findButton(wrapper, '打开初稿文书')).toBeFalsy()
  })

  it('从归档检索等入口进入住院工作台时，打开文书保留 from 来源参数', async () => {
    mockRoute.query = { tab: 'documents', from: 'archives' }
    const dischargeSummaryWithModel = {
      ...dischargeSummary,
      current: { source_type: 'AI', model_name: 'MedicalModel-Pro' }
    }
    const wrapper = mountComponent('DISCHARGED', [dischargeSummaryWithModel])
    await flushPromises()

    // 来源列不再突出展示模型名：正文只显示来源类型，模型名放在 title 提示中。
    expect(wrapper.text()).not.toContain('模型：MedicalModel-Pro')
    expect(wrapper.find('.doc-source-cell').attributes('title')).toContain('MedicalModel-Pro')
    expect(wrapper.find('.doc-source-cell').text()).toBe('AI 生成')

    const openButton = findButton(wrapper, '打开')
    expect(openButton).toBeTruthy()
    await openButton.trigger('click')
    await flushPromises()

    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'CaseAssistantDocument',
      params: { encounterNo: 'ENC_001', documentId: 'DOC_SUMMARY' },
      query: { from: 'archives' }
    })
  })

  it('新建文书模板章节使用中文临床标题', async () => {
    const wrapper = mountComponent('IN_HOSPITAL', [], [
      {
        template_id: 'TPL_1',
        doc_type: 'ADMISSION_RECORD',
        name: '入院记录模板',
        version: 1,
        due_minutes: 1440,
        published: true,
        sections: ['chief_complaint', 'present_illness', 'physical_exam']
      }
    ])
    await flushPromises()
    await findButton(wrapper, '新建文书草稿').trigger('click')
    await flushPromises()

    const dialog = wrapper.find('.test-dialog')
    expect(dialog.text()).toContain('章节：主诉、现病史、体格检查')
    expect(dialog.text()).not.toContain('chief_complaint')
  })

  it('文书列表以文书类型为主标题、自定义标题为副标题、编号弱化展示', async () => {
    const docs = [
      {
        document_id: 'DOC_CUSTOM',
        encounter_no: 'ENC_001',
        doc_type: 'DAILY_PROGRESS_NOTE',
        title: '今日查房记录',
        current_version: 2,
        status: 'DRAFT',
        occurred_at_ms: 1700000000000,
        updated_at_ms: 1700000500000,
        current: { source_type: 'MANUAL' }
      },
      {
        document_id: 'DOC_SAME_TITLE',
        encounter_no: 'ENC_001',
        doc_type: 'ADMISSION_RECORD',
        title: '入院记录',
        current_version: 1,
        status: 'DRAFT',
        occurred_at_ms: 1700000000000,
        updated_at_ms: 1700000000000,
        current: { source_type: 'MANUAL' }
      }
    ]
    const wrapper = mountComponent('IN_HOSPITAL', docs)
    await flushPromises()

    const headerText = wrapper.find('.el-table__header-wrapper').text()
    expect(headerText).toContain('文书')
    expect(headerText).toContain('状态')
    expect(headerText).toContain('当前版本')
    expect(headerText).toContain('来源')
    expect(headerText).toContain('记录时间 / 最近保存')
    expect(headerText).not.toMatch(/(^|\s)类型(\s|$)/)

    const rows = wrapper.findAll('.el-table__body-wrapper tbody tr')
    expect(rows).toHaveLength(2)
    const customRow = rows[0].text()
    expect(customRow).toContain('日常病程记录')
    expect(customRow).toContain('今日查房记录')
    expect(customRow).toContain('编号 DOC_CUSTOM')
    expect(customRow).not.toContain('今日查房记录 编号')
    expect(customRow).toContain('最近保存')
    expect(customRow).toContain('医生填写')

    // 自定义标题与类型中文名相同时不重复显示副标题。
    const sameTitleRow = rows[1].text()
    expect(sameTitleRow.match(/入院记录/g)).toHaveLength(1)
    expect(sameTitleRow).toContain('编号 DOC_SAME_TITLE')

    // 页面说明使用通俗表述。
    expect(wrapper.text()).toContain('这里管理本次住院的正式文书')
    expect(wrapper.text()).toContain('签署后如需修改，请发起修订')
  })

  it('新建与 AI 初稿弹窗使用通俗短句与字段名称', async () => {
    const wrapper = mountComponent('IN_HOSPITAL')
    await flushPromises()
    expect(wrapper.text()).toContain('不选已有文书时会新建一份独立文书初稿，不会修改已有文书；选择已有文书则在这份文书上生成下一版。')
    await findButton(wrapper, '新建文书草稿').trigger('click')
    await flushPromises()
    let dialog = wrapper.find('.test-dialog')
    expect(dialog.text()).toContain('会按所选文书类型套用模板，创建一个空白草稿')
    expect(dialog.text()).toContain('文书标题（选填，不填就用文书类型名）')
    expect(dialog.text()).toContain('记录时间（选填，默认现在）')

    await findButton(dialog, '取消').trigger('click')
    await flushPromises()
    await findButton(wrapper, 'AI 生成文书初稿').trigger('click')
    await flushPromises()
    dialog = wrapper.find('.test-dialog')
    expect(dialog.text()).toContain('不选已有文书时，AI 会新建一份独立的同类型文书初稿，不会修改已有文书')
    expect(dialog.text()).toContain('如选择了已有草稿，则在该文书上生成下一版')
    expect(dialog.text()).toContain('旧版本保留，但当前版本会切换为新版本')
    expect(dialog.text()).toContain('生成失败不会产生新文书或新版本')
    expect(dialog.text()).not.toContain('不选时系统会自动找同类文书或新建')
    expect(dialog.text()).toContain('想补充给 AI 的要点（选填）')
    expect(dialog.text()).toContain('开始生成')
  })
})

describe('EncounterDocuments 其他住院状态限制保持不变', () => {
  it('已归档仍禁用人工新建和 AI 生成', async () => {
    const wrapper = mountComponent('ARCHIVED')
    await flushPromises()

    expect(findButton(wrapper, '新建文书草稿').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, 'AI 生成文书初稿').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('不能新建文书草稿或 AI 生成初稿')
  })

  it('在院人工新建仍默认入院记录并展示全部文书类型', async () => {
    const wrapper = mountComponent('IN_HOSPITAL')
    await flushPromises()

    expect(findButton(wrapper, '新建文书草稿').attributes('disabled')).toBeUndefined()
    expect(findButton(wrapper, 'AI 生成文书初稿').attributes('disabled')).toBeUndefined()

    await findButton(wrapper, '新建文书草稿').trigger('click')
    await flushPromises()

    const dialog = wrapper.find('.test-dialog')
    const typeSelect = findDraftTypeSelect(dialog)
    expect(typeSelect.attributes('disabled')).toBeUndefined()
    expect(typeSelect.element.value).toBe('ADMISSION_RECORD')
    expect(typeSelect.findAll('option')).toHaveLength(7)
    expect(dialog.text()).not.toContain('待归档住院周期仅可人工补建缺失的出院小结')
  })
})

describe('EncounterDocuments AI 就绪状态与错误提示', () => {
  it('AI 状态明确未就绪时禁用 AI 生成并提示仍可人工新建/编辑文书', async () => {
    api.getAssistantAiStatus.mockResolvedValue({
      document_generation: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: 'openai-compatible', model: '' },
      quality_ai: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: 'openai-compatible-qc', model: '' }
    })
    const wrapper = mountComponent('IN_HOSPITAL')
    await flushPromises()

    expect(api.getAssistantAiStatus).toHaveBeenCalled()
    expect(findButton(wrapper, 'AI 生成文书初稿').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '新建文书草稿').attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).toContain('AI 生成不可用')
    expect(wrapper.text()).toContain('模型未配置或未启用')
    expect(wrapper.text()).toContain('文书草稿')
    expect(wrapper.text()).toContain('配置模型')
  })

  it('配置不完整时提示配置不完整并禁用 AI 生成', async () => {
    api.getAssistantAiStatus.mockResolvedValue({
      document_generation: { enabled: true, ready: false, reason: 'MODEL_CONFIG_INCOMPLETE', provider: 'openai-compatible', model: '' },
      quality_ai: { enabled: true, ready: false, reason: 'MODEL_CONFIG_INCOMPLETE', provider: 'openai-compatible-qc', model: '' }
    })
    const wrapper = mountComponent('IN_HOSPITAL')
    await flushPromises()

    expect(findButton(wrapper, 'AI 生成文书初稿').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('AI 生成不可用')
    expect(wrapper.text()).toContain('模型配置不完整')
  })

  it('AI 状态接口失败时保持 AI 生成按钮可点，不阻塞文书列表', async () => {
    api.getAssistantAiStatus.mockRejectedValueOnce(new Error('ai status unavailable'))
    const wrapper = mountComponent('IN_HOSPITAL')
    await flushPromises()

    expect(findButton(wrapper, 'AI 生成文书初稿').attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).not.toContain('ai status unavailable')
    expect(wrapper.text()).toContain('该住院记录暂无文书')
  })

  it('创建 AI 生成任务失败的 toast 使用中文翻译，不暴露原始英文', async () => {
    api.createDocumentGenerationTask.mockRejectedValueOnce(
      Object.assign(new Error('document model is disabled or not configured'), {
        rawMessage: 'document model is disabled or not configured'
      })
    )
    const wrapper = mountComponent('IN_HOSPITAL')
    await flushPromises()
    await findButton(wrapper, 'AI 生成文书初稿').trigger('click')
    await flushPromises()
    await findButton(wrapper, '开始生成').trigger('click')
    await flushPromises()

    expect(ElMessage.error).toHaveBeenCalled()
    const toast = ElMessage.error.mock.calls.at(-1)[0]
    expect(toast).toContain('AI 模型未配置或已停用')
    expect(toast).not.toMatch(/document model/i)
  })
})

describe('EncounterDocuments 病案首页投影入口', () => {
  it('点击病案首页投影时跳转到住院页病案首页页签而不是普通文书工作区', async () => {
    const homepage = {
      document_id: 'HOME_ENC_001',
      encounter_no: 'ENC_001',
      doc_type: 'HOMEPAGE',
      title: '病案首页',
      current_version: 1,
      status: 'DRAFT',
      current: { source_type: 'HOMEPAGE_PROJECTION' }
    }
    const wrapper = mountComponent('IN_HOSPITAL', [homepage])
    await flushPromises()

    expect(wrapper.text()).toContain('病案首页')
    await findButton(wrapper, '打开').trigger('click')
    await flushPromises()

    expect(mockRouter.push).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'CaseAssistantDocument' }))
    expect(mockRouter.replace).toHaveBeenCalledWith({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_001' },
      query: { tab: 'homepage' }
    })
  })
})
