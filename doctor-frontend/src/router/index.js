import { unified } from '../api/online'
import { createRouter, createWebHistory } from 'vue-router'
import { doctorTokenKey } from '../api/caseAssistantGateway'

// 住院管理子路由：一个入口（/inpatient）、一个患者页（/inpatient/:encounterNo），
// 文书编辑器仍是患者页下的子路由。旧 /case-assistant/* 路径统一重定向过来。
const inpatientChildren = [
  {
    path: '',
    name: 'InpatientHome',
    component: () => import('../views/case-assistant/InpatientHomeView.vue'),
    meta: { title: '住院管理' }
  },
  {
    path: 'agent-tasks',
    name: 'InpatientAgentTasks',
    component: () => import('../views/case-assistant/AssistantTasksView.vue'),
    props: (route) => ({
      initialEncounterNo: typeof route.query?.encounter_no === 'string' ? route.query.encounter_no : '',
      initialPatientId: typeof route.query?.patient_id === 'string' ? route.query.patient_id : '',
      initialFrom: typeof route.query?.from === 'string' ? route.query.from : '',
      initialFromTab: typeof route.query?.from_tab === 'string' ? route.query.from_tab : ''
    }),
    meta: { title: '住院 AI 助手' }
  },
  {
    path: ':encounterNo',
    name: 'CaseAssistantEncounter',
    component: () => import('../views/case-assistant/EncounterWorkspace.vue'),
    props: true,
    meta: { title: '住院患者' }
  },
  {
    path: ':encounterNo/documents/:documentId',
    name: 'CaseAssistantDocument',
    component: () => import('../views/case-assistant/DocumentWorkspace.vue'),
    props: true,
    meta: { title: '医疗文书' }
  }
]

const legacyCaseAssistantRedirects = [
  { path: '/case-assistant', redirect: '/inpatient' },
  { path: '/case-assistant/cases', redirect: '/inpatient' },
  { path: '/case-assistant/admissions', redirect: '/inpatient' },
  { path: '/case-assistant/cases/:caseNo', redirect: '/inpatient' },
  { path: '/case-assistant/agent-tasks', redirect: '/inpatient' },
  { path: '/case-assistant/notifications', redirect: '/inpatient' },
  { path: '/case-assistant/archives', redirect: '/inpatient' },
  { path: '/case-assistant/statistics', redirect: '/inpatient' },
  {
    path: '/case-assistant/encounters/:encounterNo/documents/:documentId',
    redirect: (to) => ({
      path: `/inpatient/${encodeURIComponent(String(to.params.encounterNo || ''))}/documents/${encodeURIComponent(String(to.params.documentId || ''))}`,
      query: to.query
    })
  },
  {
    path: '/case-assistant/encounters/:encounterNo',
    redirect: (to) => ({
      path: `/inpatient/${encodeURIComponent(String(to.params.encounterNo || ''))}`,
      query: to.query
    })
  }
]

// 统一工作台：住院管理作为一级导航挂载，沿用工作台顶栏与医生登录态。
const embeddedInpatientRoute = {
  path: 'inpatient',
  name: 'CaseAssistant',
  component: () => import('../views/case-assistant/CaseAssistantLayout.vue'),
  props: { embedded: true },
  children: inpatientChildren,
  meta: { title: '住院管理' }
}

// 旧 /api 门诊模式下保留独立布局与登录页；新路径同样使用 /inpatient。
const standaloneInpatientRoute = {
  path: '/inpatient',
  name: 'CaseAssistant',
  component: () => import('../views/case-assistant/CaseAssistantLayout.vue'),
  meta: { requiresCaseAssistantAuth: true, title: '住院管理' },
  children: inpatientChildren
}

const loginRoute = unified
  ? {
      path: '/case-assistant/login',
      redirect: () => (readSessionToken() ? '/inpatient' : '/login')
    }
  : {
      path: '/case-assistant/login',
      name: 'CaseAssistantLogin',
      component: () => import('../views/case-assistant/CaseAssistantLoginView.vue'),
      meta: { requiresAuth: false, caseAssistantGuest: true, title: '住院管理登录' }
    }

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/doctor/LoginView.vue'),
    meta: { requiresAuth: false }
  },
  loginRoute,
  ...(unified
    ? [
        {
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
            embeddedInpatientRoute
          ]
        }
      ]
    : [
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
        standaloneInpatientRoute
      ]),
  ...legacyCaseAssistantRedirects,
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

// 路由守卫：住院管理沿用同一医生令牌；旧独立布局使用模块自身守卫，统一工作台内走统一登录。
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
      next('/inpatient')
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
