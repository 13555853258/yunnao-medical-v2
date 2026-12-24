<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  acceptExam,
  exams,
  LabAuthError,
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
const tabs = { PAID: '待受理', ACCEPTED: '检验中', HISTORY: '已发布', ALL: '全部记录' } as const
const dirty = computed(() => selected.value?.status === 'ACCEPTED' && (summary.value || report.value))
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
function accept(row: Exam) {
  if (!discard()) return
  run(async () => {
    const result = await acceptExam(token, row.exam_id)
    selected.value = result
    await load('ACCEPTED', 1)
  })
}
function publish() {
  const row = selected.value
  if (!row || row.status !== 'ACCEPTED' || !summary.value.trim() || !report.value.trim()) return
  run(async () => {
    const ok = await ElMessageBox.confirm(
      '确认发布患者 ' +
        row.patient_id +
        ' 的' +
        row.name +
        '报告？患者与接诊医生将同时看到全文，发布后不可改写。',
      '核对报告',
      { confirmButtonText: '确认发布', cancelButtonText: '返回核对' },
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
    <div class="strip">
      <div>
        <span>云脑医疗检验科工作站</span
        ><button v-if="signedIn" :disabled="busy" @click="discard() && reset()">退出登录</button>
      </div>
    </div>
    <form v-if="!signedIn" class="login" @submit.prevent="login">
      <h1>检验科登录</h1>
      <label
        >工作站凭据<input
          v-model="credential"
          type="password"
          required
          autocomplete="off"
          placeholder="输入检验科专用凭据"
      /></label>
      <p v-if="error" role="alert">{{ error }}</p>
      <el-button type="primary" native-type="submit" :loading="busy">登录</el-button>
    </form>
    <div v-else class="desk">
      <header>
        <h1>门诊检查队列</h1>
        <el-button :loading="busy" @click="change(filter, page)">刷新列表</el-button>
      </header>
      <nav>
        <button
          v-for="(label, key) in tabs"
          :key="key"
          :disabled="busy"
          :class="{ active: filter === key }"
          @click="change(key, 1)"
        >
          {{ label }}
        </button>
      </nav>
      <p v-if="error" role="alert">{{ error }}</p>
      <section v-if="selected" class="detail">
        <header>
          <h2>{{ selected.name }}</h2>
          <el-button :disabled="busy" @click="discard">关闭</el-button>
        </header>
        <p>患者编号　{{ selected.patient_id }}　开单医生　{{ selected.doctor_name }}</p>
        <p>申请编号　{{ selected.exam_id }}</p>
        <p>检查备注　{{ selected.note || '无' }}</p>
        <form v-if="selected.status === 'ACCEPTED'" @submit.prevent="publish">
          <label
            >报告摘要<textarea
              v-model="summary"
              required
              rows="2"
              maxlength="2000"
              :disabled="busy"
            ></textarea>
          </label>
          <label
            >报告全文<textarea
              v-model="report"
              required
              rows="6"
              maxlength="4000"
              :disabled="busy"
            ></textarea>
          </label>
          <el-button
            type="primary"
            native-type="submit"
            :disabled="!summary.trim() || !report.trim()"
            :loading="busy"
            >发布报告</el-button
          >
        </form>
        <template v-else>
          <p>发布时间　{{ selected.published_at_ms && time(selected.published_at_ms) }}</p>
          <h3>报告摘要</h3>
          <p>{{ selected.summary }}</p>
          <h3>报告全文</h3>
          <p>{{ selected.report_text }}</p>
        </template>
      </section>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>缴费时间</th>
              <th>患者编号</th>
              <th>检查项目</th>
              <th>开单科室</th>
              <th>备注</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in rows"
              :key="row.exam_id"
              :class="{ selected: row.exam_id === selected?.exam_id }"
            >
              <td>{{ time(row.paid_at_ms) }}</td>
              <td>{{ row.patient_id }}</td>
              <td>{{ row.name }}</td>
              <td>{{ row.department }}</td>
              <td>{{ row.note || '—' }}</td>
              <td>{{ statuses[row.status] }}</td>
              <td>
                <el-button
                  :disabled="busy"
                  size="small"
                  :type="row.status === 'PAID' ? 'primary' : 'default'"
                  @click="row.status === 'PAID' ? accept(row) : select(row)"
                >
                  {{
                    row.status === 'PAID' ? '受理' : row.status === 'ACCEPTED' ? '录入报告' : '查看报告'
                  }}
                </el-button>
              </td>
            </tr>
            <tr v-if="!rows.length">
              <td colspan="7" class="empty">{{ busy ? '正在读取' : '暂无检查记录' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <footer>
        共 {{ total }} 条
        <el-button :disabled="page === 1 || busy" @click="change(filter, page - 1)">上一页</el-button>
        第 {{ page }} 页
        <el-button :disabled="page * size >= total || busy" @click="change(filter, page + 1)"
          >下一页</el-button
        >
      </footer>
    </div>
  </main>
</template>
<style>
body {
  margin: 0;
  background: white;
}
</style>
<style scoped>
.lab {
  --el-color-primary: #167346;
  --el-border-radius-base: 2px;
  font:
    14px/1.6 'Microsoft Yahei',
    'PingFang SC',
    sans-serif;
  color: #242724;
}
.strip {
  color: white;
  background: #287c39;
}
.strip > div,
.desk {
  max-width: 1380px;
  margin: auto;
  padding: 0 4%;
}
.strip > div,
header,
nav,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}
.strip > div {
  height: 38px;
}
h1 {
  font-size: 22px;
}
h2 {
  font-size: 17px;
}
h3 {
  font-size: 14px;
}
nav {
  justify-content: flex-start;
  border-bottom: 1px solid #ccc;
}
button:not(.el-button) {
  padding: 10px 0;
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  cursor: pointer;
}
nav button.active {
  color: #167346;
  border-bottom: 2px solid #167346;
}
.login,
.detail {
  border: 1px solid #d7e2d9;
  padding: 18px;
  background: #f8faf8;
  margin: 16px 0;
}
.login {
  max-width: 360px;
  margin: 12vh auto;
}
.login h1 {
  margin: 0 0 20px;
}
label {
  display: block;
  margin: 0 0 14px;
}
input,
textarea {
  padding: 8px;
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #c8d2cc;
  font: inherit;
  margin-top: 4px;
  resize: vertical;
}
p {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
[role='alert'] {
  color: #a03522;
}
.table-wrap {
  margin-top: 18px;
  overflow: auto;
}
table {
  width: 100%;
  min-width: 780px;
  text-align: left;
  border-collapse: collapse;
}
th {
  background: #edf4ef;
}
td,
th {
  border: 1px solid #cddbd0;
  padding: 10px;
  overflow-wrap: anywhere;
  max-width: 220px;
}
td:last-child,
th:last-child {
  white-space: nowrap;
  text-align: center;
}
.selected {
  background: #f3faf5;
}
.empty {
  text-align: center;
  color: #69736c;
  height: 130px;
}
footer {
  margin-top: 18px;
  justify-content: flex-end;
  flex-wrap: wrap;
}
</style>
