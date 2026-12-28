import { beforeEach, describe, expect, it, vi } from 'vitest'
import router from '@/router'
import { doctorTokenKey } from '@/api/caseAssistantGateway'

// 旧登录页模板引用了带静态图片路径的节点，路由测试中用桩组件替代即可。
vi.mock('@/views/doctor/LoginView.vue', () => ({
  default: { name: 'LoginViewStub', template: '<div />' }
}))

describe('病历助手路由', () => {
  beforeEach(async () => {
    sessionStorage.clear()
    localStorage.clear()
    await router.replace('/login').catch(() => {})
  })

  it('注册独立布局下的病历助手子路由', () => {
    const names = router.getRoutes().map((route) => route.name)
    expect(names).toEqual(expect.arrayContaining([
      'CaseAssistantLogin',
      'CaseAssistantCases',
      'CaseAssistantAdmissions',
      'CaseAssistantCaseDetail',
      'CaseAssistantEncounter',
      'CaseAssistantDocument',
      'CaseAssistantAgentTasks',
      'CaseAssistantNotifications',
      'CaseAssistantArchives',
      'CaseAssistantStatistics'
    ]))
    const cases = router.getRoutes().find((route) => route.name === 'CaseAssistantCases')
    expect(cases.path).toBe('/case-assistant/cases')
    const admissions = router.getRoutes().find((route) => route.name === 'CaseAssistantAdmissions')
    expect(admissions.path).toBe('/case-assistant/admissions')
    const notifications = router.getRoutes().find((route) => route.name === 'CaseAssistantNotifications')
    expect(notifications.path).toBe('/case-assistant/notifications')
    expect(cases.meta.title).toBe('住院病案')
    // 供 PR #2 的统一守卫识别为公开页面，避免合并后被重定向到旧 /login。
    const login = router.getRoutes().find((route) => route.name === 'CaseAssistantLogin')
    expect(login.meta.requiresAuth).toBe(false)
    expect(login.meta.caseAssistantGuest).toBe(true)
  })

  it('未登录访问病历助手时跳转登录页并携带 next', async () => {
    await router.push('/case-assistant/cases')
    expect(router.currentRoute.value.path).toBe('/case-assistant/login')
    expect(router.currentRoute.value.query.next).toBe('/case-assistant/cases')
  }, 15000)

  it('存在医生令牌时允许访问病历助手', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    await router.push('/case-assistant/cases')
    expect(router.currentRoute.value.path).toBe('/case-assistant/cases')
  }, 15000)

  it('已登录医生访问登录页时回到病案列表', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    await router.push('/case-assistant/login')
    expect(router.currentRoute.value.path).toBe('/case-assistant/cases')
  })

  it('旧门诊路由鉴权不受病历助手登录态影响', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    await router.push('/workbench')
    expect(router.currentRoute.value.path).toBe('/login')
  })
})
