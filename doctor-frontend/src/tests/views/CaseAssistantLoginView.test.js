import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage } from 'element-plus'

const mockRoute = { query: {} }
const mockReplace = vi.fn()
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => ({ replace: mockReplace })
}))

const mockDoctorLogin = vi.fn()
vi.mock('@/api/caseAssistant', () => ({
  doctorLogin: (...args) => mockDoctorLogin(...args),
  getDoctorMe: vi.fn()
}))

import CaseAssistantLoginView from '@/views/case-assistant/CaseAssistantLoginView.vue'
import { doctorProfileKey, doctorTokenKey } from '@/api/caseAssistantGateway'

async function mountLogin() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(CaseAssistantLoginView, {
    global: { plugins: [pinia, ElementPlus] }
  })
  await flushPromises()
  return wrapper
}

async function fillAndSubmit(wrapper, username = 'doc_zhang', password = '123456') {
  await wrapper.find('input[type="text"]').setValue(username)
  await wrapper.find('input[type="password"]').setValue(password)
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

describe('病历助手登录页', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    mockReplace.mockReset()
    mockDoctorLogin.mockReset()
    mockRoute.query = {}
  })

  it('使用统一网关医生账号登录并保存医生令牌', async () => {
    mockDoctorLogin.mockResolvedValue({
      doctor_token: 'doctor-jwt',
      doctor: { doctor_id: 'DOC_001', name: '张文远', department: '全科/呼吸内科' }
    })
    const wrapper = await mountLogin()

    await fillAndSubmit(wrapper)

    expect(mockDoctorLogin).toHaveBeenCalledWith({ username: 'doc_zhang', password: '123456' })
    expect(sessionStorage.getItem(doctorTokenKey)).toBe('doctor-jwt')
    expect(JSON.parse(sessionStorage.getItem(doctorProfileKey)).doctor_id).toBe('DOC_001')
    expect(mockReplace).toHaveBeenCalledWith('/case-assistant/cases')
    expect(ElMessage.success).toHaveBeenCalled()
  })

  it('登录后回到白名单内的 next 地址', async () => {
    mockRoute.query = { next: '/case-assistant/cases/CASE_2026' }
    mockDoctorLogin.mockResolvedValue({
      doctor_token: 'doctor-jwt',
      doctor: { doctor_id: 'DOC_001', name: '张文远' }
    })
    const wrapper = await mountLogin()

    await fillAndSubmit(wrapper)

    expect(mockReplace).toHaveBeenCalledWith('/case-assistant/cases/CASE_2026')
  })

  it('登录后保留病历助手已注册子路由的 next（含查询参数与子路径）', async () => {
    const nextPaths = [
      '/case-assistant/cases?patient_id=P10001',
      '/case-assistant/admissions?case_no=CASE_1',
      '/case-assistant/agent-tasks?state=CREATED',
      '/case-assistant/notifications',
      '/case-assistant/encounters/ENC_1?tab=clinical',
      '/case-assistant/encounters/ENC_1/documents/DOC_1',
      '/case-assistant/archives?case_no=CASE_1',
      '/case-assistant/statistics?from_ms=1&to_ms=2'
    ]
    mockDoctorLogin.mockResolvedValue({
      doctor_token: 'doctor-jwt',
      doctor: { doctor_id: 'DOC_001', name: '张文远' }
    })
    for (const next of nextPaths) {
      mockReplace.mockReset()
      mockRoute.query = { next }
      const wrapper = await mountLogin()
      await fillAndSubmit(wrapper)
      expect(mockReplace).toHaveBeenCalledWith(next)
      wrapper.unmount()
    }
  })

  it('不会跳到病历助手以外的 next 地址', async () => {
    mockRoute.query = { next: 'https://example.com/steal' }
    mockDoctorLogin.mockResolvedValue({
      doctor_token: 'doctor-jwt',
      doctor: { doctor_id: 'DOC_001', name: '张文远' }
    })
    const wrapper = await mountLogin()

    await fillAndSubmit(wrapper)

    expect(mockReplace).toHaveBeenCalledWith('/case-assistant/cases')
  })

  it('拒绝非白名单路径与带目录穿越的 next 地址', async () => {
    const illegalPaths = [
      '/case-assistant/login',
      '/case-assistant/admissions-evil',
      '/case-assistant/cases/../login',
      '//example.com/case-assistant/admissions',
      'https://example.com/case-assistant/agent-tasks'
    ]
    mockDoctorLogin.mockResolvedValue({
      doctor_token: 'doctor-jwt',
      doctor: { doctor_id: 'DOC_001', name: '张文远' }
    })
    for (const next of illegalPaths) {
      mockReplace.mockReset()
      mockRoute.query = { next }
      const wrapper = await mountLogin()
      await fillAndSubmit(wrapper)
      expect(mockReplace).toHaveBeenCalledWith('/case-assistant/cases')
      wrapper.unmount()
    }
  })

  it('登录失败时显示错误且不保存令牌', async () => {
    mockDoctorLogin.mockRejectedValue(Object.assign(new Error('医生工号或密码错误，请重新输入'), { code: 40101 }))
    const wrapper = await mountLogin()

    await fillAndSubmit(wrapper, 'doc_zhang', 'wrong')

    expect(sessionStorage.getItem(doctorTokenKey)).toBeNull()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(ElMessage.error).toHaveBeenCalledWith('医生工号或密码错误，请重新输入')
  })

  it('未填写工号时不发起登录请求', async () => {
    const wrapper = await mountLogin()
    await wrapper.find('input[type="password"]').setValue('123456')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(mockDoctorLogin).not.toHaveBeenCalled()
    expect(ElMessage.warning).toHaveBeenCalledWith('请输入医生工号')
  })

  it('登录页文案面向医生，不再出现网关/旧门诊/病例助手等工程化措辞', async () => {
    const wrapper = await mountLogin()
    const text = wrapper.text()
    expect(text).toContain('病历助手 · 医生登录')
    expect(text).toContain('使用医生账号登录病历助手')
    expect(text).toContain('如登录过期或提示无权访问，请重新登录；仍无法登录请联系信息科或管理员。')
    expect(text).not.toContain('CASE ASSISTANT')
    expect(text).not.toContain('INPATIENT RECORDS')
    expect(text).not.toContain('统一网关')
    expect(text).not.toContain('旧门诊')
    expect(text).not.toContain('病例助手')
    expect(text).not.toContain('后端网关')
  })
})
