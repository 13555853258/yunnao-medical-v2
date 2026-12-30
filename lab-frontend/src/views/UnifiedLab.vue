<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
import UnifiedLabLogin from './unified-lab/UnifiedLabLogin.vue'
import clinicalTeam from '../assets/clinical-team.png'
import {
  acceptExam,
  callExam,
  exams,
  LabAuthError,
  performExam,
  publishReport,
  statuses,
  type Exam,
  type Filter,
} from '../api/unified'

const credential = ref(import.meta.env.DEV ? 'lab-local-token' : '')
let token = ''
const signedIn = ref(false)
const rows = ref<Exam[]>([])
const filter = ref<Filter>('PAID')
const page = ref(1)
const size = 20
const total = ref(0)
const selected = ref<Exam>()
const summary = ref('')
const report = ref('')
const busy = ref(false)
const error = ref('')
const today = new Date().toLocaleDateString('zh-CN', {
  dateStyle: 'full',
  timeZone: 'Asia/Shanghai',
})
const tabs = {
  PAID: '待受理',
  ACCEPTED: '检验中',
  PERFORMED: '待录报告',
  HISTORY: '已发布',
  ALL: '全部记录',
} as const
const dirty = computed(
  () => selected.value?.status === 'PERFORMED' && (summary.value || report.value),
)
const emptyText = computed(() => (busy.value ? '正在读取检查队列' : '暂无检查记录'))
const time = (value?: number | null) =>
  value != null
    ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
    : '—'
function isInpatient(row: Exam) {
  return row.source?.toUpperCase() === 'INPATIENT' || row.exam_id.startsWith('IREC_')
}
function sourceLabel(row: Exam) {
  if (isInpatient(row)) return '住院'
  if (!row.source || row.source.toUpperCase() === 'OUTPATIENT') return '门诊'
  return row.source
}
let timer: ReturnType<typeof setInterval>
function leave(e: BeforeUnloadEvent) {
  if (dirty.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}
function reset() {
  token = credential.value = summary.value = report.value = error.value = ''
  signedIn.value = false
  rows.value = []
  total.value = 0
  page.value = 1
  filter.value = 'PAID'
  selected.value = undefined
}
function discard() {
  if (busy.value || (dirty.value && !window.confirm('报告尚未发布，确认放弃当前输入？'))) return false
  selected.value = undefined
  summary.value = report.value = error.value = ''
  return true
}
function select(row: Exam) {
  if (selected.value?.exam_id === row.exam_id || !discard()) return
  selected.value = row
}
async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await task()
  } catch (failure) {
    if (failure instanceof LabAuthError) reset()
    error.value =
      failure instanceof Error && /[一-龥]/.test(failure.message)
        ? failure.message
        : '无法连接检验服务，请稍后刷新。'
  } finally {
    busy.value = false
  }
}
async function load(status = filter.value, nextPage = page.value) {
  const result = await exams(token, status, size, (nextPage - 1) * size)
  filter.value = status
  rows.value = result.items
  total.value = result.total
  page.value = nextPage
  if (!rows.value.length && nextPage > 1) {
    const first = await exams(token, status, size, 0)
    rows.value = first.items
    page.value = 1
    total.value = first.total
  }
}
function login() {
  if (!credential.value.trim()) return
  run(async () => {
    token = credential.value.trim()
    await load('PAID', 1)
    credential.value = ''
    signedIn.value = true
  })
}
function change(status: Filter, nextPage: number) {
  if (discard()) run(() => load(status, nextPage))
}
function handleTab(name: string | number) {
  if (busy.value) return
  change(name as Filter, 1)
}
function changePage(next: number) {
  change(filter.value, next)
}
function call(row: Exam) {
  run(async () => {
    const recall = row.called_at_ms != null
    const result = await callExam(token, row.exam_id)
    if (selected.value?.exam_id === row.exam_id) selected.value = result
    ElMessage.success(recall ? '已重呼' : '已叫号')
    await load(filter.value, page.value)
  })
}
function accept(row: Exam) {
  if (!discard()) return
  run(async () => {
    const result = await acceptExam(token, row.exam_id)
    selected.value = result
    await load('ACCEPTED', 1)
  })
}
function perform(row: Exam) {
  if (!discard()) return
  run(async () => {
    const result = await performExam(token, row.exam_id)
    selected.value = result
    ElMessage.success('已完成采样，请录入检验报告')
    await load('PERFORMED', 1)
  })
}
function publish() {
  const row = selected.value
  if (!row || row.status !== 'PERFORMED' || !summary.value.trim() || !report.value.trim()) return
  run(async () => {
    const ok = await ElMessageBox.confirm(
      '确认发布患者 ' +
        row.patient_id +
        '（' +
        row.name +
        '）的检验报告？发布后患者与接诊医生将同时看到全文，且不可改写。',
      '核对报告',
      {
        confirmButtonText: '确认发布',
        cancelButtonText: '返回核对',
        type: 'warning',
      },
    ).then(
      () => true,
      () => false,
    )
    if (!ok) return
    selected.value = await publishReport(token, row.exam_id, summary.value.trim(), report.value.trim())
    summary.value = report.value = ''
    ElMessage.success('报告已发布')
    await load('HISTORY', 1)
  })
}
function statusType(status: Exam['status']) {
  if (status === 'PAID') return 'warning'
  if (status === 'ACCEPTED') return 'primary'
  if (status === 'PERFORMED') return 'danger'
  if (status === 'PUBLISHED') return 'success'
  return 'info'
}
function statusLabel(status: Exam['status']) {
  return statuses[status]
}
function rowClass({ row }: { row: Exam }) {
  return row.exam_id === selected.value?.exam_id ? 'is-selected' : ''
}
onMounted(() => {
  window.addEventListener('beforeunload', leave)
  timer = setInterval(() => {
    if (signedIn.value && !selected.value && !error.value && filter.value !== 'HISTORY')
      run(() => load())
  }, 15000)
})
onUnmounted(() => {
  clearInterval(timer)
  window.removeEventListener('beforeunload', leave)
  reset()
})
</script>

