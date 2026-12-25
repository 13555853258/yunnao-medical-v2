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
<style scoped src="./styles/workbench.css"></style>
<style scoped src="./styles/workbench-zip.css"></style>
