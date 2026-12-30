import { unified } from '../api/online'
import { createRouter, createWebHistory } from 'vue-router'
import { doctorTokenKey } from '../api/caseAssistantGateway'

// 病历助手子路由：在统一工作台内嵌入展示，旧门诊模式则挂在独立布局下。
const caseAssistantChildren = [
  {
    path: 'cases',
    name: 'CaseAssistantCases',
    component: () => import('../views/case-assistant/CaseList.vue'),
    meta: { title: '住院病案' }
  },
  {
    path: 'admissions',
    name: 'CaseAssistantAdmissions',
    component: () => import('../views/case-assistant/PreAdmissionView.vue'),
    meta: { title: '预入院与床位' }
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
    path: 'agent-tasks',
    name: 'CaseAssistantAgentTasks',
    component: () => import('../views/case-assistant/AssistantTasksView.vue'),
    meta: { title: '病历助手智能体' }
  },
  {
    path: 'notifications',
    name: 'CaseAssistantNotifications',
    component: () => import('../views/case-assistant/DoctorNotificationsView.vue'),
    meta: { title: '医生通知' }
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

const caseAssistantLoginRoute = {
  path: '/case-assistant/login',
  name: 'CaseAssistantLogin',
  component: () => import('../views/case-assistant/CaseAssistantLoginView.vue'),
  meta: { requiresAuth: false, caseAssistantGuest: true, title: '病历助手登录' }
}

// 统一工作台内作为一级导航「病历助手」挂载，沿用工作台顶栏与登录态。
const embeddedCaseAssistantRoute = {
  path: 'case-assistant',
  name: 'CaseAssistant',
  component: () => import('../views/case-assistant/CaseAssistantLayout.vue'),
  props: { embedded: true },
  redirect: '/case-assistant/cases',
  meta: { title: '病历助手' },
  children: caseAssistantChildren
}

// 默认 /api 旧门诊模式下保留独立布局与独立登录页。
const standaloneCaseAssistantRoute = {
  path: '/case-assistant',
  name: 'CaseAssistant',
  component: () => import('../views/case-assistant/CaseAssistantLayout.vue'),
  meta: { requiresCaseAssistantAuth: true, title: '病历助手' },
  redirect: '/case-assistant/cases',
  children: caseAssistantChildren
}

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/doctor/LoginView.vue'),
    meta: { requiresAuth: false }
  },
  caseAssistantLoginRoute,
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
      embeddedCaseAssistantRoute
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
  }, standaloneCaseAssistantRoute]),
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

// 路由守卫：病历助手沿用同一医生令牌；旧独立布局使用模块自身守卫，统一工作台内走统一登录。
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