<template>
  <main class="lab">
    <header class="strip">
      <div class="strip-inner">
        <span class="strip-date">{{ today }}</span>
        <button v-if="signedIn" type="button" :disabled="busy" @click="discard() && reset()">
          退出登录
        </button>
      </div>
    </header>

    <UnifiedLabLogin
      v-if="!signedIn"
      v-model:credential="credential"
      :busy="busy"
      :error="error"
      @submit="login"
    />

    <template v-else>
      <header class="brand-bar">
        <div class="brand-bar-inner">
          <div class="brand-identity">
            <svg class="hospital-mark" viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="24" cy="24" r="21" fill="#f5fbf5" stroke="#83b68b" stroke-width="2" />
              <path d="M19 11h10v8h8v10h-8v8H19v-8h-8V19h8z" fill="#287c39" />
            </svg>
            <div class="brand-copy">
              <strong>云脑医疗</strong>
              <small>检验科工作站</small>
            </div>
          </div>
          <div class="brand-photo" aria-hidden="true">
            <img :src="clinicalTeam" alt="" />
          </div>
        </div>
      </header>

      <div class="desk">
      <div class="desk-head">
        <div>
          <h1>检验检查队列</h1>
          <span class="desk-count">共 {{ total }} 条记录</span>
        </div>
        <el-button :icon="Refresh" :loading="busy" @click="change(filter, page)"
          >刷新列表</el-button
        >
      </div>

      <el-tabs :model-value="filter" @tab-change="handleTab">
        <el-tab-pane v-for="(label, key) in tabs" :key="key" :label="label" :name="key" />
      </el-tabs>

      <div v-if="error" class="error-bar" role="alert">
        <span>{{ error }}</span>
        <el-button size="small" :loading="busy" @click="change(filter, page)">重试</el-button>
      </div>

      <div class="desk-body" :class="{ 'has-detail': selected }">
        <section class="queue-panel">
          <el-table
            class="queue-table"
            :data="rows"
            row-key="exam_id"
            border
            :row-class-name="rowClass"
          >
            <el-table-column label="开单 / 缴费时间" min-width="170">
              <template #default="{ row }">{{ time(row.paid_at_ms ?? row.created_at_ms) }}</template>
            </el-table-column>
            <el-table-column label="患者编号" min-width="200">
              <template #default="{ row }">
                <span class="patient-id">{{ row.patient_id }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="name" label="检查项目" min-width="130" />
            <el-table-column label="开单科室 / 住院号" min-width="150">
              <template #default="{ row }">
                <div v-if="isInpatient(row)" class="source-cell">
                  <el-tag class="source-tag" type="info" size="small" effect="plain">住院</el-tag>
                  <span class="encounter-id">{{ row.encounter_id || '—' }}</span>
                </div>
                <template v-else>{{ row.department || '—' }}</template>
              </template>
            </el-table-column>
            <el-table-column prop="note" label="备注" min-width="130" show-overflow-tooltip>
              <template #default="{ row }">{{ row.note || '—' }}</template>
            </el-table-column>
            <el-table-column label="叫号 / 采样" min-width="180">
              <template #default="{ row }">
                <div class="time-cell">
                  <small v-if="row.called_at_ms != null">叫号 {{ time(row.called_at_ms) }}</small>
                  <small v-if="row.performed_at_ms != null"
                    >采样 {{ time(row.performed_at_ms) }}</small
                  >
                  <span v-if="row.called_at_ms == null && row.performed_at_ms == null">—</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="104">
              <template #default="{ row }">
                <el-tag :type="statusType(row.status)" size="small" effect="plain">{{
                  statusLabel(row.status)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="168" align="center">
              <template #default="{ row }">
                <div class="row-actions">
                  <el-button
                    v-if="row.status === 'PAID'"
                    :disabled="busy"
                    size="small"
                    @click="call(row)"
                    >{{ row.called_at_ms != null ? '重呼' : '叫号' }}</el-button
                  >
                  <el-button
                    v-if="row.status === 'PAID'"
                    :disabled="busy"
                    size="small"
                    type="primary"
                    @click="accept(row)"
                    >受理</el-button
                  >
                  <el-button
                    v-else-if="row.status === 'ACCEPTED'"
                    :disabled="busy"
                    size="small"
                    type="primary"
                    @click="perform(row)"
                    >完成采样</el-button
                  >
                  <el-button
                    v-else-if="row.status === 'PERFORMED'"
                    :disabled="busy"
                    size="small"
                    type="primary"
                    @click="select(row)"
                    >录入报告</el-button
                  >
                  <el-button
                    v-else
                    :disabled="busy"
                    size="small"
                    @click="select(row)"
                    >查看报告</el-button
                  >
                </div>
              </template>
            </el-table-column>
            <template #empty>
              <el-empty :image-size="72" :description="emptyText" />
            </template>
          </el-table>

          <el-pagination
            v-if="total > size"
            class="queue-pagination"
            background
            layout="prev, pager, next"
            :current-page="page"
            :page-size="size"
            :total="total"
            @current-change="changePage"
          />
        </section>

        <section v-if="selected" class="detail">
          <header class="detail-head">
            <div class="detail-title">
              <h2>{{ selected.name }}</h2>
              <el-tag
                v-if="isInpatient(selected)"
                class="source-tag"
                type="info"
                size="small"
                effect="plain"
                >住院</el-tag
              >
              <el-tag :type="statusType(selected.status)" size="small" effect="plain">{{
                statusLabel(selected.status)
              }}</el-tag>
            </div>
            <el-button size="small" :disabled="busy" @click="discard">关闭</el-button>
          </header>

          <div class="detail-meta">
            <div><span>患者编号</span><strong>{{ selected.patient_id }}</strong></div>
            <div><span>来源</span><strong>{{ sourceLabel(selected) }}</strong></div>
            <div v-if="isInpatient(selected)">
              <span>住院号</span><strong>{{ selected.encounter_id || '—' }}</strong>
            </div>
            <div><span>开单医生</span><strong>{{ selected.doctor_name || '—' }}</strong></div>
            <div><span>开单科室</span><strong>{{ selected.department || '—' }}</strong></div>
            <div><span>申请编号</span><strong>{{ selected.exam_id }}</strong></div>
            <div><span>检查备注</span><strong>{{ selected.note || '无' }}</strong></div>
            <div v-if="selected.called_at_ms != null">
              <span>叫号时间</span><strong>{{ time(selected.called_at_ms) }}</strong>
            </div>
            <div v-if="selected.performed_at_ms != null">
              <span>完成采样</span><strong>{{ time(selected.performed_at_ms) }}</strong>
            </div>
          </div>

          <form v-if="selected.status === 'PERFORMED'" class="report-form" @submit.prevent="publish">
            <label class="field">
              <span>报告摘要</span>
              <el-input
                v-model="summary"
                type="textarea"
                required
                :rows="2"
                maxlength="2000"
                show-word-limit
                :disabled="busy"
                placeholder="填写供临床快速阅读的结论"
              />
            </label>
            <label class="field">
              <span>报告全文</span>
              <el-input
                v-model="report"
                type="textarea"
                required
                :rows="6"
                maxlength="4000"
                show-word-limit
                :disabled="busy"
                placeholder="填写检查所见与检验结果"
              />
            </label>
            <el-button
              type="primary"
              native-type="submit"
              :disabled="!summary.trim() || !report.trim()"
              :loading="busy"
              >发布报告</el-button
            >
          </form>

          <section v-else-if="selected.status === 'ACCEPTED'" class="next-step">
            <p>患者已受理，完成采样后方可录入报告。</p>
            <el-button type="primary" :disabled="busy" @click="perform(selected)"
              >完成采样</el-button
            >
          </section>

          <section v-else-if="selected.status === 'PAID'" class="next-step">
            <p>叫号后患者可直接看到排队信息，叫号不会改变待受理状态。</p>
            <el-button :disabled="busy" @click="call(selected)">{{
              selected.called_at_ms != null ? '重呼' : '叫号'
            }}</el-button>
            <el-button type="primary" :disabled="busy" @click="accept(selected)"
              >受理</el-button
            >
          </section>

          <template v-else>
            <p class="published-time">
              发布时间 {{ selected.published_at_ms != null ? time(selected.published_at_ms) : '—' }}
            </p>
            <h3>报告摘要</h3>
            <div class="report-text">{{ selected.summary || '—' }}</div>
            <h3>报告全文</h3>
            <div class="report-text">{{ selected.report_text || '—' }}</div>
          </template>
        </section>
      </div>
      </div>
    </template>
  </main>
</template>

<style src="./unified-lab/UnifiedLab.base.css"></style>
<style scoped src="./unified-lab/UnifiedLab.layout.css"></style>
<style scoped src="./unified-lab/UnifiedLab.brand.css"></style>
<style scoped src="./unified-lab/UnifiedLab.queue.css"></style>
<style scoped src="./unified-lab/UnifiedLab.detail.css"></style>
<style scoped src="./unified-lab/UnifiedLab.responsive.css"></style>
