import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElSelect } from 'element-plus'

vi.mock('@/api/caseAssistant', () => ({
  updateCase: vi.fn()
}))

import { updateCase } from '@/api/caseAssistant'
import CaseProfileDialog from '@/views/case-assistant/components/CaseProfileDialog.vue'

function makeCase(version, overrides = {}) {
  return {
    case_no: 'CASE_1',
    patient_id: 'P10001',
    version,
    profile: {
      display_name: '张明',
      gender: 'MALE',
      age: 40,
      identity_no: '',
      contact: '111',
      allergies: [],
      chronic_diseases: [],
      past_history: '',
      personal_history: '',
      family_history: '',
      immunizations: [],
      history_summary: '',
      ...(overrides.profile || {})
    },
    field_states: {
      display_name: 'AVAILABLE',
      gender: 'AVAILABLE',
      age: 'AVAILABLE',
      identity_no: 'NOT_PROVIDED',
      contact: 'AVAILABLE',
      allergies: 'NOT_PROVIDED',
      chronic_diseases: 'NOT_PROVIDED',
      past_history: 'NOT_PROVIDED',
      personal_history: 'NOT_PROVIDED',
      family_history: 'NOT_PROVIDED',
      immunizations: 'NOT_PROVIDED',
      history_summary: 'NOT_PROVIDED',
      ...(overrides.field_states || {})
    }
  }
}

function formItem(wrapper, labelText) {
  return wrapper.findAll('.el-form-item').find((item) => item.find('.el-form-item__label').text().includes(labelText))
}

function mountDialog(caseData) {
  return mount(CaseProfileDialog, {
    props: { modelValue: true, caseData },
    global: { plugins: [ElementPlus] }
  })
}

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

