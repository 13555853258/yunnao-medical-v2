import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const stub = { default: { name: 'StubView', template: '<div />' } }

describe('住院管理路由', () => {
  let router
  let doctorTokenKey

  beforeEach(async () => {
    vi.resetModules()
    vi.stubEnv('VITE_DOCTOR_API_MODE', 'unified')
    sessionStorage.clear()
    localStorage.clear()
    vi.doMock('@/views/doctor/LoginView.vue', () => stub)
    vi.doMock('@/views/case-assistant/CaseAssistantLayout.vue', () => ({
      default: { name: 'LayoutStub', template: '<router-view />' }
    }))
    vi.doMock('@/views/case-assistant/InpatientHomeView.vue', () => stub)
    vi.doMock('@/views/case-assistant/EncounterWorkspace.vue', () => stub)
    vi.doMock('@/views/case-assistant/DocumentWorkspace.vue', () => stub)
    router = (await import('@/router')).default
    doctorTokenKey = (await import('@/api/caseAssistantGateway')).doctorTokenKey
    await router.replace('/login').catch(() => {})
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.doUnmock('@/views/doctor/LoginView.vue')
    vi.doUnmock('@/views/case-assistant/CaseAssistantLayout.vue')
    vi.doUnmock('@/views/case-assistant/InpatientHomeView.vue')
    vi.doUnmock('@/views/case-assistant/EncounterWorkspace.vue')
    vi.doUnmock('@/views/case-assistant/DocumentWorkspace.vue')
  })

  it('只注册统一的住院管理入口和患者页子路由', () => {
    const routes = router.getRoutes()
    const byName = new Map(routes.map((route) => [route.name, route]))
    expect(byName.get('InpatientHome').path).toBe('/inpatient')
    expect(byName.get('CaseAssistantEncounter').path).toBe('/inpatient/:encounterNo')
    expect(byName.get('CaseAssistantDocument').path).toBe('/inpatient/:encounterNo/documents/:documentId')
    expect(byName.get('CaseAssistantEncounter').meta.title).toBe('住院患者')

    const names = routes.map((route) => route.name).filter(Boolean)
    expect(names).not.toEqual(
      expect.arrayContaining([
        'CaseAssistantCases',
        'CaseAssistantAdmissions',
        'CaseAssistantCaseDetail',
        'CaseAssistantAgentTasks',
        'CaseAssistantNotifications',
        'CaseAssistantArchives',
        'CaseAssistantStatistics'
      ])
    )
  })

  it('旧版住院多级入口全部重定向到 /inpatient', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    const legacyPaths = [
      '/case-assistant',
      '/case-assistant/cases',
      '/case-assistant/admissions',
      '/case-assistant/cases/CASE_1',
      '/case-assistant/agent-tasks',
      '/case-assistant/notifications',
      '/case-assistant/archives',
      '/case-assistant/statistics'
    ]
    for (const path of legacyPaths) {
      await router.push(path)
      expect(router.currentRoute.value.path, path).toBe('/inpatient')
    }
  })

  it('旧住院工作台与文书路径保留参数并重定向到患者页', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    await router.push('/case-assistant/encounters/ENC_1?tab=clinical&from=admissions')
    expect(router.currentRoute.value.path).toBe('/inpatient/ENC_1')
    expect(router.currentRoute.value.query).toMatchObject({ tab: 'clinical', from: 'admissions' })

    await router.push('/case-assistant/encounters/ENC_1/documents/DOC_1?from=admissions')
    expect(router.currentRoute.value.path).toBe('/inpatient/ENC_1/documents/DOC_1')
    expect(router.currentRoute.value.query).toMatchObject({ from: 'admissions' })
  })

  it('未登录访问住院管理时跳转统一登录页并携带 next', async () => {
    await router.push('/inpatient')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.next).toBe('/inpatient')
  }, 15000)

  it('存在医生令牌时允许访问住院管理、患者页与文书页', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    await router.push('/inpatient')
    expect(router.currentRoute.value.path).toBe('/inpatient')

    await router.push('/inpatient/ENC_1?tab=records')
    expect(router.currentRoute.value.path).toBe('/inpatient/ENC_1')
    expect(router.currentRoute.value.query.tab).toBe('records')

    await router.push('/inpatient/ENC_1/documents/DOC_1')
    expect(router.currentRoute.value.path).toBe('/inpatient/ENC_1/documents/DOC_1')
  }, 15000)

  it('统一模式下旧登录路径已登录回到住院管理，未登录进入统一登录', async () => {
    await router.push('/case-assistant/login')
    expect(router.currentRoute.value.path).toBe('/login')

    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    await router.push('/case-assistant/login')
    expect(router.currentRoute.value.path).toBe('/inpatient')
  })
})
