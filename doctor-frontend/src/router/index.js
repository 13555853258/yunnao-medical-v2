import { unified, tokenKey } from '../api/online'
import { createRouter, createWebHistory } from 'vue-router'
import { doctorTokenKey } from '../api/caseAssistantGateway'

// 病历助手（住院病案）：独立布局与登录态，不依赖旧门诊 LayoutView。
const caseAssistantRoutes = [
  {
    path: '/case-assistant/login',
    name: 'CaseAssistantLogin',
    component: () => import('../views/case-assistant/CaseAssistantLoginView.vue'),
    meta: { requiresAuth: false, caseAssistantGuest: true, title: '病历助手登录' }
  },
  {
    path: '/case-assistant',
    name: 'CaseAssistant',
    component: () => import('../views/case-assistant/CaseAssistantLayout.vue'),
    meta: { requiresCaseAssistantAuth: true },
    redirect: '/case-assistant/cases',
    children: [
      {
        path: 'cases',
        name: 'CaseAssistantCases',
        component: () => import('../views/case-assistant/CaseList.vue'),
        meta: { title: '住院病案' }
      },
      {
        path: 'cases/:caseNo',
        name: 'CaseAssistantCaseDetail',
        component: () => import('../views/case-assistant/CaseDetail.vue'),
        props: true,
        meta: { title: '病案详情' }
      },
      {
        path: 'encounters/:encounterNo',
        name: 'CaseAssistantEncounter',
        component: () => import('../views/case-assistant/EncounterWorkspace.vue'),
        props: true,
        meta: { title: '住院工作台' }
      },
      {
        path: 'encounters/:encounterNo/documents/:documentId',
        name: 'CaseAssistantDocument',
        component: () => import('../views/case-assistant/DocumentWorkspace.vue'),
        props: true,
        meta: { title: '医疗文书' }
      },
      {
        path: 'archives',
        name: 'CaseAssistantArchives',
        component: () => import('../views/case-assistant/ArchiveSearch.vue'),
        meta: { title: '归档检索' }
      },
      {
        path: 'statistics',
        name: 'CaseAssistantStatistics',
        component: () => import('../views/case-assistant/StatisticsView.vue'),
        meta: { title: '住院统计' }
      }
    ]
  }
]

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/doctor/LoginView.vue'),
    meta: { requiresAuth: false }
  },
  ...(unified ? [{
    path: '/',
    component: () => import('../views/doctor/UnifiedLayout.vue'),
    redirect: '/workbench',
    children: [
      { path: 'workbench', name: 'Workbench', component: () => import('../views/doctor/WorkbenchUnified.vue') },
      { path: 'outpatient', name: 'OutpatientQueue', component: () => import('../views/doctor/OutpatientQueue.vue') },
      { path: 'outpatient/:id', name: 'OutpatientVisit', component: () => import('../views/doctor/OutpatientVisit.vue') },
      { path: 'history', name: 'History', component: () => import('../views/doctor/OutpatientQueue.vue') },
      { path: 'inventory', name: 'Inventory', component: () => import('../views/doctor/InventoryView.vue') },
      { path: 'online', name: 'OnlineConsult', component: () => import('../views/doctor/OnlineConsultView.vue') },
    ],
  }] : [{
    path: '/',
    component: () => import('../views/doctor/LayoutView.vue'),
    meta: { requiresAuth: true },
    redirect: '/workbench',
    children: [
      {
        path: 'workbench',
        name: 'Workbench',
        component: () => import('../views/doctor/WorkbenchView.vue'),
        meta: { title: '工作台', icon: 'Monitor' }
      },
      {
        path: 'consultation/:regId',
        name: 'Consultation',
        component: () => import('../views/doctor/ConsultationView.vue'),
        meta: { title: '看诊' }
      },
      {
        path: 'patient/:regId?',
        name: 'PatientSummary',
        component: () => import('../views/doctor/PatientSummaryView.vue'),
        meta: { title: '患者信息' }
      },
      {
        path: 'history',
        name: 'History',
        component: () => import('../views/doctor/HistoryView.vue'),
        meta: { title: '预约与诊疗记录', icon: 'Document' }
      },
      {
        path: 'schedule',
        name: 'Schedule',
        component: () => import('../views/doctor/WorkbenchView.vue'),
        meta: { title: '出诊排班', icon: 'Calendar' }
      },
      {
        path: 'profile',
        name: 'Profile',
        component: () => import('../views/doctor/ProfileView.vue'),
        meta: { title: '个人中心', icon: 'User' }
      }
    ]
  }]),
  ...caseAssistantRoutes,
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

function readSessionToken() {
  try {
    return sessionStorage.getItem(doctorTokenKey) || ''
  } catch {
    return ''
  }
}

function readLegacyToken() {
  try {
    return localStorage.getItem('token') || ''
  } catch {
    return ''
  }
}

// 路由守卫：病历助手使用独立令牌，其余页面沿用当前工作台模式（统一网关或旧门诊）的令牌。
router.beforeEach((to, from, next) => {
  if (to.meta.requiresCaseAssistantAuth) {
    if (!readSessionToken()) {
      next({ path: '/case-assistant/login', query: { next: to.fullPath } })
      return
    }
    next()
    return
  }
  if (to.meta.caseAssistantGuest) {
    if (readSessionToken()) {
      next('/case-assistant/cases')
      return
    }
    next()
    return
  }
  const token = unified ? readSessionToken() : readLegacyToken()
  if (to.meta.requiresAuth !== false && !token) {
    next(unified ? { path: '/login', query: { next: to.fullPath } } : '/login')
  } else {
    next()
  }
})

export default router
