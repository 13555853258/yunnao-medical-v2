<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ElAlert, ElMessage, ElMessageBox } from 'element-plus'
import { Lock, Refresh, Right } from '@element-plus/icons-vue'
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

const credential = ref('')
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
const time = (value: number) =>
  new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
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

    <section v-if="!signedIn" class="login-view" aria-label="检验科登录">
      <div class="login-inner">
        <div class="login-visual">
          <img :src="clinicalTeam" alt="医院检验科团队工作场景" />
        </div>
        <form class="login-card" @submit.prevent="login">
          <div class="login-content">
            <div class="login-head">
              <span class="brand-mark">
                <svg class="hospital-mark" viewBox="0 0 48 48" aria-hidden="true">
                  <circle cx="24" cy="24" r="21" fill="#f5fbf5" stroke="#83b68b" stroke-width="2" />
                  <path d="M19 11h10v8h8v10h-8v8H19v-8h-8V19h8z" fill="#287c39" />
                </svg>
              </span>
              <div>
                <h1>检验科工作站登录</h1>
                <p>云脑医疗检验科工作站</p>
              </div>
            </div>
            <p class="login-desc">请输入检验科专用凭据，进入门诊检查队列。</p>
            <label class="field-label" for="lab-credential">工作站凭据</label>
            <el-input
              id="lab-credential"
              v-model="credential"
              type="password"
              size="large"
              required
              autocomplete="off"
              placeholder="输入检验科专用凭据"
              :prefix-icon="Lock"
            />
            <el-alert
              v-if="error"
              class="login-error"
              :title="error"
              type="error"
              :closable="false"
              show-icon
            />
            <el-button
              class="login-submit"
              type="primary"
              size="large"
              native-type="submit"
              :icon="Right"
              :loading="busy"
              >登录</el-button
            >
            <p class="login-note">凭据仅用于本次会话，不会保存到本机。</p>
          </div>
        </form>
      </div>
    </section>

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
          <h1>门诊检查队列</h1>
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
            <el-table-column label="缴费时间" min-width="160">
              <template #default="{ row }">{{ time(row.paid_at_ms) }}</template>
            </el-table-column>
            <el-table-column label="患者编号" min-width="200">
              <template #default="{ row }">
                <span class="patient-id">{{ row.patient_id }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="name" label="检查项目" min-width="130" />
            <el-table-column prop="department" label="开单科室" min-width="110" />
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
            <div>
              <h2>{{ selected.name }}</h2>
              <el-tag :type="statusType(selected.status)" size="small" effect="plain">{{
                statusLabel(selected.status)
              }}</el-tag>
            </div>
            <el-button size="small" :disabled="busy" @click="discard">关闭</el-button>
          </header>

          <div class="detail-meta">
            <div><span>患者编号</span><strong>{{ selected.patient_id }}</strong></div>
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
            <div class="report-text">{{ selected.summary }}</div>
            <h3>报告全文</h3>
            <div class="report-text">{{ selected.report_text }}</div>
          </template>
        </section>
      </div>
      </div>
    </template>
  </main>
</template>

<style>
body:has(.lab) {
  min-width: 0;
  margin: 0;
  background: #fff;
}
</style>

<style scoped>
.lab {
  --el-color-primary: #287c39;
  --el-border-radius-base: 2px;
  --lab-green: #287c39;
  --lab-line: #d8e2da;
  --lab-line-strong: #c5d4c8;
  --lab-text: #26302a;
  --lab-muted: #6d7b71;
  --lab-soft: #f4f7f5;
  min-height: 100vh;
  background: #fff;
  color: var(--lab-text);
  font:
    14px/1.6 'Microsoft YaHei',
    'PingFang SC',
    sans-serif;
}

.strip {
  color: #fff;
  background: var(--lab-green);
}

.strip-inner,
.brand-bar-inner,
.desk {
  width: min(1380px, calc(100% - 48px));
  margin: 0 auto;
}

.strip-inner {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-height: 36px;
  gap: 20px;
  font-size: 13px;
}

.strip-date {
  color: rgba(255, 255, 255, 0.82);
  white-space: nowrap;
}

.strip button {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  white-space: nowrap;
}

.strip button:hover {
  text-decoration: underline;
}

.strip button:disabled {
  cursor: default;
  opacity: 0.6;
  text-decoration: none;
}

.login-view {
  display: flex;
  align-items: center;
  min-height: calc(100vh - 36px);
  padding: 40px 24px;
  box-sizing: border-box;
  background: #f2f6f3;
}

.login-inner {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(360px, 0.85fr);
  width: min(980px, 100%);
  margin: 0 auto;
  border: 1px solid #d7e2d9;
  background: #fff;
}

.login-visual {
  min-height: 440px;
  overflow: hidden;
  background: #e7efe9;
}

.login-visual img {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 440px;
  object-fit: cover;
}

.login-card {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 44px 40px 36px;
  box-sizing: border-box;
}

.login-content {
  width: 100%;
  max-width: 340px;
  margin: 0 auto;
}

.login-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 40px;
  height: 40px;
}

.hospital-mark {
  display: block;
  width: 100%;
  height: 100%;
}

.login-head h1 {
  margin: 0;
  color: #24352b;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0.5px;
}

.login-head p {
  margin: 2px 0 0;
  color: #6d7d72;
  font-size: 13px;
}

.login-desc {
  margin: 24px 0 20px;
  color: #5c6c62;
  font-size: 13px;
  line-height: 1.8;
}

.field-label {
  display: block;
  margin-bottom: 8px;
  color: #3d4c42;
  font-size: 13px;
}

.login-card :deep(.el-input__wrapper) {
  min-height: 42px;
  border-radius: 2px;
  box-shadow: inset 0 0 0 1px #c8d4cb;
}

