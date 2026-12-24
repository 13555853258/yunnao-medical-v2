import { createRouter, createWebHistory } from 'vue-router'
import { doctorTokenKey } from '../api/caseAssistantGateway'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/doctor/LoginView.vue'),
    meta: { requiresAuth: false }
  },
  // 病历助手（住院病案）：独立布局与登录态，不依赖旧门诊 LayoutView。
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
  },
  {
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
  },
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

// 路由守卫：未登录跳转到登录页
router.beforeEach((to, from, next) => {
  if (to.meta.requiresCaseAssistantAuth) {
    const gatewayToken = readSessionToken()
    if (!gatewayToken) {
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
  const token = localStorage.getItem('token')
  if (to.meta.requiresAuth !== false && !token) {
    next('/login')
  } else {
    next()
  }
})

export default router
