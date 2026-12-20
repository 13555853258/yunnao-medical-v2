<template>
  <div class="workbench-page zip-workbench-page">
    <header class="business-page-heading"><h1>工作台与排班</h1><span>{{ fullDate }} · {{ doctorStore.doctorName }}医生</span></header>
    <div class="content-view">
      <section class="portal-shortcuts" aria-label="医生快捷入口">
        <router-link class="portal-tile tile-teal" :to="scheduleRoute" @click="scrollOnSchedulePage"><el-icon><Calendar /></el-icon><span>门诊出诊表</span></router-link>
        <button class="portal-tile tile-sand" type="button" @click="openReception()"><el-icon><User /></el-icon><span>患者接诊</span></button>
        <button class="portal-tile tile-paper" type="button" @click="openFirstPatient('record')"><el-icon><Document /></el-icon><span>电子病历</span></button>
        <button class="portal-tile tile-green" type="button" @click="openFirstPatient('orders')"><el-icon><Files /></el-icon><span>检查与处方</span></button>
      </section>

      <section class="portal-card-grid" aria-label="门诊工作信息">
        <article class="portal-card">
          <img class="portal-card-image" src="/images/clinic-garden.png" alt="医院庭院" />
          <div class="portal-card-heading">
            <h2>今日门诊</h2>
            <router-link :to="scheduleRoute" @click="scrollOnSchedulePage">查看排班</router-link>
          </div>
        </article>
        <article class="portal-card">
          <img class="portal-card-image" src="/images/clinic-atrium.png" alt="医院门诊大厅" />
          <div class="portal-card-heading">
            <h2>候诊患者</h2>
            <button type="button" @click="openReception()">患者列表</button>
          </div>
        </article>
        <article class="portal-card">
          <img class="portal-card-image" src="/images/clinical-team.png" alt="医生团队进行病例讨论" />
          <div class="portal-card-heading">
            <h2>诊疗工作站</h2>
            <button type="button" @click="openFirstPatient('record')">进入病历</button>
          </div>
        </article>
      </section>

      <div class="toolbar-row">
        <div>
          <strong class="workbench-module-title">今日门诊概况</strong>
          <span v-if="doctorStore.departmentName" class="heading-meta">{{ doctorStore.departmentName }}</span>
        </div>
        <button class="primary-btn" type="button" @click="openReception()">开始接诊</button>
      </div>
      <div class="metrics">
        <article class="metric">
          <div class="metric-head">今日预约</div>
          <div class="metric-value">{{ regStore.totalCount }} <span>位</span></div>
        </article>
        <article class="metric">
          <div class="metric-head">候诊人数</div>
          <div class="metric-value">{{ regStore.waitingCount }} <span>位</span></div>
        </article>
        <article class="metric">
          <div class="metric-head">已完成接诊</div>
          <div class="metric-value">{{ regStore.doneCount }} <span>位</span></div>
        </article>
        <article class="metric">
          <div class="metric-head">今日班次 <small v-if="scheduleStatus === 'sample'">示例</small></div>
          <div class="metric-value today-shift">{{ todayShiftLabel }}</div>
        </article>
      </div>

      <div id="scheduleGrid" ref="scheduleGrid" class="schedule-grid">
        <section class="panel schedule-panel" aria-labelledby="schedule-title">
          <header class="panel-head schedule-header">
            <h2 id="schedule-title" class="workbench-module-title">我的排班</h2>
            <div class="week-navigation">
              <button type="button" aria-label="上一周" :disabled="weekOffset === 0" @click="weekOffset--">
                <el-icon><ArrowLeft /></el-icon>
              </button>
              <span aria-live="polite">{{ weekLabel }}</span>
              <button type="button" aria-label="下一周" :disabled="!canShowNextWeek" @click="weekOffset++">
                <el-icon><ArrowRight /></el-icon>
              </button>
            </div>
          </header>
          <div class="week-scroll" tabindex="0" role="region" aria-label="周排班表">
            <table class="week-schedule" aria-labelledby="schedule-title">
              <thead>
                <tr>
                  <th scope="col">班次</th>
                  <th v-for="day in weekDays" :key="day.date" scope="col" :aria-current="day.isToday ? 'date' : undefined">
                    <span class="week-day-name">{{ day.weekday }}</span>
                    <time :datetime="day.date" :class="['week-date', { 'is-today': day.isToday }]">{{ day.day }}</time>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="shift in shifts" :key="shift.name">
                  <th scope="row">
                    {{ shift.name }}
                    <small class="shift-time">{{ shift.time }}</small>
                  </th>
                  <td v-for="day in weekDays" :key="day.date">
                    <div v-if="day.slots[shift.name]" class="shift-card" :class="{ 'is-stopped': !day.slots[shift.name].enabled }">
                      <strong>{{ day.slots[shift.name].enabled ? '门诊' : '停诊' }}</strong>
                      <span v-if="day.slots[shift.name].departmentName" class="shift-department" :title="day.slots[shift.name].departmentName">
                        {{ day.slots[shift.name].departmentName }}
                      </span>
                      <span v-if="day.slots[shift.name].enabled" class="shift-capacity">
                        余 {{ day.slots[shift.name].remaining }}/{{ day.slots[shift.name].capacity }} 号
                      </span>
                    </div>
                    <div v-else class="shift-empty">
                      <abbr :title="emptyShiftLabel(day, shift.name)">—</abbr>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <footer class="schedule-note">
            <template v-if="scheduleStatus === 'error'">
              <span role="alert">排班读取失败</span>
              <button type="button" class="reception-link" @click="loadSchedule">重试</button>
            </template>
            <span v-else-if="scheduleStatus === 'loading'" role="status">正在读取排班…</span>
            <span v-else-if="scheduleStatus === 'sample'">示例排班 · 班次时间为参考</span>
            <span v-else>今天起 60 天内可查 · 班次时间为参考</span>
          </footer>
        </section>

        <section class="panel reception-panel" aria-labelledby="reception-title">
          <header class="panel-head">
            <h2 id="reception-title" class="workbench-module-title">今日接诊</h2>
            <span class="panel-sub">共 {{ regStore.totalCount }} 位预约</span>
            <button class="reception-link" type="button" @click="openReception()">查看全部</button>
          </header>
          <div class="panel-body appointments-panel">
            <button v-for="patient in receptionPreview" :key="patient.id" class="appointment" type="button" @click="openReception(patient)">
              <span class="appointment-time">{{ patient.timeSlot || '待定' }}</span>
              <span>
                <b class="appointment-name">{{ patient.patientName }}</b>
                <small class="appointment-complaint">{{ patient.patientGender }} · {{ patient.patientAge }}岁 · {{ patient.departmentName }}</small>
              </span>
              <strong :class="statusClass(patient.status)">{{ patient.status }}</strong>
            </button>
            <div v-if="receptionPreview.length === 0" class="empty-hint">暂无今日接诊记录</div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
