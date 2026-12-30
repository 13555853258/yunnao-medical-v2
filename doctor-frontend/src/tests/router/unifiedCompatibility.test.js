import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const stub = { default: { name: 'StubView', template: '<div />' } }

describe('统一工作台模式与住院管理路由兼容', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('VITE_DOCTOR_API_MODE', 'unified')
    sessionStorage.clear()
    localStorage.clear()
    vi.doMock('@/views/doctor/LoginView.vue', () => stub)
    vi.doMock('@/views/doctor/UnifiedLayout.vue', () => stub)
    vi.doMock('@/views/doctor/WorkbenchUnified.vue', () => stub)
    vi.doMock('@/views/doctor/OutpatientQueue.vue', () => stub)
    vi.doMock('@/views/doctor/OutpatientVisit.vue', () => stub)
    vi.doMock('@/views/doctor/InventoryView.vue', () => stub)
    vi.doMock('@/views/doctor/OnlineConsultView.vue', () => stub)
    vi.doMock('@/views/case-assistant/CaseAssistantLayout.vue', () => ({
      default: { name: 'LayoutStub', template: '<router-view />' }
    }))
    vi.doMock('@/views/case-assistant/InpatientHomeView.vue', () => stub)
    vi.doMock('@/views/case-assistant/EncounterWorkspace.vue', () => stub)
    vi.doMock('@/views/case-assistant/DocumentWorkspace.vue', () => stub)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.doUnmock('@/views/doctor/LoginView.vue')
    vi.doUnmock('@/views/doctor/UnifiedLayout.vue')
    vi.doUnmock('@/views/doctor/WorkbenchUnified.vue')
    vi.doUnmock('@/views/doctor/OutpatientQueue.vue')
    vi.doUnmock('@/views/doctor/OutpatientVisit.vue')
    vi.doUnmock('@/views/doctor/InventoryView.vue')
    vi.doUnmock('@/views/doctor/OnlineConsultView.vue')
    vi.doUnmock('@/views/case-assistant/CaseAssistantLayout.vue')
    vi.doUnmock('@/views/case-assistant/InpatientHomeView.vue')
    vi.doUnmock('@/views/case-assistant/EncounterWorkspace.vue')
    vi.doUnmock('@/views/case-assistant/DocumentWorkspace.vue')
  })

  it('统一模式下未登录访问工作台与住院管理都跳转统一 /login', async () => {
    const { default: router } = await import('@/router')
    const online = await import('@/api/online')
    const gateway = await import('@/api/caseAssistantGateway')
    expect(online.unified).toBe(true)
    expect(gateway.doctorTokenKey).toBe(online.tokenKey)

    await router.push('/workbench')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.next).toBe('/workbench')

    await router.push('/inpatient')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.next).toBe('/inpatient')

    // 旧住院入口先重定向到 /inpatient，再走统一登录守卫。
    await router.push('/case-assistant/cases')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.next).toBe('/inpatient')

    // 统一模式下不再提供独立住院登录页，旧地址回到统一登录。
    await router.push('/case-assistant/login')
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('住院管理在统一模式下嵌入工作台路由而非独立布局', async () => {
    const { default: router } = await import('@/router')
    const home = router.resolve('/inpatient')
    expect(home.matched[0].path).toBe('/')
    expect(home.matched.map((record) => record.name).filter(Boolean)).toEqual([
      'CaseAssistant',
      'InpatientHome'
    ])

    const patient = router.resolve('/inpatient/ENC_1?tab=records')
    expect(patient.matched.map((record) => record.name).filter(Boolean)).toEqual([
      'CaseAssistant',
      'CaseAssistantEncounter'
    ])

    const document = router.resolve('/inpatient/ENC_1/documents/DOC_1')
    expect(document.matched.map((record) => record.name).filter(Boolean)).toEqual([
      'CaseAssistant',
      'CaseAssistantDocument'
    ])
  })

  it('统一模式只认 sessionStorage 医生令牌，并可与住院管理共用', async () => {
    const { default: router } = await import('@/router')
    const { tokenKey } = await import('@/api/online')

    // 旧门诊 localStorage.token 在统一模式下不构成登录态
    localStorage.setItem('token', 'legacy-token')
    await router.push('/workbench')
    expect(router.currentRoute.value.path).toBe('/login')

    sessionStorage.setItem(tokenKey, 'unified-doctor-token')
    await router.push('/workbench')
    expect(router.currentRoute.value.path).toBe('/workbench')

    await router.push('/inpatient')
    expect(router.currentRoute.value.path).toBe('/inpatient')

    await router.push('/case-assistant/cases')
    expect(router.currentRoute.value.path).toBe('/inpatient')
  })
})
