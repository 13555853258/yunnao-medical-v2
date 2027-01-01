<script setup>
import { computed, inject, onActivated, onDeactivated, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { gateway, decision, reportText } from '../../api/online'
import { inbox as fetchPendingReports } from '../../api/outpatient-exams'
import { genderLabel } from '../../utils/clinical'
import ExamSuggestionInput from '../../components/ExamSuggestionInput.vue'
import PrescriptionDrugSearch from '../../components/PrescriptionDrugSearch.vue'
import DoctorAssist from '../../components/DoctorAssist.vue'
import OnlineThread from '../../components/OnlineThread.vue'
import { decisionDraftKey, restoreDecision, saveDecision, turnKey } from '../../utils/onlineDraft'
import { useOnlineThreadScroll } from './consultation/useOnlineThreadScroll'

const doctor = inject('onlineDoctor', null)
const queue = ref([])
const pendingReportCount = ref(0)
const view = ref()
const { thread, unread, latest, onScroll } = useOnlineThreadScroll(view)
const record = ref({})
const past = ref()
const busy = ref(false)
const syncError = ref('')
const drafts = reactive(new Map())
const draft = computed(() => drafts.get(view.value?.session_id))
const examField = ref()
const storageKey = computed(() => decisionDraftKey(doctor?.value, view.value))
watch(draft, (value, previous) => {
  if (value && value === previous) saveDecision(storageKey.value, value)
}, { deep: true, flush: 'sync' })
const actions = {
  ASK: '追问',
  ADVISE_EXAM: '建议检查',
  PRESCRIBE: '开具处方',
  ADVICE_ONLY: '结束问诊',
}
const waiting = (row) => row.fsm_state === 'S_WAIT_DOCTOR'
const selectedRow = computed(() => queue.value.find(row => row.session_id === view.value?.session_id))
const canRespond = computed(() =>
  !!draft.value && waiting(view.value) && selectedRow.value?.fsm_state === 'S_WAIT_DOCTOR',
)
const statusText = computed(() => {
  const state = view.value?.fsm_state
  if (state === 'S_WAIT_EXAM') return '已发送检查建议。患者回传报告后，可在这里继续接诊。'
  if (state === 'S4_WAIT_PAY') return '已签发处方，等待患者缴费。'
  if (state === 'S5_PAID_DISPENSED') return '已签发处方，药费已结算。'
  if (state === 'S4_COMPLETED') return '问诊已完成，记录可继续查看。'
  if (!selectedRow.value) return '本次问诊已不在接诊队列中，当前记录仅供查看。'
  return '等待患者回复，收到消息后可继续接诊。'
})
const sessions = '/doctor/sessions'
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
const loadedAt = ref()
let revision = 0
let timer

async function load(row, version) {
  const detail = await gateway(sessions + '/' + encodeURIComponent(row.session_id))
  if (revision !== version) return
  const summary = JSON.parse(detail.patient_record_json || '{}')
  if (detail.session_id !== row.session_id) throw Error('问诊编号不匹配，请刷新重试。')
  loadedAt.value = row.updated_at_ms
  const prior = drafts.get(row.session_id)
  const turn = turnKey(detail)
  if (prior && prior.turn !== turn) drafts.delete(row.session_id)
  if (!waiting(detail)) drafts.delete(row.session_id)
  else if (!drafts.has(row.session_id)) {
    const restored = restoreDecision(decisionDraftKey(doctor?.value, detail), detail)
    drafts.set(row.session_id, restored || { kind: 'ASK', items: [], turn })
    if (restored) ElMessage.info('已恢复本轮接诊草稿，请核对后提交')
  }
  if (view.value?.session_id !== detail.session_id) past.value = null
  view.value = detail
  record.value = summary || {}
}

async function refresh(force = false) {
  if (busy.value) return
  const version = ++revision
  try {
    const { sessions: rows } = await gateway(sessions)
    if (version !== revision) return
    const wasActive = selectedRow.value
    queue.value = rows || []
    const current = selectedRow.value
    // The active queue omits exams and closed visits. Only the doctor changes
    // the selection. Re-read details when the patient returns or replies.
    if (current && (force || !wasActive || current.fsm_state !== view.value.fsm_state || current.updated_at_ms !== loadedAt.value)) {
      await load(current, version)
    } else if (!current && view.value && (wasActive || force) && (waiting(view.value) || view.value.fsm_state === 'S1_CONSULTING')) {
      await load(view.value, version)
    }
    if (version !== revision) return
    const active = new Set(queue.value.map((row) => row.session_id))
    for (const id of drafts.keys()) {
      if (!active.has(id) && id !== view.value?.session_id) drafts.delete(id)
    }
    fetchPendingReports(20, 0)
      .then((res) => {
        if (version === revision && res && typeof res === 'object') {
          pendingReportCount.value = Number(res.total ?? (res.items || []).length) || 0
        }
      })
      .catch(() => {})
    syncError.value = ''
  } catch (err) {
    if (revision === version) syncError.value = err.message
  }
}

let generation = 0
function startPolling() {
  if (timer !== undefined) return
  const current = ++generation
  async function poll() {
    await refresh()
    if (current === generation) timer = setTimeout(poll, 3000)
  }
  timer = null
  void poll()
}
function stopPolling() {
  ++generation
  ++revision
  clearTimeout(timer)
  timer = undefined
}
onMounted(startPolling)
onActivated(startPolling)
onDeactivated(stopPolling)
onUnmounted(stopPolling)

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

async function submit() {
  if (!view.value || !canRespond.value || busy.value || syncError.value || selectedRow.value.updated_at_ms !== loadedAt.value) return
  await run(async () => {
    const d = draft.value
    if (d.kind === 'ADVISE_EXAM' && !examField.value?.validate()) return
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
    const step = await gateway(sessions + '/' + encodeURIComponent(id) + '/decide', {
      method: 'POST',
      data,
      requestId: d.pending.id,
    })
    if (step.session_id !== id) throw Error('问诊编号不匹配，请刷新重试。')
    saveDecision(storageKey.value, null)
    drafts.delete(id)
    if (view.value?.session_id !== id) return
    const messages = [...(view.value.messages || [])]
    if (step.reply_text) messages.push({ role: 'assistant', content: step.reply_text })
    view.value = { ...view.value, fsm_state: step.fsm_state, messages, prescription: step.prescription }
    if (step.fsm_state === 'S1_CONSULTING') {
      const current = queue.value.find(row => row.session_id === id)
      if (current) Object.assign(current, { fsm_state: step.fsm_state, last_message: step.reply_text })
    } else {
      queue.value = queue.value.filter(row => row.session_id !== id)
    }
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
  <div class="workbench-page">
    <header class="business-page-heading">
      <h1>{{ view ? '患者接诊' : '在线问诊列表' }}</h1>
      <span v-if="doctor">{{ doctor.online_status ? '正在接诊' : '已暂停接诊' }}</span>
      <el-button v-if="view" link type="primary" @click="showQueue">返回问诊列表</el-button>
    </header>
    <el-alert
      v-if="pendingReportCount > 0"
      type="warning"
      show-icon
      :closable="false"
      style="margin-bottom: 12px"
    >
      <template #title>
        <span>有 {{ pendingReportCount }} 份已发布的检验报告等待阅览</span>
        <router-link to="/outpatient?scope=reports" style="margin-left: 12px; font-weight: 600; color: inherit; text-decoration: underline">
          前往「门诊接诊 → 待阅报告」
        </router-link>
      </template>
    </el-alert>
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
        <label>患者信息<input type="search" placeholder="患者编号或主诉" v-model.trim="search" /></label>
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
          <el-button link @click="refresh(true)" :disabled="busy">刷新</el-button>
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
      <section ref="thread" class="thread" @scroll="onScroll">
        <header class="patient-heading">
          <h2>患者信息</h2>
          <button v-if="unread" class="latest" type="button" @click="latest">查看新消息 ↓</button>
          <span>{{ view.patient_id }}</span>
        </header>
        <dl>
          <dt>性别</dt>
          <dd>{{ genderLabel(record.gender) }}</dd>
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
            {{ new Date(item.created_at_ms).toLocaleDateString('zh-CN') }}　{{ item.doctor_name }}　{{
              item.chief_complaint
            }}
          </button>
          <p v-if="!record.recent_exams?.length && !record.past_visits?.length">暂无记录</p>
        </details>
        <header><h2>问诊记录</h2></header>
        <OnlineThread :key="view.session_id" :detail="view" />
      </section>
      <aside>
        <header><h2>接诊操作</h2></header>
        <p v-if="!canRespond" class="hint" role="status">{{ statusText }}</p>
        <form v-else :key="view.session_id" @submit.prevent="submit">
          <fieldset :disabled="busy || !!syncError || selectedRow?.updated_at_ms !== loadedAt">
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
              <ExamSuggestionInput ref="examField" v-model="draft.exams" required />
              <p class="exam-note">请核对项目和部位。发送后，患者可确认院内项目并生成待缴费检查单。</p>
              <label>检查注意事项<textarea required v-model.trim="draft.examAdvice"></textarea></label>
            </template>
            <template v-else>
              <label>诊断<input required v-model.trim="draft.diagnosis" /></label>
              <label>诊断依据<input v-model.trim="draft.basis" /></label>
              <label>医嘱<textarea required v-model.trim="draft.advice"></textarea></label>
              <template v-if="draft.kind === 'PRESCRIBE'">
                <PrescriptionDrugSearch
                  :key="view.session_id"
                  v-model="draft.names"
                  :items="draft.items"
                  @add="draft.items.push({ ...$event, boxes: 1 })"
                />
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
        <DoctorAssist
          v-if="canRespond"
          :key="view.session_id"
          :visit="view"
          :chart="record"
          :medicines="draft.items"
          :disabled="busy || !!syncError"
        />
      </aside>
    </div>
    <el-dialog :model-value="!!past" title="过往就诊记录" @close="past = null">
      <OnlineThread v-if="past" :detail="past" />
    </el-dialog>
  </div>
</template>
<style scoped src="./styles/online-consult.css"></style>
