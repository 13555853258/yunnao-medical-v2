<template>
  <div>
    <div class="ca-section-title">
      ICD-10 编码映射
      <CaHelpTip class="ca-help-toolbar-end" label="ICD-10 编码映射说明" text="编码仅从已导入的 ICD-10 词表返回候选，未匹配时保持“未匹配”。请核对编码后再确认，系统不会自动生成编码。" />
    </div>
    <div class="ca-toolbar">
      <el-input v-model="icdForm.diagnosis" class="ca-grow" placeholder="输入诊断名称，例如 社区获得性肺炎" maxlength="1000" :disabled="archived" />
      <el-select v-model="icdForm.diagnosis_role" style="width: 130px" :disabled="archived">
        <el-option v-for="(label, value) in ICD_ROLE_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <el-input v-model="icdForm.catalog_version" style="width: 190px" placeholder="编码版本（可选）" maxlength="64" clearable :disabled="archived" />
      <el-button type="primary" :loading="icdLoading" :disabled="archived" @click="requestIcdSuggestions">生成编码建议</el-button>
    </div>
    <div v-if="icdError" class="ca-error" role="alert">{{ icdError }}</div>
    <div v-if="icdSuggestions.length === 0" class="ca-meta">尚未生成编码建议。</div>
    <div v-for="item in icdSuggestions" :key="item.mapping_id || icdKey(item)" class="icd-item">
      <div class="icd-head">
        <div class="icd-tags">
          <strong>{{ item.diagnosis }}</strong>
          <span class="ca-meta">（{{ labelOf(ICD_ROLE_LABELS, item.diagnosis_role) }}）</span>
          <el-tag size="small" effect="plain" :type="ICD_STATUS_TONES[item.status] || 'info'">
            {{ labelOf(ICD_STATUS_LABELS, item.status) }}
          </el-tag>
          <span v-if="item.code" class="ca-chip ca-mono">{{ item.code }}</span>
          <span v-else class="ca-chip">未匹配编码</span>
        </div>
        <el-button
          v-if="item.status === 'SUGGESTED' && item.mapping_id && item.code"
          size="small"
          type="primary"
          plain
          :disabled="archived"
          @click="openIcdConfirm(item)"
        >确认映射</el-button>
      </div>
      <div class="ca-meta">
        <span>来源：{{ labelOf(ICD_SOURCE_LABELS, item.source) }}</span>
        <template v-if="item.confidence !== undefined && item.confidence !== null"> · 置信度 {{ formatConfidence(item.confidence) }}</template>
        <template v-if="item.catalog_version"> · 编码版本 {{ item.catalog_version }}</template>
        <template v-if="item.evidence"> · 依据：{{ item.evidence }}</template>
      </div>
      <div v-if="item.mapping_id" class="ca-meta">映射编号：<span class="ca-mono">{{ item.mapping_id }}</span></div>
      <div v-if="item.status === 'CONFIRMED'" class="ca-meta">
        确认人工号：<span class="ca-mono">{{ item.confirmed_by || '—' }}</span> · 确认时间 {{ formatDateTime(item.confirmed_at_ms) }}
      </div>
      <div v-if="item.status === 'UNMAPPED'" class="ca-meta">词表未命中，保持未编码；系统不会自动生成编码。</div>
    </div>

    <details class="ca-details">
      <summary>标准词与 ICD-10 数据包版本（只读）</summary>
      <div class="ca-meta" style="margin: 8px 0">
        <template v-if="icdPackages.length === 0">尚未加载到 ICD-10 标准包。</template>
        <span v-for="pkg in icdPackages" :key="pkg.package_id" class="ca-chip" style="margin: 2px 6px 2px 0">
          {{ pkg.name }} v{{ pkg.version }} · {{ labelOf(ICD_PACKAGE_STATUS_LABELS, pkg.status) }}{{ pkg.demo ? ' · 演示' : '' }}
        </span>
      </div>
      <div class="ca-toolbar">
        <el-input v-model="termForm.term" class="ca-grow" placeholder="输入术语，例如 高血压" maxlength="256" />
        <el-button :loading="termLoading" @click="requestTerminology">查询标准术语</el-button>
      </div>
      <div v-if="termError" class="ca-error" role="alert">{{ termError }}</div>
      <div v-if="termSearched && termMatches.length === 0" class="ca-meta">词表未命中标准术语。</div>
      <div v-for="(match, index) in termMatches" :key="`${match.code}-${index}`" class="ca-meta" style="padding: 3px 0">
        <span class="ca-chip ca-mono">{{ match.code || '无编码' }}</span>
        {{ match.term }}
        <template v-if="match.synonyms && match.synonyms.length">（别名：{{ match.synonyms.join('、') }}）</template>
        <template v-if="match.catalog_version"> · {{ match.catalog_version }}</template>
      </div>
    </details>

    <el-dialog v-model="icdConfirmVisible" title="确认 ICD-10 映射" width="520px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="确认 ICD-10 映射说明" text="编码来自已导入的 ICD-10 词表建议，确认时不能手动修改。如需其他编码，请重新生成编码建议后再确认。" />
      </div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitIcdConfirm">
        <el-form-item label="诊断">{{ icdConfirmTarget?.diagnosis }}（{{ labelOf(ICD_ROLE_LABELS, icdConfirmTarget?.diagnosis_role) }}）</el-form-item>
        <el-form-item label="ICD-10 编码（来自词表建议）">
          <el-input :model-value="icdConfirmTarget?.code || ''" disabled />
        </el-form-item>
        <el-form-item v-if="icdConfirmTarget?.catalog_version" label="编码版本">
          <el-input :model-value="icdConfirmTarget?.catalog_version || ''" disabled />
        </el-form-item>
        <el-form-item label="确认原因（必填）" required>
          <el-input v-model="icdConfirmForm.reason" maxlength="500" placeholder="例如 编码与出院诊断一致" :disabled="icdConfirming" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="icdConfirming" @click="icdConfirmVisible = false">取消</el-button>
        <el-button type="primary" :loading="icdConfirming" :disabled="!icdConfirmTarget?.code" @click="submitIcdConfirm">确认映射</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  confirmIcdMapping,
  listStandardPackages,
  suggestIcd,
  suggestTerminology
} from '@/api/caseAssistant'
import {
  ICD_PACKAGE_STATUS_LABELS,
  ICD_ROLE_LABELS,
  ICD_SOURCE_LABELS,
  ICD_STATUS_LABELS,
  ICD_STATUS_TONES,
  formatDateTime,
  labelOf
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  encounter: { type: Object, required: true },
  archived: { type: Boolean, default: false },
  initialDiagnosis: { type: String, default: '' }
})

