import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const stub = { default: { template: '<div />' } }

describe('联合工作台模式与病历助手路由兼容', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('VITE_DOCTOR_API_MODE', 'unified')
    sessionStorage.clear()
    localStorage.clear()
    vi.doMock('@/views/doctor/LoginView.vue', () => stub)
    vi.doMock('@/views/doctor/UnifiedLayout.vue', () => stub)
    vi.doMock('@/views/doctor/WorkbenchUnified.vue', () => stub)
    vi.doMock('@/views/case-assistant/CaseAssistantLoginView.vue', () => stub)
    vi.doMock('@/views/case-assistant/CaseAssistantLayout.vue', () => stub)
    vi.doMock('@/views/case-assistant/CaseList.vue', () => stub)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.doUnmock('@/views/doctor/LoginView.vue')
    vi.doUnmock('@/views/doctor/UnifiedLayout.vue')
    vi.doUnmock('@/views/doctor/WorkbenchUnified.vue')
    vi.doUnmock('@/views/case-assistant/CaseAssistantLoginView.vue')
    vi.doUnmock('@/views/case-assistant/CaseAssistantLayout.vue')
    vi.doUnmock('@/views/case-assistant/CaseList.vue')
  })

  it('统一模式下工作台跳转统一 /login，病历助手仍跳独立登录页', async () => {
    const { default: router } = await import('@/router')
    const online = await import('@/api/online')
    const gateway = await import('@/api/caseAssistantGateway')
    expect(online.unified).toBe(true)
    expect(gateway.doctorTokenKey).toBe(online.tokenKey)

    await router.push('/workbench')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.next).toBe('/workbench')

    await router.push('/case-assistant/cases')
    expect(router.currentRoute.value.path).toBe('/case-assistant/login')
    expect(router.currentRoute.value.query.next).toBe('/case-assistant/cases')
  })

  it('统一模式只认 sessionStorage 医生令牌，并可与病历助手共用', async () => {
    const { default: router } = await import('@/router')
    const { tokenKey } = await import('@/api/online')

    // 旧门诊 localStorage.token 在统一模式下不构成登录态
    localStorage.setItem('token', 'legacy-token')
    await router.push('/workbench')
    expect(router.currentRoute.value.path).toBe('/login')

    sessionStorage.setItem(tokenKey, 'unified-doctor-token')
    await router.push('/workbench')
    expect(router.currentRoute.value.path).toBe('/workbench')

    await router.push('/case-assistant/cases')
    expect(router.currentRoute.value.path).toBe('/case-assistant/cases')
  })
})