describe('病案资料编辑：冲突后不覆盖他人修改', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ElMessage.warning.mockClear()
    updateCase.mockResolvedValue({ inpatient_case: makeCase(3) })
  })

  it('只提交用户实际修改过的字段，刷新后保留他人对未修改字段的更新', async () => {
    const wrapper = mountDialog(makeCase(1))
    await flushPromises()

    // 用户只改姓名
    const nameItem = formItem(wrapper, '姓名')
    await nameItem.find('input').setValue('张明改')
    await findButton(wrapper, '保存病案资料').trigger('click')
    await flushPromises()

    expect(updateCase).toHaveBeenCalledTimes(1)
    expect(updateCase.mock.calls[0][1]).toMatchObject({
      expected_version: 1,
      changed_fields: ['display_name']
    })
    wrapper.unmount()

    // 409 冲突场景：用户改姓名，另一位医生同时改了联系方式
    updateCase.mockClear()
    updateCase.mockRejectedValueOnce(Object.assign(new Error('病案版本已变化'), { code: 40901 }))
    const conflictWrapper = mountDialog(makeCase(1))
    await flushPromises()
    await formItem(conflictWrapper, '姓名').find('input').setValue('张明改')
    await findButton(conflictWrapper, '保存病案资料').trigger('click')
    await flushPromises()
    expect(conflictWrapper.text()).toContain('病案版本已变化')

    // 父组件刷新后传入 v2：联系方式已被其他医生改为 222
    await conflictWrapper.setProps({
      caseData: makeCase(2, { profile: { display_name: '张明', contact: '222' } })
    })
    await flushPromises()
    expect(conflictWrapper.text()).toContain('已加载最新病案版本 v2')

    updateCase.mockResolvedValueOnce({ inpatient_case: makeCase(3) })
    await findButton(conflictWrapper, '保存病案资料').trigger('click')
    await flushPromises()

    expect(updateCase).toHaveBeenCalledTimes(2)
    const payload = updateCase.mock.calls[1][1]
    expect(payload.expected_version).toBe(2)
    expect(payload.changed_fields).toEqual(['display_name'])
    expect(payload.profile.display_name).toBe('张明改')
    // 未修改的联系方式应保留最新值 222，而不是把旧表单值 111 写回
    expect(payload.profile.contact).toBe('222')
    expect(payload.changed_fields).not.toContain('contact')
  }, 30000)

  it('保留来源未提供状态、未修改列表或状态时不会误提交', async () => {
    const wrapper = mountDialog(makeCase(1))
    await flushPromises()
    // 未做修改直接保存，不应发出请求
    await findButton(wrapper, '保存病案资料').trigger('click')
    await flushPromises()
    expect(updateCase).not.toHaveBeenCalled()
    expect(ElMessage.warning).toHaveBeenCalledWith('没有修改任何字段')
  }, 30000)

  it('历史中文性别“男/女”保存时规范化为英文枚举并写回病案', async () => {
    updateCase.mockResolvedValueOnce({ inpatient_case: makeCase(2, { profile: { gender: 'MALE' } }) })
    const wrapper = mountDialog(makeCase(1, {
      profile: { gender: '男' },
      field_states: { gender: 'AVAILABLE' }
    }))
    await flushPromises()
    await findButton(wrapper, '保存病案资料').trigger('click')
    await flushPromises()

    expect(updateCase).toHaveBeenCalledTimes(1)
    const payload = updateCase.mock.calls[0][1]
    expect(payload.expected_version).toBe(1)
    expect(payload.changed_fields).toEqual(['gender'])
    expect(payload.profile.gender).toBe('MALE')
    expect(payload.field_states.gender).toBe('AVAILABLE')
  }, 30000)

  it('列表字段选择“明确为无”时忽略并清空文本残留，提交 [] + KNOWN_NONE', async () => {
    updateCase.mockResolvedValueOnce({
      inpatient_case: makeCase(2, {
        profile: { allergies: [] },
        field_states: { allergies: 'KNOWN_NONE' }
      })
    })
    const wrapper = mountDialog(makeCase(1, {
      profile: { allergies: ['青霉素'] },
      field_states: { allergies: 'AVAILABLE' }
    }))
    await flushPromises()

    const allergyItem = formItem(wrapper, '过敏史')
    const textarea = allergyItem.find('textarea')
    expect(textarea.element.value).toBe('青霉素')

    const stateSelect = allergyItem.findComponent(ElSelect)
    stateSelect.vm.$emit('update:modelValue', 'KNOWN_NONE')
    stateSelect.vm.$emit('change', 'KNOWN_NONE')
    await flushPromises()

    expect(stateSelect.props('modelValue')).toBe('KNOWN_NONE')
    expect(textarea.element.value).toBe('')
    expect(allergyItem.text()).toContain('保存时忽略并清空上方文本')

    // 即使保存前文本框中又出现残留文本，也不能把“明确为无”反转成 AVAILABLE
    await textarea.setValue('残留文本')
    await findButton(wrapper, '保存病案资料').trigger('click')
    await flushPromises()

    expect(updateCase).toHaveBeenCalledTimes(1)
    const payload = updateCase.mock.calls[0][1]
    expect(payload.changed_fields).toEqual(['allergies'])
    expect(payload.profile.allergies).toEqual([])
    expect(payload.field_states.allergies).toBe('KNOWN_NONE')
    expect(textarea.element.value).toBe('')
  }, 30000)

  it('保存请求期间禁用所有输入控件，防止成功关闭后修改丢失', async () => {
    let resolveSave
    updateCase.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSave = resolve })
    )
    const wrapper = mountDialog(makeCase(1))
    await flushPromises()

    await formItem(wrapper, '姓名').find('input').setValue('张明改')
    await findButton(wrapper, '保存病案资料').trigger('click')
    await flushPromises()

    const controls = wrapper.findAll('.el-dialog input, .el-dialog textarea')
    expect(controls.length).toBeGreaterThan(0)
    controls.forEach((control) => {
      expect(control.attributes('disabled')).toBeDefined()
    })
    const selects = wrapper.findAllComponents(ElSelect)
    expect(selects.length).toBeGreaterThan(0)
    selects.forEach((select) => {
      expect(select.props('disabled')).toBe(true)
    })

    resolveSave({ inpatient_case: makeCase(2) })
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
  }, 30000)
})