const icdForm = reactive({ diagnosis: '', diagnosis_role: 'PRIMARY', catalog_version: '' })
const icdLoading = ref(false)
const icdError = ref('')
const icdSuggestions = ref([])
const icdConfirmVisible = ref(false)
const icdConfirming = ref(false)
const icdConfirmTarget = ref(null)
const icdConfirmForm = reactive({ reason: '' })

const standardPackages = ref([])
const termForm = reactive({ term: '' })
const termMatches = ref([])
const termLoading = ref(false)
const termError = ref('')
const termSearched = ref(false)

const icdPackages = computed(() => standardPackages.value.filter((pkg) => pkg.package_kind === 'ICD10'))

watch(
  () => props.initialDiagnosis,
  (diagnosis) => {
    if (!icdForm.diagnosis) icdForm.diagnosis = diagnosis || ''
  },
  { immediate: true }
)

function formatConfidence(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return String(value)
  return num <= 1 ? `${Math.round(num * 100)}%` : String(num)
}

async function loadStandardPackages() {
  try {
    const data = await listStandardPackages({ limit: 100, offset: 0 })
    standardPackages.value = Array.isArray(data?.packages) ? data.packages : []
  } catch {
    standardPackages.value = []
  }
}

function icdKey(item) {
  return `${item.diagnosis}-${item.diagnosis_role}-${item.code || 'none'}`
}

