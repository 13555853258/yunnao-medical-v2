<template>
  <div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="openCreate">记录观察 / 生命体征</el-button>
      <el-select v-model="categoryFilter" clearable placeholder="全部分类" style="width: 170px" @change="search">
        <el-option v-for="(label, value) in OBSERVATION_CATEGORY_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button :loading="loading" @click="loadObservations">刷新</el-button>
      <span class="ca-meta">早期预警评分需要近 24 小时体温、心率、呼吸、血氧和收缩压数据。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="观察与生命体征说明" :text="OBSERVATIONS_GUIDE_TEXT" />
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

    <el-table v-loading="loading" :data="observations" empty-text="暂无观察记录">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="obs-detail">
            <div class="ca-meta">
              指标：{{ observationCodeLabel(row.code) }} · 分类：{{ clinicalLabelOr(OBSERVATION_CATEGORY_LABELS, row.category, '其他分类') }}
            </div>
            <details class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div class="ca-meta">
                观察编号 <span class="ca-mono">{{ row.observation_id || '—' }}</span> ·
                分类代码 <span class="ca-mono">{{ row.category || '—' }}</span> ·
                指标代码 <span class="ca-mono">{{ row.code || '—' }}</span> ·
                记录人工号 <span class="ca-mono">{{ row.recorded_by || '—' }}</span>
              </div>
              <pre v-if="row.data_json" class="obs-json">{{ prettyJson(row.data_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="分类 / 指标" min-width="170">
        <template #default="{ row }">
          <div>{{ observationCodeLabel(row.code) }}</div>
          <div class="ca-meta">{{ clinicalLabelOr(OBSERVATION_CATEGORY_LABELS, row.category, '其他分类') }}</div>
        </template>
      </el-table-column>
      <el-table-column label="结果" min-width="130">
        <template #default="{ row }">
          <strong v-if="row.has_numeric_value">{{ row.numeric_value }} {{ row.unit }}</strong>
          <span v-else class="ca-meta">无数值结果</span>
          <div class="ca-meta" style="margin-top: 3px">
            <el-tag v-if="row.abnormal" size="small" type="danger" effect="plain">异常</el-tag>
            <el-tag size="small" :type="RISK_LEVEL_TONES[row.risk_level] || 'info'" effect="plain" style="margin-left: 4px">
              {{ clinicalLabelOr(RISK_LEVEL_LABELS, row.risk_level, '未分级') }}
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="测量 / 录入时间" min-width="170">
        <template #default="{ row }">
          <div>{{ formatDateTime(row.measured_at_ms) }}</div>
          <div class="ca-meta">录入 {{ formatDateTime(row.recorded_at_ms) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="说明" min-width="210">
        <template #default="{ row }">
          <span class="ca-pre">{{ observationNote(row) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="记录人工号" min-width="120">
        <template #default="{ row }"><span class="ca-mono">{{ row.recorded_by || '—' }}</span></template>
      </el-table-column>
    </el-table>
    <CaPager v-model:page="page" v-model:limit="limit" :count="observations.length" :loading="loading" may-have-more />

    <el-dialog v-model="createVisible" title="记录观察 / 生命体征" width="660px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip
          label="记录观察说明"
          text="体温、心率、呼吸、血压、血氧等指标请从常用指标中选择并填写数值，以便早期预警评分识别。异常与风险等级由系统按指标数值自动判定，无需医生手工选择或标记。"
        />
      </div>
      <div v-if="formError" class="ca-dialog-error" role="alert">{{ formError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <div class="obs-grid">
          <el-form-item label="观察分类（必填）" required>
            <el-select v-model="form.category" style="width: 100%" :disabled="saving" @change="onCategoryChange">
              <el-option v-for="(label, value) in OBSERVATION_CATEGORY_LABELS" :key="value" :label="label" :value="value" />
            </el-select>
          </el-form-item>
          <el-form-item label="观察指标（必填）" required>
            <el-select
              v-model="form.code"
              filterable
              allow-create
              default-first-option
              placeholder="选择常用指标，或输入自定义指标"
              style="width: 100%"
              :disabled="saving"
              @change="onCodeChange"
            >
              <el-option
                v-for="item in codeOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="数值（有数值结果时填写）">
            <el-input v-model="form.numeric_value" placeholder="例如 38.6" :disabled="saving" />
          </el-form-item>
          <el-form-item label="单位">
            <el-input v-model="form.unit" maxlength="32" placeholder="例如 ℃" :disabled="saving" />
          </el-form-item>
          <el-form-item label="测量时间（必填）" required>
            <el-date-picker v-model="form.measured_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="saving" />
          </el-form-item>
          <el-form-item label="观察说明（可选）" class="obs-grid-full">
            <el-input v-model="form.note" type="textarea" :rows="2" maxlength="1000" placeholder="例如 患者诉畏寒，精神稍差" :disabled="saving" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitCreate">保存观察记录</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { listDoctorObservations, recordDoctorObservation } from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  OBSERVATION_CATEGORY_LABELS,
  RISK_LEVEL_LABELS,
  RISK_LEVEL_TONES,
  formatDateTime,
  observationCodeLabel,
  observationCodeOptions,
  observationCodeSpec,
  parseJsonObject,
  prettyJsonText,
  toEpochMs
} from '@/utils/caseAssistant'
import { clinicalErrorMessage, clinicalLabelOr } from '@/utils/clinicalLabels'
import CaPager from './CaPager.vue'
import CaHelpTip from './CaHelpTip.vue'

const OBSERVATIONS_GUIDE_TEXT = '记录生命体征、护理评估、出入量与病情观察。异常与风险等级由系统按体温、心率、呼吸、血压、血氧等指标数值自动判定，医生可补充观察说明。'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const observations = ref([])
const loading = ref(false)
const error = ref('')
const categoryFilter = ref('')
const page = ref(1)
const limit = ref(20)
const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))

let listSeq = 0
async function loadObservations() {
  const seq = ++listSeq
  loading.value = true
  error.value = ''
  try {
    const data = await listDoctorObservations({
      encounter_no: props.encounter.encounter_no,
      category: categoryFilter.value || undefined,
      limit: limit.value,
      offset: (page.value - 1) * limit.value
    })
    if (seq !== listSeq) return
    observations.value = Array.isArray(data?.observations) ? data.observations : []
  } catch (failure) {
    if (seq !== listSeq) return
    observations.value = []
    error.value = clinicalErrorMessage(failure, '加载观察记录失败')
  } finally {
    if (seq === listSeq) loading.value = false
  }
}

function search() {
  if (page.value === 1) loadObservations()
  else page.value = 1
}

function observationNote(row) {
  const data = parseJsonObject(row.data_json, {})
  return data.note || data.assessment || data.remark || '—'
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

const createVisible = ref(false)
const saving = ref(false)
const formError = ref('')
const form = reactive({
  category: 'VITAL_SIGNS',
  code: 'TEMPERATURE_C',
  numeric_value: '',
  unit: '℃',
  measured_at: null,
  note: ''
})

// 仅展示当前分类的常用指标建议；无建议时由 allow-create 手动输入，不回退成全量建议。
const codeOptions = computed(() => observationCodeOptions(form.category))

function openCreate() {
  form.category = 'VITAL_SIGNS'
  form.code = 'TEMPERATURE_C'
  form.numeric_value = ''
  form.unit = '℃'
  form.measured_at = new Date()
  form.note = ''
  formError.value = ''
  createVisible.value = true
}

function onCategoryChange() {
  const first = observationCodeOptions(form.category)[0]
  form.code = first?.value || ''
  form.unit = first?.unit || ''
}

function onCodeChange(code) {
  // 仅在当前分类内匹配建议项并同步单位/默认值，不反向改写医生已选分类。
  const spec = observationCodeSpec(form.category, code)
  if (spec) {
    form.unit = spec.unit
  }
}

async function submitCreate() {
  if (saving.value) return
  formError.value = ''
  if (!form.category) {
    formError.value = '请选择观察分类'
    return
  }
  if (!String(form.code || '').trim()) {
    formError.value = '请选择或输入观察指标'
    return
  }
  const measured = toEpochMs(form.measured_at)
  if (!measured) {
    formError.value = '请选择测量时间'
    return
  }
  if (measured > Date.now() + 5 * 60 * 1000) {
    formError.value = '测量时间不能晚于当前时间'
    return
  }
  const numericText = form.numeric_value.trim()
  let hasNumeric = false
  let numericValue
  if (numericText !== '') {
    const parsed = Number(numericText)
    if (!Number.isFinite(parsed)) {
      formError.value = '数值必须是合法数字'
      return
    }
    hasNumeric = true
    numericValue = parsed
  }
  saving.value = true
  try {
    await recordDoctorObservation({
      encounter_no: props.encounter.encounter_no,
      category: form.category,
      code: String(form.code).trim(),
      numeric_value: numericValue,
      has_numeric_value: hasNumeric,
      unit: form.unit.trim() || undefined,
      measured_at_ms: measured,
      // 网关要求 risk_level 字段存在；固定提交中性值，由系统按指标阈值自动判定。
      abnormal: false,
      risk_level: 'NONE',
      data_json: JSON.stringify({ note: form.note.trim(), source: 'DOCTOR' })
    })
    createVisible.value = false
    ElMessage.success('观察记录已保存')
    await loadObservations()
  } catch (failure) {
    formError.value = clinicalErrorMessage(failure, '保存观察记录失败')
  } finally {
    saving.value = false
  }
}

watch(page, () => loadObservations())
watch(limit, () => (page.value === 1 ? loadObservations() : (page.value = 1)))
onMounted(loadObservations)
</script>

<style scoped>
.obs-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.obs-grid-full { grid-column: 1 / -1; }
.obs-detail { padding: 8px 16px 10px; }
.obs-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 6px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
@media (max-width: 640px) {
  .obs-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
