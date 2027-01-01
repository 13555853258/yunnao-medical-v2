<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { inbox, reviewExam } from '../../api/outpatient-exams'
import { listPreAdmissions } from '../../api/caseAssistant'
import {
  findOutpatientTransfer,
  isActiveTransfer,
  transferInpatientLink,
  transferStatusLabel,
} from '../../utils/outpatientTransfer'
import {
  callAppointment,
  callNextPatient,
  listAppointments,
  listCallQueue,
  requeueAppointment,
  skipAppointment,
  startVisit,
} from '../../api/outpatient'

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
const queueItems = ref([])
const loading = ref(false)
const opening = ref('')
const actionBusy = ref('')
const error = ref('')
const openError = ref('')
const queueError = ref('')
const actionError = ref('')
const notice = ref('')
const selectedReport = ref(null)
const reviewingReport = ref(false)
const reportDialogError = ref('')

function openReport(row) {
  if (row.appointment_id) {
    router.push('/outpatient/' + encodeURIComponent(row.encounter_id))
    return
  }
  reportDialogError.value = ''
  selectedReport.value = row
}

async function confirmReviewReport() {
  const current = selectedReport.value
  if (!current || reviewingReport.value) return
  reviewingReport.value = true
  reportDialogError.value = ''
  try {
    await reviewExam(current.exam_id)
    selectedReport.value = null
    notice.value = '已确认阅览报告：' + current.name
    await refresh()
  } catch (err) {
    reportDialogError.value = err?.message || '确认已阅失败，请重试。'
  } finally {
    reviewingReport.value = false
  }
}
const checkedTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  timeStyle: 'short',
  hour12: false,
})
const states = { COMPLETED: '已完成', IN_PROGRESS: '接诊中', CANCELLED: '已取消' }
const queueStates = {
  WAITING: '候诊',
  CALLED: '已叫号',
  SKIPPED: '已过号',
  IN_PROGRESS: '接诊中',
  COMPLETED: '已完成',
}
const queueStatusText = {
  WAITING: '候诊中',
  CALLED: '已叫号',
  SKIPPED: '已过号',
  IN_PROGRESS: '接诊中',
  COMPLETED: '已完成',
}
const queueByAppointment = computed(
  () => new Map(queueItems.value.map((item) => [item.appointment_id, item])),
)
const currentCalled = computed(() =>
  queueItems.value.find((item) => item.queue_status === 'CALLED'),
)
const hasWaiting = computed(() =>
  queueItems.value.some((item) => item.queue_status === 'WAITING'),
)

const queueFor = (row) => queueByAppointment.value.get(row.appointment_id)

function status(row) {
  if (row.status !== 'BOOKED') return states[row.status] || row.status
  if (!row.checked_in_at_ms) return '未报到'
  return queueStatusText[queueFor(row)?.queue_status] || '候诊中'
}

function action(row) {
  if (row.status === 'IN_PROGRESS') return '继续接诊'
  if (row.status === 'COMPLETED') return row.encounter_id ? '查看病历' : ''
  if (row.status !== 'BOOKED' || !row.checked_in_at_ms) return ''
  return queueFor(row)?.queue_status === 'SKIPPED' ? '' : '接诊'
}

// 已签门诊就诊的转住院状态：encounter_id -> 预入院记录（仅用于标签与防重复入口）。
const transferMap = ref({})
const transferOf = (row) =>
  row?.encounter_id ? transferMap.value[row.encounter_id] || null : null
const canTransfer = (row) =>
  row?.status === 'COMPLETED' && Boolean(row?.encounter_id) && !isActiveTransfer(transferOf(row))

async function loadTransferStatuses(list, currentRevision) {
  const targets = (list || []).filter(
    (row) => row?.status === 'COMPLETED' && row?.encounter_id && row?.patient_id,
  )
  if (!targets.length) {
    if (currentRevision === revision) transferMap.value = {}
    return
  }
  const byPatient = new Map()
  targets.forEach((row) => {
    if (!byPatient.has(row.patient_id)) byPatient.set(row.patient_id, [])
    byPatient.get(row.patient_id).push(row.encounter_id)
  })
  const next = {}
  await Promise.allSettled(
    Array.from(byPatient.entries()).map(async ([patientId, encounterIds]) => {
      try {
        const data = await listPreAdmissions({ patient_id: patientId, limit: 100 })
        encounterIds.forEach((encounterId) => {
          const record = findOutpatientTransfer(data?.pre_admissions, encounterId)
          if (record) next[encounterId] = record
        })
      } catch {
        // 转住院状态仅作展示，读取失败不影响门诊列表。
      }
    }),
  )
  if (currentRevision === revision) transferMap.value = next
}