<script setup>
import { computed, ref, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, ArrowRight, Calendar, CircleCheck, Clock, Document, Files, FirstAidKit, Refresh, Search, User } from '@element-plus/icons-vue'
import { useDoctorStore, useRegistrationStore } from '../../stores'
import request from '../../utils/request'
import { getSampleScheduleSlots, isLocalSampleDataEnabled } from '../../data/doctorSampleData'

const route = useRoute()
const router = useRouter()
const scheduleRoute = { name: 'Schedule', hash: '#scheduleGrid' }
const scheduleGrid = ref(null)
const doctorStore = useDoctorStore()
const regStore = useRegistrationStore()
const stats = computed(() => [
  { label: '今日挂号数', count: regStore.totalCount, icon: User, tone: 'stat-blue' },
  { label: '待就诊', count: regStore.waitingCount, icon: Clock, tone: 'stat-teal' },
  { label: '就诊中', count: regStore.activeCount, icon: FirstAidKit, tone: 'stat-neutral' },
  { label: '已完成', count: regStore.doneCount, icon: CircleCheck, tone: 'stat-gray' }
])

// 本地绑定 v-model，同步到 store
const keyword = ref(regStore.keyword)
const statusFilter = ref(regStore.statusFilter)

const now = ref(new Date())
const greeting = computed(() => {
  const hour = now.value.getHours()
  if (hour < 11) return '早上好'
  if (hour < 14) return '中午好'
  return hour < 18 ? '下午好' : '晚上好'
})
const fullDate = computed(() => now.value.toLocaleDateString('zh-CN', {
  year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
}))
const currentTime = computed(() => now.value.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }))