.login-error {
  margin-top: 14px;
  border-radius: 2px;
}

.login-submit {
  width: 100%;
  height: 42px;
  margin-top: 18px;
  border-radius: 2px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 1px;
}

.login-note {
  margin: 16px 0 0;
  color: #87958b;
  font-size: 12px;
  text-align: center;
}

.brand-bar {
  border-bottom: 1px solid var(--lab-line);
  background: #fff;
}

.brand-bar-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 64px;
  gap: 24px;
}

.brand-identity {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.brand-identity .hospital-mark {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
}

.brand-copy {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.brand-copy strong {
  color: #287c39;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 1px;
  white-space: nowrap;
}

.brand-copy small {
  color: #7f9585;
  font-size: 12px;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.brand-photo {
  flex: 0 0 220px;
  width: 220px;
  height: 48px;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(to right, transparent 0%, rgba(0, 0, 0, 0.35) 34%, #000 100%);
  mask-image: linear-gradient(to right, transparent 0%, rgba(0, 0, 0, 0.35) 34%, #000 100%);
}

.brand-photo img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 48%;
}

.field {
  display: block;
  margin: 0 0 16px;
}

.field > span {
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
}

.field :deep(.el-input__wrapper),
.field :deep(.el-textarea__inner) {
  border-radius: 2px;
}

.desk {
  padding: 16px 0 36px;
}

.desk-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 0 12px;
}

.desk-head h1 {
  display: inline;
  margin: 0 10px 0 0;
  font-size: 20px;
  font-weight: 600;
}

.desk-count {
  color: var(--lab-muted);
  font-size: 13px;
}

.desk :deep(.el-tabs__header) {
  margin-bottom: 14px;
}

.desk :deep(.el-tabs__item) {
  height: 40px;
  font-size: 14px;
}

.desk :deep(.el-tabs__item.is-active) {
  color: var(--lab-green);
}

.desk :deep(.el-tabs__active-bar) {
  background: var(--lab-green);
}

.error-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding: 8px 12px;
  border: 1px solid #efc7c2;
  background: #fff5f4;
  color: #a03522;
  font-size: 13px;
}

.desk-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}

.desk-body.has-detail {
  grid-template-columns: minmax(0, 1fr) 390px;
}

.queue-panel {
  min-width: 0;
}

.queue-table {
  width: 100%;
  border: 1px solid var(--lab-line);
}

.queue-table :deep(.el-table__header th.el-table__cell) {
  background: #f1f6f2;
  color: #34443a;
  font-weight: 600;
}

.queue-table :deep(.el-table__cell) {
  padding: 7px 0;
}

.queue-table :deep(.el-table__body tr.is-selected > td.el-table__cell) {
  background: #f1f8f2;
}

.queue-table :deep(.el-table__empty-block) {
  min-height: 160px;
}

.queue-table :deep(.el-table__empty-text) {
  color: var(--lab-muted);
  font-size: 13px;
}

.patient-id {
  display: block;
  font-family: Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  word-break: break-all;
}

.time-cell small {
  display: block;
  color: var(--lab-muted);
  font-size: 12px;
  line-height: 1.5;
}

.row-actions {
  display: flex;
  justify-content: center;
  gap: 6px;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.queue-pagination {
  justify-content: flex-end;
  margin-top: 14px;
}

.detail {
  padding: 16px;
  border: 1px solid var(--lab-line);
  background: #fff;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--lab-line);
}

.detail-head h2 {
  display: inline;
  margin: 0 8px 0 0;
  font-size: 17px;
  font-weight: 600;
}

.detail-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
  padding: 14px 0;
  font-size: 13px;
}

.detail-meta span,
.detail-meta strong {
  display: block;
  overflow-wrap: anywhere;
}

.detail-meta span {
  color: var(--lab-muted);
  font-size: 12px;
}

.detail-meta strong {
  font-weight: 400;
}

.report-form {
  padding-top: 12px;
  border-top: 1px solid var(--lab-line);
}

.report-form .el-button {
  width: 100%;
}

.next-step {
  padding-top: 14px;
  border-top: 1px solid var(--lab-line);
}

.next-step p {
  margin: 0 0 10px;
  color: var(--lab-muted);
  font-size: 13px;
}

.next-step .el-button + .el-button {
  margin-left: 8px;
}

.published-time {
  margin: 14px 0 0;
  color: var(--lab-muted);
  font-size: 13px;
}

.detail h3 {
  margin: 14px 0 6px;
  font-size: 13px;
  font-weight: 600;
}

.report-text {
  padding: 10px 12px;
  border: 1px solid var(--lab-line);
  background: var(--lab-soft);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  font-size: 13px;
}

@media (max-width: 1180px) {
  .desk-body.has-detail {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 860px) {
  .strip-inner,
  .brand-bar-inner,
  .desk {
    width: calc(100% - 32px);
  }

  .login-view {
    padding: 20px 16px;
  }

  .login-inner {
    grid-template-columns: 1fr;
  }

  .login-visual,
  .login-visual img {
    min-height: 180px;
    height: 180px;
  }

  .login-card {
    padding: 28px 22px 24px;
  }

  .desk-head {
    flex-wrap: wrap;
  }

  .brand-photo {
    flex-basis: 150px;
    width: 150px;
  }

  .desk :deep(.el-tabs__nav-wrap) {
    overflow-x: auto;
  }

  .detail-meta {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 620px) {
  .brand-bar-inner {
    min-height: 56px;
  }

  .brand-copy {
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
  }

  .brand-copy strong {
    font-size: 19px;
    line-height: 1.25;
  }

  .brand-copy small {
    font-size: 11px;
  }

  .brand-photo {
    display: none;
  }

  .desk-head h1 {
    font-size: 18px;
  }
}
</style>
