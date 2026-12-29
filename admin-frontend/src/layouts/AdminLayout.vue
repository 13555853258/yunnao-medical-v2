<template>
  <el-container :class="{ 'operations-shell': route.path === '/operations' }" class="admin-shell pumch-workbench-shell">
    <el-header class="portal-layout-header">
      <div class="portal-strip">
        <div class="portal-strip-inner">
          <span>云脑医疗管理中心</span>
          <div class="portal-links" aria-label="系统入口">
            <span>患者端</span>
            <span>医生端</span>
            <span class="portal-active">管理员端</span>
          </div>
        </div>
      </div>

      <div class="portal-main-nav">
        <router-link class="portal-brand" :to="home" aria-label="返回管理首页">
          <span class="portal-brand-mark"><el-icon><DataAnalysis /></el-icon></span>
          <span class="brand-copy">
            <strong>云脑医疗</strong>
            <small>管理中心</small>
          </span>
        </router-link>

        <nav class="portal-top-nav" aria-label="管理中心导航">
          <router-link
            v-for="item in navigationItems"
            :key="item.path"
            :to="item.path"
            :class="{ active: route.path === item.path }"
          >{{ item.label }}</router-link>
        </nav>

        <div class="portal-header-right">
          <div class="portal-date">
            <span>{{ weekday }}</span>
            <strong>{{ dateText }}</strong>
          </div>
          <div class="portal-divider"></div>
          <div class="portal-admin">
            <span class="portal-avatar">{{ initial }}</span>
            <div>
              <strong>{{ adminName }}</strong>
              <small>{{ schedulingMode ? '门诊排班管理员' : '平台管理员' }}</small>
            </div>
          </div>
          <el-dropdown trigger="click">
            <button class="portal-menu-button" type="button" aria-label="账户菜单">
              <el-icon><ArrowDown /></el-icon>
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-if="!schedulingMode"
                  @click="router.push('/profile')"
                >账户设置</el-dropdown-item>
                <el-dropdown-item :divided="!schedulingMode" @click="logout">
                  退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </div>

      <div class="site-breadcrumb" aria-label="当前位置">
        <router-link :to="home">管理首页</router-link>
        <el-icon class="site-breadcrumb-separator"><ArrowRight /></el-icon>
        <strong>{{ route.meta.title || '管理中心' }}</strong>
      </div>
    </el-header>

    <el-main class="portal-main-content">
      <router-view />
    </el-main>
  </el-container>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { schedulingAccountKey, schedulingHome, schedulingMode, schedulingTokenKey } from '@/api/scheduling'

const route = useRoute()
const router = useRouter()
const auth = schedulingMode ? null : useAuthStore()
const home = schedulingMode ? schedulingHome : '/dashboard'
const navigationItems = computed(() => schedulingMode
  ? [
      { path: schedulingHome, label: '运营驾驶舱' },
      { path: '/schedules', label: '门诊排班' },
      { path: '/hospital-knowledge', label: '医院知识库' },
      { path: '/navigation-places', label: '地点资料' },
      { path: '/medicine-knowledge', label: '药品知识库' },
      { path: '/qa-quality', label: '问答质量' },
      { path: '/inpatient-admin', label: '住院授权' },
      { path: '/inpatient-master-admin', label: '住院主数据' },
      { path: '/inpatient-operations-admin', label: '住院运营' },
    ]
  : [
      { path: '/dashboard', label: '数据概览' },
      { path: '/departments', label: '科室管理' },
      { path: '/doctors', label: '医生管理' },
      { path: '/medicines', label: '药品管理' },
      { path: '/ai-center', label: 'AI运营中心' },
      { path: '/ai-knowledge', label: 'AI知识库' },
      { path: '/inpatient-admin', label: '住院授权' },
      { path: '/inpatient-master-admin', label: '住院主数据' },
      { path: '/inpatient-operations-admin', label: '住院运营' },
      { path: '/profile', label: '个人中心' },
    ])
const now = new Date()
const weekday = now.toLocaleDateString('zh-CN', { weekday: 'long', timeZone: 'Asia/Shanghai' })
const dateText = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', timeZone: 'Asia/Shanghai' })
const adminName = computed(() => {
  if (schedulingMode) return localStorage.getItem(schedulingAccountKey) || '排班管理员'
  return auth?.admin?.name || '系统管理员'
})
const initial = computed(() => adminName.value.slice(0, 1))

onMounted(() => {
  if (auth && !auth.admin) auth.loadInfo()
})

async function logout() {
  const confirmed = await ElMessageBox.confirm('确定退出管理中心吗？', '退出登录', { type: 'warning' }).catch(() => false)
  if (!confirmed) return
  if (schedulingMode) {
    localStorage.removeItem(schedulingTokenKey)
    localStorage.removeItem(schedulingAccountKey)
  } else {
    auth?.logout()
  }
  await router.push('/login')
}
</script>

<style scoped>
.admin-shell {
  min-height: 100vh;
  background: #fff;
}

.portal-layout-header {
  height: auto !important;
  padding: 0;
  background: #fff;
}

