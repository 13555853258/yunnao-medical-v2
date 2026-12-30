<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），会诊申请只读。</div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="openCreate">发起会诊</el-button>
      <el-button :loading="loading" @click="loadRecords">刷新</el-button>
      <span class="ca-meta">仅展示本次住院的院内会诊申请。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="院内会诊说明" :text="CONSULTATION_GUIDE_TEXT" />
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>
    <el-table v-loading="loading" :data="records" empty-text="暂无会诊申请">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="sp-detail">
            <div class="ca-meta">
              病情摘要：<span class="ca-pre">{{ dataOf(row).patient_summary || '—' }}</span>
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
      <el-table-column label="受邀科室 / 医生" min-width="170">
        <template #default="{ row }">
          <div>{{ dataOf(row).target_department || '—' }}</div>
          <div class="ca-meta">
            受邀医生工号 {{ dataOf(row).assigned_doctor_id || dataOf(row).target_doctor_id || '未指定' }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="会诊目的" min-width="230">
        <template #default="{ row }">
          <div class="ca-pre">{{ dataOf(row).purpose || '—' }}</div>
          <div class="ca-meta">应答截止 {{ formatDateTime(dataOf(row).expected_due_at_ms) }}</div>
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
      <el-table-column label="会诊意见" min-width="220">
        <template #default="{ row }">
          <div v-if="dataOf(row).opinion" class="ca-pre">{{ dataOf(row).opinion }}</div>
          <span v-else class="ca-meta">尚未提交意见</span>
          <div v-if="dataOf(row).reported_at_ms" class="ca-meta">
            提交人工号 {{ dataOf(row).reported_by || '—' }} · {{ formatDateTime(dataOf(row).reported_at_ms) }}
          </div>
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

    <el-dialog v-model="createVisible" title="发起院内会诊" width="680px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="发起院内会诊说明" text="提交后状态为已申请，可继续指派受邀医生、接受、提交会诊意见并关闭。" />
      </div>
      <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <div class="sp-grid">
          <el-form-item label="受邀科室（必填）" required>
            <el-input v-model="createForm.target_department" maxlength="128" placeholder="例如 心血管内科" :disabled="creating" />
          </el-form-item>
          <el-form-item label="受邀医生工号（可选，指定后仅该医生可接受）">
            <el-input v-model="createForm.target_doctor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="creating" />
          </el-form-item>
          <el-form-item label="紧急程度（必填）" required>
            <el-select v-model="createForm.urgency" style="width: 100%" :disabled="creating">
              <el-option label="普通" value="NORMAL" />
              <el-option label="紧急" value="URGENT" />
              <el-option label="急危" value="EMERGENT" />
            </el-select>
          </el-form-item>
          <el-form-item label="应答截止时间（必填，需晚于当前时间）" required>
            <el-date-picker v-model="createForm.expected_due_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="会诊目的（必填）" required class="sp-grid-full">
            <el-input v-model="createForm.purpose" type="textarea" :rows="2" maxlength="2000" :disabled="creating" />
          </el-form-item>
          <el-form-item label="患者病情摘要（必填）" required class="sp-grid-full">
            <el-input v-model="createForm.patient_summary" type="textarea" :rows="3" maxlength="4000" :disabled="creating" />
          </el-form-item>
          <el-form-item label="会诊关键结果（选填，高级）" class="sp-grid-full">
            <el-input v-model="createForm.key_results_json" type="textarea" :rows="2" placeholder='通常无需填写；如需记录，例如 {"labs":["WBC 12.5"]}' :disabled="creating" />
            <div class="ca-meta">通常无需填写；如需记录关键检查结果，请按 JSON 格式填写。</div>
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">提交会诊申请</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="transitionVisible" title="会诊状态转换" width="640px" :close-on-click-modal="false">
      <div v-if="transitionTarget" class="ca-dialog-tip">
        会诊记录 <span class="ca-mono">{{ transitionTarget.business_no || transitionTarget.record_id }}</span> ·
        {{ dataOf(transitionTarget).target_department || '—' }} ·
        当前状态 {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, transitionTarget.status) }} · v{{ transitionTarget.version }}
      </div>
      <div v-if="transitionError" class="ca-dialog-error" role="alert">{{ transitionError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitTransition">
        <div class="sp-grid">
          <el-form-item label="目标操作（必填）" required>
            <el-select v-model="transitionForm.action" style="width: 100%" :disabled="transitioning">
              <el-option
                v-for="action in actionsOf(transitionTarget)"
                :key="action"
                :label="actionLabel(transitionTarget, action)"
                :value="action"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="操作原因（必填）" required>
            <el-input v-model="transitionForm.reason" maxlength="500" :disabled="transitioning" />
          </el-form-item>
          <el-form-item v-if="transitionForm.action === 'ASSIGN'" label="受邀会诊医生工号（必填）" required class="sp-grid-full">
            <el-input v-model="transitionForm.assigned_doctor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="transitioning" />
          </el-form-item>
          <el-form-item v-if="transitionForm.action === 'REPORT'" label="会诊意见（必填）" required class="sp-grid-full">
            <el-input v-model="transitionForm.opinion" type="textarea" :rows="4" maxlength="8000" :disabled="transitioning" />
          </el-form-item>
        </div>
        <div v-if="transitionForm.action === 'RETURN' && ['RETURNED', 'REJECTED'].includes(transitionTarget?.status)" class="ca-dialog-tip">
          当前会诊{{ transitionTarget?.status === 'REJECTED' ? '已被拒绝' : '已被退回' }}，该操作会重新发起会诊申请，状态回到“已申请”。
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="transitioning" @click="transitionVisible = false">取消</el-button>
        <el-button type="primary" :loading="transitioning" @click="submitTransition">确认执行</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createDoctorConsultation,
  transitionDoctorConsultation
} from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  CONSULTATION_ACTIONS,
  CONSULTATION_ACTION_LABELS,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  PRIORITY_LABELS,
  clinicalRequestKind,
  formatDateTime,
  labelOf,
  prettyJsonText,
  recordDataOf,
  specialtyActionOptions,
  toEpochMs
} from '@/utils/caseAssistant'
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'

