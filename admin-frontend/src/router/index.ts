import { createRouter, createWebHistory } from 'vue-router'
import { schedulingHome, schedulingMode, schedulingTokenKey } from '@/api/scheduling'

const home = schedulingMode ? schedulingHome : '/dashboard'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },
    {
      path: '/', component: () => import('@/layouts/AdminLayout.vue'), redirect: home,
      children: schedulingMode ? [
        { path: 'operations', component: () => import('@/views/operations/OperationsView.vue'), meta: { title: '智慧医院运营驾驶舱' } },
        { path: 'schedules', component: () => import('@/views/ScheduleView.vue'), meta: { title: '门诊排班' } },
        { path: 'hospital-knowledge', component: () => import('@/views/HospitalKnowledgeView.vue'), meta: { title: '医院知识库' } },
        { path: 'navigation-places', component: () => import('@/views/NavigationPlacesView.vue'), meta: { title: '地点资料' } },
        { path: 'medicine-knowledge', component: () => import('@/views/MedicineKnowledgeView.vue'), meta: { title: '药品知识库' } },
        { path: 'qa-quality', component: () => import('@/views/QaQualityView.vue'), meta: { title: '问答质量' } },
        { path: 'inpatient-admin', component: () => import('@/views/InpatientAdminView.vue'), meta: { title: '住院授权' } },
        { path: 'inpatient-master-admin', component: () => import('@/views/InpatientMasterAdminView.vue'), meta: { title: '住院主数据' } },
        { path: 'inpatient-operations-admin', component: () => import('@/views/InpatientOperationsAdminView.vue'), meta: { title: '住院运营' } }
      ] : [
        { path: 'dashboard', component: () => import('@/views/DashboardView.vue'), meta: { title: '数据概览' } },
        { path: 'departments', component: () => import('@/views/DepartmentView.vue'), meta: { title: '科室管理' } },
        { path: 'doctors', component: () => import('@/views/DoctorView.vue'), meta: { title: '医生管理' } },
        { path: 'medicines', component: () => import('@/views/MedicineView.vue'), meta: { title: '药品管理' } },
        { path: 'ai-center', component: () => import('@/views/AiCenterView.vue'), meta: { title: 'AI运营中心' } },
        { path: 'ai-knowledge', component: () => import('@/views/AiKnowledgeView.vue'), meta: { title: 'AI知识库' } },
        { path: 'inpatient-admin', component: () => import('@/views/InpatientAdminView.vue'), meta: { title: '住院授权' } },
        { path: 'inpatient-master-admin', component: () => import('@/views/InpatientMasterAdminView.vue'), meta: { title: '住院主数据' } },
        { path: 'inpatient-operations-admin', component: () => import('@/views/InpatientOperationsAdminView.vue'), meta: { title: '住院运营' } },
        { path: 'profile', component: () => import('@/views/ProfileView.vue'), meta: { title: '个人中心' } }
      ]
    },
    { path: '/:pathMatch(.*)*', redirect: home }
  ]
})

router.beforeEach(to => {
  const token = localStorage.getItem(schedulingMode ? schedulingTokenKey : 'admin_token')
  if (!to.meta.public && !token) return '/login'
  if (to.path === '/login' && token) return home
})

export default router
