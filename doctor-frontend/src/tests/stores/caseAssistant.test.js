import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const mockLogin = vi.fn()
const mockGetMe = vi.fn()

vi.mock('@/api/caseAssistant', () => ({
  doctorLogin: (...args) => mockLogin(...args),
  getDoctorMe: (...args) => mockGetMe(...args)
}))

import {
  doctorProfileKey,
  doctorProfileTokenKey,
  doctorTokenKey,
  CASE_ASSISTANT_UNAUTHORIZED_EVENT
} from '@/api/caseAssistantGateway'
import { useCaseAssistantStore } from '@/stores/caseAssistant'

describe('useCaseAssistantStore', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    mockLogin.mockReset()
    mockGetMe.mockReset()
    setActivePinia(createPinia())
  })

  it('登录成功后保存医生令牌与医生资料到 sessionStorage', async () => {
    const doctor = { doctor_id: 'DOC_001', name: '张文远', department: '全科/呼吸内科', title: '主任医师' }
    mockLogin.mockResolvedValue({ doctor_token: 'jwt-token', doctor })

    const store = useCaseAssistantStore()
    await store.login(' doc_zhang ', '123456')

    expect(mockLogin).toHaveBeenCalledWith({ username: 'doc_zhang', password: '123456' })
    expect(sessionStorage.getItem(doctorTokenKey)).toBe('jwt-token')
    expect(JSON.parse(sessionStorage.getItem(doctorProfileKey))).toEqual(doctor)
    expect(store.isAuthenticated).toBe(true)
    expect(store.doctorName).toBe('张文远')
    expect(store.doctorId).toBe('DOC_001')
  })

  it('登录参数缺失时不发请求', async () => {
    const store = useCaseAssistantStore()
    await expect(store.login('', '123456')).rejects.toThrow('请输入医生工号')
    await expect(store.login('doc_zhang', '')).rejects.toThrow('请输入登录密码')
    expect(mockLogin).not.toHaveBeenCalled()
  })

  it('未返回医生令牌时报错且不写入会话', async () => {
    mockLogin.mockResolvedValue({ doctor: { doctor_id: 'DOC_001' } })
    const store = useCaseAssistantStore()
    await expect(store.login('doc_zhang', '123456')).rejects.toThrow('未收到医生登录凭据')
    expect(sessionStorage.getItem(doctorTokenKey)).toBeNull()
  })

  it('退出登录清理医生会话', async () => {
    sessionStorage.setItem(doctorTokenKey, 'token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_001' }))
    const store = useCaseAssistantStore()
    store.logout()
    expect(sessionStorage.getItem(doctorTokenKey)).toBeNull()
    expect(sessionStorage.getItem(doctorProfileKey)).toBeNull()
    expect(store.isAuthenticated).toBe(false)
    expect(store.doctor).toBeNull()
  })

  it('已有令牌但缺少资料时通过 /doctor/me 恢复资料', async () => {
    sessionStorage.setItem(doctorTokenKey, 'existing-token')
    mockGetMe.mockResolvedValue({ doctor: { doctor_id: 'DOC_002', name: '李舒雅' } })
    const store = useCaseAssistantStore()

    const doctor = await store.restoreDoctor()

    expect(doctor.doctor_id).toBe('DOC_002')
    expect(JSON.parse(sessionStorage.getItem(doctorProfileKey))).toEqual({ doctor_id: 'DOC_002', name: '李舒雅' })
    expect(store.doctorName).toBe('李舒雅')
  })

  it('没有令牌时 restoreDoctor 不发请求', async () => {
    const store = useCaseAssistantStore()
    const doctor = await store.restoreDoctor()
    expect(doctor).toBeNull()
    expect(mockGetMe).not.toHaveBeenCalled()
  })

  it('缓存资料与当前令牌不匹配时不展示上一位医生，并重新拉取当前医生', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-b-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_A', name: '医生甲' }))
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-a-token')
    mockGetMe.mockResolvedValue({ doctor: { doctor_id: 'DOC_B', name: '医生乙', department: '全科' } })

    const store = useCaseAssistantStore()
    expect(store.doctorId).toBe('')
    expect(store.doctorName).toBe('医生')

    const doctor = await store.restoreDoctor()
    expect(doctor.doctor_id).toBe('DOC_B')
    expect(mockGetMe).toHaveBeenCalledTimes(1)
    expect(store.doctorId).toBe('DOC_B')
    expect(sessionStorage.getItem(doctorProfileTokenKey)).toBe('doctor-b-token')
    expect(JSON.parse(sessionStorage.getItem(doctorProfileKey)).doctor_id).toBe('DOC_B')
  })

  it('同一 store 切换医生后 restoreDoctor 丢弃旧资料并切换为新医生', async () => {
    sessionStorage.setItem(doctorTokenKey, 'token-a')
    mockGetMe.mockResolvedValueOnce({ doctor: { doctor_id: 'DOC_A', name: '医生甲' } })
    const store = useCaseAssistantStore()
    await store.restoreDoctor()
    expect(store.doctorId).toBe('DOC_A')

    sessionStorage.setItem(doctorTokenKey, 'token-b')
    mockGetMe.mockResolvedValueOnce({ doctor: { doctor_id: 'DOC_B', name: '医生乙' } })
    const doctor = await store.restoreDoctor()
    expect(doctor.doctor_id).toBe('DOC_B')
    expect(store.doctorId).toBe('DOC_B')
    expect(sessionStorage.getItem(doctorProfileTokenKey)).toBe('token-b')
    expect(JSON.parse(sessionStorage.getItem(doctorProfileKey)).doctor_id).toBe('DOC_B')
  })

  it('令牌切换后旧请求晚返回不会覆盖新医生资料', async () => {
    let resolveA
    let resolveB
    mockGetMe
      .mockReturnValueOnce(new Promise((resolve) => { resolveA = resolve }))
      .mockReturnValueOnce(new Promise((resolve) => { resolveB = resolve }))

    sessionStorage.setItem(doctorTokenKey, 'token-a')
    const store = useCaseAssistantStore()
    const pendingA = store.restoreDoctor()
    sessionStorage.setItem(doctorTokenKey, 'token-b')
    const pendingB = store.restoreDoctor()

    resolveB({ doctor: { doctor_id: 'DOC_B', name: '医生乙' } })
    expect((await pendingB).doctor_id).toBe('DOC_B')
    resolveA({ doctor: { doctor_id: 'DOC_A', name: '医生甲' } })
    expect(await pendingA).toBeNull()
    expect(store.doctorId).toBe('DOC_B')
    expect(JSON.parse(sessionStorage.getItem(doctorProfileKey)).doctor_id).toBe('DOC_B')
    expect(sessionStorage.getItem(doctorProfileTokenKey)).toBe('token-b')
  })

  it('监听未授权事件时清空会话并回调', () => {
    sessionStorage.setItem(doctorTokenKey, 'token')
    const store = useCaseAssistantStore()
    const handler = vi.fn()
    const unbind = store.bindUnauthorizedListener(handler)

    window.dispatchEvent(new CustomEvent(CASE_ASSISTANT_UNAUTHORIZED_EVENT, { detail: { path: '/case-assistant/cases' } }))

    expect(sessionStorage.getItem(doctorTokenKey)).toBeNull()
    expect(store.isAuthenticated).toBe(false)
    expect(handler).toHaveBeenCalledTimes(1)

    unbind()
    window.dispatchEvent(new CustomEvent(CASE_ASSISTANT_UNAUTHORIZED_EVENT))
    expect(handler).toHaveBeenCalledTimes(1)
  })
})
