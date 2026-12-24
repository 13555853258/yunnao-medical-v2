<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { gateway, tokenKey, decision, splitNames, reportText } from '../../api/online'
import OnlineThread from '../../components/OnlineThread.vue'

const router = useRouter()
const doctor = ref()
const queue = ref([])
const view = ref()
const record = ref({})
const past = ref()
const busy = ref(false)
const syncError = ref('')
const drafts = reactive(new Map())
const draft = computed(() => drafts.get(view.value?.session_id))
const actions = {
  ASK: '追问',
  ADVISE_EXAM: '建议检查',
  PRESCRIBE: '开具处方',
  ADVICE_ONLY: '结束问诊',
}
const waiting = (row) => row.fsm_state === 'S_WAIT_DOCTOR'
const sessions = '/doctor/sessions'
const today = new Date().toLocaleDateString('zh-CN', { dateStyle: 'full' })
const filter = ref('all')
const search = ref('')
const filtered = computed(() =>
  queue.value.filter((row) => {
    if (filter.value === 'pending' && !waiting(row)) return false
    if (filter.value === 'answered' && waiting(row)) return false
    return [row.patient_id, row.chief_complaint].some((value) =>
      value?.toLowerCase().includes(search.value.toLowerCase()),
    )
  }),
)
function resetFilters() {
  search.value = ''
  filter.value = 'all'
}
function showQueue() {
  if (busy.value) return
  ++revision
  view.value = null
  past.value = null
}
function updated(row) {
  return row.updated_at_ms
    ? new Date(row.updated_at_ms).toLocaleTimeString('zh-CN', { hour12: false })
    : ''
}
let revision = 0
let timer

function logout() {
  sessionStorage.removeItem(tokenKey)
  router.replace('/login')
}

async function load(row, version) {
  const detail = await gateway(sessions + '/' + encodeURIComponent(row.session_id))
  if (revision !== version) return
  const summary = JSON.parse(detail.patient_record_json || '{}')
  if (!drafts.has(row.session_id)) drafts.set(row.session_id, { kind: 'ASK', items: [] })
  view.value = detail
  record.value = summary || {}
}

async function refresh() {
  if (busy.value) return
  const version = ++revision
  try {
    if (!doctor.value) {
      const result = await gateway('/doctor/me')
      if (version !== revision) return
      doctor.value = result.doctor
    }
    const { sessions: rows } = await gateway(sessions)
    if (version !== revision) return
    queue.value = rows || []
    const current = queue.value.find((row) => row.session_id === view.value?.session_id)
    if (!current) {
      view.value = past.value = null
    } else if (current.fsm_state !== view.value.fsm_state) {
      await load(current, version)
    }
    const active = new Set(queue.value.map((row) => row.session_id))
    for (const id of drafts.keys()) if (!active.has(id)) drafts.delete(id)
    if (version === revision) syncError.value = ''
  } catch (err) {
    if (revision === version) syncError.value = err.message
  }
}

onMounted(async function poll() {
  await refresh()
  if (timer !== null) timer = setTimeout(poll, 3000)
})
onUnmounted(() => {
  ++revision
  clearTimeout(timer)
  timer = null
})

async function run(task) {
  if (busy.value) return
  busy.value = true
  try {
    await task(++revision)
  } catch (err) {
    ElMessage.error(err.message)
  } finally {
    busy.value = false
  }
}

function toggle() {
  run(async () => {
    const online_status = doctor.value.online_status ? 0 : 1
    await gateway('/doctor/me/status', { method: 'PUT', data: { online_status } })
    doctor.value.online_status = online_status
  })
}

function history(id) {
  run(async () => {
    past.value = await gateway(
      '/doctor/patients/' +
        encodeURIComponent(view.value.patient_id) +
        '/sessions/' +
        encodeURIComponent(id),
    )
  })
}

function lookup() {
  run(async () => {
    const names = splitNames(draft.value.names || '')
    if (!names.length || names.length > 20) throw Error('请输入 1 至 20 个药品通用名')
    draft.value.results =
      (await gateway('/doctor/drugs/specs?names=' + encodeURIComponent(names.join(',')))).drugs || []
  })
}