const firstWaitingPatient = computed(() => regStore.filteredList.find(item => ['待就诊', '就诊中'].includes(item.status)))
const receptionPreview = computed(() => regStore.filteredList.slice(0, 5))
const shifts = [
  { name: '上午', time: '08:00' },
  { name: '下午', time: '13:30' },
  { name: '夜班', time: '18:00' }
]
const weekOffset = ref(0)
const slots = ref([])
const scheduleStatus = ref('loading')
const todayDate = computed(() => localDate(now.value))
const lastScheduleDate = computed(() => {
  const date = new Date(now.value)
  date.setDate(date.getDate() + 60)
  return localDate(date)
})
const slotsByDate = computed(() => {
  const days = new Map()
  for (const slot of slots.value) {
    if (!days.has(slot.date)) days.set(slot.date, {})
    days.get(slot.date)[slot.timeSlot] = slot
  }
  return days
})
const todayShiftLabel = computed(() => {
  if (scheduleStatus.value === 'loading') return '读取中'
  if (scheduleStatus.value === 'error') return '读取失败'

  const todaySlots = slotsByDate.value.get(todayDate.value)
  if (!todaySlots) return '未排班'

  const activeShifts = shifts.filter(shift => todaySlots[shift.name]?.enabled)
  return activeShifts.length ? activeShifts.map(shift => `${shift.name}门诊`).join('、') : '停诊'
})
const weekDays = computed(() => {
  const base = new Date(now.value)
  base.setDate(base.getDate() - (base.getDay() + 6) % 7 + weekOffset.value * 7)
  return ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((weekday, index) => {
    const date = new Date(base)
    date.setDate(base.getDate() + index)
    const value = localDate(date)
    return {
      weekday,
      date: value,
      day: date.getDate(),
      isToday: value === todayDate.value,
      isPast: value < todayDate.value,
      slots: slotsByDate.value.get(value) || {}
    }
  })
})

const weekLabel = computed(() => {
  const [first, last] = [weekDays.value[0], weekDays.value[6]]
  const [firstYear, firstMonth] = first.date.split('-').map(Number)
  const [lastYear, lastMonth] = last.date.split('-').map(Number)
  const showYear = firstYear !== now.value.getFullYear() || firstYear !== lastYear
  const start = `${showYear ? firstYear + '年' : ''}${firstMonth}月${first.day}日`
  const end = `${firstYear !== lastYear ? lastYear + '年' : ''}${firstMonth !== lastMonth || firstYear !== lastYear ? lastMonth + '月' : ''}${last.day}日`
  return `${start} – ${end}`
})
const canShowNextWeek = computed(() => weekDays.value[6].date < lastScheduleDate.value)

function emptyShiftLabel(day, shift) {
  if (shift === '夜班') return '夜班暂无数据'
  if (scheduleStatus.value === 'loading') return '排班读取中'
  if (scheduleStatus.value === 'error') return '排班读取失败'
  if (day.isPast && scheduleStatus.value !== 'sample') return '历史排班不可查'
  if (day.date > lastScheduleDate.value) return '超出排班可查范围'
  return '未排班'
}

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
async function loadSchedule() {
  scheduleStatus.value = 'loading'
  try {
    const response = await request.get('/api/doctor/my-schedule', { quiet: true })
    slots.value = response.data || []
    scheduleStatus.value = 'ready'
  } catch {
    if (isLocalSampleDataEnabled) {
      slots.value = getSampleScheduleSlots()
      scheduleStatus.value = 'sample'
    } else {
      slots.value = []
      scheduleStatus.value = 'error'
    }
  }
}

const refreshFailed = ref(false)
const startingId = ref(null)
let timer

onMounted(() => {
  loadData()
  void loadSchedule()
  if (route.name === 'Schedule') void scrollToSchedule()
  timer = setInterval(refreshVisibleQueue, 30000)
  document.addEventListener('visibilitychange', refreshVisibleQueue)
})
onUnmounted(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', refreshVisibleQueue)
})

const statusClass = s => ({ '待就诊': 'waiting', '就诊中': 'active', '已就诊': 'done', '已取消': 'cancelled' }[s] || '')
const formatTime = t => t ? new Date(t).toLocaleString('zh-CN') : '--'

const loadData = async (background = false) => {
  try {
    await regStore.loadTodayRegistrations({ background })
    refreshFailed.value = false
  } catch {
    refreshFailed.value = true
  }
}

const refreshVisibleQueue = () => {
  if (document.hidden) return
  const previousDay = todayDate.value
  now.value = new Date()
  if (previousDay !== todayDate.value) void loadSchedule()
  if (startingId.value === null) void loadData(true)
}

