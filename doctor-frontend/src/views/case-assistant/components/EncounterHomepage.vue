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
          <p>该住院记录还没有病案首页。病案首页需由医生从已确认的住院数据生成，再核对并确认主要诊断与出院诊断。</p>
        </div>
        <CaHelpTip label="病案首页说明" text="病案首页是归档前的必要核对项：未生成并确认首页时，住院记录不能归档。" />
      </div>
      <div v-if="isReadOnly" class="ca-warn">{{ readOnlyMessage }}，不能生成病案首页。</div>
      <el-button type="primary" :disabled="isReadOnly" @click="openRefreshDialog">从已确认住院数据生成病案首页</el-button>
    </div>

    <template v-else-if="homepage">
      <div class="ca-toolbar">
        <el-tag size="small" effect="plain" :type="HOMEPAGE_STATUS_TONES[homepage.status] || 'info'">
          首页状态：{{ labelOf(HOMEPAGE_STATUS_LABELS, homepage.status) }}
        </el-tag>
        <span class="ca-meta">版本 v{{ homepage.version }} · 生成 {{ formatDateTime(homepage.generated_at_ms) }} · 更新 {{ formatDateTime(homepage.updated_at_ms) }}</span>
        <span v-if="homepage.confirmed_by" class="ca-meta">
          确认人工号 <span class="ca-mono">{{ homepage.confirmed_by }}</span> · {{ formatDateTime(homepage.confirmed_at_ms) }}
        </span>
      </div>
      <div class="ca-toolbar">
        <el-button type="primary" plain :disabled="isReadOnly" @click="openEditDialog">编辑首页字段</el-button>
        <el-button type="primary" plain :disabled="isReadOnly" @click="openConfirmDialog">确认主要诊断与出院诊断</el-button>
        <el-button :disabled="isReadOnly" @click="openRefreshDialog">从已确认住院数据刷新首页</el-button>
        <el-button :loading="loading" @click="loadHomepage">刷新显示</el-button>
        <CaHelpTip class="ca-help-toolbar-end" label="外部系统显示说明" text="手术、操作、处方和费用暂未接入外部系统，未提供时显示“未接入”；人工补录时需将来源标记为“人工导入”。" />
      </div>

      <div v-if="isReadOnly" class="ca-warn">{{ readOnlyMessage }}，不能修改、刷新、确认诊断或维护 ICD 映射。</div>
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
      <div v-if="homepage.primary_diagnosis || (homepage.diagnoses && homepage.diagnoses.length)" class="hp-diagnosis" style="line-height: 1.8">
        <div class="hp-diagnosis-primary">主要诊断：<strong>{{ homepage.primary_diagnosis || '未确认' }}</strong></div>
        <div v-if="homepage.diagnoses && homepage.diagnoses.length" class="hp-diagnosis-list">
          <span class="ca-meta">诊断列表：</span>
          <span v-for="(item, index) in homepage.diagnoses" :key="`${item}-${index}`" class="ca-chip hp-diagnosis-chip">{{ item }}</span>
        </div>
        <div v-else class="ca-meta">诊断列表：—</div>
      </div>
      <div v-else class="ca-meta">尚未确认主要诊断与出院诊断，归档前需要医生确认。</div>

      <EncounterHomepageIcd
        :encounter="encounter"
        :archived="isReadOnly"
        :initial-diagnosis="homepage.primary_diagnosis || homepage.fields?.admission_diagnosis || ''"
      />
    </template>

    <EncounterHomepageEditDialog
      v-model="editVisible"
      :encounter="encounter"
      :homepage="homepage"
      :archived="isReadOnly"
      @updated="homepage = $event"
      @reloaded="applyReloadedHomepage"
      @reload-failed="error = $event"
    />

    <!-- 确认诊断 -->
    <el-dialog v-model="confirmVisible" title="确认主要诊断与出院诊断" width="600px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="确认诊断说明" text="确认后首页状态变为“已确认”，主要诊断与诊断列表将用于病案首页与归档。" />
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
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip
          :label="homepage ? '刷新病案首页说明' : '生成病案首页说明'"
          :text="homepage ? '将从已确认的住院数据重新填充首页自动字段，并生成新的首页版本。' : '将从已确认的住院数据生成该住院记录的病案首页，随后可核对并确认主要诊断与出院诊断。'"
        />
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

  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  confirmHomepage,
  getHomepage,
  refreshHomepage
} from '@/api/caseAssistant'
import {
  ENCOUNTER_STATUS_LABELS,
  HOMEPAGE_EDITABLE_FIELDS,
  HOMEPAGE_FIELD_LABELS,
  HOMEPAGE_FIELD_STATE_TONES,
  HOMEPAGE_STATUS_LABELS,
  HOMEPAGE_STATUS_TONES,
  TERMINAL_ENCOUNTER_STATUSES,
  formatDateTime,
  genderDisplayText,
  homepageFieldState,
  labelOf
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'
import EncounterHomepageEditDialog from './EncounterHomepageEditDialog.vue'
import EncounterHomepageIcd from './EncounterHomepageIcd.vue'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const DATE_FIELDS = ['admitted_at_ms', 'discharged_at_ms']
const displayFields = ['patient_id', ...HOMEPAGE_EDITABLE_FIELDS]

const homepage = ref(null)
const homepageMissing = ref(false)
const loading = ref(false)
const error = ref('')

const editVisible = ref(false)

const confirming = ref(false)
const confirmVisible = ref(false)
const confirmError = ref('')
const confirmForm = reactive({ primary_diagnosis: '', diagnosesText: '', reason: '确认主要诊断与出院诊断' })

const refreshing = ref(false)
const refreshVisible = ref(false)
const refreshError = ref('')
const refreshReason = ref('')

// DISCHARGED 仍需维护并确认病案首页后才能归档；只有归档或终末状态（死亡/转院/自动离院）只读。
const isReadOnly = computed(() =>
  props.encounter?.status === 'ARCHIVED' || TERMINAL_ENCOUNTER_STATUSES.includes(props.encounter?.status)
)
const readOnlyMessage = computed(() => {
  if (props.encounter?.status === 'ARCHIVED') return '住院病案已归档，病案首页只读'
  if (TERMINAL_ENCOUNTER_STATUSES.includes(props.encounter?.status)) {
    return `住院记录已关闭（${labelOf(ENCOUNTER_STATUS_LABELS, props.encounter?.status)}），病案首页只读`
  }
  return '病案首页只读'
})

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
    const text = String(value).trim()
    if (field === 'ward_id') return `病区编号 ${text}`
    if (field === 'attending_doctor_id') return `医生工号 ${text}`
    return text
  }
  if (state === 'NOT_CONNECTED') return '未接入'
  if (state === 'MISSING') return '未记录'
  return '未记录'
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

function openEditDialog() {
  if (isReadOnly.value || !homepage.value) return
  editVisible.value = true
}

function applyReloadedHomepage(next) {
  homepage.value = next || null
  homepageMissing.value = !next
}

function openConfirmDialog() {
  if (isReadOnly.value || !homepage.value) return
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
  if (isReadOnly.value) {
    ElMessage.warning(readOnlyMessage.value)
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
  if (isReadOnly.value) {
    ElMessage.warning(readOnlyMessage.value)
    return
  }
  refreshReason.value = ''
  refreshError.value = ''
  refreshVisible.value = true
}

async function submitRefresh() {
  if (refreshing.value) return
  if (isReadOnly.value) {
    ElMessage.warning(readOnlyMessage.value)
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

function resetEncounterScopedState() {
  homepage.value = null
  homepageMissing.value = false
  error.value = ''
  editVisible.value = false
  confirmVisible.value = false
  refreshVisible.value = false
  confirmError.value = ''
  refreshError.value = ''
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
})
</script>

<style scoped>
.hp-diagnosis { font-size: 13px; }
.hp-diagnosis-primary { color: #242724; }
.hp-diagnosis-list { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
.hp-diagnosis-chip { margin: 0; }
</style>
