import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage } from 'element-plus'

const mockRouter = { push: vi.fn(), replace: vi.fn() }
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/case-assistant/cases', fullPath: '/case-assistant/cases', query: {} }),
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

function mountComponent(status, documents = []) {
  api.listDocuments.mockResolvedValue({ documents })
  api.listDocumentTemplates.mockResolvedValue({ templates: [] })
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

    expect(findButton(wrapper, '新建人工文书草稿').attributes('disabled')).toBeUndefined()
    expect(findButton(wrapper, 'AI 生成文书草稿').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('仅可人工补建缺失的出院小结')
    expect(wrapper.text()).toContain('不能新建其他类型文书或发起 AI 生成')

    await findButton(wrapper, '新建人工文书草稿').trigger('click')
    await flushPromises()

    const dialog = wrapper.find('.test-dialog')
    expect(dialog.exists()).toBe(true)
    expect(dialog.text()).toContain('当前页已有出院小结时会优先打开')
    expect(dialog.text()).toContain('分页未展示，服务端会拦截重复创建')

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

    await findButton(wrapper, '新建人工文书草稿').trigger('click')
    await flushPromises()

    expect(wrapper.find('.test-dialog').exists()).toBe(false)
    expect(api.createDocumentDraft).not.toHaveBeenCalled()
    expect(ElMessage.info).toHaveBeenCalledWith('该住院周期已有出院小结，已为您打开已有文书')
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

    await findButton(wrapper, '新建人工文书草稿').trigger('click')
    await flushPromises()
    const dialog = wrapper.find('.test-dialog')
    await findButton(dialog, '创建草稿').trigger('click')
    await flushPromises()

    expect(ElMessage.warning).toHaveBeenCalledWith(
      '该住院周期已有出院小结，不能重复创建。请关闭弹窗并在文书列表或分页中打开已有出院小结'
    )
    expect(ElMessage.error).not.toHaveBeenCalled()
    expect(wrapper.find('.test-dialog').exists()).toBe(true)
  })
})

describe('EncounterDocuments 其他住院状态限制保持不变', () => {
  it('已归档仍禁用人工新建和 AI 生成', async () => {
    const wrapper = mountComponent('ARCHIVED')
    await flushPromises()

    expect(findButton(wrapper, '新建人工文书草稿').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, 'AI 生成文书草稿').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('不能新建人工草稿或发起 AI 生成')
  })

  it('在院人工新建仍默认入院记录并展示全部文书类型', async () => {
    const wrapper = mountComponent('IN_HOSPITAL')
    await flushPromises()

    expect(findButton(wrapper, '新建人工文书草稿').attributes('disabled')).toBeUndefined()
    expect(findButton(wrapper, 'AI 生成文书草稿').attributes('disabled')).toBeUndefined()

    await findButton(wrapper, '新建人工文书草稿').trigger('click')
    await flushPromises()

    const dialog = wrapper.find('.test-dialog')
    const typeSelect = findDraftTypeSelect(dialog)
    expect(typeSelect.attributes('disabled')).toBeUndefined()
    expect(typeSelect.element.value).toBe('ADMISSION_RECORD')
    expect(typeSelect.findAll('option')).toHaveLength(7)
    expect(dialog.text()).not.toContain('待归档住院周期仅可人工补建缺失的出院小结')
  })
})