.portal-strip {
  min-height: 36px;
  background: #005b32;
  color: #fff;
  font-size: 13px;
}

.portal-strip-inner {
  display: flex;
  max-width: 1440px;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  margin: 0 auto;
  padding: 0 28px;
}

.portal-links {
  display: flex;
  align-items: center;
  gap: 22px;
}

.portal-links span {
  opacity: .78;
}

.portal-links .portal-active {
  font-weight: 600;
  opacity: 1;
}

.portal-main-nav {
  display: flex;
  max-width: 1440px;
  min-height: 82px;
  align-items: center;
  gap: 26px;
  margin: 0 auto;
  padding: 0 28px;
  border-bottom: 1px solid var(--yn-line);
}

.portal-brand {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 10px;
  color: var(--yn-teal-ink);
  text-decoration: none;
}

.portal-brand-mark {
  display: grid;
  width: 43px;
  height: 43px;
  place-items: center;
  border: 1px solid var(--yn-teal-border);
  border-radius: 50%;
  font-size: 21px;
}

.brand-copy strong,
.brand-copy small {
  display: block;
}

.brand-copy strong {
  font-size: 18px;
  font-weight: 600;
}

.brand-copy small {
  margin-top: 2px;
  color: var(--yn-muted);
  font-size: 12px;
}

.portal-top-nav {
  display: flex;
  min-width: 0;
  align-self: stretch;
  align-items: stretch;
  gap: 2px;
  overflow-x: auto;
}

.portal-top-nav a {
  position: relative;
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  padding: 0 12px;
  color: var(--yn-ink);
  font-size: 14px;
  text-decoration: none;
  white-space: nowrap;
}

.portal-top-nav a::after {
  position: absolute;
  right: 12px;
  bottom: 0;
  left: 12px;
  height: 3px;
  background: transparent;
  content: '';
}

.portal-top-nav a:hover,
.portal-top-nav a.active {
  color: var(--yn-teal-ink);
}

.portal-top-nav a.active::after {
  background: #167346;
}

.portal-header-right,
.portal-admin {
  display: flex;
  align-items: center;
}

.portal-header-right {
  flex: 0 0 auto;
  gap: 12px;
  margin-left: auto;
}

.portal-date {
  color: var(--yn-muted);
  font-size: 12px;
  text-align: right;
  white-space: nowrap;
}

.portal-date span,
.portal-date strong,
.portal-admin strong,
.portal-admin small {
  display: block;
}

.portal-date strong,
.portal-admin strong {
  margin-top: 2px;
  color: var(--yn-ink);
  font-size: 14px;
  font-weight: 500;
}

.portal-divider {
  width: 1px;
  height: 28px;
  background: var(--yn-line);
}

.portal-admin {
  gap: 8px;
}

.portal-avatar {
  display: grid;
  width: 35px;
  height: 35px;
  place-items: center;
  border: 1px solid var(--yn-line);
  background: #fff;
  color: var(--yn-teal-ink);
}

.portal-admin small {
  margin-top: 2px;
  color: var(--yn-muted);
  font-size: 12px;
}

.portal-menu-button {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border: 1px solid var(--yn-line);
  background: #fff;
  color: var(--yn-ink);
  cursor: pointer;
}

.site-breadcrumb {
  max-width: 1440px;
  margin: 0 auto;
  padding: 10px 28px;
  color: var(--yn-muted);
  font-size: 13px;
}

.site-breadcrumb a {
  color: var(--yn-muted);
  text-decoration: none;
}

.site-breadcrumb a:hover,
.site-breadcrumb strong {
  color: var(--yn-teal-ink);
}

.site-breadcrumb .site-breadcrumb-separator {
  margin: 0 8px;
  color: #969e98;
  font-size: 12px;
}

.portal-main-content {
  min-width: 0;
  overflow-y: auto;
  padding: 0 28px 42px;
  background: #fff;
}

@media (max-width: 1120px) {
  .portal-main-nav {
    flex-wrap: wrap;
    gap: 0 20px;
    padding-top: 10px;
  }

  .portal-brand {
    min-height: 55px;
  }

  .portal-header-right {
    min-height: 55px;
  }

  .portal-top-nav {
    width: 100%;
    min-height: 45px;
    order: 1;
  }
}

@media (max-width: 720px) {
  .portal-strip-inner,
  .portal-main-nav,
  .site-breadcrumb {
    padding-right: 16px;
    padding-left: 16px;
  }

  .portal-links {
    gap: 10px;
  }

  .portal-date,
  .portal-divider {
    display: none;
  }

  .portal-main-nav {
    gap: 0 12px;
  }

  .portal-header-right {
    margin-left: auto;
  }

  .portal-admin small {
    display: none;
  }

  .portal-main-content {
    padding-right: 16px;
    padding-left: 16px;
  }
}
.operations-shell .portal-strip,.operations-shell .site-breadcrumb { display:none }
.operations-shell .portal-main-nav { min-height:56px; max-width:none; padding-inline:clamp(16px, 1.5vw, 32px) }
.operations-shell .portal-main-content { padding:0 }
.operations-shell .portal-top-nav a { font-size:clamp(15px, .86vw, 17px) }
</style>
