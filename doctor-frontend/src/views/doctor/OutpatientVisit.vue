<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import PatientPrevisit from '../../components/PatientPrevisit.vue'
import CopilotTextarea from '../../components/CopilotTextarea.vue'
import { useDoctorCopilot } from '../../composables/useDoctorCopilot'
import DoctorAssist from '../../components/DoctorAssist.vue'
import { genderLabel } from '../../utils/clinical'
import OutpatientExams from '../../components/OutpatientExams.vue'
import PrescriptionActions from '../../components/PrescriptionActions.vue'
import OutpatientPrescriptionEditor from '../../components/OutpatientPrescriptionEditor.vue'
import SignedOutpatientPrescription from '../../components/SignedOutpatientPrescription.vue'
import OutpatientTransferDialog from '../../components/OutpatientTransferDialog.vue'
import {
  getVisit,
  getChart,
  saveDraft,
  signVisit,
  prescriptionItems,
  draftItems,
  draftMedicines,
} from '../../api/outpatient'
import { listPreAdmissions } from '../../api/caseAssistant'
import {
  findOutpatientTransfer,
  isActiveTransfer,
  transferInpatientLink,
  transferStatusLabel,
} from '../../utils/outpatientTransfer'

const fields = [
  { key: 'chief_complaint', label: '主诉', required: true, rows: 1 },
  { key: 'present_illness', label: '现病史', rows: 3 },
  { key: 'past_history', label: '既往史', rows: 2 },
  { key: 'physical_examination', label: '体格检查', rows: 2 },
  { key: 'diagnosis', label: '诊断', required: true, rows: 1 },
  { key: 'treatment', label: '医嘱', required: true, rows: 3 },
]

const route = useRoute()
const router = useRouter()
const visit = ref()
const form = ref({})
const medicines = ref([])
const chart = ref()
const error = ref('')
const chartError = ref('')
const saveError = ref('')
const saving = ref(false)
const followUp = ref(false)
const examsBlocked = ref(false)
const originalDrugs = ref('[]')
const conflict = ref(false)
const latest = ref()
const transferVisible = ref(false)
const transferRecord = ref(null)
const transferLoading = ref(false)
const completed = computed(() => visit.value?.status === 'COMPLETED')
const activeTransfer = computed(() => isActiveTransfer(transferRecord.value))
const pilot = useDoctorCopilot({ visit, form, chart, saving, conflict, completed })
const draftState = computed(() =>
  dirty.value ? '有未保存的修改' : visit.value?.version ? '草稿已保存' : '',
)
const dirty = computed(
  () =>
    visit.value &&
    (JSON.stringify(draftItems(medicines.value)) !== originalDrugs.value ||
      (!completed.value && fields.some(({ key }) => form.value[key] !== (visit.value[key] ?? '')))),
)
const dateTime = (ms) =>
  ms ? new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : ''
let request

function applyVisit(result) {
  if (result.encounter_id !== visit.value?.encounter_id || result.status === 'COMPLETED') followUp.value = false
  medicines.value = draftMedicines(result.rx_items || [])
  originalDrugs.value = JSON.stringify(draftItems(medicines.value))
  visit.value = result
  if (completed.value) chart.value = undefined
  form.value = Object.fromEntries(fields.map(({ key }) => [key, result[key] ?? '']))
  saveError.value = ''
  latest.value = undefined
  conflict.value = false
  request = undefined
  if (completed.value) {
    refreshTransferStatus(result)
  } else {
    transferSeq += 1
    transferRecord.value = null
    transferLoading.value = false
  }
}

let transferSeq = 0

async function refreshTransferStatus(target) {
  const seq = ++transferSeq
  transferRecord.value = null
  if (!target?.encounter_id || !target?.patient_id) {
    transferLoading.value = false
    return
  }
  transferLoading.value = true
  try {
    const data = await listPreAdmissions({ patient_id: target.patient_id, limit: 100 })
    if (seq !== transferSeq || visit.value?.encounter_id !== target.encounter_id) return
    transferRecord.value = findOutpatientTransfer(data?.pre_admissions, target.encounter_id)
  } catch {
    // 转住院状态仅用于展示与防重复提示，读取失败不阻塞门诊病历查看。
    if (seq === transferSeq) transferRecord.value = null
  } finally {
    if (seq === transferSeq) transferLoading.value = false
  }
  if (seq === transferSeq) maybeAutoOpenTransfer()
}

function maybeAutoOpenTransfer() {
  if (route.query?.transfer !== '1') return
  if (!completed.value || activeTransfer.value || transferVisible.value) return
  transferVisible.value = true
}

function handleTransferCreated(created) {
  if (!created) return
  transferRecord.value = { ...(transferRecord.value || {}), ...created }
}

