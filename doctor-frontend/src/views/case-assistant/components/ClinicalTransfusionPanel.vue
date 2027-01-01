<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），输血申请只读。</div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="openCreate">创建输血申请</el-button>
      <el-button :loading="loading" @click="loadRecords">刷新</el-button>
      <span class="ca-meta">仅展示本次住院的输血申请。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="输血与核对说明" :text="TRANSFUSION_GUIDE_TEXT" />
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>
    <el-table v-loading="loading" :data="records" empty-text="暂无输血申请">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="sp-detail">
            <div v-if="reactionOf(row)" class="ca-warn" style="margin-top: 8px">
              输血反应：{{ reactionOf(row).reaction_description || '—' }} · 处理：{{ reactionOf(row).reaction_action || '—' }}
            </div>
            <div class="ca-section-title">输注过程观察（{{ processEntries(row).length }} 条）</div>
            <div v-if="processEntries(row).length === 0" class="ca-meta">尚未记录输注过程</div>
            <div v-for="item in processEntries(row)" :key="item.process_id || item.observed_at_ms" class="sp-entry">
              <div class="ca-meta">
                {{ formatDateTime(item.observed_at_ms) }} · 滴速 {{ item.infusion_rate_ml_min }} ml/min ·
                剩余 {{ item.remaining_volume_ml }} ml · 记录人工号 {{ item.recorded_by || '—' }}
              </div>
              <div class="ca-pre">{{ item.content || '—' }}</div>
              <div class="ca-meta">生命体征：{{ vitalSignsText(item.vital_signs) || '—' }}</div>
            </div>
            <details class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div class="ca-meta" style="margin-top: 6px">
                记录编号 <span class="ca-mono">{{ row.record_id }}</span> ·
                业务编号 <span class="ca-mono">{{ row.business_no }}</span> ·
                生效 {{ formatDateTime(row.effective_at_ms) }} · 更新 {{ formatDateTime(row.updated_at_ms) }}
              </div>
              <pre class="sp-json">{{ prettyJson(row.data_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="血液制品 / 指征" min-width="240">
        <template #default="{ row }">
          <strong>{{ bloodProductTypeLabel(dataOf(row).product_type) }}</strong>
          <span class="ca-meta"> × {{ dataOf(row).quantity || '—' }}</span>
          <div class="ca-meta">
            血型 {{ dataOf(row).blood_type || '—' }} ·
            交叉配血{{ dataOf(row).crossmatch_required ? '必查' : '免查' }} ·
            截止 {{ formatDateTime(dataOf(row).expected_due_at_ms) }}
          </div>
          <div class="ca-pre">{{ dataOf(row).indication || '—' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 紧急度" min-width="140">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">
            {{ labelOf(PRIORITY_LABELS, row.priority) }} · v{{ row.version }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="配血 / 发血" min-width="200">
        <template #default="{ row }">
          <div>配血：{{ dataOf(row).crossmatch_result || '—' }}</div>
          <div class="ca-meta">
            血袋 <span class="ca-mono">{{ dataOf(row).blood_bag_no || '—' }}</span> ·
            发血 {{ dataOf(row).issued_quantity || dataOf(row).quantity || '—' }}
          </div>
          <div class="ca-meta">有效期 {{ dataOf(row).product_expiry || '—' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="输注过程 / 结果" min-width="190">
        <template #default="{ row }">
          <div>过程记录 {{ processEntries(row).length }} 条</div>
          <div v-if="latestProcess(row)" class="ca-meta">
            最近 {{ formatDateTime(latestProcess(row).observed_at_ms) }} · 剩余 {{ latestProcess(row).remaining_volume_ml }} ml
          </div>
          <div v-if="dataOf(row).infusion_result" class="ca-meta">结果：{{ dataOf(row).infusion_result }}</div>
          <div v-if="dataOf(row).disposition" class="ca-meta">
            血袋处置：{{ dataOf(row).disposition }}（{{ dataOf(row).returned_or_wasted_volume_ml }} ml）
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="190" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'TRANSFUSING'"
            size="small"
            type="success"
            link
            :disabled="isClosed"
            @click="openProcess(row)"
          >记录输注过程</el-button>
          <el-button
            v-if="actionsOf(row).length > 0"
            size="small"
            type="primary"
            link
            :disabled="isClosed"
            @click="openTransition(row)"
          >状态转换</el-button>
          <span v-if="row.status !== 'TRANSFUSING' && actionsOf(row).length === 0" class="ca-meta">当前无可用操作</span>
        </template>
      </el-table-column>
    </el-table>

    <ClinicalTransfusionSafetyPanel
      :encounter="encounter"
      :transfusions="records"
      :disabled="isClosed"
      @refresh="loadRecords"
    />

    <el-dialog v-model="createVisible" title="创建输血申请" width="680px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="创建输血申请说明" text="提交后状态为已申请，需按配血、发血、输血核对、开始输注的顺序推进。" />
      </div>
      <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <div class="sp-grid">
          <el-form-item label="患者血型（必填）" required>
            <el-input v-model="createForm.blood_type" maxlength="32" placeholder="例如 A+ / O-" :disabled="creating" />
          </el-form-item>
          <el-form-item label="血液制品类型（必填）" required>
            <el-select v-model="createForm.product_type" filterable allow-create default-first-option style="width: 100%" :disabled="creating">
              <el-option v-for="(label, value) in PRODUCT_TYPE_LABELS" :key="value" :label="label" :value="value" />
            </el-select>
          </el-form-item>
          <el-form-item label="申请数量（必填，1–100）" required>
            <el-input-number v-model="createForm.quantity" :min="1" :max="100" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="紧急程度（必填）" required>
            <el-select v-model="createForm.urgency" style="width: 100%" :disabled="creating">
              <el-option label="普通" value="NORMAL" />
              <el-option label="紧急" value="URGENT" />
              <el-option label="急危" value="EMERGENT" />
            </el-select>
          </el-form-item>
          <el-form-item label="预计用血时间（必填，需晚于当前时间）" required>
            <el-date-picker v-model="createForm.expected_due_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="交叉配血要求">
            <el-checkbox v-model="createForm.crossmatch_required" :disabled="creating">需要交叉配血</el-checkbox>
          </el-form-item>
          <el-form-item label="输血指征（必填）" required class="sp-grid-full">
            <el-input v-model="createForm.indication" type="textarea" :rows="3" maxlength="2000" :disabled="creating" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">提交输血申请</el-button>
      </template>
    </el-dialog>

    <ClinicalTransfusionDialog
      v-model="transitionVisible"
      :target="transitionTarget"
      @submitted="loadRecords"
      @conflict="loadRecords"
    />
    <ClinicalTransfusionProcessDialog
      v-model="processVisible"
      :target="processTarget"
      @submitted="loadRecords"
      @conflict="loadRecords"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { createDoctorTransfusion } from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  PRIORITY_LABELS,
  TRANSFUSION_ACTIONS,
  clinicalRequestKind,
  formatDateTime,
  labelOf,
  prettyJsonText,
  recordDataOf,
  specialtyActionOptions,
  toEpochMs
} from '@/utils/caseAssistant'
import {
  BLOOD_PRODUCT_TYPE_LABELS as PRODUCT_TYPE_LABELS,
  bloodProductTypeLabel,
  vitalSignsText
} from '@/utils/specialtyLabels'
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'
import ClinicalTransfusionSafetyPanel from './ClinicalTransfusionSafetyPanel.vue'
import ClinicalTransfusionDialog from './ClinicalTransfusionDialog.vue'
import ClinicalTransfusionProcessDialog from './ClinicalTransfusionProcessDialog.vue'

const TRANSFUSION_GUIDE_TEXT = '输血申请可依次办理配血、发血、开始输注、记录输注过程、上报输血反应、废弃或退回血袋与完成输血。开始输注前必须完成独立双人输血核对（血袋号需一致）；上报输血反应后仍需继续完成并记录输注结果。'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const {
  records, loading, error, load: loadRecords
} = useSpecialtyRecords({
  encounter: props.encounter,
  resourceType: 'CLINICAL_REQUEST',
  predicate: (record) => clinicalRequestKind(record) === 'TRANSFUSION'
})

function dataOf(row) {
  return recordDataOf(row)
}

function prettyJson(value) {
  return typeof value === 'string' ? prettyJsonText(value || '{}') : JSON.stringify(value || {}, null, 2)
}

function actionsOf(row) {
  return specialtyActionOptions(TRANSFUSION_ACTIONS, row)
}

function processEntries(row) {
  const entries = dataOf(row).process_entries
  return Array.isArray(entries) ? entries.filter((item) => item && typeof item === 'object') : []
}

function latestProcess(row) {
  const entries = processEntries(row)
  return entries.length > 0 ? entries[entries.length - 1] : null
}

function reactionOf(row) {
  const data = dataOf(row)
  if (!data.reaction_description && !data.reaction_action) return null
  return data
}

// ---------------------------------------------------------------------------
// 创建输血申请
// ---------------------------------------------------------------------------
const createVisible = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = reactive({
  blood_type: '',
  product_type: 'RBC',
  quantity: 1,
  urgency: 'NORMAL',
  expected_due_at: null,
  crossmatch_required: true,
  indication: ''
})

function openCreate() {
  Object.assign(createForm, {
    blood_type: '',
    product_type: 'RBC',
    quantity: 1,
    urgency: 'NORMAL',
    expected_due_at: null,
    crossmatch_required: true,
    indication: ''
  })
  createError.value = ''
  createVisible.value = true
}

async function submitCreate() {
  if (creating.value) return null
  createError.value = ''
  if (!createForm.blood_type.trim()) {
    createError.value = '请填写患者血型'
    return null
  }
  if (!String(createForm.product_type || '').trim()) {
    createError.value = '请选择血液制品类型'
    return null
  }
  const quantity = Number(createForm.quantity)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    createError.value = '申请数量必须为 1–100 的整数'
    return null
  }
  const dueAt = toEpochMs(createForm.expected_due_at)
  if (!dueAt || dueAt <= Date.now()) {
    createError.value = '请填写晚于当前时间的预计用血时间'
    return null
  }
  if (!createForm.indication.trim()) {
    createError.value = '请填写输血指征'
    return null
  }
  creating.value = true
  try {
    await createDoctorTransfusion({
      encounter_no: props.encounter.encounter_no,
      blood_type: createForm.blood_type.trim(),
      product_type: String(createForm.product_type).trim(),
      quantity,
      crossmatch_required: createForm.crossmatch_required,
      urgency: createForm.urgency,
      indication: createForm.indication.trim(),
      expected_due_at_ms: dueAt
    })
    createVisible.value = false
    ElMessage.success('已创建输血申请')
    await loadRecords()
    return true
  } catch (failure) {
    createError.value = failure?.message || '创建输血申请失败'
    return null
  } finally {
    creating.value = false
  }
}

// ---------------------------------------------------------------------------
// 状态转换与输注过程弹窗
// ---------------------------------------------------------------------------
const transitionVisible = ref(false)
const transitionTarget = ref(null)
const processVisible = ref(false)
const processTarget = ref(null)

function openTransition(row) {
  if (actionsOf(row).length === 0) {
    ElMessage.info('该输血申请当前没有可用的医生端操作')
    return
  }
  transitionTarget.value = row
  transitionVisible.value = true
}

function openProcess(row) {
  processTarget.value = row
  processVisible.value = true
}

onMounted(loadRecords)
</script>

<style scoped>
.sp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.sp-grid-full { grid-column: 1 / -1; }
.sp-detail { padding: 8px 16px 10px; }
.sp-entry { margin-bottom: 8px; padding: 8px 10px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.sp-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
@media (max-width: 640px) { .sp-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
