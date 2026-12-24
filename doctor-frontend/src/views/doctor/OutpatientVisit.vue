<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { genderLabel } from '../../utils/clinical'
import OutpatientPrescriptionEditor from '../../components/OutpatientPrescriptionEditor.vue'
import SignedOutpatientPrescription from '../../components/SignedOutpatientPrescription.vue'
import { getVisit, getChart, saveDraft, signVisit, prescriptionItems } from '../../api/outpatient'

const fields = [
  { key: 'chief_complaint', label: '主诉', required: true, rows: 1 },
  { key: 'present_illness', label: '现病史', rows: 3 },
  { key: 'past_history', label: '既往史', rows: 2 },
  { key: 'physical_examination', label: '体格检查', rows: 2 },
  { key: 'diagnosis', label: '诊断', required: true, rows: 1 },
  { key: 'treatment', label: '医嘱', required: true, rows: 3 },
]

const route = useRoute()
const visit = ref()
const form = ref({})
const medicines = ref([])
const chart = ref()
const error = ref('')
const chartError = ref('')
const saveError = ref('')
const saving = ref(false)
const conflict = ref(false)
const latest = ref()
const completed = computed(() => visit.value?.status === 'COMPLETED')
const draftState = computed(() =>
  dirty.value ? '有未保存的修改' : visit.value?.version ? '草稿已保存' : '',
)
const dirty = computed(
  () =>
    visit.value &&
    !completed.value &&
    fields.some(({ key }) => form.value[key] !== (visit.value[key] ?? '')),
)
const dateTime = (ms) =>
  ms ? new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : ''
let request

function applyVisit(result, keepMedicine = false) {
  if (!keepMedicine) medicines.value = []
  visit.value = result
  if (completed.value) chart.value = undefined
  form.value = Object.fromEntries(fields.map(({ key }) => [key, result[key] ?? '']))
  saveError.value = ''
  latest.value = undefined
  conflict.value = false
  request = undefined
}

async function readChart() {
  const target = visit.value
  chartError.value = ''
  try {
    const record = await getChart(target.encounter_id)
    if (target.encounter_id !== visit.value?.encounter_id || completed.value) return
    if (record?.patient_id !== target.patient_id) throw Error('未获取到当前患者的健康档案')
    chart.value = record
  } catch (e) {
    if (target.encounter_id === visit.value?.encounter_id && !completed.value)
      chartError.value = e.message
  }
}

async function load() {
  const id = route.params.id
  if (!id) return
  error.value = ''
  visit.value = chart.value = undefined
  try {
    const result = await getVisit(id)
    if (route.params.id !== id) return
    applyVisit(result)
    if (!completed.value) readChart()
  } catch (e) {
    if (route.params.id === id) error.value = e.message
  }
}
watch(() => route.params.id, load, { immediate: true })

function confirmDiscard() {
  if (saving.value) return false
  if (medicines.value.length) return window.confirm('本次处方未签署，确定放弃处方和未保存的病历修改？')
  return !dirty.value || window.confirm('病历尚未保存，确定放弃本次修改？')
}
onBeforeRouteLeave(confirmDiscard)
onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || confirmDiscard())
function protectDraft(e) {
  if (dirty.value || saving.value || medicines.value.length) {
    e.preventDefault()
    e.returnValue = ''
  }
}
onMounted(() => window.addEventListener('beforeunload', protectDraft))
onUnmounted(() => window.removeEventListener('beforeunload', protectDraft))

async function compare() {
  const target = visit.value
  try {
    const server = await getVisit(target.encounter_id)
    if (target === visit.value) {
      latest.value = server
      saveError.value = ''
    }
  } catch (e) {
    if (target === visit.value) saveError.value = e.message
  }
}

