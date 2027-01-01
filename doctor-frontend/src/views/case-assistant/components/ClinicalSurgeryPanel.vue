<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），手术申请只读。</div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="openCreate">创建手术申请</el-button>
      <el-button :loading="loading" @click="loadRecords">刷新</el-button>
      <span class="ca-meta">仅展示本次住院的手术申请。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="手术与安全核查说明" :text="SURGERY_GUIDE_TEXT" />
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>
    <el-table v-loading="loading" :data="records" empty-text="暂无手术申请">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="sp-detail">
            <div v-if="dataOf(row).surgery_summary" class="ca-meta">
              手术经过：<span class="ca-pre">{{ dataOf(row).surgery_summary }}</span>
            </div>
            <div v-if="dataOf(row).post_op_assessment" class="ca-meta">
              术后评估：<span class="ca-pre">{{ dataOf(row).post_op_assessment }}</span>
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
      <el-table-column label="手术名称 / 部位" min-width="220">
        <template #default="{ row }">
          <strong>{{ dataOf(row).procedure_name || '手术申请' }}</strong>
          <div class="ca-meta">
            {{ dataOf(row).site || '—' }} · {{ surgerySideLabel(dataOf(row).side) }} ·
            主刀工号 {{ dataOf(row).lead_surgeon_id || '—' }}
          </div>
          <div class="ca-meta">助手工号 {{ (dataOf(row).assistant_ids || []).join('、') || '无' }} · 麻醉 {{ dataOf(row).anesthesia_method || '—' }}</div>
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
      <el-table-column label="排期 / 交接" min-width="210">
        <template #default="{ row }">
          <div>计划 {{ formatDateTime(dataOf(row).planned_at_ms) }}</div>
          <div v-if="dataOf(row).slot_kind" class="ca-meta">
            {{ labelOf(SLOT_KIND_LABELS, dataOf(row).slot_kind) }} · {{ dataOf(row).theater_slot || '—' }} ·
            授权医生工号 {{ dataOf(row).slot_authorized_by || '—' }}
          </div>
          <div v-if="dataOf(row).recovery_handoff" class="ca-meta">
            恢复室交接：接收人工号 {{ dataOf(row).recovery_handoff.received_by_id || '—' }} / {{ dataOf(row).recovery_handoff.recovery_location || '—' }}
          </div>
          <div v-if="dataOf(row).ward_handoff" class="ca-meta">
            病房交接：接收人工号 {{ dataOf(row).ward_handoff.received_by_id || '—' }} → 病区 {{ dataOf(row).ward_handoff.ward_id || '—' }}
          </div>
          <div v-if="dataOf(row).interruption_reason" class="ca-meta">中断原因：{{ dataOf(row).interruption_reason }}</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="120" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="actionsOf(row).length > 0"
            size="small"
            type="primary"
            link
            :disabled="isClosed"
            @click="openTransition(row)"
          >状态转换</el-button>
          <span v-else class="ca-meta">当前无可用操作</span>
        </template>
      </el-table-column>
    </el-table>

    <ClinicalSurgerySafetyPanel
      :encounter="encounter"
      :surgeries="records"
      :disabled="isClosed"
      @refresh="loadRecords"
    />

    <el-dialog v-model="createVisible" title="创建手术申请" width="720px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="创建手术申请说明" text="提交后状态为已申请，可继续排期、加台、术前准备并开始手术；开始前需完成独立双人手术安全核查。" />
      </div>
      <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <div class="sp-grid">
          <el-form-item label="手术名称（必填）" required class="sp-grid-full">
            <el-input v-model="createForm.procedure_name" maxlength="500" placeholder="例如 腹腔镜阑尾切除术" :disabled="creating" />
          </el-form-item>
          <el-form-item label="手术部位（必填）" required>
            <el-input v-model="createForm.site" maxlength="200" placeholder="例如 右下腹" :disabled="creating" />
          </el-form-item>
          <el-form-item label="侧别（必填）" required>
            <el-select v-model="createForm.side" filterable allow-create default-first-option style="width: 100%" :disabled="creating">
              <el-option v-for="(label, value) in SURGERY_SIDE_LABELS" :key="value" :label="label" :value="value" />
            </el-select>
          </el-form-item>
          <el-form-item label="主刀医生工号（必填）" required>
            <el-input v-model="createForm.lead_surgeon_id" maxlength="64" placeholder="例如 DOC_001" :disabled="creating" />
          </el-form-item>
          <el-form-item label="助手医生工号（可选，用逗号或换行分隔）">
            <el-input v-model="createForm.assistant_ids" maxlength="400" placeholder="DOC_002, DOC_003" :disabled="creating" />
          </el-form-item>
          <el-form-item label="麻醉方式（必填）" required>
            <el-input v-model="createForm.anesthesia_method" maxlength="128" placeholder="例如 全身麻醉" :disabled="creating" />
          </el-form-item>
          <el-form-item label="紧急程度（必填）" required>
            <el-select v-model="createForm.urgency" style="width: 100%" :disabled="creating">
              <el-option label="择期/普通" value="NORMAL" />
              <el-option label="紧急" value="URGENT" />
              <el-option label="急危" value="EMERGENT" />
            </el-select>
          </el-form-item>
          <el-form-item label="预计手术时间（可选）">
            <el-date-picker v-model="createForm.planned_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="术前准备（选填，高级）" class="sp-grid-full">
            <el-input v-model="createForm.preparation_json" type="textarea" :rows="2" placeholder='通常无需填写；如需记录，例如 {"fasting":true,"antibiotic":"头孢唑林"}' :disabled="creating" />
            <div class="ca-meta">通常无需填写；如需记录术前准备信息，请按 JSON 对象格式填写。</div>
          </el-form-item>
          <el-form-item label="手术指征 / 原因（必填）" required class="sp-grid-full">
            <el-input v-model="createForm.reason" type="textarea" :rows="2" maxlength="500" :disabled="creating" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">提交手术申请</el-button>
      </template>
    </el-dialog>

    <ClinicalSurgeryTransitionDialog
      v-model="transitionVisible"
      :encounter="encounter"
      :target="transitionTarget"
      @submitted="onTransitionSubmitted"
      @conflict="loadRecords"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { createDoctorSurgery } from '@/api/inpatient'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  PRIORITY_LABELS,
  SURGERY_ACTIONS,
  clinicalRequestKind,
  formatDateTime,
  labelOf,
  prettyJsonText,
  recordDataOf,
  specialtyActionOptions,
  splitListInput,
  toEpochMs
} from '@/utils/caseAssistant'
import {
  SURGERY_SIDE_LABELS,
  SURGERY_SLOT_KIND_LABELS as SLOT_KIND_LABELS,
  surgerySideLabel
} from '@/utils/specialtyLabels'
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'
import ClinicalSurgerySafetyPanel from './ClinicalSurgerySafetyPanel.vue'
import ClinicalSurgeryTransitionDialog from './ClinicalSurgeryTransitionDialog.vue'

