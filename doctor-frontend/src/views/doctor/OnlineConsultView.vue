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
  ADVICE_ONLY: '结束并给医嘱',
}
const waiting = (row) => row.fsm_state === 'S_WAIT_DOCTOR'
const sessions = '/doctor/sessions'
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
  <div class="online">
    <header>
      <strong>✚　云脑医疗</strong>
      <h1>在线接诊</h1>
      <span v-if="doctor">{{ doctor.name }} · {{ doctor.department }} {{ doctor.title }}</span>
      <el-button
        v-if="doctor"
        :disabled="busy"
        @click="toggle"
        :type="doctor.online_status ? 'default' : 'primary'"
      >
        {{ doctor.online_status ? '暂停接诊' : '上线接诊' }}
      </el-button>
      <el-button text @click="logout">退出</el-button>
    </header>
    <el-alert v-if="syncError" :title="'同步失败 · ' + syncError" type="error" :closable="false" />
    <main>
      <aside>
        <div class="row">
          <h2>问诊队列 · {{ queue.length }}</h2>
          <el-button link :disabled="busy" @click="refresh">刷新</el-button>
        </div>
        <p>
          {{ doctor?.online_status ? '在线' : '暂停中' }} · {{ queue.filter(waiting).length }} 人待回复
        </p>
        <button
          v-for="r in queue"
          :key="r.session_id"
          class="patient"
          :class="{ selected: view?.session_id === r.session_id }"
          :disabled="busy"
          @click="run((version) => load(r, version))"
        >
          <span class="row"
            ><b>{{ r.patient_id }}</b
            ><small :class="{ urgent: waiting(r) }">{{
              waiting(r) ? '● 待我回复' : '等待患者'
            }}</small></span
          >
          {{ r.chief_complaint }}
          <small v-if="r.has_images || r.last_message !== r.chief_complaint"
            >{{ r.has_images ? '[图片] ' : '' }}{{ reportText(r.last_message) }}</small
          >
        </button>
        <el-empty v-if="!queue.length" description="暂无在线问诊" :image-size="68" />
      </aside>
      <template v-if="view">
        <section>
          <h2>
            {{ view.patient_id }}　{{ { MALE: '男', FEMALE: '女' }[record.gender] || '' }}
            {{ record.age ? record.age + ' 岁' : '' }}
          </h2>
          <div class="risk">过敏史　{{ record.allergies?.join('、') || '未记录' }}</div>
          <p>慢性病　{{ record.chronic_diseases?.join('、') || '未记录' }}</p>
          <details :key="view.session_id">
            <summary>既往就诊与检查</summary>
            <p v-for="exam in record.recent_exams" :key="exam.exam_name + exam.reported_at">
              {{ exam.reported_at }} {{ exam.exam_name }} · {{ exam.summary }}
            </p>
            <button
              class="patient"
              v-for="item in record.past_visits"
              :key="item.session_id"
              @click="history(item.session_id)"
            >
              {{ new Date(item.created_at_ms).toLocaleDateString() }} · {{ item.doctor_name }} ·
              {{ item.chief_complaint }}
            </button>
            <p v-if="!record.recent_exams?.length && !record.past_visits?.length">暂无记录</p>
          </details>
          <h3>主诉 · {{ view.chief_complaint }}</h3>
          <OnlineThread :detail="view" />
        </section>
        <aside>
          <h2>接诊操作</h2>
          <p v-if="!waiting(view)">等待患者回复，收到消息后可继续接诊。</p>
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
                <label>检查注意事项<textarea required v-model.trim="draft.examAdvice"></textarea></label>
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
                    class="patient"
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
                    ＋ {{ drug.name }} {{ drug.spec }} · ¥{{
                      (drug.unit_price_cents / 100).toFixed(2)
                    }}
                    · {{ drug.status ? '余 ' + drug.stock + ' 盒' : '停售' }}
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
      </template>
      <el-empty v-else class="empty" description="从左侧选择患者，查看病历与对话" />
    </main>
    <el-dialog :model-value="!!past" title="过往就诊记录" @close="past = null">
      <OnlineThread v-if="past" :detail="past" />
    </el-dialog>
  </div>
</template>

<style scoped>
.online {
  background: #f3f6f4;
  min-height: 100vh;
  color: var(--yn-ink);
  overflow-wrap: anywhere;
}
header,
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: space-between;
}
header {
  background: white;
  padding: 16px 3%;
  border-bottom: 1px solid var(--yn-line);
  flex-wrap: wrap;
}
strong,
h1 {
  color: var(--yn-teal-ink);
  font-size: 20px;
}
h1 {
  margin-right: auto;
  padding-left: 16px;
  border-left: 1px solid var(--yn-line);
}
main {
  display: grid;
  grid-template-columns: minmax(210px, 1fr) minmax(0, 2fr) minmax(310px, 1.25fr);
  gap: 16px;
  padding: 22px 3%;
  align-items: start;
}
aside,
section,
.empty {
  background: white;
  border: 1px solid var(--yn-line);
  border-radius: 12px;
  padding: 20px;
  max-height: calc(100vh - 120px);
  overflow: auto;
}
.empty {
  grid-column: span 2;
  min-height: 60vh;
}
h2 {
  font-size: 18px;
}
h3,
p,
.risk,
details {
  margin: 12px 0;
  font-size: 14px;
}
p,
small {
  color: var(--yn-muted);
  display: block;
}
.risk,
.urgent {
  color: #ac381d;
}
.risk {
  padding: 10px;
  background: #fff5ee;
  border-radius: 6px;
}
summary,
button {
  cursor: pointer;
}
.patient,
.actions button,
input,
textarea {
  display: block;
  width: 100%;
  min-width: 0;
  font: inherit;
  padding: 10px;
  background: white;
  border: 1px solid var(--yn-line);
  border-radius: 7px;
  color: inherit;
}
.patient {
  text-align: left;
  margin: 8px 0;
  overflow-wrap: anywhere;
}
.patient small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
button.selected,
button:hover:not(:disabled) {
  color: var(--yn-teal-ink);
  background: #edf8f1;
  border-color: var(--yn-teal-mark);
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
fieldset {
  border: 0;
  display: grid;
  gap: 14px;
  min-width: 0;
  margin-top: 14px;
}
.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
input,
textarea {
  margin-top: 5px;
  resize: vertical;
}
@media (max-width: 960px) {
  main {
    grid-template-columns: 1fr;
  }
  .empty {
    grid-column: auto;
  }
  aside,
  section {
    max-height: none;
  }
}
</style>