async function submit(sign) {
  if (completed.value || saving.value || conflict.value) return
  const { encounter_id, patient_id, version } = visit.value
  if (sign) {
    const missing = fields.filter((f) => f.required && !form.value[f.key].trim())
    if (missing.length) {
      saveError.value = '签署前请填写' + missing.map((f) => f.label).join('、')
      return
    }
  }
  saving.value = true
  saveError.value = ''
  try {
    const body = { version, ...form.value }
    if (sign) {
      let summary = '本次不开药。'
      if (medicines.value.length) {
        if (!chart.value || chartError.value) throw Error('请先读取健康档案并核对过敏史，再签发处方')
        body.rx_items = prescriptionItems(medicines.value)
        const cents = body.rx_items.reduce((sum, item) => sum + item.unit_price_cents * item.boxes, 0)
        summary =
          '本次开具 ' +
          body.rx_items.length +
          ' 项药品，药费 ￥' +
          (cents / 100).toFixed(2) +
          '。签署后将生成订单，可能自动扣除患者预存余额。'
      }
      const ok = await ElMessageBox.confirm(
        '确认签署患者 ' +
          patient_id +
          ' 的门诊病历并结束接诊？' +
          summary +
          '签署后内容将对患者可见，不能再修改。',
        body.rx_items ? '签署病历和处方' : '签署门诊病历',
        { confirmButtonText: '签署并结束', cancelButtonText: '返回核对', type: 'warning' },
      ).then(
        () => true,
        () => false,
      )
      if (!ok) return
    }
    const fingerprint = JSON.stringify([sign, body])
    if (request?.fingerprint !== fingerprint) request = { fingerprint, id: crypto.randomUUID() }
    const result = await (sign ? signVisit : saveDraft)(encounter_id, body, request.id)
    applyVisit(result, !sign)
    if (sign) ElMessage.success('病历已签署，本次接诊已完成')
    else
      ElMessage.success(medicines.value.length ? '病历草稿已保存，处方仍在本页等待签署' : '草稿已保存')
  } catch (e) {
    if (e.code === 40901) {
      conflict.value = true
      await compare()
    } else {
      saveError.value = e.message
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="consultation-page">
    <header class="business-page-heading">
      <h1>门诊病历</h1>
      <span v-if="visit">{{ completed ? '已签署' : '接诊中' }}</span>
      <router-link :to="completed ? '/history' : '/outpatient'">{{
        completed ? '返回门诊历史' : '返回门诊列表'
      }}</router-link>
    </header>
    <el-alert v-if="error" type="error" :closable="false">
      {{ error }} <el-button link type="primary" @click="load">重试</el-button>
    </el-alert>
    <p v-else-if="!visit">正在读取门诊病历</p>
    <template v-else>
      <dl class="identity">
        <dt>患者编号</dt>
        <dd>{{ visit.patient_id }}</dd>
        <dt>科室</dt>
        <dd>{{ visit.department }}</dd>
        <dt>接诊医生</dt>
        <dd>{{ visit.doctor_name }}</dd>
        <dt>就诊编号</dt>
        <dd class="full">{{ visit.encounter_id }}</dd>
        <dt>接诊时间</dt>
        <dd>{{ dateTime(visit.started_at_ms) }}</dd>
      </dl>
      <div class="layout">
        <section>
          <header>
            <h2>门诊病历单</h2>
            <span v-if="completed"
              >签署人　{{ visit.doctor_name }}　{{ dateTime(visit.signed_at_ms) }}</span
            >
            <span v-else>{{ draftState }}　签署时须填写红色星号项</span>
          </header>
          <template v-if="completed">
            <dl class="signed">
              <template v-for="f in fields" :key="f.key">
                <dt>{{ f.label }}</dt>
                <dd>{{ visit[f.key] || '未记录' }}</dd>
              </template>
            </dl>
            <SignedOutpatientPrescription
              v-if="visit.prescription"
              :prescription="visit.prescription"
              :encounter-id="visit.encounter_id"
              @update="visit.prescription = $event"
            />
          </template>
          <form v-else novalidate @submit.prevent="submit(false)">
            <fieldset :disabled="saving || conflict">
              <label v-for="f in fields" :key="f.key">
                <span :class="{ required: f.required }">{{ f.label }}</span>
                <textarea v-model="form[f.key]" :name="f.key" :rows="f.rows" maxlength="2000" />
              </label>
              <OutpatientPrescriptionEditor :key="visit.encounter_id" v-model="medicines" />
            </fieldset>
            <p v-if="saveError" role="alert" class="warning">{{ saveError }}</p>
            <div v-if="conflict" class="compare">
              <p class="warning" role="alert">病历已有更新。已保留本页输入，请核对后再加载最新病历。</p>
              <template v-if="latest">
                <h3>
                  服务器版本 {{ latest.version }}　{{
                    latest.status === 'COMPLETED' ? '已签署' : '草稿'
                  }}
                </h3>
                <dl class="signed">
                  <template v-for="f in fields" :key="f.key"
                    ><dt>{{ f.label }}</dt>
                    <dd>{{ latest[f.key] || '未记录' }}</dd></template
                  >
                </dl>
                <SignedOutpatientPrescription
                  v-if="latest.prescription"
                  :prescription="latest.prescription"
                  :encounter-id="latest.encounter_id"
                  @update="latest.prescription = $event"
                />
                <el-button @click="confirmDiscard() && applyVisit(latest)"
                  >放弃当前修改，加载服务器版本</el-button
                >
              </template>
              <el-button v-else @click="compare">重新获取最新病历</el-button>
            </div>
            <footer v-else>
              <el-button native-type="submit" :disabled="!dirty || saving">保存草稿</el-button>
              <el-button type="primary" :disabled="saving" @click="submit(true)">{{
                medicines.length ? '签署病历和处方' : '签署并结束接诊'
              }}</el-button>
            </footer>
          </form>
        </section>
        <aside>
          <section v-if="!completed">
            <header><h2>健康档案</h2></header>
            <div v-if="chartError" class="notice" role="alert">
              <p class="warning">档案读取失败，过敏史尚未核实。{{ chartError }}</p>
              <el-button @click="readChart">重试</el-button>
            </div>
            <dl v-else-if="chart" class="signed">
              <dt>性别</dt>
              <dd>{{ genderLabel(chart.gender) }}</dd>
              <dt>年龄</dt>
              <dd>{{ chart.age ? chart.age + ' 岁' : '未记录' }}</dd>
              <dt>过敏史</dt>
              <dd :class="{ warning: chart.allergies?.length }">
                {{ chart.allergies?.join('、') || '未记录' }}
              </dd>
              <dt>慢性病</dt>
              <dd>{{ chart.chronic_diseases?.join('、') || '未记录' }}</dd>
            </dl>
            <p v-else class="notice">正在读取健康档案</p>
          </section>
          <section>
            <header><h2>挂号时的导诊摘要</h2></header>
            <p class="notice">{{ visit.triage_summary || '暂无导诊摘要' }}</p>
          </section>
          <section v-if="!completed && chart">
            <header><h2>既往就诊与检查</h2></header>
            <article v-for="item in chart.past_visits" :key="item.session_id">
              <small>{{ dateTime(item.created_at_ms) }}　{{ item.doctor_name }}</small>
              <p>主诉　{{ item.chief_complaint }}</p>
              <p v-if="item.diagnosis">诊断　{{ item.diagnosis }}</p>
              <p v-if="item.advice">医嘱　{{ item.advice }}</p>
            </article>
            <article v-for="(exam, i) in chart.recent_exams" :key="i">
              <small>{{ exam.reported_at }}　{{ exam.exam_name }}</small>
              <p>{{ exam.summary }}</p>
            </article>
            <p v-if="!chart.past_visits?.length && !chart.recent_exams?.length" class="notice">
              暂无记录
            </p>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.business-page-heading a {
  margin-left: auto;
  color: var(--yn-teal-text);
  text-decoration: none;
}
.identity,
.signed {
  display: grid;
  grid-template-columns: repeat(3, 94px 1fr);
}
.identity {
  border: 1px solid var(--yn-line);
  margin-bottom: 14px;
}
dt,
dd {
  padding: 9px 12px;
  border-bottom: 1px solid var(--yn-line);
}
dt {
  background: #f7f9f7;
  color: var(--yn-muted);
}
dd,
article,
.notice {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.full {
  grid-column: span 3;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
  gap: 14px;
  align-items: start;
}
section {
  border: 1px solid var(--yn-line);
  margin-bottom: 14px;
}
section header {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  align-items: center;
  padding: 10px 14px;
  background: #edf4ef;
  border-bottom: 1px solid var(--yn-line);
}
h2,
h3 {
  font-size: 16px;
}
section header span,
small {
  color: var(--yn-muted);
  font-size: 13px;
}
fieldset {
  border: 0;
  min-width: 0;
}
form {
  padding: 16px;
}
label {
  display: grid;
  grid-template-columns: 84px 1fr;
  margin-bottom: 12px;
  text-align: right;
}
label span {
  padding: 6px 12px 0 0;
}
.required::before {
  content: '*';
  color: #bf3d2d;
  padding-right: 4px;
}
textarea {
  resize: vertical;
  min-width: 0;
  font: inherit;
  color: var(--yn-ink);
  border: 1px solid #cad2cb;
  border-radius: 2px;
  padding: 6px 10px;
}
textarea:focus {
  outline: 1px solid var(--yn-teal-mark);
}
footer {
  text-align: right;
}
.signed {
  grid-template-columns: 92px 1fr;
}
.notice,
article,
.compare {
  padding: 12px;
}
article + article {
  border-top: 1px solid var(--yn-line);
}
.compare dl,
.warning {
  margin-bottom: 10px;
}
.warning {
  color: #b83825;
}
@media (max-width: 860px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .identity {
    grid-template-columns: 90px minmax(0, 1fr);
  }
  .full {
    grid-column: auto;
  }
  aside {
    grid-row: 1;
  }
}
</style>
