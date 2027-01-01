<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），口头/代录医嘱只读。</div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="openCreate">录入代录 / 口头医嘱</el-button>
      <el-button :loading="loading" @click="loadRecords">刷新</el-button>
      <span class="ca-meta">仅展示口头/代录的药品医嘱。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="口头/代录医嘱说明" :text="VERBAL_GUIDE_TEXT" />
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>
    <el-table v-loading="loading" :data="records" empty-text="暂无口头/代录医嘱">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="sp-detail">
            <div class="ca-meta">
              下达医生工号 {{ dataOf(row).ordered_by_doctor_id || '—' }} ·
              记录医生工号 {{ dataOf(row).recorded_by_actor_id || '—' }} ·
              原因：{{ dataOf(row).verbal_order_reason || '—' }}
            </div>
            <details class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div class="ca-meta" style="margin-top: 6px">
                记录编号 <span class="ca-mono">{{ row.record_id }}</span> ·
                业务编号 <span class="ca-mono">{{ row.business_no }}</span> ·
                生效 {{ formatDateTime(row.effective_at_ms) }}
              </div>
              <pre class="sp-json">{{ prettyJson(row.data_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="药品 / 用法" min-width="230">
        <template #default="{ row }">
          <strong>{{ dataOf(row).drug_name || '药品医嘱' }}</strong>
          <div class="ca-meta">
            {{ dataOf(row).dose || '—' }} · {{ routeLabel(dataOf(row).route) }} · {{ dataOf(row).frequency || '—' }} ·
            {{ dataOf(row).boxes || 1 }} 盒
          </div>
          <div v-if="dataOf(row).notes" class="ca-meta">备注：{{ dataOf(row).notes }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 紧急度" min-width="140">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">{{ labelOf(PRIORITY_LABELS, row.priority) }} · v{{ row.version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="确认截止 / 确认情况" min-width="200">
        <template #default="{ row }">
          <div>截止 {{ formatDateTime(dataOf(row).confirmation_due_at_ms) }}</div>
          <div v-if="dataOf(row).confirmed_by_doctor_id" class="ca-meta">
            确认人工号 {{ dataOf(row).confirmed_by_doctor_id }} · {{ formatDateTime(dataOf(row).confirmed_at_ms) }}
          </div>
          <div v-else class="ca-meta">尚未由下达医生确认</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'PENDING_CONFIRMATION' && canConfirm(row)"
            size="small"
            type="primary"
            link
            :disabled="isClosed"
            @click="openConfirm(row)"
          >确认口头医嘱</el-button>
          <span v-else-if="row.status === 'PENDING_CONFIRMATION'" class="ca-meta">仅下达医生本人可确认</span>
          <span v-else class="ca-meta">无待确认操作</span>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="createVisible" title="录入代录 / 口头医嘱" width="720px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="录入代录 / 口头医嘱说明" text="提交后状态为待确认，需下达医生本人确认；药品目录、库存与用药安全由系统自动校验。" />
      </div>
      <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <div class="sp-grid">
          <el-form-item label="下达医生工号（必填，仅该医生可确认）" required>
            <el-input v-model="createForm.ordered_doctor_id" maxlength="64" placeholder="例如 DOC_001" :disabled="creating" />
          </el-form-item>
          <el-form-item label="紧急程度（必填）" required>
            <el-select v-model="createForm.urgency" style="width: 100%" :disabled="creating">
              <el-option label="普通" value="NORMAL" />
              <el-option label="紧急" value="URGENT" />
              <el-option label="急危" value="EMERGENT" />
            </el-select>
          </el-form-item>
          <el-form-item label="确认截止时间（必填，需晚于当前时间）" required>
            <el-date-picker v-model="createForm.confirmation_due_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="口头/代录原因（必填）" required>
            <el-input v-model="createForm.reason" maxlength="500" placeholder="例如 抢救期间口头下达" :disabled="creating" />
          </el-form-item>
          <el-form-item label="药品名称（必填，需在药房目录中）" required class="sp-grid-full">
            <el-input v-model="createForm.drug_name" maxlength="128" placeholder="例如 阿莫西林胶囊" :disabled="creating" />
          </el-form-item>
          <el-form-item label="单次剂量（必填，含正数）" required>
            <el-input v-model="createForm.dose" maxlength="64" placeholder="例如 0.5 g" :disabled="creating" />
          </el-form-item>
          <el-form-item label="给药途径（必填）" required>
            <el-select v-model="createForm.route" filterable allow-create default-first-option style="width: 100%" :disabled="creating">
              <el-option v-for="item in ROUTE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="频次（必填）" required>
            <el-input v-model="createForm.frequency" maxlength="64" placeholder="例如 q8h / bid" :disabled="creating" />
          </el-form-item>
          <el-form-item label="盒数（1–1000）" required>
            <el-input-number v-model="createForm.boxes" :min="1" :max="1000" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="备注（可选）" class="sp-grid-full">
            <el-input v-model="createForm.notes" type="textarea" :rows="2" maxlength="1000" :disabled="creating" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">提交待确认医嘱</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="confirmVisible" title="确认口头 / 代录医嘱" width="560px" :close-on-click-modal="false">
      <div v-if="confirmTarget" class="ca-dialog-tip">
        {{ dataOf(confirmTarget).drug_name || '药品医嘱' }} {{ dataOf(confirmTarget).dose || '' }} ·
        记录编号 <span class="ca-mono">{{ confirmTarget.record_id }}</span> · v{{ confirmTarget.version }}
      </div>
      <div class="ca-dialog-help-row">
        <span class="ca-meta">下达医生工号：<span class="ca-mono">{{ dataOf(confirmTarget).ordered_by_doctor_id || '—' }}</span></span>
        <CaHelpTip label="确认口头 / 代录医嘱说明" text="仅下达医生本人可确认该医嘱；确认后进入常规药品医嘱执行流程。" />
      </div>
      <div v-if="confirmError" class="ca-dialog-error" role="alert">{{ confirmError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitConfirm">
        <el-form-item label="确认原因（必填）" required>
          <el-input v-model="confirmReason" type="textarea" :rows="2" maxlength="500" placeholder="例如 与下达医生核对无误，补录确认" :disabled="confirming" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="confirming" @click="confirmVisible = false">取消</el-button>
        <el-button type="primary" :loading="confirming" @click="submitConfirm">确认医嘱</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { confirmDoctorVerbalOrder, createDoctorVerbalOrder } from '@/api/inpatient'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  PRIORITY_LABELS,
  formatDateTime,
  labelOf,
  prettyJsonText,
  recordDataOf,
  toEpochMs
} from '@/utils/caseAssistant'
import { ROUTE_OPTIONS, routeLabel } from '@/utils/specialtyLabels'
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'

const VERBAL_GUIDE_TEXT = '口头或代录药品医嘱提交后状态为待确认，仅下达医生本人可确认；确认后进入常规药品医嘱执行流程。药品须在药房目录中且库存充足，用药安全要求与普通药品医嘱一致。'

const props = defineProps({
  encounter: { type: Object, required: true }
})
const store = useCaseAssistantStore()

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const {
  records, loading, error, load: loadRecords
} = useSpecialtyRecords({
  encounter: props.encounter,
  resourceType: 'MEDICATION_ORDER',
  predicate: (record) => recordDataOf(record).verbal_order === true
})

function dataOf(row) {
  return recordDataOf(row)
}

function canConfirm(row) {
  const orderedDoctorId = String(dataOf(row).ordered_by_doctor_id || '').trim()
  if (!orderedDoctorId) return true
  return Boolean(store.doctorId) && orderedDoctorId === store.doctorId
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

const createVisible = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = reactive({
  ordered_doctor_id: '',
  urgency: 'NORMAL',
  confirmation_due_at: null,
  reason: '',
  drug_name: '',
  dose: '',
  route: 'PO',
  frequency: '',
  boxes: 1,
  notes: ''
})

function openCreate() {
  Object.assign(createForm, {
    ordered_doctor_id: store.doctorId || '',
    urgency: 'NORMAL',
    confirmation_due_at: null,
    reason: '',
    drug_name: '',
    dose: '',
    route: 'PO',
    frequency: '',
    boxes: 1,
    notes: ''
  })
  createError.value = ''
  createVisible.value = true
}

async function submitCreate() {
  if (creating.value) return null
  createError.value = ''
  if (!createForm.ordered_doctor_id.trim()) {
    createError.value = '请填写下达医生工号'
    return null
  }
  const dueAt = toEpochMs(createForm.confirmation_due_at)
  if (!dueAt || dueAt <= Date.now()) {
    createError.value = '请填写晚于当前时间的确认截止时间'
    return null
  }
  if (!createForm.reason.trim()) {
    createError.value = '请填写口头/代录原因'
    return null
  }
  if (!createForm.drug_name.trim()) {
    createError.value = '请填写药品名称'
    return null
  }
  if (!createForm.dose.trim()) {
    createError.value = '请填写单次剂量'
    return null
  }
  if (!String(createForm.route || '').trim()) {
    createError.value = '请选择给药途径'
    return null
  }
  if (!createForm.frequency.trim()) {
    createError.value = '请填写频次'
    return null
  }
  const boxes = Number(createForm.boxes)
  if (!Number.isInteger(boxes) || boxes < 1 || boxes > 1000) {
    createError.value = '盒数必须为 1–1000 的整数'
    return null
  }
  const orderData = {
    drug_name: createForm.drug_name.trim(),
    dose: createForm.dose.trim(),
    route: String(createForm.route).trim(),
    frequency: createForm.frequency.trim(),
    boxes
  }
  if (createForm.notes.trim()) orderData.notes = createForm.notes.trim()
  creating.value = true
  try {
    await createDoctorVerbalOrder({
      encounter_no: props.encounter.encounter_no,
      ordered_doctor_id: createForm.ordered_doctor_id.trim(),
      urgency: createForm.urgency,
      reason: createForm.reason.trim(),
      confirmation_due_at_ms: dueAt,
      data_json: JSON.stringify(orderData)
    })
    createVisible.value = false
    ElMessage.success('已录入待确认口头/代录医嘱')
    await loadRecords()
    return true
  } catch (failure) {
    createError.value = failure?.message || '录入口头/代录医嘱失败'
    return null
  } finally {
    creating.value = false
  }
}

const confirmVisible = ref(false)
const confirming = ref(false)
const confirmError = ref('')
const confirmTarget = ref(null)
const confirmReason = ref('')

function openConfirm(row) {
  if (!canConfirm(row)) {
    ElMessage.warning('仅下达医生本人可确认该口头医嘱')
    return
  }
  confirmTarget.value = row
  confirmReason.value = ''
  confirmError.value = ''
  confirmVisible.value = true
}

async function submitConfirm() {
  if (confirming.value || !confirmTarget.value) return null
  confirmError.value = ''
  if (!canConfirm(confirmTarget.value)) {
    confirmError.value = '仅下达医生本人可确认该口头医嘱'
    return null
  }
  if (!confirmReason.value.trim()) {
    confirmError.value = '请填写确认原因'
    return null
  }
  confirming.value = true
  try {
    await confirmDoctorVerbalOrder(confirmTarget.value.record_id, {
      expected_version: confirmTarget.value.version,
      reason: confirmReason.value.trim()
    })
    confirmVisible.value = false
    ElMessage.success('已确认口头/代录医嘱')
    await loadRecords()
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      confirmError.value = '医嘱版本已变化，已刷新列表；请关闭后重新核对再确认。'
      await loadRecords()
    } else {
      confirmError.value = failure?.message || '确认口头/代录医嘱失败'
    }
    return null
  } finally {
    confirming.value = false
  }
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
