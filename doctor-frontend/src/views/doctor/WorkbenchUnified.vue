<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { listAppointments } from '../../api/outpatient'
import { gateway } from '../../api/online'

const base = import.meta.env.BASE_URL
const shortcuts = [
  { name: '今日门诊', to: '/outpatient', picture: 'clinic-garden.png', action: '查看预约' },
  { name: '在线接诊', to: '/online', picture: 'clinic-atrium.png', action: '查看问诊' },
  { name: '门诊历史', to: '/history', picture: 'clinical-team.png', action: '查阅病历' },
]
const metrics = [
  {
    label: '今日预约',
    to: '/outpatient',
    load: () => listAppointments('today', 1, 0).then((r) => r.total),
  },
  {
    label: '未结门诊（含往日）',
    to: '/outpatient?scope=active',
    load: () => listAppointments('active', 1, 0).then((r) => r.total),
  },
  {
    label: '在线待回复',
    to: '/online',
    load: async () => {
      const { sessions } = await gateway('/doctor/sessions')
      return (sessions || []).filter((row) => row.fsm_state === 'S_WAIT_DOCTOR').length
    },
  },
]
const counts = ref([])
const loading = ref(false)
let timer
async function refresh() {
  if (loading.value) return
  loading.value = true
  const results = await Promise.allSettled(metrics.map((item) => item.load()))
  counts.value = results.map((result) => (result.status === 'fulfilled' ? result.value : null))
  loading.value = false
}
onMounted(() => {
  refresh()
  timer = setInterval(refresh, 30000)
})
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div class="workbench-page">
    <header class="business-page-heading">
      <h1>医生工作台</h1>
      <el-button :loading="loading" @click="refresh">刷新</el-button>
    </header>
    <section class="portal-card-grid" aria-label="医生快捷入口">
      <router-link v-for="card in shortcuts" :key="card.to" :to="card.to" class="portal-card">
        <img :src="base + 'images/' + card.picture" alt="" />
        <div>
          <h2>{{ card.name }}</h2>
          <span>{{ card.action }} &gt;</span>
        </div>
      </router-link>
    </section>
    <h2 class="workbench-module-title">接诊概况</h2>
    <section class="metrics" aria-label="接诊概况">
      <router-link v-for="(metric, i) in metrics" :key="metric.to" :to="metric.to">
        <span>{{ metric.label }}</span>
        <strong v-if="counts[i] != null">{{ counts[i] }} <small>人次</small></strong>
        <small v-else>{{ loading ? '读取中' : '读取失败，请刷新' }}</small>
      </router-link>
    </section>
  </div>
</template>

<style scoped>
.business-page-heading {
  justify-content: space-between;
  align-items: center;
}
.portal-card-grid,
.metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin: 8px 0 24px;
}
a {
  display: block;
  color: var(--yn-ink);
  text-decoration: none;
  border: 1px solid var(--yn-line);
}
a:hover {
  border-color: var(--yn-teal-mark);
}
.portal-card img {
  display: block;
  width: 100%;
  height: 150px;
  object-fit: cover;
}
.portal-card div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
}
.portal-card h2 {
  font-size: 18px;
  font-weight: 500;
}
.portal-card span {
  color: var(--yn-teal-text);
}
.metrics span {
  display: block;
  color: var(--yn-muted);
  border-bottom: 1px solid var(--yn-line);
  padding: 7px 14px;
}
.metrics > a > :last-child {
  display: block;
  padding: 8px 14px;
}
.metrics strong {
  font-size: 20px;
}
.metrics small {
  font-size: 13px;
  font-weight: 400;
}
@media (max-width: 760px) {
  .portal-card-grid,
  .metrics {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .portal-card {
    display: flex;
  }
  .portal-card img {
    width: 104px;
    height: 72px;
  }
  .portal-card div {
    flex: 1;
  }
  .metrics a {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .metrics span {
    border: none;
  }
}
</style>
