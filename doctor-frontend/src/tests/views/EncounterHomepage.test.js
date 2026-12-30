import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/caseAssistant'
import EncounterHomepage from '@/views/case-assistant/components/EncounterHomepage.vue'

const encounter = {
  encounter_no: 'ENC_001',
  case_no: 'CASE_001',
  patient_id: 'P10001',
  department: '呼吸内科',
  ward_id: 'WARD_001',
  bed_id: 'BED_001',
  attending_doctor_id: 'DOC_001',
  nursing_level: '二级护理',
  condition_level: '稳定',
  chief_complaint: '发热 2 天',
  admission_diagnosis: '发热待查',
  status: 'IN_HOSPITAL',
  version: 3
}

const homepage = {
  encounter_no: 'ENC_001',
  version: 1,
  status: 'DRAFT',
  fields: {
    patient_id: 'P10001',
    display_name: '张明',
    gender: 'MALE',
    admission_diagnosis: '发热待查',
    department: '呼吸内科',
    ward_id: 'WARD_001',
    attending_doctor_id: 'DOC_001',
    admitted_at_ms: '1700000000000',
    discharged_at_ms: '0',
    outcome: '',
    surgery: '',
    procedures: '',
    prescriptions: '',
    expenses: ''
  },
  field_states: {
    discharge_at_ms: 'MISSING',
    discharged_at_ms: 'MISSING',
    outcome: 'MISSING',
    surgery: 'NOT_CONNECTED',
    procedures: 'NOT_CONNECTED',
    prescriptions: 'NOT_CONNECTED',
    expenses: 'NOT_CONNECTED'
  },
  diagnoses: [],
  generated_at_ms: 1700000000000,
  updated_at_ms: 1700000000000
}

function mountHomepage(encounterData = encounter) {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(EncounterHomepage, {
    props: { encounter: encounterData },
    global: { plugins: [pinia, ElementPlus] }
  })
}

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

function findFormInput(root, label) {
  const item = root.findAll('.el-form-item').find((formItem) => {
    const labelEl = formItem.find('.el-form-item__label')
    return labelEl.exists() && labelEl.text().trim() === label
  })
  if (!item) throw new Error(`找不到表单项：${label}`)
  const field = item.find('input, textarea')
  if (!field.exists()) throw new Error(`表单项没有输入控件：${label}`)
  return field
}

