<template>
  <div>
    <div v-if="loading && !homepage" class="ca-empty" role="status">正在加载病案首页…</div>
    <div v-else-if="error && !homepage" class="ca-card">
      <div class="ca-error" role="alert">{{ error }}</div>
      <el-button type="primary" :loading="loading" @click="loadHomepage">重新加载</el-button>
    </div>
    <div v-else-if="homepageMissing && !homepage" class="ca-card">
      <div class="ca-card-head">
        <div>
          <h3>尚未生成病案首页</h3>
          <p>该住院周期还没有病案首页。病案首页需由医生从已确认的住院数据生成，再核对并确认主要诊断与出院诊断。</p>
        </div>
      </div>
      <div class="ca-hint">
        病案首页是归档门禁的一部分：未生成并确认首页时，住院周期不能归档。
      </div>
      <el-button type="primary" :disabled="isArchived" @click="openRefreshDialog">从已确认住院数据生成病案首页</el-button>
    </div>

    <template v-else-if="homepage">
      <div class="ca-toolbar">
        <el-tag size="small" effect="plain" :type="HOMEPAGE_STATUS_TONES[homepage.status] || 'info'">
          首页状态：{{ labelOf(HOMEPAGE_STATUS_LABELS, homepage.status) }}
        </el-tag>
        <span class="ca-meta">版本 v{{ homepage.version }} · 生成 {{ formatDateTime(homepage.generated_at_ms) }} · 更新 {{ formatDateTime(homepage.updated_at_ms) }}</span>
        <span v-if="homepage.confirmed_by" class="ca-meta">
          确认人 <span class="ca-mono">{{ homepage.confirmed_by }}</span> · {{ formatDateTime(homepage.confirmed_at_ms) }}
        </span>
      </div>
      <div class="ca-toolbar">
        <el-button type="primary" plain :disabled="isArchived" @click="openEditDialog">编辑首页字段</el-button>
        <el-button type="primary" plain :disabled="isArchived" @click="openConfirmDialog">确认主要诊断与出院诊断</el-button>
        <el-button :disabled="isArchived" @click="openRefreshDialog">从已确认住院数据刷新首页</el-button>
        <el-button :loading="loading" @click="loadHomepage">刷新显示</el-button>
      </div>

      <div v-if="isArchived" class="ca-warn">住院病案已归档，病案首页只读，不能修改、刷新、确认诊断或维护 ICD 映射。</div>
      <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

      <div class="ca-kv-grid">
        <div v-for="field in displayFields" :key="field" class="ca-kv">
          <span class="ca-kv-label">{{ HOMEPAGE_FIELD_LABELS[field] || field }}</span>
          <div class="ca-kv-value">
            <span>{{ displayFieldValue(field) }}</span>
            <span v-if="homepage.field_states?.[field]" class="ca-tags">
              <el-tag
                size="small"
                effect="plain"
                :type="HOMEPAGE_FIELD_STATE_TONES[homepage.field_states[field]] || 'info'"
              >{{ homepageFieldState(homepage.field_states[field]) }}</el-tag>
            </span>
          </div>
        </div>
      </div>

      <div class="ca-section-title">已确认诊断</div>
      <div v-if="homepage.primary_diagnosis || (homepage.diagnoses && homepage.diagnoses.length)" class="ca-meta" style="font-size: 13px; line-height: 1.8">
        <div>主要诊断：<strong>{{ homepage.primary_diagnosis || '未确认' }}</strong></div>
        <div>诊断列表：{{ (homepage.diagnoses || []).join('、') || '—' }}</div>
      </div>
      <div v-else class="ca-meta">尚未确认主要诊断与出院诊断，归档前需要医生确认。</div>
      <div class="ca-hint" style="margin-top: 10px">
        未接入的手术、操作、处方和费用保持“未接入（NOT_CONNECTED）”；人工录入时必须明确标记为“人工导入（MANUAL_IMPORT）”。
      </div>

      <div class="ca-section-title">ICD-10 编码映射</div>
      <div class="ca-hint">
        编码只从已成功导入的 ICD-10 词表返回候选。未命中时保持“未匹配”，不会补造编码；编码必须由医生确认，且确认时不能人工修改或补造编码。
      </div>
      <div class="ca-toolbar">
        <el-input v-model="icdForm.diagnosis" class="ca-grow" placeholder="输入诊断名称，例如 社区获得性肺炎" maxlength="1000" :disabled="isArchived" />
        <el-select v-model="icdForm.diagnosis_role" style="width: 130px" :disabled="isArchived">
          <el-option v-for="(label, value) in ICD_ROLE_LABELS" :key="value" :label="label" :value="value" />
        </el-select>
        <el-input v-model="icdForm.catalog_version" style="width: 190px" placeholder="词表版本（可选）" maxlength="64" clearable :disabled="isArchived" />
        <el-button type="primary" :loading="icdLoading" :disabled="isArchived" @click="requestIcdSuggestions">生成编码建议</el-button>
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
            :disabled="isArchived"
            @click="openIcdConfirm(item)"
          >确认映射</el-button>
        </div>
        <div class="ca-meta">
          <span>来源：{{ labelOf(ICD_SOURCE_LABELS, item.source) }}</span>
          <template v-if="item.confidence !== undefined && item.confidence !== null"> · 置信度 {{ formatConfidence(item.confidence) }}</template>
          <template v-if="item.catalog_version"> · 词表版本 {{ item.catalog_version }}</template>
          <template v-if="item.evidence"> · 依据：{{ item.evidence }}</template>
        </div>
        <div v-if="item.mapping_id" class="ca-meta">映射 ID：<span class="ca-mono">{{ item.mapping_id }}</span></div>
        <div v-if="item.status === 'CONFIRMED'" class="ca-meta">
          已由 <span class="ca-mono">{{ item.confirmed_by || '—' }}</span> 于 {{ formatDateTime(item.confirmed_at_ms) }} 确认
        </div>
        <div v-if="item.status === 'UNMAPPED'" class="ca-meta">词表未命中，保持未编码；不能在前端补造编码。</div>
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
    </template>

    <!-- 编辑病案首页字段 -->
    <el-dialog v-model="editVisible" title="编辑病案首页字段" width="720px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">
        仅可编辑首页字段；保存后首页状态回到“草稿”，需要重新确认诊断。手术、操作、处方、费用属于未接入外部数据，只能“人工导入”或标记“缺失”。
      </div>
      <div v-if="editConflict" class="ca-dialog-warn" role="alert">
        病案首页版本已变化，当前修改尚未保存。请先点击“刷新首页”载入最新服务端值；刷新后表单将重置为最新值，需要重新核对并修改后再保存。
        <el-button size="small" type="warning" plain style="margin-left: 8px" :loading="loading" :disabled="saving" @click="reloadForConflict">刷新首页</el-button>
      </div>
      <div v-if="editError" class="ca-dialog-error" role="alert">{{ editError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitEdit">
        <div class="hp-grid">
          <template v-for="field in HOMEPAGE_EDITABLE_FIELDS" :key="field">
            <el-form-item :label="HOMEPAGE_FIELD_LABELS[field] || field">
              <template v-if="DATE_FIELDS.includes(field)">
                <el-date-picker v-model="editForm[field]" type="datetime" placeholder="留空表示缺失" style="width: 100%" :disabled="saving" />
              </template>
              <template v-else-if="field === 'gender'">
                <el-select v-model="editForm[field]" placeholder="请选择性别" style="width: 100%" :disabled="saving">
                  <el-option v-for="item in PATIENT_GENDER_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
                </el-select>
              </template>
              <template v-else-if="HOMEPAGE_EXTERNAL_FIELDS.includes(field)">
                <el-input v-model="editForm[field]" type="textarea" :rows="2" maxlength="2000" :placeholder="externalPlaceholder(field)" :disabled="saving" />
                <el-select v-model="editState[field]" size="small" style="width: 190px; margin-top: 6px" :disabled="saving">
                  <el-option label="人工导入（MANUAL_IMPORT）" value="MANUAL_IMPORT" />
                  <el-option label="缺失（MISSING）" value="MISSING" />
                </el-select>
              </template>
              <template v-else>
                <el-input v-model="editForm[field]" maxlength="2000" :disabled="saving" />
              </template>
            </el-form-item>
          </template>
          <el-form-item label="修改原因（必填）" required class="hp-grid-full">
            <el-input v-model="editForm.reason" maxlength="500" placeholder="例如 根据出院记录修订转归" :disabled="saving" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="editConflict" @click="submitEdit">保存首页修订</el-button>
      </template>
    </el-dialog>

    <!-- 确认诊断 -->
    <el-dialog v-model="confirmVisible" title="确认主要诊断与出院诊断" width="600px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">
        确认后首页状态变为“已确认”，主要诊断与诊断列表将用于病案首页与归档。
      </div>
      <div v-if="confirmError" class="ca-dialog-error" role="alert">{{ confirmError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitConfirm">
        <el-form-item label="主要诊断（必填）" required>
          <el-input v-model="confirmForm.primary_diagnosis" maxlength="1000" :disabled="confirming" />
        </el-form-item>
        <el-form-item label="诊断列表（必填，每行一条，最多 100 条）" required>
          <el-input v-model="confirmForm.diagnosesText" type="textarea" :rows="5" placeholder="每行一条诊断，主要诊断会自动包含在列表中" :disabled="confirming" />
        </el-form-item>
        <el-form-item label="确认原因（必填）" required>
          <el-input v-model="confirmForm.reason" maxlength="500" placeholder="例如 出院诊断已核对确认" :disabled="confirming" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="confirming" @click="confirmVisible = false">取消</el-button>
        <el-button type="primary" :loading="confirming" @click="submitConfirm">确认诊断</el-button>
      </template>
    </el-dialog>

    <!-- 生成 / 刷新病案首页 -->
    <el-dialog v-model="refreshVisible" :title="homepage ? '刷新病案首页' : '生成病案首页'" width="480px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">
        {{ homepage ? '将从已确认的住院数据重新填充首页自动字段，并生成新的首页版本。' : '将从已确认的住院数据生成该住院周期的病案首页，随后可核对并确认主要诊断与出院诊断。' }}
      </div>
      <div v-if="refreshError" class="ca-dialog-error" role="alert">{{ refreshError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitRefresh">
        <el-form-item :label="homepage ? '刷新原因（必填）' : '生成原因（必填）'" required>
          <el-input v-model="refreshReason" maxlength="500" placeholder="例如 入院信息或诊断已更新" :disabled="refreshing" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="refreshing" @click="refreshVisible = false">取消</el-button>
        <el-button type="primary" :loading="refreshing" @click="submitRefresh">{{ homepage ? '确认刷新' : '确认生成' }}</el-button>
      </template>
    </el-dialog>

    <!-- 确认 ICD 映射 -->
    <el-dialog v-model="icdConfirmVisible" title="确认 ICD-10 映射" width="520px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">
        编码来自已导入 ICD-10 词表的建议，不能在确认时人工修改或补造。如需要其他编码，请重新生成编码建议后确认。
      </div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitIcdConfirm">
        <el-form-item label="诊断">{{ icdConfirmTarget?.diagnosis }}（{{ labelOf(ICD_ROLE_LABELS, icdConfirmTarget?.diagnosis_role) }}）</el-form-item>
        <el-form-item label="ICD-10 编码（来自词表建议）">
          <el-input :model-value="icdConfirmTarget?.code || ''" disabled />
        </el-form-item>
        <el-form-item v-if="icdConfirmTarget?.catalog_version" label="词表版本">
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
  confirmHomepage,
  confirmIcdMapping,
  getHomepage,
  listStandardPackages,
  refreshHomepage,
  suggestIcd,
  suggestTerminology,
  updateHomepage
} from '@/api/caseAssistant'
import {
  HOMEPAGE_EDITABLE_FIELDS,
  HOMEPAGE_EXTERNAL_FIELDS,
  HOMEPAGE_FIELD_LABELS,
  HOMEPAGE_FIELD_STATE_TONES,
  HOMEPAGE_STATUS_LABELS,
  HOMEPAGE_STATUS_TONES,
  ICD_PACKAGE_STATUS_LABELS,
  ICD_ROLE_LABELS,
  ICD_SOURCE_LABELS,
  ICD_STATUS_LABELS,
  ICD_STATUS_TONES,
  PATIENT_GENDER_LABELS,
  PATIENT_GENDER_OPTIONS,
  formatDateTime,
  genderDisplayText,
  homepageFieldState,
  labelOf,
  toEpochMs
} from '@/utils/caseAssistant'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const DATE_FIELDS = ['admitted_at_ms', 'discharged_at_ms']
const displayFields = ['patient_id', ...HOMEPAGE_EDITABLE_FIELDS]

const homepage = ref(null)
const homepageMissing = ref(false)
const loading = ref(false)
const error = ref('')

const saving = ref(false)
const editVisible = ref(false)
const editConflict = ref(false)
const editError = ref('')
const editForm = reactive({ reason: '人工修订病案首页' })
const editState = reactive({})
const editBaseline = ref({ fields: {}, states: {} })

const confirming = ref(false)
const confirmVisible = ref(false)
const confirmError = ref('')
const confirmForm = reactive({ primary_diagnosis: '', diagnosesText: '', reason: '确认主要诊断与出院诊断' })

const refreshing = ref(false)
const refreshVisible = ref(false)
const refreshError = ref('')
const refreshReason = ref('')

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

const isArchived = computed(() => props.encounter?.status === 'ARCHIVED')
const icdPackages = computed(() => standardPackages.value.filter((pkg) => pkg.package_kind === 'ICD10'))

function normalizeGenderForForm(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return 'UNKNOWN'
  const upper = raw.toUpperCase()
  if (PATIENT_GENDER_LABELS[upper]) return upper
  if (raw === '男') return 'MALE'
  if (raw === '女') return 'FEMALE'
  if (raw === '其他') return 'OTHER'
  if (raw === '未知') return 'UNKNOWN'
  return raw
}

function displayFieldValue(field) {
  const value = homepage.value?.fields?.[field]
  const state = homepage.value?.field_states?.[field]
  if (DATE_FIELDS.includes(field)) {
    const ms = Number(value)
    if (value !== undefined && value !== '' && Number.isFinite(ms) && ms > 0) return formatDateTime(ms)
  } else if (field === 'gender') {
    const text = genderDisplayText(value)
    if (text) return text
  } else if (value !== undefined && value !== null && String(value).trim() !== '') {
    return String(value)
  }
  if (state === 'NOT_CONNECTED') return '未接入'
  if (state === 'MISSING') return '未记录（缺失）'
  return '未记录'
}

function formatConfidence(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return String(value)
  return num <= 1 ? `${Math.round(num * 100)}%` : String(num)
}

function externalPlaceholder(field) {
  return {
    surgery: '如有手术，请填写手术名称、日期等（人工导入）',
    procedures: '如有操作，请填写操作名称、日期等（人工导入）',
    prescriptions: '如有处方信息，请填写并标记为人工导入',
    expenses: '如有费用信息，请填写并标记为人工导入'
  }[field] || '人工导入内容'
}

async function loadHomepage() {
  if (!props.encounter?.encounter_no) return false
  loading.value = true
  error.value = ''
  try {
    const data = await getHomepage(props.encounter.encounter_no)
    const next = data?.homepage || null
    if (!next) {
      homepage.value = null
      homepageMissing.value = true
      return true
    }
    homepageMissing.value = false
    homepage.value = next
    if (!icdForm.diagnosis) {
      icdForm.diagnosis = next.primary_diagnosis || next.fields?.admission_diagnosis || ''
    }
    return true
  } catch (failure) {
    if (failure?.code === 40401) {
      homepage.value = null
      homepageMissing.value = true
      error.value = ''
      return true
    }
    error.value = failure?.message || '加载病案首页失败'
    return false
  } finally {
    loading.value = false
  }
}

async function loadStandardPackages() {
  try {
    const data = await listStandardPackages({ limit: 100, offset: 0 })
    standardPackages.value = Array.isArray(data?.packages) ? data.packages : []
  } catch {
    standardPackages.value = []
  }
}

function fillEditFormFromHomepage() {
  if (!homepage.value) return
  const fields = homepage.value.fields || {}
  const states = homepage.value.field_states || {}
  editBaseline.value = { fields: { ...fields }, states: { ...states } }
  HOMEPAGE_EDITABLE_FIELDS.forEach((field) => {
    if (DATE_FIELDS.includes(field)) {
      const ms = Number(fields[field])
      editForm[field] = fields[field] !== undefined && fields[field] !== '' && Number.isFinite(ms) && ms > 0 ? new Date(ms) : null
    } else if (field === 'gender') {
      editForm[field] = normalizeGenderForForm(fields[field])
    } else {
      editForm[field] = fields[field] ?? ''
    }
    if (HOMEPAGE_EXTERNAL_FIELDS.includes(field)) {
      editState[field] = states[field] === 'MANUAL_IMPORT' ? 'MANUAL_IMPORT' : 'MISSING'
    }
  })
}

function openEditDialog() {
  if (isArchived.value || !homepage.value) return
  fillEditFormFromHomepage()
  editForm.reason = '人工修订病案首页'
  editConflict.value = false
  editError.value = ''
  editVisible.value = true
}

async function reloadForConflict() {
  if (loading.value || saving.value) return
  editError.value = ''
  const ok = await loadHomepage()
  if (!ok) {
    editError.value = '刷新最新首页失败，请稍后重试；当前修改尚未保存'
    return
  }
  if (!homepage.value) {
    editError.value = '病案首页不存在或尚未生成，无法继续修改'
    return
  }
  fillEditFormFromHomepage()
  editConflict.value = false
  ElMessage.info(`已载入最新首页版本 v${homepage.value.version}，表单已重置为最新服务端值；请重新核对并修改后再保存`)
}

async function submitEdit() {
  if (saving.value || !homepage.value) return
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，病案首页只读')
    return
  }
  const reason = editForm.reason.trim()
  if (!reason) {
    ElMessage.warning('请填写修改原因')
    return
  }
  if (editConflict.value) {
    ElMessage.warning('病案首页版本已变化，请先刷新首页载入最新值并重新核对后再保存')
    return
  }
  const baselineFields = editBaseline.value?.fields || {}
  const baselineStates = editBaseline.value?.states || {}
  const fields = {}
  const fieldStates = {}
  const changedFields = []

  for (const field of HOMEPAGE_EDITABLE_FIELDS) {
    const rawBaseline = baselineFields[field]
    const baselineState = baselineStates[field] || ''
    let value
    let state
    let changed = false
    if (DATE_FIELDS.includes(field)) {
      const ms = toEpochMs(editForm[field])
      value = ms ? String(ms) : ''
      state = value ? 'MANUAL' : 'MISSING'
      const baselineValue = rawBaseline === undefined || rawBaseline === null || rawBaseline === '0' || rawBaseline === ''
        ? ''
        : String(rawBaseline)
      changed = value !== baselineValue
    } else if (HOMEPAGE_EXTERNAL_FIELDS.includes(field)) {
      value = String(editForm[field] ?? '').trim()
      state = editState[field] || 'MISSING'
      if (state === 'MANUAL_IMPORT' && !value) {
        editError.value = `“${HOMEPAGE_FIELD_LABELS[field]}”标记为人工导入时必须填写内容`
        return
      }
      if (state === 'MISSING' && value) {
        editError.value = `“${HOMEPAGE_FIELD_LABELS[field]}”填写了内容，请将状态改为“人工导入”`
        return
      }
      const baselineValue = rawBaseline === undefined || rawBaseline === null ? '' : String(rawBaseline)
      if (baselineState === 'NOT_CONNECTED' && state === 'MISSING' && !value) {
        changed = false
      } else {
        changed = value !== baselineValue || (state !== baselineState && ['MANUAL_IMPORT', 'MISSING'].includes(baselineState))
      }
    } else {
      value = String(editForm[field] ?? '').trim()
      if (field === 'gender' && value === 'UNKNOWN') value = 'UNKNOWN'
      state = value && !(field === 'gender' && value === 'UNKNOWN') ? 'MANUAL' : 'MISSING'
      const baselineValue = rawBaseline === undefined || rawBaseline === null ? '' : String(rawBaseline).trim()
      changed = value !== baselineValue
    }
    if (changed) {
      changedFields.push(field)
      fields[field] = value
      fieldStates[field] = state
    }
  }

  if (changedFields.length === 0) {
    ElMessage.warning('病案首页没有字段变化')
    return
  }
  saving.value = true
  editError.value = ''
  try {
    const data = await updateHomepage(props.encounter.encounter_no, {
      expected_version: homepage.value.version,
      fields,
      field_states: fieldStates,
      changed_fields: changedFields,
      reason
    })
    homepage.value = data?.homepage || homepage.value
    ElMessage.success(`病案首页已保存为 v${homepage.value.version}`)
    editVisible.value = false
  } catch (failure) {
    if (failure?.code === 40901) {
      editConflict.value = true
      const ok = await loadHomepage()
      if (ok && homepage.value) {
        editConflict.value = true
        ElMessage.warning(`病案首页版本已变化，已重新加载最新版本 v${homepage.value.version}；当前输入尚未保存，请点击“刷新首页”载入最新值后重新核对修改`)
      } else {
        ElMessage.warning('病案首页版本已变化，当前输入尚未保存，请刷新首页最新数据后重新核对修改')
      }
    } else {
      editError.value = failure?.message || '保存病案首页失败'
      ElMessage.error(editError.value)
    }
  } finally {
    saving.value = false
  }
}

function openConfirmDialog() {
  if (isArchived.value || !homepage.value) return
  const existing = Array.isArray(homepage.value.diagnoses) ? homepage.value.diagnoses : []
  const primary = homepage.value.primary_diagnosis || existing[0] || homepage.value.fields?.admission_diagnosis || ''
  confirmForm.primary_diagnosis = primary
  confirmForm.diagnosesText = (existing.length ? existing : (primary ? [primary] : [])).join('\n')
  confirmForm.reason = '确认主要诊断与出院诊断'
  confirmError.value = ''
  confirmVisible.value = true
}

function parseDiagnoses(text) {
  const items = String(text || '')
    .split(/[\n;；]+/)
    .map((item) => item.trim())
    .filter(Boolean)
  return items.filter((item, index) => items.indexOf(item) === index)
}

async function submitConfirm() {
  if (confirming.value || !homepage.value) return
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，病案首页只读')
    return
  }
  const primary = confirmForm.primary_diagnosis.trim()
  if (!primary) {
    ElMessage.warning('请填写主要诊断')
    return
  }
  const diagnoses = parseDiagnoses(confirmForm.diagnosesText)
  if (!diagnoses.includes(primary)) diagnoses.unshift(primary)
  if (diagnoses.length > 100) {
    ElMessage.warning('诊断最多 100 条')
    return
  }
  if (!confirmForm.reason.trim()) {
    ElMessage.warning('请填写确认原因')
    return
  }
  confirming.value = true
  confirmError.value = ''
  try {
    const data = await confirmHomepage(props.encounter.encounter_no, {
      expected_version: homepage.value.version,
      primary_diagnosis: primary,
      diagnoses,
      reason: confirmForm.reason.trim()
    })
    homepage.value = data?.homepage || homepage.value
    confirmVisible.value = false
    ElMessage.success('主要诊断与诊断列表已确认')
  } catch (failure) {
    if (failure?.code === 40901) {
      confirmVisible.value = false
      await loadHomepage()
      ElMessage.warning('病案首页版本已变化，已刷新最新首页，请核对后重新确认诊断')
    } else {
      confirmError.value = failure?.message || '确认诊断失败'
      ElMessage.error(confirmError.value)
    }
  } finally {
    confirming.value = false
  }
}

function openRefreshDialog() {
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，病案首页只读')
    return
  }
  refreshReason.value = ''
  refreshError.value = ''
  refreshVisible.value = true
}

async function submitRefresh() {
  if (refreshing.value) return
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，病案首页只读')
    return
  }
  const reason = refreshReason.value.trim()
  if (!reason) {
    ElMessage.warning(homepage.value ? '请填写刷新原因' : '请填写生成原因')
    return
  }
  const wasMissing = !homepage.value
  refreshing.value = true
  refreshError.value = ''
  try {
    const data = await refreshHomepage(props.encounter.encounter_no, { reason })
    homepage.value = data?.homepage || homepage.value
    homepageMissing.value = !homepage.value
    error.value = ''
    refreshVisible.value = false
    ElMessage.success(wasMissing ? '病案首页已生成' : '病案首页已刷新')
  } catch (failure) {
    if (failure?.code === 40901) {
      refreshError.value = '病案首页版本已变化，已重新加载最新数据，请核对后再次确认'
      await loadHomepage()
    } else {
      refreshError.value = failure?.message || (wasMissing ? '生成病案首页失败' : '刷新病案首页失败')
    }
  } finally {
    refreshing.value = false
  }
}

function icdKey(item) {
  return `${item.diagnosis}-${item.diagnosis_role}-${item.code || 'none'}`
}

async function requestIcdSuggestions() {
  if (icdLoading.value || isArchived.value) return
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
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，ICD 映射只读')
    return
  }
  if (!item?.code) {
    ElMessage.warning('词表未命中编码，不能确认或补造编码')
    return
  }
  icdConfirmTarget.value = item
  icdConfirmForm.reason = ''
  icdConfirmVisible.value = true
}