async function requestIcdSuggestions() {
  if (icdLoading.value || props.archived) return
  const diagnosis = icdForm.diagnosis.trim()
  icdError.value = ''
  if (!diagnosis) {
    icdError.value = '请输入诊断名称'
    return
  }
  icdLoading.value = true
  try {
    const data = await suggestIcd(props.encounter.encounter_no, {
      diagnosis,
      diagnosis_role: icdForm.diagnosis_role,
      catalog_version: icdForm.catalog_version.trim() || undefined
    })
    const fresh = Array.isArray(data?.suggestions) ? data.suggestions : []
    const subjectKey = (item) => `${item.diagnosis}::${item.diagnosis_role}`
    const currentKey = `${diagnosis}::${icdForm.diagnosis_role}`
    const keptConfirmed = icdSuggestions.value.filter(
      (item) => item.status === 'CONFIRMED' && subjectKey(item) !== currentKey
    )
    icdSuggestions.value = [...fresh, ...keptConfirmed]
    if (fresh.length === 0) ElMessage.info('词表未命中任何编码，保持未编码')
    else ElMessage.success(`已生成 ${fresh.length} 条编码建议`)
  } catch (failure) {
    icdError.value = failure?.message || '生成 ICD 编码建议失败'
    ElMessage.error(icdError.value)
  } finally {
    icdLoading.value = false
  }
}

function openIcdConfirm(item) {
  if (props.archived) {
    ElMessage.warning('住院病案已归档，ICD 映射只读')
    return
  }
  if (!item?.code) {
    ElMessage.warning('未匹配到编码，无法确认；请重新生成编码建议')
    return
  }
  icdConfirmTarget.value = item
  icdConfirmForm.reason = ''
  icdConfirmVisible.value = true
}

async function submitIcdConfirm() {
  const target = icdConfirmTarget.value
  if (icdConfirming.value || !target?.mapping_id) return
  if (props.archived) {
    ElMessage.warning('住院病案已归档，ICD 映射只读')
    icdConfirmVisible.value = false
    return
  }
  if (!target.code) {
    ElMessage.warning('未匹配到编码，无法确认；请重新生成编码建议')
    return
  }
  if (!icdConfirmForm.reason.trim()) {
    ElMessage.warning('请填写确认原因')
    return
  }
  icdConfirming.value = true
  try {
    const data = await confirmIcdMapping(target.mapping_id, {
      code: target.code,
      catalog_version: target.catalog_version || undefined,
      reason: icdConfirmForm.reason.trim()
    })
    const mapping = data?.mapping
    if (mapping) {
      icdSuggestions.value = icdSuggestions.value.map((item) =>
        item.mapping_id && item.mapping_id === mapping.mapping_id ? { ...item, ...mapping } : item
      )
    }
    ElMessage.success('ICD-10 映射已由医生确认')
    icdConfirmVisible.value = false
  } catch (failure) {
    ElMessage.error(failure?.message || '确认 ICD 映射失败')
  } finally {
    icdConfirming.value = false
  }
}

async function requestTerminology() {
  if (termLoading.value) return
  termError.value = ''
  const term = termForm.term.trim()
  if (!term) {
    termError.value = '请输入要查询的术语'
    return
  }
  termLoading.value = true
  termSearched.value = false
  try {
    const data = await suggestTerminology({ term, limit: 20 })
    termMatches.value = Array.isArray(data?.matches) ? data.matches : []
    termSearched.value = true
  } catch (failure) {
    termError.value = failure?.message || '查询标准术语失败'
  } finally {
    termLoading.value = false
  }
}

function resetEncounterScopedState() {
  icdConfirmVisible.value = false
  icdSuggestions.value = []
  icdError.value = ''
  icdForm.diagnosis = ''
  icdForm.diagnosis_role = 'PRIMARY'
  icdForm.catalog_version = ''
  termMatches.value = []
  termSearched.value = false
  termError.value = ''
}

watch(
  () => props.encounter?.encounter_no,
  (next, previous) => {
    if (next === previous) return
    resetEncounterScopedState()
  }
)

onMounted(loadStandardPackages)
</script>

<style scoped>
.icd-item { margin-bottom: 10px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.icd-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.icd-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ca-details { margin-top: 16px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.ca-details summary { color: #35553d; font-size: 13px; cursor: pointer; }
</style>
