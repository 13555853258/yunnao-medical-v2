import { unified, tokenKey } from '../api/online'
import { createRouter, createWebHistory } from 'vue-router'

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
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

// 路由守卫：未登录跳转到登录页
router.beforeEach((to, from, next) => {
  const token = unified ? sessionStorage.getItem(tokenKey) : localStorage.getItem('token')
  if (to.meta.requiresAuth !== false && !token) {
    next(unified ? { path: '/login', query: { next: to.fullPath } } : '/login')
  } else {
    next()
  }
})

export default router
