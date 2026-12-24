<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { inbox } from '../../api/outpatient-exams'
import { listAppointments, startVisit } from '../../api/outpatient'

const route = useRoute()
const router = useRouter()
const history = computed(() => route.path === '/history')
const scope = computed(() =>
  history.value
    ? 'history'
    : ['active', 'reports'].includes(route.query.scope)
      ? route.query.scope
      : 'today',
)
const pageSize = 20
const page = ref(1)
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const opening = ref('')
const error = ref('')
const openError = ref('')
const checkedTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  timeStyle: 'short',
  hour12: false,
})
const states = { COMPLETED: '已完成', IN_PROGRESS: '接诊中', CANCELLED: '已取消' }

function status(row) {
  return row.status === 'BOOKED' ? (row.checked_in_at_ms ? '候诊中' : '未报到') : states[row.status]
}

function action(row) {
  if (row.status === 'IN_PROGRESS') return '继续接诊'
  if (row.status === 'COMPLETED') return row.encounter_id ? '查看病历' : ''
  return row.status === 'BOOKED' && row.checked_in_at_ms ? '接诊' : ''
}

const startIds = new Map()
let revision = 0
let timer
async function refresh() {
  const current = ++revision
  clearTimeout(timer)
  loading.value = true
  try {
    const offset = (page.value - 1) * pageSize
    const data =
      scope.value === 'reports'
        ? await inbox(pageSize, offset)
        : await listAppointments(scope.value, pageSize, offset)
    if (current !== revision) return
    total.value = data.total
    rows.value = data.appointments || data.items || []
    error.value = ''
    if (page.value > 1 && !rows.value.length) page.value = 1
  } catch (e) {
    if (current === revision) error.value = e.message
  } finally {
    if (current === revision) {
      loading.value = false
      if (!history.value) timer = setTimeout(refresh, 10000)
    }
  }
}
watch(
  scope,
  () => {
    page.value = 1
    openError.value = ''
  },
  { flush: 'sync' },
)
watch(
  [scope, page],
  () => {
    rows.value = []
    error.value = ''
    refresh()
  },
  { immediate: true },
)
onUnmounted(() => {
  ++revision
  clearTimeout(timer)
})

async function open(row) {
  if (opening.value || !action(row)) return
  opening.value = row.appointment_id
  openError.value = ''
  const origin = route.fullPath
  try {
    let id = row.encounter_id
    if (!id) {
      const key = row.appointment_id
      if (!startIds.has(key)) startIds.set(key, crypto.randomUUID())
      id = (await startVisit(key, startIds.get(key))).encounter_id
      startIds.delete(key)
    }
    if (!id) throw Error('未获取到就诊编号，请刷新列表')
    if (origin === route.fullPath) await router.push('/outpatient/' + encodeURIComponent(id))
  } catch (e) {
    openError.value = e.message
  } finally {
    opening.value = ''
  }
}
</script>

<template>
  <div class="history-page">
    <header class="business-page-heading">
      <h1>{{ history ? '门诊历史' : '门诊接诊' }}</h1>
      <span>共 {{ total }} 条</span>
      <el-button :loading="loading" @click="refresh">刷新列表</el-button>
    </header>
    <nav v-if="!history" aria-label="选择门诊列表">
      <router-link to="/outpatient" :class="{ selected: scope === 'today' }">今日预约</router-link>
      <router-link to="/outpatient?scope=active" :class="{ selected: scope === 'active' }"
        >未结门诊（含往日）</router-link
      >
      <router-link to="/outpatient?scope=reports" :class="{ selected: scope === 'reports' }"
        >待阅报告</router-link
      >
    </nav>
    <el-alert v-if="error || openError" :title="error || openError" type="error" :closable="false" />
    <div class="table-wrap">
      <table v-if="scope === 'reports'">
        <thead>
          <tr>
            <th>发布时间</th>
            <th>患者编号</th>
            <th>检查项目</th>
            <th>报告摘要</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.exam_id">
            <td>
              {{
                new Date(row.published_at_ms).toLocaleString('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                  hour12: false,
                })
              }}
            </td>
            <td>{{ row.patient_id }}</td>
            <td>{{ row.name }}</td>
            <td class="id">{{ row.summary }}</td>
            <td>
              <el-button
                type="primary"
                size="small"
                @click="router.push('/outpatient/' + encodeURIComponent(row.encounter_id))"
                >查看报告</el-button
              >
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td class="empty" colspan="5">
              {{ loading ? '正在读取报告' : error ? '未能读取报告' : '暂无待阅报告' }}
            </td>
          </tr>
        </tbody>
      </table>
      <table v-else>
        <thead>
          <tr>
            <th>就诊日期</th>
            <th>时段</th>
            <th>患者编号</th>
            <th>预约编号</th>
            <th>科室</th>
            <th>报到时间</th>
            <th>状态</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.appointment_id">
            <td>{{ row.date }}</td>
            <td>{{ row.time_slot === 'AM' ? '上午' : '下午' }}</td>
            <td>{{ row.patient_id }}</td>
            <td class="id">{{ row.appointment_id }}</td>
            <td>{{ row.department }}</td>
            <td>{{ row.checked_in_at_ms ? checkedTime.format(row.checked_in_at_ms) : '—' }}</td>
            <td :class="{ waiting: row.status === 'BOOKED' && row.checked_in_at_ms }">
              {{ status(row) }}
            </td>
            <td>
              <el-button
                v-if="action(row)"
                size="small"
                :type="row.status === 'COMPLETED' ? 'default' : 'primary'"
                :loading="opening === row.appointment_id"
                :disabled="!!opening || !!error"
                @click="open(row)"
              >
                {{ action(row) }}
              </el-button>
              <span v-else>{{ row.status === 'COMPLETED' ? '暂无病历' : '—' }}</span>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td class="empty" colspan="8">
              {{ loading ? '正在获取预约' : error ? '未能获取预约' : '暂无门诊记录' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <el-pagination
      v-if="total > pageSize"
      v-model:current-page="page"
      :page-size="pageSize"
      :total="total"
      layout="prev, pager, next"
      :disabled="!!opening"
    />
  </div>
</template>

<style scoped>
.business-page-heading {
  align-items: center;
}
.business-page-heading button {
  margin-left: auto;
}
nav {
  display: flex;
  gap: 4px 18px;
  flex-wrap: wrap;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--yn-line);
}
nav a {
  padding: 10px 0;
  color: var(--yn-ink);
  text-decoration: none;
}
nav .selected {
  color: var(--yn-teal-text);
  border-bottom: 2px solid var(--yn-teal-mark);
}
.table-wrap {
  overflow-x: auto;
}
table {
  width: 100%;
  min-width: 820px;
  text-align: left;
  border-collapse: collapse;
}
td,
th {
  padding: 10px 12px;
  border: 1px solid #cddbd0;
}
th {
  background: #edf4ef;
  color: #365240;
  font-weight: 600;
}
.id {
  overflow-wrap: anywhere;
  max-width: 300px;
}
th:last-child,
td:last-child {
  width: 120px;
  text-align: center;
}
td.empty {
  height: 150px;
  color: var(--yn-muted);
}
.waiting {
  color: #b14322;
}
tbody tr:hover {
  background: var(--yn-hover);
}
.el-pagination {
  justify-content: flex-end;
  margin-top: 12px;
}
</style>
