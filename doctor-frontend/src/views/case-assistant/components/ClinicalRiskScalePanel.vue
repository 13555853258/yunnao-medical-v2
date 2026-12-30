<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），风险量表评估只读。</div>
    <section class="rs-card">
      <div class="ca-section-title">
        新增量表评估
        <CaHelpTip class="ca-help-toolbar-end" label="风险量表评估说明" text="选择量表并填写各条目分值，系统会自动计算总分与风险等级，并生成观察记录；中高风险会按护士站配置生成复评或预防护理任务。" />
      </div>
      <div v-if="createError" class="ca-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <div class="rs-grid">
          <el-form-item label="量表类型（必填）" required>
            <el-select v-model="form.scale_type" style="width: 100%" :disabled="submitting">
              <el-option v-for="item in SCALE_TYPES" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="评估时间（必填）" required>
            <el-date-picker v-model="form.measured_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="submitting" />
          </el-form-item>
        </div>
        <details class="ca-tech-details rs-advanced">
          <summary>高级选项：自定义量表版本</summary>
          <div class="ca-meta">通常无需填写，默认使用系统内置版本；仅在需要使用其他规则版本时填写。</div>
          <el-form-item label="量表版本（选填，默认使用系统内置版本）">
            <el-input v-model="form.scale_version" maxlength="64" placeholder="通常无需填写，默认使用系统内置版本" :disabled="submitting" />
          </el-form-item>
        </details>
        <div class="rs-answers">
          <div class="rs-answers-head">
            <strong>量表条目与分值（至少一项，分值为非负整数）</strong>
            <el-button size="small" plain :disabled="submitting" @click="addAnswer">添加条目</el-button>
          </div>
          <div v-for="(item, index) in form.answers" :key="index" class="rs-answer-row">
            <el-form-item label="条目键（必填）" required>
              <el-input v-model="item.key" maxlength="64" placeholder="例如 score / sensory_perception" :disabled="submitting" />
            </el-form-item>
            <el-form-item label="条目分值（必填，非负整数）" required>
              <el-input v-model="item.value" placeholder="例如 3" :disabled="submitting" />
            </el-form-item>
            <el-button
              v-if="form.answers.length > 1"
              size="small"
              type="danger"
              link
              :disabled="submitting"
              @click="removeAnswer(index)"
            >删除</el-button>
          </div>
        </div>
      </el-form>
      <div class="ca-toolbar" style="margin-top: 4px">
        <el-button type="primary" :loading="submitting" :disabled="isClosed || submitting" @click="submitCreate">提交量表评估</el-button>
        <span class="ca-meta">内置规则：Braden 压疮风险每项 1–4 分，疼痛评分 0–10 分，日常生活能力 0–100 分，意识状态评分 3–15 分。</span>
      </div>
      <div v-if="result" class="ca-hint" role="status">
        <strong>评估结果：</strong>总分 {{ result.total_score }} ·
        风险等级 {{ labelOf(RISK_LEVEL_LABELS, result.risk_level) }}
        <template v-if="(result.task_ids || []).length > 0">
          · 自动生成护理任务 {{ result.task_ids.length }} 条
          <details class="ca-tech-details">
            <summary>技术信息（仅供核对）</summary>
            <div class="ca-meta" style="margin-top: 4px">
              任务编号：
              <span v-for="taskId in result.task_ids" :key="taskId" class="ca-chip" style="margin-right: 4px">{{ taskId }}</span>
            </div>
          </details>
        </template>
        <template v-else> · 未触发额外护理任务</template>
      </div>
    </section>

    <section class="rs-card">
      <div class="ca-section-title">近期量表评估记录</div>
      <div class="ca-toolbar">
        <el-button :loading="loading" @click="loadHistory">刷新</el-button>
        <span class="ca-meta">展示近期风险量表评估结果（最多 100 条）。</span>
      </div>
      <div v-if="historyError" class="ca-error" role="alert">{{ historyError }}</div>
      <el-table v-loading="loading" :data="history" empty-text="暂无风险量表评估记录">
        <el-table-column type="expand">
          <template #default="{ row }">
            <div class="rs-detail">
              <details class="ca-tech-details">
                <summary>技术信息（仅供核对）</summary>
                <div class="ca-meta" style="margin-top: 6px">
                  观察编号 <span class="ca-mono">{{ row.observation_id }}</span> ·
                  规则编号 <span class="ca-mono">{{ dataOf(row).scale_rule_id || '内置默认规则' }}</span> ·
                  版本 <span class="ca-mono">{{ dataOf(row).scale_version || '—' }}</span>
                </div>
                <pre class="rs-json">{{ prettyJson(row.data_json) }}</pre>
              </details>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="量表" min-width="170">
          <template #default="{ row }">
            <div>{{ scaleLabel(row) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="总分 / 风险等级" min-width="150">
          <template #default="{ row }">
            <strong>{{ row.numeric_value ?? dataOf(row).server_total_score ?? '—' }}</strong> 分
            <el-tag size="small" effect="plain" :type="RISK_LEVEL_TONES[row.risk_level] || 'info'" style="margin-left: 4px">
              {{ labelOf(RISK_LEVEL_LABELS, row.risk_level) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="评估时间" min-width="160">
          <template #default="{ row }">{{ formatDateTime(row.measured_at_ms) }}</template>
        </el-table-column>
        <el-table-column label="复评截止" min-width="160">
          <template #default="{ row }">{{ formatDateTime(dataOf(row).reassessment_due_at_ms) }}</template>
        </el-table-column>
        <el-table-column label="记录人工号" min-width="110">
          <template #default="{ row }"><span class="ca-mono">{{ row.recorded_by || '—' }}</span></template>
        </el-table-column>
      </el-table>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { calculateDoctorRiskScale, listDoctorObservations } from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  RISK_LEVEL_LABELS,
  RISK_LEVEL_TONES,
  formatDateTime,
  labelOf,
  parseJsonObject,
  prettyJsonText,
  toEpochMs
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const SCALE_TYPES = [
  { value: 'BRADEN', label: 'Braden 压疮风险' },
  { value: 'MORSE', label: 'Morse 跌倒风险' },
  { value: 'ADL', label: '日常生活能力' },
  { value: 'VTE', label: '静脉血栓风险' },
  { value: 'PAIN', label: '疼痛评分' },
  { value: 'NUTRITION', label: '营养风险' },
  { value: 'CONSCIOUSNESS', label: '意识状态评分' }
]
const SCALE_LABELS = Object.fromEntries(SCALE_TYPES.map((item) => [item.value, item.label]))

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))

function dataOf(row) {
  return parseJsonObject(row?.data_json, {})
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

function scaleLabel(row) {
  const scaleType = String(dataOf(row).scale_type || String(row.code || '').replace(/^RISK:/, '')).toUpperCase()
  return SCALE_LABELS[scaleType] || '风险量表'
}

function blankAnswer() {
  return { key: '', value: '' }
}

// ---------------------------------------------------------------------------
// 新增评估
// ---------------------------------------------------------------------------
const submitting = ref(false)
const createError = ref('')
const result = ref(null)
const form = reactive({
  scale_type: 'BRADEN',
  scale_version: 'DEMO_CASE_V1',
  measured_at: new Date(),
  answers: [blankAnswer()]
})

function addAnswer() {
  form.answers.push(blankAnswer())
}

function removeAnswer(index) {
  if (form.answers.length <= 1) return
  form.answers.splice(index, 1)
}

async function submitCreate() {
  if (submitting.value) return null
  createError.value = ''
  result.value = null
  if (!form.scale_type) {
    createError.value = '请选择量表类型'
    return null
  }
  if (!form.scale_version.trim()) {
    createError.value = '请填写量表版本'
    return null
  }
  const measuredAt = toEpochMs(form.measured_at)
  if (!measuredAt || measuredAt <= 0) {
    createError.value = '请填写评估时间'
    return null
  }
  if (form.answers.length === 0) {
    createError.value = '请至少填写一个量表条目'
    return null
  }
  const answers = {}
  for (let index = 0; index < form.answers.length; index += 1) {
    const item = form.answers[index]
    const key = String(item.key || '').trim()
    if (!key) {
      createError.value = `第 ${index + 1} 项条目必须填写条目键`
      return null
    }
    if (Object.prototype.hasOwnProperty.call(answers, key)) {
      createError.value = `条目键重复：${key}`
      return null
    }
    const rawValue = String(item.value ?? '').trim()
    if (!/^\d+$/.test(rawValue)) {
      createError.value = `第 ${index + 1} 项条目分值必须为非负整数`
      return null
    }
    answers[key] = Number(rawValue)
  }
  submitting.value = true
  try {
    const data = await calculateDoctorRiskScale({
      encounter_no: props.encounter.encounter_no,
      scale_type: form.scale_type,
      scale_version: form.scale_version.trim(),
      answers_json: JSON.stringify(answers),
      measured_at_ms: measuredAt
    })
    result.value = data || null
    ElMessage.success('已完成风险量表评估')
    await loadHistory()
    return data
  } catch (failure) {
    createError.value = failure?.message || '提交风险量表评估失败'
    return null
  } finally {
    submitting.value = false
  }
}

// ---------------------------------------------------------------------------
// 近期评估记录
// ---------------------------------------------------------------------------
const history = ref([])
const loading = ref(false)
const historyError = ref('')
let historySeq = 0

async function loadHistory() {
  const seq = ++historySeq
  loading.value = true
  historyError.value = ''
  try {
    const data = await listDoctorObservations({
      encounter_no: props.encounter.encounter_no,
      category: 'SCREEN',
      limit: 100,
      offset: 0
    })
    if (seq !== historySeq) return
    const items = Array.isArray(data?.observations) ? data.observations : []
    history.value = items.filter((item) => {
      const scale = String(parseJsonObject(item.data_json, {}).scale_type || '').toUpperCase()
      return Boolean(scale) || String(item.code || '').toUpperCase().startsWith('RISK:')
    })
  } catch (failure) {
    if (seq !== historySeq) return
    history.value = []
    historyError.value = failure?.message || '加载风险量表记录失败'
  } finally {
    if (seq === historySeq) loading.value = false
  }
}

onMounted(loadHistory)
</script>

<style scoped>
.rs-card { margin-bottom: 16px; padding: 14px 16px 4px; border: 1px solid #dfe3df; border-radius: 3px; background: #fff; }
.rs-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; }
.rs-grid-full { grid-column: 1 / -1; }
.rs-advanced { margin: 0 0 10px; }
.ca-tech-details { margin-top: 6px; color: #68716b; font-size: 12px; line-height: 1.6; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
.rs-answers { margin-bottom: 8px; }
.rs-answers-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; color: #34443a; font-size: 13px; }
.rs-answer-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 48px; gap: 0 12px; align-items: start; }
.rs-detail { padding: 8px 14px 10px; }
.rs-json { margin: 8px 0 0; padding: 8px 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 720px) {
  .rs-grid, .rs-answer-row { grid-template-columns: minmax(0, 1fr); }
}
</style>
