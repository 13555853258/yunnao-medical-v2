import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type AdminMode = 'default' | 'legacy'

async function loadAdminStack(mode: AdminMode) {
  vi.resetModules()
  vi.stubEnv('VITE_ADMIN_API_MODE', mode === 'legacy' ? 'legacy' : 'unified')
  const [testUtils, elementPlusMod, layoutMod, routerMod, vueRouter, piniaMod] = await Promise.all([
    import('@vue/test-utils'),
    import('element-plus'),
    import('@/layouts/AdminLayout.vue'),
    import('@/router'),
    import('vue-router'),
    import('pinia'),
  ])
  return {
    mount: testUtils.mount,
    flushPromises: testUtils.flushPromises,
    ElementPlus: elementPlusMod.default,
    AdminLayout: layoutMod.default,
    appRouter: routerMod.default,
    createRouter: vueRouter.createRouter,
    createMemoryHistory: vueRouter.createMemoryHistory,
    createPinia: piniaMod.createPinia,
    setActivePinia: piniaMod.setActivePinia,
  }
}

async function mountLayout(mode: AdminMode) {
  const stack = await loadAdminStack(mode)
  if (mode === 'legacy') {
    localStorage.setItem('admin_token', 'session-token')
    localStorage.setItem('admin_info', JSON.stringify({ id: 1, name: '测试管理员' }))
  } else {
    localStorage.setItem('schedule_admin_token', 'session-token')
  }

  const testRouter = stack.createRouter({
    history: stack.createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
  })
  await testRouter.push(mode === 'legacy' ? '/dashboard' : '/schedules')
  await testRouter.isReady()

  const plugins: unknown[] = [stack.ElementPlus, testRouter]
  if (mode === 'legacy') {
    const pinia = stack.createPinia()
    stack.setActivePinia(pinia)
    plugins.unshift(pinia)
  }
  const wrapper = stack.mount(stack.AdminLayout, {
    global: {
      plugins: plugins as any[],
      stubs: { RouterView: true },
    },
  })
  await stack.flushPromises()
  return { stack, wrapper }
}

function navLabels(wrapper: Awaited<ReturnType<typeof mountLayout>>['wrapper']) {
  return wrapper.findAll('.portal-top-nav a').map(link => link.text().trim())
}

describe('管理端住院菜单与路由收敛', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('默认模式：顶栏只有一个「住院管理」，保留排班/知识库/药品知识/问答质量，旧住院路由重定向', async () => {
    const { stack, wrapper } = await mountLayout('default')
    const links = wrapper.findAll('.portal-top-nav a')
    const labels = navLabels(wrapper)

    expect(labels).toEqual(['运营驾驶舱', '门诊排班', '医院知识库', '地点资料', '药品知识库', '问答质量', '住院管理'])
    expect(labels.filter(label => label === '住院管理')).toHaveLength(1)
    expect(links.filter(link => link.attributes('href') === '/inpatient-admin')).toHaveLength(1)
    for (const oldLabel of ['住院授权', '住院主数据', '住院运营']) {
      expect(labels).not.toContain(oldLabel)
    }
    wrapper.unmount()

    await stack.appRouter.push('/inpatient-master-admin')
    expect(stack.appRouter.currentRoute.value.path).toBe('/inpatient-admin')
    expect(stack.appRouter.currentRoute.value.meta.title).toBe('住院管理')

    await stack.appRouter.push('/inpatient-operations-admin')
    expect(stack.appRouter.currentRoute.value.path).toBe('/inpatient-admin')
    expect(stack.appRouter.currentRoute.value.meta.title).toBe('住院管理')

    const routes = stack.appRouter.getRoutes()
    expect(routes.find(route => route.path === '/inpatient-master-admin')?.redirect).toBe('/inpatient-admin')
    expect(routes.find(route => route.path === '/inpatient-operations-admin')?.redirect).toBe('/inpatient-admin')
  })

  it('legacy 模式：顶栏同样只有一个「住院管理」，其他 legacy 菜单保留，旧住院路由重定向', async () => {
    const { stack, wrapper } = await mountLayout('legacy')
    const labels = navLabels(wrapper)

    expect(labels).toEqual(['数据概览', '科室管理', '医生管理', '药品管理', 'AI运营中心', 'AI知识库', '住院管理', '个人中心'])
    expect(labels.filter(label => label === '住院管理')).toHaveLength(1)
    for (const oldLabel of ['住院授权', '住院主数据', '住院运营']) {
      expect(labels).not.toContain(oldLabel)
    }
    wrapper.unmount()

    await stack.appRouter.push('/inpatient-master-admin')
    expect(stack.appRouter.currentRoute.value.path).toBe('/inpatient-admin')
    expect(stack.appRouter.currentRoute.value.meta.title).toBe('住院管理')

    await stack.appRouter.push('/inpatient-operations-admin')
    expect(stack.appRouter.currentRoute.value.path).toBe('/inpatient-admin')
    expect(stack.appRouter.currentRoute.value.meta.title).toBe('住院管理')

    const routes = stack.appRouter.getRoutes()
    expect(routes.find(route => route.path === '/inpatient-master-admin')?.redirect).toBe('/inpatient-admin')
    expect(routes.find(route => route.path === '/inpatient-operations-admin')?.redirect).toBe('/inpatient-admin')
  })
})