describe('病案首页：未生成时生成与刷新', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => {
      if (typeof fn?.mockReset === 'function') fn.mockReset()
    })
    api.listStandardPackages.mockResolvedValue({ packages: [] })
  })

  it('首次查询 40401 时展示生成入口，可调用 refresh 生成病案首页', async () => {
    api.getHomepage.mockRejectedValueOnce(
      Object.assign(new Error('未找到对应记录，或当前账号无权访问'), { code: 40401 })
    )
    api.refreshHomepage.mockResolvedValue({ homepage })
    const wrapper = mountHomepage()
    await flushPromises()

    expect(wrapper.text()).toContain('尚未生成病案首页')
    expect(wrapper.text()).not.toContain('未找到对应记录')
    const openButton = findButton(wrapper, '从已确认住院数据生成病案首页')
    expect(openButton).toBeTruthy()
    await openButton.trigger('click')
    await flushPromises()

    const reasonInput = wrapper.find('.el-dialog input')
    await reasonInput.setValue('首次生成病案首页')
    await findButton(wrapper, '确认生成').trigger('click')
    await flushPromises()

    expect(api.refreshHomepage).toHaveBeenCalledWith('ENC_001', { reason: '首次生成病案首页' })
    expect(wrapper.text()).toContain('首页状态')
    expect(wrapper.text()).not.toContain('尚未生成病案首页')
  }, 30000)

  it('未出院患者的出院时间 0 不显示为日期', async () => {
    api.getHomepage.mockResolvedValue({ homepage })
    const wrapper = mountHomepage()
    await flushPromises()
    expect(wrapper.text()).toContain('出院时间')
    expect(wrapper.text()).not.toContain('1970-01-01')
  })

  it('首页字段以工号/病区编号展示原始标识，诊断列表逐项展示，提示不含英文枚举', async () => {
    api.getHomepage.mockResolvedValue({
      homepage: {
        ...homepage,
        status: 'CONFIRMED',
        confirmed_by: 'DOC_001',
        confirmed_at_ms: 1700000001000,
        primary_diagnosis: '社区获得性肺炎',
        diagnoses: ['社区获得性肺炎', '高血压']
      }
    })
    const wrapper = mountHomepage()
    await flushPromises()
    const text = wrapper.text()
    expect(text).toContain('医生工号 DOC_001')
    expect(text).toContain('病区编号 WARD_001')
    expect(text).toContain('确认人工号 DOC_001')
    expect(text).toContain('社区获得性肺炎')
    expect(text).toContain('高血压')
    expect(text).not.toContain('NOT_CONNECTED')
    expect(text).not.toContain('MANUAL_IMPORT')
    expect(text).toContain('未接入')
    expect(text).not.toContain('未接入（')
  })

  it('编辑病案首页弹窗用病区编号/主治医生工号标注，且不展示英文状态枚举', async () => {
    api.getHomepage.mockResolvedValue({ homepage })
    api.updateHomepage.mockResolvedValue({ homepage })
    const wrapper = mountHomepage()
    await flushPromises()
    await findButton(wrapper, '编辑首页字段').trigger('click')
    await flushPromises()
    const dialog = wrapper.find('.el-dialog')
    expect(dialog.text()).toContain('病区编号')
    expect(dialog.text()).toContain('主治医生工号')
    expect(dialog.text()).not.toContain('MANUAL_IMPORT')
    expect(dialog.text()).not.toContain('MISSING')
  })

  it('已归档时禁用首页编辑、确认与 ICD 操作并显示只读说明', async () => {
    api.getHomepage.mockResolvedValue({ homepage })
    const wrapper = mountHomepage({ ...encounter, status: 'ARCHIVED' })
    await flushPromises()
    expect(wrapper.text()).toContain('住院病案已归档，病案首页只读')
    expect(findButton(wrapper, '编辑首页字段').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '确认主要诊断与出院诊断').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '从已确认住院数据刷新首页').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '生成编码建议').attributes('disabled')).toBeDefined()
  })

  it.each(['DECEASED', 'TRANSFERRED', 'LEFT_AGAINST_ADVICE'])('终末状态 %s 下首页只读：禁用编辑/确认/刷新且不调用写接口', async (status) => {
    api.getHomepage.mockResolvedValue({ homepage })
    const wrapper = mountHomepage({ ...encounter, status })
    await flushPromises()
    expect(wrapper.text()).toContain('住院记录已关闭')
    expect(wrapper.text()).toContain('病案首页只读')
    const editButton = findButton(wrapper, '编辑首页字段')
    const confirmButton = findButton(wrapper, '确认主要诊断与出院诊断')
    const refreshButton = findButton(wrapper, '从已确认住院数据刷新首页')
    expect(editButton.attributes('disabled')).toBeDefined()
    expect(confirmButton.attributes('disabled')).toBeDefined()
    expect(refreshButton.attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '生成编码建议').attributes('disabled')).toBeDefined()
    await editButton.trigger('click')
    await confirmButton.trigger('click')
    await refreshButton.trigger('click')
    await flushPromises()
    expect(api.updateHomepage).not.toHaveBeenCalled()
    expect(api.confirmHomepage).not.toHaveBeenCalled()
    expect(api.refreshHomepage).not.toHaveBeenCalled()
  })

  it('终末状态且尚未生成首页时禁用生成按钮并显示关闭只读警示', async () => {
    api.getHomepage.mockRejectedValueOnce(
      Object.assign(new Error('未找到对应记录，或当前账号无权访问'), { code: 40401 })
    )
    const wrapper = mountHomepage({ ...encounter, status: 'DECEASED' })
    await flushPromises()
    expect(wrapper.text()).toContain('尚未生成病案首页')
    expect(wrapper.text()).toContain('住院记录已关闭')
    expect(findButton(wrapper, '从已确认住院数据生成病案首页').attributes('disabled')).toBeDefined()
  })

  it('已出院待归档 DISCHARGED 下首页编辑、确认与刷新按钮可用并调用对应接口', async () => {
    const updatedHomepage = {
      ...homepage,
      version: 2,
      fields: { ...homepage.fields, outcome: '治愈' }
    }
    const confirmedHomepage = {
      ...updatedHomepage,
      version: 3,
      status: 'CONFIRMED',
      primary_diagnosis: '社区获得性肺炎',
      diagnoses: ['社区获得性肺炎']
    }
    const refreshedHomepage = { ...confirmedHomepage, version: 4 }
    api.getHomepage.mockResolvedValue({ homepage })
    api.updateHomepage.mockResolvedValue({ homepage: updatedHomepage })
    api.confirmHomepage.mockResolvedValue({ homepage: confirmedHomepage })
    api.refreshHomepage.mockResolvedValue({ homepage: refreshedHomepage })

    const wrapper = mountHomepage({ ...encounter, status: 'DISCHARGED' })
    await flushPromises()
    expect(wrapper.text()).not.toContain('病案首页只读')
    const editButton = findButton(wrapper, '编辑首页字段')
    const confirmButton = findButton(wrapper, '确认主要诊断与出院诊断')
    const refreshButton = findButton(wrapper, '从已确认住院数据刷新首页')
    expect(editButton.attributes('disabled')).toBeUndefined()
    expect(confirmButton.attributes('disabled')).toBeUndefined()
    expect(refreshButton.attributes('disabled')).toBeUndefined()
    expect(findButton(wrapper, '生成编码建议').attributes('disabled')).toBeUndefined()

    await editButton.trigger('click')
    await flushPromises()
    await findFormInput(wrapper, '转归').setValue('治愈')
    await findButton(wrapper, '保存首页修订').trigger('click')
    await flushPromises()
    expect(api.updateHomepage).toHaveBeenCalledWith('ENC_001', expect.objectContaining({
      expected_version: 1,
      fields: { outcome: '治愈' },
      changed_fields: ['outcome']
    }))

    await findButton(wrapper, '确认主要诊断与出院诊断').trigger('click')
    await flushPromises()
    await findFormInput(wrapper, '主要诊断（必填）').setValue('社区获得性肺炎')
    await findFormInput(wrapper, '诊断列表（必填，每行一条，最多 100 条）').setValue('社区获得性肺炎')
    await findButton(wrapper, '确认诊断').trigger('click')
    await flushPromises()
    expect(api.confirmHomepage).toHaveBeenCalledWith('ENC_001', expect.objectContaining({
      expected_version: 2,
      primary_diagnosis: '社区获得性肺炎',
      diagnoses: ['社区获得性肺炎']
    }))

    await findButton(wrapper, '从已确认住院数据刷新首页').trigger('click')
    await flushPromises()
    await findFormInput(wrapper, '刷新原因（必填）').setValue('出院后补充出院时间')
    await findButton(wrapper, '确认刷新').trigger('click')
    await flushPromises()
    expect(api.refreshHomepage).toHaveBeenCalledWith('ENC_001', { reason: '出院后补充出院时间' })
    wrapper.unmount()
  }, 30000)
})