const SURGERY_GUIDE_TEXT = '手术申请可依次办理排期、加台、术前准备、开始手术、转入恢复室、术后返回病房与关闭流程。开始手术前必须完成独立双人手术安全核查（需关联已确认的手术知情同意），请在下方「手术安全核查」登记并完成。手术进行中可填写完成手术记录，随后转入恢复室、术后返回病房并关闭流程。'

const props = defineProps({
  encounter: { type: Object, required: true }
})
const store = useCaseAssistantStore()

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const {
  records, loading, error, load: loadRecords
} = useSpecialtyRecords({
  encounter: props.encounter,
  resourceType: 'CLINICAL_REQUEST',
  predicate: (record) => clinicalRequestKind(record) === 'SURGERY'
})

function dataOf(row) {
  return recordDataOf(row)
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

function actionsOf(row) {
  return specialtyActionOptions(SURGERY_ACTIONS, row)
}

// ---------------------------------------------------------------------------
// 创建手术申请
// ---------------------------------------------------------------------------
const createVisible = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = reactive({
  procedure_name: '',
  site: '',
  side: 'RIGHT',
  lead_surgeon_id: '',
  assistant_ids: '',
  anesthesia_method: '',
  urgency: 'NORMAL',
  planned_at: null,
  preparation_json: '',
  reason: ''
})

function openCreate() {
  Object.assign(createForm, {
    procedure_name: '',
    site: '',
    side: 'RIGHT',
    lead_surgeon_id: store.doctorId || '',
    assistant_ids: '',
    anesthesia_method: '',
    urgency: 'NORMAL',
    planned_at: null,
    preparation_json: '',
    reason: ''
  })
  createError.value = ''
  createVisible.value = true
}

function normalizePreparation(text) {
  const raw = String(text || '').trim() || '{}'
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return JSON.stringify(parsed)
  } catch {
    return null
  }
}

async function submitCreate() {
  if (creating.value) return null
  createError.value = ''
  if (!createForm.procedure_name.trim()) {
    createError.value = '请填写手术名称'
    return null
  }
  if (!createForm.site.trim()) {
    createError.value = '请填写手术部位'
    return null
  }
  if (!String(createForm.side || '').trim()) {
    createError.value = '请选择或填写侧别'
    return null
  }
  if (!createForm.lead_surgeon_id.trim()) {
    createError.value = '请填写主刀医生工号'
    return null
  }
  if (!createForm.anesthesia_method.trim()) {
    createError.value = '请填写麻醉方式'
    return null
  }
  if (!createForm.reason.trim()) {
    createError.value = '请填写手术指征或原因'
    return null
  }
  const preparation = normalizePreparation(createForm.preparation_json)
  if (preparation === null) {
    createError.value = '术前准备格式不正确，请填写合法的 JSON 对象'
    return null
  }
  const plannedAt = toEpochMs(createForm.planned_at)
  creating.value = true
  try {
    await createDoctorSurgery({
      encounter_no: props.encounter.encounter_no,
      procedure_name: createForm.procedure_name.trim(),
      site: createForm.site.trim(),
      side: String(createForm.side).trim(),
      lead_surgeon_id: createForm.lead_surgeon_id.trim(),
      assistant_ids: splitListInput(createForm.assistant_ids),
      anesthesia_method: createForm.anesthesia_method.trim(),
      urgency: createForm.urgency,
      planned_at_ms: plannedAt || undefined,
      preparation_json: preparation,
      reason: createForm.reason.trim()
    })
    createVisible.value = false
    ElMessage.success('已创建手术申请')
    await loadRecords()
    return true
  } catch (failure) {
    createError.value = failure?.message || '创建手术申请失败'
    return null
  } finally {
    creating.value = false
  }
}

// ---------------------------------------------------------------------------
// 手术状态转换（弹窗内执行）
// ---------------------------------------------------------------------------
const transitionVisible = ref(false)
const transitionTarget = ref(null)

function openTransition(row) {
  if (actionsOf(row).length === 0) {
    ElMessage.info('该手术申请当前没有可用的医生端操作')
    return
  }
  transitionTarget.value = row
  transitionVisible.value = true
}

async function onTransitionSubmitted() {
  await loadRecords()
}

onMounted(loadRecords)
</script>

<style scoped>
.sp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.sp-grid-full { grid-column: 1 / -1; }
.sp-detail { padding: 8px 16px 10px; }
.sp-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
@media (max-width: 640px) { .sp-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
