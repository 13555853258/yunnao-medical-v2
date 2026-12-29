import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElDatePicker, ElMessageBox } from 'element-plus'

vi.mock('@/api/medicalRecordAdmin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/medicalRecordAdmin')>()
  return {
    ...actual,
    upsertDoctorWardAssignment: vi.fn(),
    upsertDoctorPatientGrant: vi.fn(),
  }
})

import * as api from '@/api/medicalRecordAdmin'
import InpatientAdminView from '@/views/InpatientAdminView.vue'

function findSection(wrapper: ReturnType<typeof mount>, keyword: string) {
  const section = wrapper.findAll('section.card').find(item => item.text().includes(keyword))
  if (!section) throw new Error(`找不到区域：${keyword}`)
  return section
}

function findFormInput(section: ReturnType<typeof findSection>, label: string) {
  const item = section.findAll('.el-form-item').find((formItem) => {
    const labelEl = formItem.find('.el-form-item__label')
    return labelEl.exists() && labelEl.text().trim() === label
  })
  if (!item) throw new Error(`找不到表单项：${label}`)
  const field = item.find('input, textarea')
  if (!field.exists()) throw new Error(`表单项没有输入控件：${label}`)
  return field
}

describe('住院管理页面', () => {
  beforeAll(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
  })

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
    vi.mocked(api.upsertDoctorWardAssignment).mockResolvedValue({ assignment: { doctor_id: 'DOC_001', ward_id: 'WARD_DEMO_01' } })
    vi.mocked(api.upsertDoctorPatientGrant).mockResolvedValue({ target_doctor_id: 'DOC_001', patient_id: 'P10001', active: true })
  })

  it('管理令牌仅保存在页面内存，填写后可提交病区/患者授权', async () => {
    const wrapper = mount(InpatientAdminView, { global: { plugins: [ElementPlus] } })
    expect(wrapper.text()).toContain('尚未填写管理令牌')
    const saveWard = wrapper.findAll('button').find(button => button.text().trim() === '保存病区授权')!
    expect(saveWard.attributes('disabled')).toBeDefined()

    const tokenInput = wrapper.find('.token-row input')
    await tokenInput.setValue('ops-secret')
    expect(wrapper.text()).toContain('已填写管理令牌')
    expect(localStorage.length).toBe(0)

    const wardSection = findSection(wrapper, '医生-病区授权')
    await findFormInput(wardSection, '目标医生 ID（必填）').setValue('DOC_001')
    await findFormInput(wardSection, '病区 ID（必填）').setValue('WARD_DEMO_01')
    await findFormInput(wardSection, '授权原因（必填）').setValue('开通呼吸内科病区')
    await wardSection.findAll('button').find(button => button.text().trim() === '保存病区授权')!.trigger('click')
    await flushPromises()

    expect(api.upsertDoctorWardAssignment).toHaveBeenCalledTimes(1)
    const [token, payload, requestId] = vi.mocked(api.upsertDoctorWardAssignment).mock.calls[0]
    expect(token).toBe('ops-secret')
    expect(payload).toMatchObject({
      target_doctor_id: 'DOC_001',
      ward_id: 'WARD_DEMO_01',
      assignment_role: 'ATTENDING',
      active: true,
      reason: '开通呼吸内科病区',
    })
    expect(requestId).toBeTruthy()
    expect(wardSection.text()).toContain('医生-病区授权已保存')

    const patientSection = findSection(wrapper, '医生-患者授权')
    await findFormInput(patientSection, '目标医生 ID（必填）').setValue('DOC_001')
    await findFormInput(patientSection, '患者 ID（必填）').setValue('P10001')
    await findFormInput(patientSection, '授权原因（必填）').setValue('患者随访授权')
    await patientSection.findAll('button').find(button => button.text().trim() === '保存患者授权')!.trigger('click')
    await flushPromises()
    expect(api.upsertDoctorPatientGrant).toHaveBeenCalledWith(
      'ops-secret',
      expect.objectContaining({ target_doctor_id: 'DOC_001', patient_id: 'P10001', active: true, reason: '患者随访授权' }),
      expect.any(String)
    )
    expect(patientSection.text()).toContain('医生-患者授权已保存')
  }, 20000)

  it('页面只保留医生-病区/患者授权两个表单和一处令牌输入，不包含已下线的归档索引重建入口', async () => {
    const wrapper = mount(InpatientAdminView, { global: { plugins: [ElementPlus] } })
    expect(wrapper.find('h1').text()).toBe('住院管理')
    expect(wrapper.findAll('.token-row')).toHaveLength(1)
    expect(wrapper.findAll('.token-row input')).toHaveLength(1)

    const authCards = wrapper.findAll('.grid > section.card')
    expect(authCards).toHaveLength(2)
    expect(authCards[0].text()).toContain('医生-病区授权')
    expect(authCards[1].text()).toContain('医生-患者授权')
    expect(wrapper.text()).not.toContain('归档检索')
    expect(wrapper.text()).not.toContain('重建索引')
    expect(wrapper.text()).not.toContain('运维 / 调试')
    expect(wrapper.findAll('.debug-card')).toHaveLength(0)

    const saveWard = wrapper.findAll('button').find(button => button.text().trim() === '保存病区授权')!
    const savePatient = wrapper.findAll('button').find(button => button.text().trim() === '保存患者授权')!
    expect(saveWard.attributes('disabled')).toBeDefined()
    expect(savePatient.attributes('disabled')).toBeDefined()
    await wrapper.find('.token-row input').setValue('ops-secret')
    expect(saveWard.attributes('disabled')).toBeUndefined()
    expect(savePatient.attributes('disabled')).toBeUndefined()
    expect(localStorage.length).toBe(0)
    wrapper.unmount()
  }, 20000)

  it('填写校验失败时不调用管理接口', async () => {
    const wrapper = mount(InpatientAdminView, { global: { plugins: [ElementPlus] } })
    await wrapper.find('.token-row input').setValue('ops-secret')
    const wardSection = findSection(wrapper, '医生-病区授权')
    await wardSection.findAll('button').find(button => button.text().trim() === '保存病区授权')!.trigger('click')
    await flushPromises()
    expect(api.upsertDoctorWardAssignment).not.toHaveBeenCalled()
    expect(wardSection.text()).toContain('请填写目标医生 ID 和病区 ID')

    await findFormInput(wardSection, '目标医生 ID（必填）').setValue('DOC_001')
    await findFormInput(wardSection, '病区 ID（必填）').setValue('WARD_DEMO_01')
    await wardSection.findAll('button').find(button => button.text().trim() === '保存病区授权')!.trigger('click')
    await flushPromises()
    expect(api.upsertDoctorWardAssignment).not.toHaveBeenCalled()
    expect(wardSection.text()).toContain('请填写授权原因')
  }, 20000)

  it('接口失败后重试复用同一请求编号', async () => {
    vi.mocked(api.upsertDoctorPatientGrant)
      .mockRejectedValueOnce(new Error('无法连接管理网关'))
      .mockResolvedValueOnce({ active: true })
    const wrapper = mount(InpatientAdminView, { global: { plugins: [ElementPlus] } })
    await wrapper.find('.token-row input').setValue('ops-secret')
    const patientSection = findSection(wrapper, '医生-患者授权')
    await findFormInput(patientSection, '目标医生 ID（必填）').setValue('DOC_001')
    await findFormInput(patientSection, '患者 ID（必填）').setValue('P10001')
    await findFormInput(patientSection, '授权原因（必填）').setValue('授权')
    const button = patientSection.findAll('button').find(item => item.text().trim() === '保存患者授权')!
    await button.trigger('click')
    await flushPromises()
    expect(patientSection.text()).toContain('无法连接管理网关')
    await button.trigger('click')
    await flushPromises()
    expect(api.upsertDoctorPatientGrant).toHaveBeenCalledTimes(2)
    const firstId = vi.mocked(api.upsertDoctorPatientGrant).mock.calls[0][2]
    const secondId = vi.mocked(api.upsertDoctorPatientGrant).mock.calls[1][2]
    expect(firstId).toBeTruthy()
    expect(secondId).toBe(firstId)
  }, 20000)

  it('失败后修改表单生成新请求编号；清空令牌清理结果与编号，切换令牌后同载荷不复用旧编号', async () => {
    vi.mocked(api.upsertDoctorPatientGrant)
      .mockRejectedValueOnce(new Error('网关暂时不可用'))
      .mockRejectedValueOnce(new Error('网关暂时不可用'))
      .mockResolvedValueOnce({ active: true })
    const wrapper = mount(InpatientAdminView, { global: { plugins: [ElementPlus] } })
    const tokenInput = wrapper.find('.token-row input')
    await tokenInput.setValue('ops-secret')
    const patientSection = findSection(wrapper, '医生-患者授权')
    await findFormInput(patientSection, '目标医生 ID（必填）').setValue('DOC_001')
    await findFormInput(patientSection, '患者 ID（必填）').setValue('P10001')
    await findFormInput(patientSection, '授权原因（必填）').setValue('授权')
    const button = patientSection.findAll('button').find(item => item.text().trim() === '保存患者授权')!
    await button.trigger('click')
    await flushPromises()
    expect(patientSection.text()).toContain('网关暂时不可用')
    const firstId = vi.mocked(api.upsertDoctorPatientGrant).mock.calls[0][2]

    await findFormInput(patientSection, '授权原因（必填）').setValue('授权-调整')
    await button.trigger('click')
    await flushPromises()
    const secondId = vi.mocked(api.upsertDoctorPatientGrant).mock.calls[1][2]
    expect(secondId).not.toBe(firstId)

    await tokenInput.setValue('')
    await flushPromises()
    expect(patientSection.text()).not.toContain('网关暂时不可用')
    expect(tokenInput.element).toHaveProperty('value', '')

    await tokenInput.setValue('other-token')
    await flushPromises()
    await button.trigger('click')
    await flushPromises()
    const thirdId = vi.mocked(api.upsertDoctorPatientGrant).mock.calls[2][2]
    expect(thirdId).not.toBe(secondId)
    expect(patientSection.text()).toContain('医生-患者授权已保存')
    wrapper.unmount()
  }, 20000)

  it('医生-病区授权：填写过去生效时间时已过去的失效时间仍被拦截，未来有效期可提交', async () => {
    const wrapper = mount(InpatientAdminView, { global: { plugins: [ElementPlus] } })
    await wrapper.find('.token-row input').setValue('ops-secret')
    const wardSection = findSection(wrapper, '医生-病区授权')
    await findFormInput(wardSection, '目标医生 ID（必填）').setValue('DOC_001')
    await findFormInput(wardSection, '病区 ID（必填）').setValue('WARD_DEMO_01')
    await findFormInput(wardSection, '授权原因（必填）').setValue('开通病区')
    const pickers = wrapper.findAllComponents(ElDatePicker)
    const now = Date.now()
    pickers[0].vm.$emit('update:modelValue', new Date(now - 7200000))
    pickers[1].vm.$emit('update:modelValue', new Date(now - 3600000))
    await flushPromises()
    await wardSection.findAll('button').find(button => button.text().trim() === '保存病区授权')!.trigger('click')
    await flushPromises()
    expect(api.upsertDoctorWardAssignment).not.toHaveBeenCalled()
    expect(wardSection.text()).toContain('失效时间必须晚于当前时间')

    pickers[0].vm.$emit('update:modelValue', new Date(Date.now() - 60000))
    pickers[1].vm.$emit('update:modelValue', new Date(Date.now() + 86400000))
    await flushPromises()
    await wardSection.findAll('button').find(button => button.text().trim() === '保存病区授权')!.trigger('click')
    await flushPromises()
    expect(api.upsertDoctorWardAssignment).toHaveBeenCalledTimes(1)
    const payload = vi.mocked(api.upsertDoctorWardAssignment).mock.calls[0][1]
    expect(payload.valid_from_ms).toBeGreaterThan(0)
    expect(payload.valid_until_ms).toBeGreaterThan(Date.now())
    expect(wardSection.text()).toContain('医生-病区授权已保存')
    wrapper.unmount()
  }, 20000)

  it('接口超时拒绝后展示错误并释放按钮 busy 状态', async () => {
    vi.mocked(api.upsertDoctorWardAssignment).mockRejectedValueOnce(
      new api.AdminRequestError('请求超时，请稍后重试', { code: 50401, status: 504, requestId: 'timeout-1' })
    )
    const wrapper = mount(InpatientAdminView, { global: { plugins: [ElementPlus] } })
    await wrapper.find('.token-row input').setValue('ops-secret')
    const wardSection = findSection(wrapper, '医生-病区授权')
    await findFormInput(wardSection, '目标医生 ID（必填）').setValue('DOC_001')
    await findFormInput(wardSection, '病区 ID（必填）').setValue('WARD_DEMO_01')
    await findFormInput(wardSection, '授权原因（必填）').setValue('开通病区')
    const button = wardSection.findAll('button').find(item => item.text().trim() === '保存病区授权')!
    await button.trigger('click')
    await flushPromises()
    expect(wardSection.text()).toContain('请求超时，请稍后重试')
    expect(button.classes()).not.toContain('is-loading')
    expect(button.attributes('disabled')).toBeUndefined()
    // 同载荷重试时复用同一超时请求编号
    vi.mocked(api.upsertDoctorWardAssignment).mockResolvedValueOnce({ assignment: { doctor_id: 'DOC_001' } })
    await button.trigger('click')
    await flushPromises()
    const calls = vi.mocked(api.upsertDoctorWardAssignment).mock.calls
    expect(calls[1][2]).toBe(calls[0][2])
    wrapper.unmount()
  }, 20000)
})
