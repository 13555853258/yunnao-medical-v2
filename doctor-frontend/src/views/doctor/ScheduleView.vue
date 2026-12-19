<template>
  <div class="schedule-page">
    <header class="page-intro">
      <div>
        <span class="page-kicker">临床工作 / 门诊安排</span>
        <h1>工作台与排班</h1>
        <p>查看本周门诊安排、今日接诊队列和可预约号源。保存后的排班会同步到患者端挂号与 AI 导诊。</p>
      </div>
      <el-button class="refresh-button" :icon="Refresh" :loading="loading" @click="loadOverview">刷新工作台</el-button>
    </header>

    <section class="metrics" aria-label="今日门诊概况">
      <article v-for="metric in metrics" :key="metric.label" class="metric-card">
        <span>{{ metric.label }}</span>
        <strong>{{ metric.value }}</strong>
        <small>{{ metric.detail }}</small>
      </article>
    </section>

    <section class="overview-grid">
      <article class="overview-panel">
        <header class="panel-heading"><div><span class="heading-mark"></span><h2>本周排班</h2></div><span>{{ weekRange }}</span></header>
        <div class="week-grid">
          <div v-for="day in weekDays" :key="day.date" :class="['week-day', { today: day.isToday }]">
            <div class="day-title">{{ day.weekday }}</div>
            <strong>{{ day.day }}</strong>
            <div v-if="slotsFor(day.date).length" class="shift-list">
              <span v-for="slot in slotsFor(day.date)" :key="slot.slotId" :class="{ stopped: !slot.enabled }">
                {{ slot.timeSlot }}门诊 · {{ slot.remaining }}/{{ slot.capacity }}号
              </span>
            </div>
            <span v-else class="rest-label">无排班</span>
          </div>
        </div>
      </article>

      <article class="overview-panel queue-panel">
        <header class="panel-heading"><div><span class="heading-mark"></span><h2>今日接诊</h2></div><span>共 {{ todayPatients.length }} 位预约</span></header>
        <div v-if="todayPatients.length" class="queue-list">
          <button v-for="patient in todayPatients" :key="patient.id" class="queue-row" type="button" @click="openPatient(patient.id)">
            <time>{{ patient.timeSlot || '门诊' }}</time>
            <span><strong>{{ patient.patientName }}</strong><small>{{ patient.patientGender }} · {{ patient.patientAge }} 岁 · {{ patient.departmentName }}</small></span>
            <em :class="statusClass(patient.status)">{{ patient.status }}</em>
          </button>
        </div>
        <div v-else class="empty-state">暂无今日预约</div>
      </article>
    </section>

    <DoctorSchedule />
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Refresh } from '@element-plus/icons-vue'
import request from '../../utils/request'
import { useRegistrationStore } from '../../stores'
import { getSampleScheduleSlots, isLocalSampleDataEnabled } from '../../data/doctorSampleData'
import DoctorSchedule from '../../components/DoctorSchedule.vue'

const router = useRouter()
const regStore = useRegistrationStore()
const slots = ref([])
const loading = ref(false)

const pad = value => String(value).padStart(2, '0')
const formatDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const today = new Date()
const todayDate = formatDate(today)
const startOfWeek = new Date(today)
const day = startOfWeek.getDay() || 7
startOfWeek.setDate(startOfWeek.getDate() - day + 1)

const weekDays = Array.from({ length: 7 }, (_, index) => {
  const date = new Date(startOfWeek)
  date.setDate(startOfWeek.getDate() + index)
  return {
    date: formatDate(date),
    day: date.getDate(),
    weekday: `周${'一二三四五六日'[index]}`,
    isToday: formatDate(date) === todayDate
  }
})
const weekRange = `${weekDays[0].date} 至 ${weekDays[6].date}`
const todayPatients = computed(() => regStore.registrations.filter(item => item.registrationDate === todayDate))
const todaySlots = computed(() => slots.value.filter(slot => slot.date === todayDate))
const metrics = computed(() => [
  { label: '今日预约', value: todayPatients.value.length, detail: '按预约时段有序接诊' },
  { label: '候诊人数', value: todayPatients.value.filter(item => item.status === '待就诊').length, detail: '等待医生接诊' },
  { label: '已完成接诊', value: todayPatients.value.filter(item => item.status === '已就诊').length, detail: '今日门诊记录' },
  { label: '今日班次', value: todaySlots.value.length ? todaySlots.value.map(item => `${item.timeSlot}门诊`).join('、') : '暂无', detail: todaySlots.value.length ? `${todaySlots.value.reduce((sum, item) => sum + item.capacity, 0)} 个号源` : '请先配置排班' }
])

function slotsFor(date) { return slots.value.filter(slot => slot.date === date) }
function statusClass(status) { return ({ 待就诊: 'waiting', 就诊中: 'active', 已就诊: 'done', 已取消: 'cancelled' })[status] || '' }
function openPatient(id) { router.push({ name: 'PatientSummary', params: { regId: id } }) }