function goTransferInpatient() {
  if (!visit.value) return
  router.push(transferInpatientLink(transferRecord.value, visit.value.patient_id))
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
  examsBlocked.value = false
  visit.value = chart.value = undefined
  transferSeq += 1
  transferRecord.value = null
  transferLoading.value = false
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
  return !dirty.value || window.confirm('确定放弃本次未保存的病历和处方修改？')
}
onBeforeRouteLeave(confirmDiscard)
onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || confirmDiscard())
function protectDraft(e) {
  if (dirty.value || saving.value) {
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
  if (completed.value || saving.value || conflict.value || (sign && examsBlocked.value)) return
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
    if (!sign && (medicines.value.length || visit.value.rx_items?.length)) {
      if (
        medicines.value.some(
          (item) => !Number.isInteger(item.boxes) || item.boxes < 1 || item.boxes > 999,
        )
      )
        throw Error('草稿中每种药品的盒数须为 1 至 999 之间的整数')
      body.rx_items = draftItems(medicines.value)
    }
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
      if (followUp.value) {
        body.follow_up = true
        summary += '同时安排一次 7 天随访。'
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
    applyVisit(result)
    if (sign) ElMessage.success('病历已签署，本次接诊已完成')
    else ElMessage.success(medicines.value.length ? '病历和处方草稿已保存' : '草稿已保存')
  } catch (e) {
    if (e.code === 40901) {
      await compare()
      if (latest.value?.version === version && latest.value.status === 'IN_PROGRESS') {
        saveError.value = e.message
      } else {
        conflict.value = true
      }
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
      <div class="heading-actions">
        <router-link :to="completed ? '/history' : '/outpatient'">{{
          completed ? '返回门诊历史' : '返回门诊列表'
        }}</router-link>
        <template v-if="completed">
          <el-tag v-if="activeTransfer" type="success" effect="plain">已转住院</el-tag>
          <el-button v-if="activeTransfer" @click="goTransferInpatient">查看住院</el-button>
          <el-button
            v-else
            type="primary"
            :disabled="transferLoading"
            @click="transferVisible = true"
            >转住院</el-button
          >
        </template>
      </div>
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
      <div
        v-if="completed && transferRecord"
        class="transfer-banner"
        :class="{ closed: !activeTransfer }"
        role="status"
      >
        <template v-if="activeTransfer">
          <strong>已转住院</strong>
          <span>
            预入院号 <span class="mono">{{ transferRecord.pre_admission_no || '—' }}</span>
            · {{ transferStatusLabel(transferRecord.status) }}
          </span>
          <span v-if="transferRecord.encounter_no">
            住院号 <span class="mono">{{ transferRecord.encounter_no }}</span>
          </span>
          <el-button link type="primary" @click="goTransferInpatient">查看住院</el-button>
        </template>
        <template v-else>
          <strong>历史转住院记录</strong>
          <span>
            预入院号 {{ transferRecord.pre_admission_no || '—' }} ·
            {{ transferStatusLabel(transferRecord.status) }}，如仍需住院可重新办理转住院。
          </span>
        </template>
      </div>
      <div class="layout">
        <section>
          <header>
            <div class="note-title">
              <h2>门诊病历单</h2>
              <button v-if="!completed" type="button" role="switch" :aria-checked="pilot.enabled"
                :disabled="!pilot.allowed && !pilot.enabled" @click="pilot.toggle">
                <i aria-hidden="true"></i>AI 补全
              </button>
            </div>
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
              <template v-if="visit.follow_up_due_at_ms">
                <dt>随访时间</dt>
                <dd>{{ dateTime(visit.follow_up_due_at_ms) }}</dd>
              </template>
            </dl>
            <PrescriptionActions
              v-if="visit.prescription || visit.prescription_history?.length"
              :key="visit.encounter_id + '-' + visit.version"
              :visit="visit"
              v-model:medicines="medicines"
              v-model:saving="saving"
              @update="applyVisit"
            />
          </template>
          <form v-else novalidate @submit.prevent="submit(false)">
            <div v-if="pilot.enabled || pilot.message" class="pilot-tools">
              <span role="status">{{ pilot.status }}</span>
              <template v-if="pilot.enabled">
                <button v-if="pilot.emptyKeys.length > 1" type="button" @click="pilot.accept()">采纳病史空白项（{{ pilot.emptyKeys.length }}）</button>
                <button v-if="pilot.undo" type="button" @click="pilot.revert">撤销采纳</button>
                <button type="button" title="Ctrl + Space" :disabled="pilot.busy || !pilot.allowed" @click="pilot.refresh">重新生成</button>
              </template>
            </div>
            <fieldset :disabled="saving || conflict">
              <CopilotTextarea
                v-for="f in fields" :key="visit.encounter_id + f.key"
                v-model="form[f.key]" :field="f" :pilot="pilot"
              />
              <label class="follow-up">
                <input type="checkbox" v-model="followUp" />
                签署后安排一次 7 天随访（仅本次签署生效）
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
                <p v-for="item in latest.rx_items" :key="item.drug_id">
                  {{ item.drug_name }} {{ item.spec }}　{{ item.boxes }} 盒　{{ item.dosage }}
                  {{ item.frequency }} {{ item.duration }}
                </p>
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
            <p v-if="examsBlocked" class="warning">请先完成检查并查看报告，或撤销未缴费的检查申请。</p>
            <footer v-if="!conflict">
              <el-button native-type="submit" :disabled="!dirty || saving">保存草稿</el-button>
              <el-button type="primary" :disabled="saving || examsBlocked" @click="submit(true)">{{
                medicines.length ? '签署病历和处方' : '签署并结束接诊'
              }}</el-button>
            </footer>
          </form>
          <OutpatientExams
            :key="visit.encounter_id"
            :encounter-id="visit.encounter_id"
            :readonly="completed"
            :disabled="saving"
            @blocked="examsBlocked = $event"
            @reviewed="pilot.reports = $event"
          />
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
          <PatientPrevisit v-if="!completed" :key="visit.encounter_id" :encounter-id="visit.encounter_id" />
          <DoctorAssist
            v-if="!completed"
            :key="visit.encounter_id"
            :visit="visit"
            :fields="fields"
            :form="form"
            :chart="chart"
            :medicines="medicines"
            :disabled="saving || conflict"
            @apply="Object.assign(form, $event)"
          />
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
    <OutpatientTransferDialog
      v-if="visit && completed"
      v-model="transferVisible"
      :visit="visit"
      @created="handleTransferCreated"
    />
  </div>
</template>

<style scoped src="./styles/outpatient-visit.css"></style>