const handleStart = async (row) => {
  if (startingId.value !== null) return
  startingId.value = row.id
  try {
    await regStore.startRegistration(row.id)
    ElMessage.success({ message: '已开始看诊', customClass: 'pumch-workbench-overlay' })
    await router.push(`/consultation/${row.id}`)
  } catch {
    // 请求层已提示接诊失败。
  } finally {
    startingId.value = null
  }
}

function openReception(patient = firstWaitingPatient.value || regStore.registrations[0]) {
  return router.push({
    name: 'PatientSummary',
    params: patient ? { regId: patient.id } : {}
  })
}
const openFirstPatient = (target = 'record') => {
  const row = regStore.filteredList.find(item => item.status === '待就诊' || item.status === '就诊中') || regStore.filteredList[0]
  if (!row) return openReception()
  const suffix = target === 'record' ? '?tab=record' : target === 'exam' ? '?tab=exam' : target === 'prescription' ? '?tab=prescription' : target === 'orders' ? '?tab=exam' : ''
  router.push(`/consultation/${row.id}${suffix}`)
}
async function scrollToSchedule() {
  await nextTick()
  scheduleGrid.value?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
}

function scrollOnSchedulePage() {
  if (route.name === 'Schedule') void scrollToSchedule()
}

watch(() => route.name, name => {
  if (name === 'Schedule') void scrollToSchedule()
})
</script>
<style scoped>
.workbench-page {
  padding: 2px;
  color: var(--yn-ink);
}

.welcome-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  min-height: 145px;
  padding: 28px 34px;
  border-radius: 3px;
  background: #f8f9f8;
  box-shadow: inset 0 0 0 1px var(--yn-line);
}

.welcome-banner h1 {
  margin: 8px 0 7px;
  font-size: 28px;
  font-weight: 400;
  line-height: 1.35;
}

.welcome-banner p {
  color: var(--yn-muted);
  font-size: 16px;
  line-height: 1.5;
}

.banner-time {
  flex: none;
  min-width: 155px;
  padding: 15px 19px;
  border: 1px solid var(--yn-line);
  border-radius: 3px;
  background: var(--yn-paper);
  color: var(--yn-muted);
  font-size: 14px;
}

.banner-time :is(span, strong, small) {
  display: block;
}

.banner-time strong {
  margin: 4px 0 1px;
  color: var(--yn-ink);
  font-size: 27px;
  font-weight: 400;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
}

.banner-time small {
  font-size: inherit;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin: 20px 0;
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 112px;
  padding: 19px;
  border: 1px solid var(--yn-line);
  background: var(--stat-fill);
  color: var(--stat-ink);
  line-height: 1.4;
}