async function submitIcdConfirm() {
  const target = icdConfirmTarget.value
  if (icdConfirming.value || !target?.mapping_id) return
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，ICD 映射只读')
    icdConfirmVisible.value = false
    return
  }
  if (!target.code) {
    ElMessage.warning('词表未命中编码，不能确认或补造编码')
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
  homepage.value = null
  homepageMissing.value = false
  error.value = ''
  editVisible.value = false
  confirmVisible.value = false
  refreshVisible.value = false
  icdConfirmVisible.value = false
  icdSuggestions.value = []
  icdError.value = ''
  icdForm.diagnosis = ''
  icdForm.diagnosis_role = 'PRIMARY'
  icdForm.catalog_version = ''
  confirmError.value = ''
  refreshError.value = ''
  termMatches.value = []
  termSearched.value = false
  termError.value = ''
}

watch(
  () => props.encounter?.encounter_no,
  (next, previous) => {
    if (next === previous) return
    resetEncounterScopedState()
    loadHomepage()
  }
)

onMounted(() => {
  loadHomepage()
  loadStandardPackages()
})
</script>

<style scoped>
.icd-item { margin-bottom: 10px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.icd-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.icd-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.hp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.hp-grid-full { grid-column: 1 / -1; }
.ca-details { margin-top: 16px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.ca-details summary { color: #35553d; font-size: 13px; cursor: pointer; }
@media (max-width: 640px) {
  .hp-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