async function loadOverview() {
  loading.value = true
  await regStore.loadTodayRegistrations({ background: true }).catch(() => {})
  try {
    const response = await request.get('/api/doctor/my-schedule', { quiet: true })
    slots.value = response.data?.length ? response.data : (isLocalSampleDataEnabled ? getSampleScheduleSlots() : [])
  } catch {
    slots.value = isLocalSampleDataEnabled ? getSampleScheduleSlots() : []
  } finally {
    loading.value = false
  }
}

onMounted(loadOverview)
</script>

<style scoped>
.schedule-page { max-width: 1380px; margin: 0 auto; padding: 2px 0 30px; color: var(--yn-ink); }
.page-intro { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; padding: 25px 0 20px; border-bottom: 1px solid var(--yn-line); }
.page-kicker { color: var(--yn-teal-text); font-size: 14px; }
.page-intro h1 { margin: 6px 0 9px; padding-left: 17px; border-left: 6px solid var(--yn-accent); color: var(--yn-ink); font-size: 28px; font-weight: 400; line-height: 1.35; }
.page-intro p { max-width: 850px; margin: 0 0 0 23px; color: var(--yn-muted); font-size: 16px; line-height: 1.6; }
.refresh-button { flex: 0 0 auto; height: 40px; border-radius: 2px; }
.metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin: 20px 0; }
.metric-card { min-height: 112px; padding: 17px 20px; border: 1px solid var(--yn-line); background: var(--yn-paper); }
.metric-card span, .metric-card strong, .metric-card small { display: block; }
.metric-card span { color: var(--yn-muted); font-size: 15px; }
.metric-card strong { margin-top: 9px; color: var(--yn-ink); font-size: 28px; font-weight: 500; }
.metric-card small { margin-top: 5px; color: var(--yn-muted); font-size: 13px; }
.overview-grid { display: grid; grid-template-columns: 1.08fr .92fr; gap: 16px; }
.overview-panel { min-width: 0; border: 1px solid var(--yn-line); background: var(--yn-paper); }
.panel-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 55px; padding: 0 18px; border-bottom: 1px solid var(--yn-line); }
.panel-heading > div { display: flex; align-items: center; gap: 10px; }
.panel-heading h2 { margin: 0; font-size: 20px; font-weight: 400; }
.panel-heading > span { color: var(--yn-muted); font-size: 13px; }
.heading-mark { width: 4px; height: 22px; background: var(--yn-teal-text); }
.week-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.week-day { min-height: 126px; padding: 12px 7px; border-right: 1px solid var(--yn-line); text-align: center; }
.week-day:last-child { border-right: 0; }
.week-day.today { background: #f3f7f4; }
.day-title { color: var(--yn-muted); font-size: 13px; }
.week-day > strong { display: block; margin: 6px 0 10px; font-size: 20px; font-weight: 500; }
.shift-list { display: grid; gap: 5px; }
.shift-list span { display: block; padding: 5px 2px; border: 1px solid #b9d4c2; color: var(--yn-teal-ink); font-size: 11px; line-height: 1.35; }
.shift-list span.stopped { border-color: var(--yn-line); color: var(--yn-muted); }
.rest-label { color: var(--yn-muted); font-size: 12px; }
.queue-list { max-height: 234px; overflow-y: auto; }
.queue-row { display: grid; grid-template-columns: 54px minmax(0, 1fr) auto; align-items: center; width: 100%; gap: 10px; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--yn-line); background: #fff; color: var(--yn-ink); text-align: left; }
.queue-row:hover { background: #f7faf8; }
.queue-row time { color: var(--yn-muted); font-size: 13px; }
.queue-row strong, .queue-row small { display: block; }
.queue-row strong { font-size: 16px; font-weight: 500; }
.queue-row small { margin-top: 3px; color: var(--yn-muted); font-size: 13px; }
.queue-row em { padding: 3px 8px; border: 1px solid var(--yn-line); font-style: normal; font-size: 13px; white-space: nowrap; }
.queue-row em.waiting { color: #80510f; background: #fffaf0; border-color: #ead8b3; }
.queue-row em.active { color: var(--yn-teal-ink); background: #f1f8f3; border-color: #b9d4c2; }
.queue-row em.done { color: #46514a; }
.queue-row em.cancelled { color: #a02f2f; background: #fff4f4; border-color: #edc4c4; }
.empty-state { padding: 50px 16px; color: var(--yn-muted); text-align: center; }
@media (max-width: 1000px) { .overview-grid { grid-template-columns: 1fr; } }
@media (max-width: 760px) { .page-intro { display: block; } .refresh-button { margin-top: 16px; } .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); } .week-grid { overflow-x: auto; grid-template-columns: repeat(7, 118px); } .queue-row { grid-template-columns: 48px minmax(0, 1fr); } .queue-row em { grid-column: 2; justify-self: start; } }
</style>