const CONSULTATION_GUIDE_TEXT = '发起会诊后可指派会诊医生、接受或拒绝会诊、提交会诊意见并关闭；接受会诊时，如已指定受邀医生，仅该医生可接受。'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const {
  records, loading, error, load: loadRecords
} = useSpecialtyRecords({
  encounter: props.encounter,
  resourceType: 'CLINICAL_REQUEST',
  predicate: (record) => clinicalRequestKind(record) === 'CONSULT'
})

function dataOf(row) {
  return recordDataOf(row)
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

function actionsOf(row) {
  return specialtyActionOptions(CONSULTATION_ACTIONS, row)
}

function actionLabel(row, action) {
  if (action === 'RETURN' && ['RETURNED', 'REJECTED'].includes(row?.status)) return '退回（重新发起）'
  return CONSULTATION_ACTION_LABELS[action] || action
}

// ---------------------------------------------------------------------------
// 发起会诊
// ---------------------------------------------------------------------------
const createVisible = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = reactive({
  target_department: '',
  target_doctor_id: '',
  urgency: 'NORMAL',
  expected_due_at: null,
  purpose: '',
  patient_summary: '',
  key_results_json: ''
})

function openCreate() {
  Object.assign(createForm, {
    target_department: '',
    target_doctor_id: '',
    urgency: 'NORMAL',
    expected_due_at: null,
    purpose: '',
    patient_summary: '',
    key_results_json: ''
  })
  createError.value = ''
  createVisible.value = true
}

async function submitCreate() {
  if (creating.value) return null
  createError.value = ''
  if (!createForm.target_department.trim()) {
    createError.value = '请填写受邀科室'
    return null
  }
  if (!createForm.urgency) {
    createError.value = '请选择紧急程度'
    return null
  }
  const dueAt = toEpochMs(createForm.expected_due_at)
  if (!dueAt || dueAt <= Date.now()) {
    createError.value = '请填写晚于当前时间的应答截止时间'
    return null
  }
  if (!createForm.purpose.trim()) {
    createError.value = '请填写会诊目的'
    return null
  }
  if (!createForm.patient_summary.trim()) {
    createError.value = '请填写患者病情摘要'
    return null
  }
  const keyResults = createForm.key_results_json.trim() || '{}'
  try {
    const parsed = JSON.parse(keyResults)
    if (parsed === null || typeof parsed !== 'object') throw new Error('not object')
  } catch {
    createError.value = '会诊关键结果格式不正确，请填写合法的 JSON 对象或数组'
    return null
  }
  creating.value = true
  try {
    await createDoctorConsultation({
      encounter_no: props.encounter.encounter_no,
      target_department: createForm.target_department.trim(),
      target_doctor_id: createForm.target_doctor_id.trim() || undefined,
      urgency: createForm.urgency,
      purpose: createForm.purpose.trim(),
      patient_summary: createForm.patient_summary.trim(),
      key_results_json: keyResults,
      expected_due_at_ms: dueAt
    })
    createVisible.value = false
    ElMessage.success('已发起会诊申请')
    await loadRecords()
    return true
  } catch (failure) {
    createError.value = failure?.message || '发起会诊失败'
    return null
  } finally {
    creating.value = false
  }
}

// ---------------------------------------------------------------------------
// 状态转换
// ---------------------------------------------------------------------------
const transitionVisible = ref(false)
const transitioning = ref(false)
const transitionError = ref('')
const transitionTarget = ref(null)
const transitionForm = reactive({
  action: '',
  reason: '',
  assigned_doctor_id: '',
  opinion: ''
})

function openTransition(row) {
  const actions = actionsOf(row)
  if (actions.length === 0) {
    ElMessage.info('该会诊当前没有可用的医生端操作')
    return
  }
  transitionTarget.value = row
  transitionForm.action = actions[0]
  transitionForm.reason = ''
  transitionForm.assigned_doctor_id = dataOf(row).assigned_doctor_id || dataOf(row).target_doctor_id || ''
  transitionForm.opinion = dataOf(row).opinion || ''
  transitionError.value = ''
  transitionVisible.value = true
}

async function submitTransition() {
  if (transitioning.value || !transitionTarget.value) return null
  transitionError.value = ''
  const action = transitionForm.action
  if (!action) {
    transitionError.value = '请选择目标操作'
    return null
  }
  if (!transitionForm.reason.trim()) {
    transitionError.value = '请填写操作原因'
    return null
  }
  if (action === 'ASSIGN' && !transitionForm.assigned_doctor_id.trim()) {
    transitionError.value = '指派会诊必须填写受邀会诊医生工号'
    return null
  }
  if (action === 'REPORT' && !transitionForm.opinion.trim()) {
    transitionError.value = '提交会诊必须填写会诊意见'
    return null
  }
  transitioning.value = true
  try {
    await transitionDoctorConsultation(transitionTarget.value.record_id, {
      action,
      reason: transitionForm.reason.trim(),
      expected_version: transitionTarget.value.version,
      assigned_doctor_id: action === 'ASSIGN' ? transitionForm.assigned_doctor_id.trim() : undefined,
      opinion: action === 'REPORT' ? transitionForm.opinion.trim() : undefined
    })
    transitionVisible.value = false
    ElMessage.success(`已执行：${actionLabel(transitionTarget.value, action)}`)
    await loadRecords()
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      transitionError.value = '会诊记录版本已变化，已刷新最新列表；请关闭后重新核对最新记录再操作。'
      await loadRecords()
    } else {
      transitionError.value = failure?.message || '执行会诊状态转换失败'
    }
    return null
  } finally {
    transitioning.value = false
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
@media (max-width: 640px) {
  .sp-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