function openTransfer(row) {
  if (!row?.encounter_id) return
  router.push({
    path: '/outpatient/' + encodeURIComponent(row.encounter_id),
    query: { transfer: '1' },
  })
}

function openTransferInpatient(row) {
  const record = transferOf(row)
  if (!record) return
  router.push(transferInpatientLink(record, row?.patient_id))
}

const queueMeta = (row) => {
  const item = queueFor(row)
  if (!item) return ''
  const status = queueStates[item.queue_status] || item.queue_status
  if (item.queue_status !== 'WAITING') return status
  return status + '，前方 ' + item.ahead_count + ' 人，约 ' + item.estimated_minutes + ' 分钟'
}
const canCall = (row) => {
  const item = queueFor(row)
  if (!item) return false
  if (item.queue_status === 'CALLED') return true
  return item.queue_status === 'WAITING' && !currentCalled.value
}

const startIds = new Map()
let callNextRequestId
let revision = 0
let timer
async function refresh() {
  const current = ++revision
  clearTimeout(timer)
  loading.value = true
  try {
    const offset = (page.value - 1) * pageSize
    const wantsQueue = !history.value && scope.value !== 'reports'
    const [appointmentsResult, queueResult] = await Promise.allSettled([
      scope.value === 'reports'
        ? inbox(pageSize, offset)
        : listAppointments(scope.value, pageSize, offset),
      wantsQueue ? listCallQueue() : Promise.resolve([]),
    ])
    if (current !== revision) return
    if (appointmentsResult.status === 'rejected') throw appointmentsResult.reason
    const data = appointmentsResult.value
    total.value = data.total
    rows.value = data.appointments || data.items || []
    if (!history.value && scope.value !== 'reports') {
      void loadTransferStatuses(rows.value, current)
    } else if (history.value) {
      void loadTransferStatuses(rows.value, current)
    } else {
      transferMap.value = {}
    }
    if (wantsQueue) {
      if (queueResult.status === 'fulfilled') {
        queueItems.value = queueResult.value
        queueError.value = ''
      } else {
        queueItems.value = []
        queueError.value = queueResult.reason?.message || '叫号队列读取失败'
      }
    } else {
      queueItems.value = []
      queueError.value = ''
    }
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
  if (opening.value || actionBusy.value || !action(row)) return
  opening.value = row.appointment_id
  openError.value = ''
  const origin = route.fullPath
  try {
    let id = row.encounter_id
    if (!id || row.status === 'BOOKED') {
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

async function runQueueAction(kind, row) {
  if (opening.value || actionBusy.value) return
  const key = kind + ':' + (row?.appointment_id || 'next')
  actionBusy.value = key
  actionError.value = ''
  notice.value = ''
  try {
    let result
    if (kind === 'next') {
      if (!callNextRequestId) callNextRequestId = crypto.randomUUID()
      result = await callNextPatient(callNextRequestId)
      callNextRequestId = undefined
      notice.value = result?.queue_no ? '已叫号 ' + result.queue_no : '已叫下一位'
    } else if (kind === 'call') {
      result = await callAppointment(row.appointment_id)
      notice.value =
        (queueFor(row)?.queue_status === 'CALLED' ? '已重呼 ' : '已叫号 ') +
        (result?.queue_no || row.appointment_id)
    } else if (kind === 'skip') {
      result = await skipAppointment(row.appointment_id)
      notice.value = '已过号 ' + (result?.queue_no || row.appointment_id)
    } else {
      result = await requeueAppointment(row.appointment_id)
      notice.value = '已重新排队 ' + (result?.queue_no || row.appointment_id)
    }
    await refresh()
  } catch (e) {
    actionError.value = e.message || '叫号操作失败，请重试'
  } finally {
    actionBusy.value = ''
  }
}
</script>

<template>
  <div class="history-page">
    <header class="business-page-heading">
      <h1>{{ history ? '门诊历史' : '门诊接诊' }}</h1>
      <span>共 {{ total }} 条</span>
      <div class="heading-actions">
        <span v-if="currentCalled" class="current-call">当前叫号 {{ currentCalled.queue_no }}</span>
        <el-button
          v-if="!history && scope !== 'reports'"
          type="primary"
          :loading="actionBusy === 'next:next'"
          :disabled="
            !!opening || !!actionBusy || !!error || !hasWaiting || !!currentCalled
          "
          @click="runQueueAction('next')"
          >叫下一位</el-button
        >
        <el-button :loading="loading" @click="refresh">刷新列表</el-button>
      </div>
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
    <el-alert
      v-if="error || openError || actionError || queueError"
      :title="error || openError || actionError || queueError"
      type="error"
      :closable="false"
    />
    <p v-if="notice" class="action-notice" role="status">{{ notice }}</p>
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
                @click="openReport(row)"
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
            <th>叫号</th>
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
            <td>
              <template v-if="queueFor(row)">
                <strong>{{ queueFor(row).queue_no }}</strong>
                <small class="queue-meta">{{ queueMeta(row) }}</small>
              </template>
              <span v-else>—</span>
            </td>
            <td :class="{ waiting: status(row) === '候诊中' }">
              {{ status(row) }}
              <small
                v-if="row.status === 'COMPLETED' && isActiveTransfer(transferOf(row))"
                class="transfer-meta"
                >已转住院 · {{ transferStatusLabel(transferOf(row).status) }}</small
              >
            </td>
            <td>
              <div class="row-actions">
                <el-button
                  v-if="canCall(row)"
                  size="small"
                  :type="queueFor(row).queue_status === 'CALLED' ? 'default' : 'primary'"
                  :loading="actionBusy === 'call:' + row.appointment_id"
                  :disabled="!!opening || !!actionBusy || !!error"
                  @click="runQueueAction('call', row)"
                  >{{ queueFor(row).queue_status === 'CALLED' ? '重呼' : '叫号' }}</el-button
                >
                <el-button
                  v-if="queueFor(row)?.queue_status === 'CALLED'"
                  size="small"
                  type="danger"
                  :loading="actionBusy === 'skip:' + row.appointment_id"
                  :disabled="!!opening || !!actionBusy || !!error"
                  @click="runQueueAction('skip', row)"
                  >过号</el-button
                >
                <el-button
                  v-if="queueFor(row)?.queue_status === 'SKIPPED'"
                  size="small"
                  :loading="actionBusy === 'requeue:' + row.appointment_id"
                  :disabled="!!opening || !!actionBusy || !!error"
                  @click="runQueueAction('requeue', row)"
                  >重新排队</el-button
                >
                <el-button
                  v-if="action(row)"
                  size="small"
                  :type="row.status === 'COMPLETED' ? 'default' : 'primary'"
                  :loading="opening === row.appointment_id"
                  :disabled="!!opening || !!actionBusy || !!error"
                  @click="open(row)"
                >
                  {{ action(row) }}
                </el-button>
                <template v-if="row.status === 'COMPLETED' && row.encounter_id">
                  <el-button
                    v-if="isActiveTransfer(transferOf(row))"
                    size="small"
                    plain
                    @click="openTransferInpatient(row)"
                    >查看住院</el-button
                  >
                  <el-button
                    v-else-if="canTransfer(row)"
                    size="small"
                    plain
                    @click="openTransfer(row)"
                    >转住院</el-button
                  >
                </template>
                <span
                  v-if="
                    !action(row) &&
                    !canCall(row) &&
                    queueFor(row)?.queue_status !== 'CALLED' &&
                    queueFor(row)?.queue_status !== 'SKIPPED'
                  "
                  >{{ row.status === 'COMPLETED' ? '暂无病历' : '—' }}</span
                >
              </div>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td class="empty" colspan="9">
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
    <el-dialog
      :model-value="!!selectedReport"
      :title="selectedReport ? selectedReport.name + '（在线问诊）' : '检验报告'"
      width="560px"
      @close="selectedReport = null"
    >
      <template v-if="selectedReport">
        <p style="margin: 0 0 8px"><strong>患者编号：</strong>{{ selectedReport.patient_id }}</p>
        <p v-if="selectedReport.published_at_ms" style="margin: 0 0 8px">
          <strong>发布时间：</strong>{{ checkedTime.format(selectedReport.published_at_ms) }}
        </p>
        <p style="margin: 0 0 8px"><strong>报告摘要：</strong>{{ selectedReport.summary || '—' }}</p>
        <div
          style="padding: 12px; border: 1px solid #d5dad6; border-radius: 6px; white-space: pre-wrap; line-height: 1.6"
        >
          {{ selectedReport.report_text || '暂无正文' }}
        </div>
        <el-alert
          v-if="reportDialogError"
          :title="reportDialogError"
          type="error"
          :closable="false"
          style="margin-top: 12px"
        />
      </template>
      <template #footer>
        <el-button @click="selectedReport = null">关闭</el-button>
        <el-button
          type="primary"
          :loading="reviewingReport"
          @click="confirmReviewReport"
        >确认已阅</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.business-page-heading {
  align-items: center;
}
.business-page-heading button {
  margin-left: auto;
}
.heading-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.heading-actions button {
  margin-left: 0;
}
.current-call {
  color: var(--yn-teal-text);
  font-weight: 600;
}
.action-notice {
  color: var(--yn-teal-text);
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
  min-width: 1040px;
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
  min-width: 220px;
  text-align: center;
}
.queue-meta,
.transfer-meta {
  display: block;
  margin-top: 3px;
  color: var(--yn-muted);
  font-size: 12px;
}
.transfer-meta {
  color: #287c39;
}
.row-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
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