async function submit() {
  if (!view.value || !waiting(view.value) || busy.value || syncError.value) return
  await run(async () => {
    const d = draft.value
    const data = decision(d)
    if (
      d.kind === 'PRESCRIBE' &&
      !window.confirm(
        '确认向患者 ' + view.value.patient_id + ' 签发处方？签发后将创建订单，患者可能被自动扣款。',
      )
    )
      return
    const key = JSON.stringify(data)
    if (d.pending?.key !== key) d.pending = { key, id: crypto.randomUUID() }
    const id = view.value.session_id
    await gateway(sessions + '/' + encodeURIComponent(id) + '/decide', {
      method: 'POST',
      data,
      requestId: d.pending.id,
    })
    drafts.delete(id)
    view.value = null
    ElMessage.success(
      {
        ASK: '已发送追问',
        ADVISE_EXAM: '已发送检查建议',
        PRESCRIBE: '已签发处方',
        ADVICE_ONLY: '已发送医嘱并结束问诊',
      }[d.kind],
    )
  })
  await refresh()
}
</script>

<template>
  <div class="portal-shell pumch-workbench-shell">
    <header class="portal-layout-header">
      <div class="portal-strip">
        <div class="portal-strip-inner">
          <span>云脑医疗医生工作站</span>
          <div class="portal-links">
            <span>{{ today }}</span
            ><button @click="logout">退出登录</button>
          </div>
        </div>
      </div>
      <div class="portal-main-nav">
        <a href="#" class="portal-brand" @click.prevent="showQueue">
          <span class="portal-brand-mark">✚</span><strong>云脑医疗</strong><small>医生工作站</small>
        </a>
        <nav class="portal-top-nav" aria-label="医生工作站导航">
          <a href="#" class="active" @click.prevent="showQueue">在线接诊</a>
        </nav>
        <div v-if="doctor" class="portal-header-right">
          <div class="portal-doctor">
            <span class="portal-avatar">{{ doctor.name?.[0] }}</span>
            <div>
              <strong>{{ doctor.name }}　{{ doctor.title }}</strong
              ><small>{{ doctor.department }}</small>
            </div>
          </div>
          <div class="portal-divider"></div>
          <el-button
            :disabled="busy"
            @click="toggle"
            :type="doctor.online_status ? 'default' : 'primary'"
          >
            {{ doctor.online_status ? '暂停接诊' : '上线接诊' }}
          </el-button>
        </div>
      </div>
    </header>
    <main class="portal-main-content">
      <div class="workbench-page">
        <header class="business-page-heading">
          <h1>{{ view ? '患者接诊' : '在线问诊列表' }}</h1>
          <span v-if="doctor">{{ doctor.online_status ? '正在接诊' : '已暂停接诊' }}</span>
          <el-button v-if="view" link type="primary" @click="showQueue">返回问诊列表</el-button>
        </header>
        <el-alert
          v-if="syncError"
          :title="'同步失败，请刷新重试。' + syncError"
          type="error"
          :closable="false"
        />
        <template v-if="!view">
          <div class="toolbar">
            <label
              >问诊状态
              <select v-model="filter">
                <option value="all">全部 ({{ queue.length }})</option>
                <option value="pending">待我回复 ({{ queue.filter(waiting).length }})</option>
                <option value="answered">
                  等待患者 ({{ queue.length - queue.filter(waiting).length }})
                </option>
              </select>
            </label>
            <label
              >患者信息<input type="search" placeholder="患者编号或主诉" v-model.trim="search"
            /></label>
            <el-button @click="resetFilters">重置</el-button>
          </div>
          <div class="table-wrap">
            <table class="queue">
              <thead>
                <tr>
                  <th>患者编号</th>
                  <th>主诉</th>
                  <th>最新消息</th>
                  <th>更新时间</th>
                  <th>问诊状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in filtered" :key="r.session_id">
                  <td>{{ r.patient_id }}</td>
                  <td>{{ r.chief_complaint }}</td>
                  <td>{{ r.has_images ? '[图片] ' : '' }}{{ reportText(r.last_message) }}</td>
                  <td>{{ updated(r) }}</td>
                  <td :class="{ pending: waiting(r) }">{{ waiting(r) ? '待我回复' : '等待患者' }}</td>
                  <td>
                    <el-button
                      class="patient"
                      :type="waiting(r) ? 'primary' : 'default'"
                      size="small"
                      :disabled="busy"
                      @click="run((version) => load(r, version))"
                    >
                      {{ waiting(r) ? '接诊' : '查看' }}
                    </el-button>
                  </td>
                </tr>
                <tr v-if="!filtered.length">
                  <td colspan="6" class="empty">
                    {{ queue.length ? '没有符合条件的问诊' : '暂无在线问诊' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <div v-else class="desk">
          <aside>
            <header>
              <h2>在诊患者 ({{ queue.length }})</h2>
              <el-button link @click="refresh" :disabled="busy">刷新</el-button>
            </header>
            <button
              v-for="r in queue"
              :key="r.session_id"
              class="patient"
              :aria-current="r.session_id === view.session_id"
              :disabled="busy"
              @click="run((version) => load(r, version))"
            >
              <span class="row"
                ><strong>{{ r.patient_id }}</strong
                ><span :class="{ pending: waiting(r) }">{{
                  waiting(r) ? '待我回复' : '等待患者'
                }}</span></span
              >
              <span class="brief">{{ r.chief_complaint }}</span>
            </button>
          </aside>
          <section>
            <header>
              <h2>患者信息</h2>
              <span>{{ view.patient_id }}</span>
            </header>
            <dl>
              <dt>性别</dt>
              <dd>{{ { MALE: '男', FEMALE: '女' }[record.gender] || '未记录' }}</dd>
              <dt>年龄</dt>
              <dd>{{ record.age ? record.age + ' 岁' : '未记录' }}</dd>
              <dt>过敏史</dt>
              <dd class="wide" :class="{ pending: record.allergies?.length }">
                {{ record.allergies?.join('、') || '未记录' }}
              </dd>
              <dt>慢性病</dt>
              <dd class="wide">{{ record.chronic_diseases?.join('、') || '未记录' }}</dd>
              <dt>主诉</dt>
              <dd class="wide">{{ view.chief_complaint }}</dd>
            </dl>
            <details :key="view.session_id">
              <summary>既往就诊与检查</summary>
              <p v-for="exam in record.recent_exams" :key="exam.exam_name + exam.reported_at">
                {{ exam.reported_at }}　{{ exam.exam_name }}　{{ exam.summary }}
              </p>
              <button
                class="history"
                v-for="item in record.past_visits"
                :key="item.session_id"
                @click="history(item.session_id)"
              >
                {{ new Date(item.created_at_ms).toLocaleDateString('zh-CN') }}　{{
                  item.doctor_name
                }}　{{ item.chief_complaint }}
              </button>
              <p v-if="!record.recent_exams?.length && !record.past_visits?.length">暂无记录</p>
            </details>
            <header><h2>问诊记录</h2></header>
            <OnlineThread :detail="view" />
          </section>
          <aside>
            <header><h2>接诊操作</h2></header>
            <p v-if="!waiting(view)" class="hint">等待患者回复，收到消息后可继续接诊。</p>
            <form v-else :key="view.session_id" @submit.prevent="submit">
              <fieldset :disabled="busy || !!syncError">
                <div class="actions">
                  <button
                    v-for="(title, kind) in actions"
                    :key="kind"
                    type="button"
                    :class="{ selected: draft.kind === kind }"
                    @click="draft.kind = kind"
                  >
                    {{ title }}
                  </button>
                </div>
                <label v-if="draft.kind === 'ASK'"
                  >追问内容<textarea
                    v-model.trim="draft.question"
                    required
                    rows="5"
                    placeholder="输入需要患者补充的信息"
                  ></textarea>
                </label>
                <template v-else-if="draft.kind === 'ADVISE_EXAM'">
                  <label>初步判断<input required v-model.trim="draft.judgment" /></label>
                  <label
                    >检查项目<input required v-model.trim="draft.exams" placeholder="多项用逗号分隔"
                  /></label>
                  <label
                    >检查注意事项<textarea required v-model.trim="draft.examAdvice"></textarea>
                  </label>
                </template>
                <template v-else>
                  <label>诊断<input required v-model.trim="draft.diagnosis" /></label>
                  <label>诊断依据<input v-model.trim="draft.basis" /></label>
                  <label>医嘱<textarea required v-model.trim="draft.advice"></textarea></label>
                  <template v-if="draft.kind === 'PRESCRIBE'">
                    <div class="row">
                      <input
                        placeholder="药品通用名"
                        v-model="draft.names"
                        @keydown.enter.prevent="lookup"
                      /><el-button @click="lookup">查药</el-button>
                    </div>
                    <p v-if="draft.results?.length === 0">未找到匹配药品</p>
                    <button
                      class="drug"
                      type="button"
                      v-for="drug in draft.results"
                      :key="drug.drug_id"
                      :disabled="
                        !drug.status ||
                        !drug.stock ||
                        draft.items.some((item) => item.drug_id === drug.drug_id)
                      "
                      @click="draft.items.push({ ...drug, boxes: 1 })"
                    >
                      <span>{{ drug.name }}　{{ drug.spec }}</span
                      ><span>￥{{ (drug.unit_price_cents / 100).toFixed(2) }} </span
                      ><span>{{ drug.status ? '库存 ' + drug.stock + ' 盒' : '停售' }}</span>
                    </button>
                    <div v-for="(item, i) in draft.items" :key="item.drug_id">
                      <div class="row">
                        <b>{{ item.name }} {{ item.spec }}</b
                        ><el-button link @click="draft.items.splice(i, 1)">移除</el-button>
                      </div>
                      <label
                        >盒数<input
                          type="number"
                          min="1"
                          :max="item.stock"
                          required
                          v-model.number="item.boxes"
                      /></label>
                      <input placeholder="用量" required v-model.trim="item.dosage" />
                      <input placeholder="频次" required v-model.trim="item.frequency" />
                      <input placeholder="疗程" required v-model.trim="item.duration" />
                    </div>
                  </template>
                </template>
                <el-button native-type="submit" type="primary" :loading="busy">{{
                  draft.kind === 'ASK' ? '发送追问' : '确认' + actions[draft.kind]
                }}</el-button>
              </fieldset>
            </form>
          </aside>
        </div>
        <el-dialog :model-value="!!past" title="过往就诊记录" @close="past = null">
          <OnlineThread v-if="past" :detail="past" />
        </el-dialog>
      </div>
    </main>
  </div>
</template>
<style scoped src="../../doctor-portal.css"></style>
<style scoped>
.portal-shell {
  --el-border-radius-base: 2px;
}
.portal-brand strong {
  color: #287c39;
}
button:not(.el-button) {
  background: transparent;
  border: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
button:not(.el-button):disabled {
  cursor: default;
  opacity: 0.55;
}
.business-page-heading {
  align-items: center;
  min-height: 65px;
}
.business-page-heading .el-button {
  margin-left: auto;
}
.toolbar,
.row,
.desk header {
  display: flex;
  align-items: center;
  gap: 12px;
}
.toolbar {
  padding: 16px;
  background: #f6f8f6;
  border: 1px solid var(--yn-line);
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.toolbar label {
  display: flex;
  align-items: center;
  gap: 10px;
}
.toolbar .el-button + .el-button {
  margin-left: 0;
}
input,
textarea,
select {
  padding: 6px 10px;
  min-width: 0;
  font: inherit;
  color: var(--yn-ink);
  border: 1px solid #c9d2cc;
  background: white;
  border-radius: 2px;
}
input,
select {
  height: 32px;
}
select {
  width: 160px;
}
input:focus,
textarea:focus,
select:focus {
  outline: 1px solid var(--yn-teal-mark);
  outline-offset: -1px;
}
.table-wrap {
  overflow-x: auto;
}
.queue {
  width: 100%;
  min-width: 780px;
  border-collapse: collapse;
  text-align: left;
  table-layout: fixed;
}
th,
td {
  border: 1px solid #cddbd0;
  padding: 10px 14px;
  overflow-wrap: anywhere;
}
th {
  background: #edf4ef;
  color: #365240;
  font-weight: 600;
}
th:first-child,
th:nth-last-child(-n + 3) {
  width: 122px;
}
th:last-child {
  width: 100px;
}
.queue :is(th, td):last-child {
  text-align: center;
}
.queue .el-button {
  min-width: 60px;
  height: 28px;
}
.queue tbody tr:hover {
  background: var(--yn-hover);
}
.queue .empty {
  height: 180px;
  color: var(--yn-muted);
  text-align: center;
  background: white;
}
.history,
summary {
  color: var(--yn-teal-text);
}
.history:hover,
.portal-links button:hover {
  text-decoration: underline;
}
.pending {
  color: #bf3d2d;
}
.desk {
  display: grid;
  grid-template-columns: 230px minmax(0, 1fr) minmax(340px, 30%);
  align-items: start;
  gap: 14px;
}
.desk > * {
  min-width: 0;
  border: 1px solid var(--yn-line);
  max-height: max(440px, calc(100vh - 210px));
  overflow: auto;
  overflow-wrap: anywhere;
}
.row,
.desk header {
  justify-content: space-between;
}
.desk header {
  padding: 0 14px;
  background: #f4f7f5;
  min-height: 44px;
  border-bottom: 1px solid var(--yn-line);
}
h2 {
  font-size: var(--yn-type-section);
}
.desk .patient,
.history,
.drug {
  display: block;
  text-align: left;
  width: 100%;
  padding: 12px 14px;
  border-bottom: 1px solid var(--yn-line);
}
.desk .patient:hover,
.drug:hover {
  background: #f5f8f5;
}
.desk .patient[aria-current='true'] {
  background: #eaf5ed;
  box-shadow: inset 3px 0 #287c39;
}
.brief {
  display: block;
  color: var(--yn-muted);
  margin-top: 5px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
dl {
  display: grid;
  grid-template-columns: 76px 1fr 65px 1fr;
}
dt,
dd {
  border-bottom: 1px solid var(--yn-line);
  padding: 8px 12px;
}
dt {
  background: #fafbfa;
  color: var(--yn-muted);
}
.wide {
  grid-column: 2 / -1;
}
summary,
details p,
.hint {
  padding: 10px 14px;
}
summary {
  cursor: pointer;
}
fieldset {
  border: 0;
  display: grid;
  gap: 12px;
  min-width: 0;
  padding: 0 14px 16px;
}
.actions {
  margin: 0 -14px;
  display: flex;
  border-bottom: 1px solid var(--yn-line);
  padding: 0 6px;
}
.actions button {
  flex: auto;
  padding: 10px 2px;
  border-bottom: 2px solid transparent;
}
.actions button:hover,
.actions .selected {
  color: var(--yn-teal-text);
  border-color: var(--yn-teal-mark);
}
fieldset input,
textarea {
  display: block;
  width: 100%;
  margin-top: 5px;
  resize: vertical;
}
.row input {
  margin: 0;
}
.drug {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  padding: 6px 0;
  color: var(--yn-teal-text);
}
.drug span:first-child {
  width: 100%;
}
@media (max-width: 1050px) {
  .desk {
    grid-template-columns: minmax(0, 1fr) 340px;
  }
  .desk aside:first-child {
    grid-column: 1 / -1;
    max-height: 165px;
  }
  .desk > * {
    max-height: none;
  }
}
@media (max-width: 760px) {
  .desk {
    grid-template-columns: minmax(0, 1fr);
  }
  .toolbar label,
  .toolbar input,
  .toolbar select {
    width: 100%;
    white-space: nowrap;
  }
  .portal-top-nav {
    display: none;
  }
  .portal-main-nav {
    padding-bottom: 12px;
  }
  .portal-links span {
    display: none;
  }
}
</style>