.stat-blue { --stat-fill: #4f88aa; --stat-ink: #fff; }
.stat-teal { --stat-fill: #458b8d; --stat-ink: #fff; }
.stat-neutral { --stat-fill: #a98545; --stat-ink: #fff; }
.stat-gray { --stat-fill: #7a7a7a; --stat-ink: #fff; }

.stat-icon {
  flex: 0 0 46px;
  display: grid;
  place-items: center;
  height: 46px;
  font-size: 32px;
  color: #fff;
}

.stat-card :is(span, strong) {
  display: block;
  text-shadow: none;
}

.stat-card span {
  font-size: 18px;
}

.stat-card strong {
  margin: 3px 0 1px;
  font-size: 28px;
  font-weight: 500;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}

.queue-card {
  overflow: hidden;
  border: 1px solid var(--yn-line);
  border-radius: 3px;
  background: var(--yn-paper);
}

.queue-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 24px 26px 20px;
}

.queue-header h2 {
  margin: 5px 0 4px;
  font-size: 24px;
  font-weight: 400;
  line-height: 1.35;
}

.queue-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
}

.queue-actions .el-input { width: 185px; }
.queue-actions .el-select { width: 125px; }

.queue-actions :deep(.el-input__wrapper),
.queue-actions :deep(.el-select__wrapper) {
  min-height: 40px;
  border-radius: 3px;
  background: var(--yn-paper);
  box-shadow: 0 0 0 1px var(--yn-teal-border) inset;
}

.queue-actions :deep(.el-input__inner),
.queue-actions :deep(.el-select__wrapper),
.queue-actions :deep(.el-input__prefix) {
  font-size: 16px;
}

.queue-actions :deep(.el-input__wrapper.is-focus),
.queue-actions :deep(.el-select__wrapper.is-focused) {
  box-shadow: 0 0 0 1px var(--yn-focus) inset;
}

.refresh-btn,
.action-primary,
.action-success,
.action-ghost {
  border-radius: 3px;
  font-weight: 400;
  --el-button-text-color: var(--yn-ink);
  --el-button-bg-color: var(--yn-paper);
  --el-button-border-color: var(--yn-teal-border);
  --el-button-hover-text-color: var(--yn-accent);
  --el-button-hover-bg-color: var(--yn-teal-light);
  --el-button-hover-border-color: var(--yn-accent);
  --el-button-active-text-color: var(--yn-accent-hover);
  --el-button-active-bg-color: var(--yn-teal-light);
  --el-button-active-border-color: var(--yn-accent-hover);
}

.refresh-btn,
.action-primary {
  --el-button-text-color: #fff;
  --el-button-bg-color: var(--yn-accent);
  --el-button-border-color: var(--yn-accent);
  --el-button-hover-text-color: #fff;
  --el-button-hover-bg-color: var(--yn-accent-hover);
  --el-button-hover-border-color: var(--yn-accent-hover);
  --el-button-active-text-color: #fff;
  --el-button-active-bg-color: var(--yn-accent-hover);
  --el-button-active-border-color: var(--yn-accent-hover);
}

.refresh-btn {
  height: 40px;
  font-size: 16px;
}

.patient-table .el-button {
  min-height: 32px;
  font-size: 14px;
}

.queue-summary {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 11px 26px;
  border-block: 1px solid var(--yn-line);
  background: var(--yn-paper);
  color: var(--yn-muted);
  font-size: 14px;
}

.live-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 5px;
  border-radius: 50%;
  background: var(--yn-teal-mark);
}

.patient-table {
  --el-table-header-bg-color: var(--yn-teal-ink);
  --el-table-text-color: var(--yn-ink);
  font-size: 16px;
}

.patient-table :deep(th.el-table__cell) {
  height: 48px;
  color: #fff;
  font-weight: 400;
}

.patient-table :deep(thead th.el-table__cell:not(:last-child)) {
  box-shadow: inset -1px 0 #ffffff30;
}

.patient-table :deep(.el-table__inner-wrapper::before) {
  display: none;
}

.patient-cell {
  display: flex;
  align-items: center;
  gap: 11px;
}

.patient-cell strong,
.schedule-cell strong {
  display: block;
}

.patient-name-link {
  display: block;
  color: var(--yn-ink);
  font-weight: 500;
  text-decoration: none;
}

.patient-name-link:hover { color: var(--yn-ink); text-decoration: underline; }

.patient-cell strong,
.schedule-cell strong {
  font-weight: 500;
}

.muted-time,
.cancel-text {
  color: var(--yn-muted);
  font-size: 14px;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 5px;
  font-size: 14px;
  white-space: nowrap;
}

.status-pill i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.waiting   { background: #fff3df; color: #88500d; }
.active    { background: var(--yn-teal-light); color: var(--yn-teal-text); }
.done      { background: var(--yn-neutral); color: var(--yn-ink); }
.cancelled { background: #fff0f0; color: #a64545; }

.custom-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 50px;
  line-height: 1.5;
}

.custom-empty > div {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  color: var(--yn-muted);
  font-size: 32px;
}

.custom-empty strong {
  font-size: 18px;
  font-weight: 400;
}

.custom-empty span {
  color: var(--yn-muted);
  font-size: 14px;
}

.portal-shortcuts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin: 20px 0 14px;
}

.portal-tile {
  display: flex;
  min-height: 104px;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 5px;
  padding: 18px 20px;
  border: 1px solid var(--yn-line);
  border-top: 3px solid var(--yn-teal-mark);
  background: var(--yn-paper);
  color: var(--yn-ink);
  cursor: pointer;
  text-align: left;
  text-decoration: none;
}

.portal-tile:hover { border-color: var(--yn-teal-mark); background: #fbfdfb; }
.portal-tile .el-icon { color: var(--yn-teal-ink); font-size: 25px; }
.portal-tile span { font-size: 18px; font-weight: 600; }
.portal-tile small { color: var(--yn-muted); font-size: 14px; }

.portal-card-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 18px;
}

.portal-card,
.overview-panel {
  border: 1px solid var(--yn-line);
  background: var(--yn-paper);
}

.portal-card { min-height: 220px; padding: 0 20px 12px; }
.portal-card-image { display: block; width: calc(100% + 40px); height: 82px; margin: 0 -20px 16px; object-fit: cover; border-bottom: 1px solid var(--yn-line); }
.portal-card-heading,
.overview-panel-heading { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding-bottom: 12px; border-bottom: 1px solid var(--yn-line); }
.portal-card-heading h2,
.overview-panel-heading h2 { margin: 0; font-size: 20px; font-weight: 500; }
.portal-card-heading span { display: block; margin-top: 3px; color: var(--yn-muted); font-size: 13px; }
.portal-card-heading a,
.portal-card-heading button,
.overview-panel-heading a { padding: 0; border: 0; background: transparent; color: var(--yn-teal-text); font-size: 14px; text-decoration: none; cursor: pointer; }





.schedule-overview { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
.overview-panel { min-width: 0; padding: 18px 20px 14px; }
.overview-panel-heading span { color: var(--yn-muted); font-size: 14px; }
.week-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); margin-top: 14px; border-top: 1px solid var(--yn-line); border-left: 1px solid var(--yn-line); }
.week-day { min-height: 92px; padding: 10px 5px; border-right: 1px solid var(--yn-line); border-bottom: 1px solid var(--yn-line); text-align: center; }
.week-day span { display: block; color: var(--yn-muted); font-size: 13px; }
.week-day strong { display: block; margin: 7px 0; font-size: 20px; font-weight: 500; }
.week-day em { display: block; color: var(--yn-teal-text); font-size: 12px; font-style: normal; }
.week-day.today { background: #f4f8f5; }
.week-day.today span, .week-day.today strong { color: var(--yn-teal-ink); }
.reception-list { margin-top: 4px; }
.reception-row { display: grid; grid-template-columns: 70px minmax(0, 1fr) auto; align-items: center; gap: 12px; width: 100%; min-height: 47px; padding: 8px 0; border: 0; border-bottom: 1px solid var(--yn-line); background: transparent; color: var(--yn-ink); text-align: left; cursor: pointer; }
.reception-row:hover { color: var(--yn-teal-ink); }
.reception-row time { color: var(--yn-muted); font-size: 14px; }
.reception-row strong, .reception-row small { display: block; }
.reception-row strong { font-size: 15px; font-weight: 500; }
.reception-row small { margin-top: 2px; color: var(--yn-muted); font-size: 12px; }
.reception-row b { color: var(--yn-teal-text); font-size: 13px; font-weight: 500; white-space: nowrap; }
.reception-row b.waiting { color: #80510f; }
.reception-row b.active { color: var(--yn-teal-text); }
.reception-row b.done { color: var(--yn-muted); }

@media (max-width: 1100px) {
  .portal-card-grid { grid-template-columns: 1fr; }
  .portal-card { min-height: auto; }
}

@media (max-width: 850px) {
  .portal-shortcuts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .schedule-overview { grid-template-columns: 1fr; }
}

@media (max-width: 1100px) {
  .stats-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .queue-header { align-items: flex-start; flex-direction: column; }
  .queue-actions { width: 100%; }
}

@media (max-width: 700px) {
  .welcome-banner { padding: 24px; }
  .banner-time { display: none; }
  .stats-grid { grid-template-columns: 1fr; }
  .queue-actions .el-input { width: 100%; }
}

<style scoped>
.zip-workbench-page{max-width:100%;padding:0;color:var(--yn-ink)}
.zip-workbench-page .heading-meta{color:var(--yn-muted);font-size:14px}.zip-workbench-page .content-view{overflow:visible}
.zip-workbench-page .portal-shortcuts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:8px 0 24px}.zip-workbench-page .portal-tile{height:132px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;border:1px solid rgba(38,51,46,.08);color:#fff;font-size:16px;font-weight:600;text-decoration:none}.zip-workbench-page .portal-tile .el-icon{font-size:38px}.zip-workbench-page .tile-teal{background:#59a3a6}.zip-workbench-page .tile-sand{background:#e6cc91}.zip-workbench-page .tile-paper{background:#f3f4f2;color:#26332e}.zip-workbench-page .tile-green{background:#08783f}
.zip-workbench-page .portal-card-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-bottom:24px}.zip-workbench-page .portal-card{min-width:0;border:1px solid #dfe6e2;background:#fff}.zip-workbench-page .portal-card-image{display:block;width:100%;height:150px;object-fit:cover;border:0;margin:0}.zip-workbench-page .portal-card-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:58px;border-bottom:1px solid #dfe6e2}.zip-workbench-page .portal-card-heading h2{margin:0;font-size:20px;font-weight:500}.zip-workbench-page .portal-card-heading a,.zip-workbench-page .portal-card-heading button{padding:5px 12px;border:1px solid #dfe6e2;background:#fff;color:#68766f;font-size:12px;text-decoration:none;cursor:pointer}
.zip-workbench-page .toolbar-row{display:flex;align-items:center;justify-content:space-between;padding:10px 0}.zip-workbench-page .toolbar-row strong{font-size:16px}.zip-workbench-page .primary-btn{padding:9px 15px;border:1px solid #08783f;background:#08783f;color:#fff;font-weight:700}.zip-workbench-page .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:12px}.zip-workbench-page .metric{border:1px solid #dfe6e2;background:#fff}.zip-workbench-page .metric-head{padding:8px 10px;background:#edf4ef;border-bottom:1px solid #dfe6e2;color:#68766f;font-size:12px}.zip-workbench-page .metric-value{padding:10px;font-size:24px;font-weight:700}
.zip-workbench-page .schedule-grid{display:grid;grid-template-columns:minmax(0,2.1fr) minmax(290px,1fr);gap:12px;min-height:0;align-items:start}.zip-workbench-page .panel{display:flex;flex-direction:column;min-width:0;min-height:0;border:1px solid #dfe6e2;background:#fff}.zip-workbench-page .panel-head{display:flex;align-items:center;justify-content:space-between;min-height:47px;padding:0 14px;background:#edf4ef;border-bottom:1px solid #dfe6e2}.zip-workbench-page .panel-sub{color:#68766f;font-size:12px}.zip-workbench-page .panel-body{padding:12px 14px}.zip-workbench-page .appointments-panel{padding:0}.zip-workbench-page .appointment{display:grid;grid-template-columns:62px minmax(0,1fr) 76px;align-items:center;width:100%;padding:10px;border:0;border-bottom:1px solid #e7eeea;background:#fff;color:#26332e;text-align:left;cursor:pointer}.zip-workbench-page .appointment:hover{background:#f7faf8}.zip-workbench-page .appointment-time{color:#68766f;font-size:12px}.zip-workbench-page .appointment-name,.zip-workbench-page .appointment-complaint{display:block}.zip-workbench-page .appointment-name{font-size:14px}.zip-workbench-page .appointment-complaint{margin-top:3px;color:#68766f;font-size:12px}.zip-workbench-page .appointment strong{font-size:12px;text-align:right}.zip-workbench-page .waiting{color:#8b6500}.zip-workbench-page .active{color:#08783f}.zip-workbench-page .done{color:#68766f}.zip-workbench-page .empty-hint{padding:24px;text-align:center;color:#8b9b92}
@media(max-width:1100px){.zip-workbench-page .portal-card-grid{grid-template-columns:1fr}.zip-workbench-page .schedule-grid{grid-template-columns:1fr}}@media(max-width:760px){.zip-workbench-page .portal-shortcuts{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.zip-workbench-page .portal-tile{height:96px;font-size:14px}.zip-workbench-page .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.zip-workbench-page .appointment{grid-template-columns:48px minmax(0,1fr) 70px}}
/* 工作台快捷入口保留各自的色块，其他页面仍以白底和绿色结构线为主。 */
.zip-workbench-page .portal-tile { border-color:transparent; }
.zip-workbench-page .tile-teal { background:#59a3a6; color:#fff; }
.zip-workbench-page .tile-teal .el-icon { color:#fff; }
.zip-workbench-page .tile-sand { background:#e6cc91; color:#25352b; }
.zip-workbench-page .tile-sand .el-icon { color:#25352b; }
.zip-workbench-page .tile-paper { background:#f3f4f2; color:#26332e; }
.zip-workbench-page .tile-paper .el-icon { color:#287c39; }
.zip-workbench-page .tile-green { background:#08783f; border-color:#08783f; color:#fff; }
.zip-workbench-page .tile-green .el-icon { color:#fff; }
.zip-workbench-page .portal-tile:hover { filter:brightness(.96); }
.zip-workbench-page .metric-head,.zip-workbench-page .panel-head { background:#fff; color:#526158; }

.zip-workbench-page .schedule-grid { scroll-margin-top: 16px; }
.reception-link { padding: 0; border: 0; background: transparent; color: var(--yn-teal-text); font-size: 14px; cursor: pointer; }
.reception-link:hover { text-decoration: underline; }
.zip-workbench-page .toolbar-row .heading-meta { margin-left: 12px; }
.zip-workbench-page .workbench-module-title { font-size: 16px; font-weight: 700; }
.zip-workbench-page .metric,
.zip-workbench-page .schedule-grid > .panel { border-color: var(--yn-line); border-radius: var(--yn-radius-card); }
.zip-workbench-page .metric-head { padding: 6px 12px; border-color: var(--yn-line); font-size: 13px; }
.zip-workbench-page .metric-head small { margin-left: 4px; color: var(--yn-muted); }
.zip-workbench-page .metric-value { padding: 8px 12px; font-size: 20px; font-variant-numeric: tabular-nums; }
.metric-value span { font-size: 13px; font-weight: 400; }
.zip-workbench-page .today-shift { min-height: 40px; font-size: 16px; line-height: 24px; }
.zip-workbench-page .schedule-grid .panel-head { flex-wrap: wrap; gap: 4px 8px; min-height: 44px; padding: 4px 12px; border-color: var(--yn-line); }
.week-navigation { display: flex; align-items: center; gap: 4px; white-space: nowrap; font-size: 14px; font-variant-numeric: tabular-nums; }
.week-navigation button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: var(--yn-radius-card);
  background: transparent;
  color: var(--yn-ink);
  cursor: pointer;
}
.week-navigation button:hover:not(:disabled) { background: var(--yn-teal-light); color: var(--yn-teal-ink); }
.week-navigation button:disabled { opacity: .35; cursor: default; }

.week-scroll { overflow-x: auto; margin-inline: 8px; }
.week-schedule { width: 100%; min-width: 555px; border-collapse: collapse; table-layout: fixed; font-size: 14px; }
.week-schedule th, .week-schedule td { padding: 6px 3px; }
.week-schedule thead th { text-align: center; font-weight: 400; }
.week-schedule thead th:first-child, .week-schedule tbody th { width: 54px; text-align: left; }
.week-schedule thead th:first-child, .week-day-name { color: var(--yn-muted); font-size: 13px; }
.week-day-name { display: block; }
.week-date {
  display: inline-grid;
  place-items: center;
  min-width: 25px;
  height: 25px;
  margin-top: 3px;
  font-size: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.week-date.is-today { border-radius: 50%; background: var(--yn-accent); color: var(--yn-accent-ink); }
.week-schedule tbody tr { border-top: 1px solid var(--yn-line); }
.week-schedule tbody th { vertical-align: middle; font-size: 13px; font-weight: 600; }
.shift-time { display: block; margin-top: 2px; color: var(--yn-muted); font-size: 12px; font-weight: 400; }
.shift-card, .shift-empty { min-height: 58px; border-radius: 4px; }
.shift-card {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 4px 5px;
  border-left: 3px solid var(--yn-teal-mark);
  background: #edf4ef;
  color: var(--yn-teal-ink);
}
.shift-card strong { color: inherit; font-weight: 600; }
.shift-card span { color: var(--yn-muted); font-size: 12px; }
.shift-department { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.shift-capacity { font-variant-numeric: tabular-nums; }
.shift-card.is-stopped { border-color: #b39250; background: #f6f0e5; color: #76561d; }
.shift-empty { display: grid; place-items: center; color: #858e88; font-size: 12px; }
.shift-empty abbr { text-decoration: none; }
.schedule-note { display: flex; align-items: center; gap: 8px; padding: 7px 12px; border-top: 1px solid var(--yn-line); color: var(--yn-muted); font-size: 12px; }

.zip-workbench-page .reception-panel .appointment { grid-template-columns: 50px minmax(0, 1fr) 55px; gap: 6px; padding: 8px 12px; }
.zip-workbench-page .reception-panel .appointment-complaint { overflow-wrap: anywhere; }
.zip-workbench-page .portal-card-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 12px; }
.zip-workbench-page .portal-card { min-height: 0; padding: 0; }
.zip-workbench-page .portal-card-image { height: 116px; }
.zip-workbench-page .portal-card-heading { min-height: 46px; padding: 8px 12px; border-bottom: 0; }
.zip-workbench-page .portal-card-heading h2 { font-size: var(--yn-type-section); font-weight: 600; }
@media (max-width: 760px) {
  .zip-workbench-page .portal-card-grid { gap: 8px; }
  .zip-workbench-page .portal-card-image { height: 82px; }
  .zip-workbench-page .portal-card-heading { flex-wrap: wrap; padding: 6px 8px; }
}
@media (max-width: 520px) {
  .zip-workbench-page .portal-card-grid { grid-template-columns: 1fr; }
  .zip-workbench-page .portal-card { display: grid; grid-template-columns: 100px minmax(0, 1fr); }
  .zip-workbench-page .portal-card-image { height: 62px; }
}
</style>
