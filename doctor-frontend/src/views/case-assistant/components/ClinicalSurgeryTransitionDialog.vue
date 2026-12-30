<template>
  <el-dialog
    :model-value="modelValue"
    title="手术状态转换"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div v-if="target" class="ca-dialog-tip">
      {{ dataOf.procedure_name || '手术申请' }} ·
      业务编号 <span class="ca-mono">{{ target.business_no || target.record_id }}</span> ·
      当前状态 {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, target.status) }} · v{{ target.version }}
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submit">
      <div class="sp-grid">
        <el-form-item label="目标操作（必填）" required>
          <el-select v-model="form.action" style="width: 100%" :disabled="submitting">
            <el-option
              v-for="action in actions"
              :key="action"
              :label="actionLabel(action)"
              :value="action"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="操作原因（必填）" required>
          <el-input v-model="form.reason" maxlength="500" :disabled="submitting" />
        </el-form-item>

        <template v-if="needsPlannedAt">
          <el-form-item :label="form.action === 'EMERGENCY_INSERT' ? '紧急加台时间（必填）' : '计划手术时间（必填，晚于当前时间）'" required class="sp-grid-full">
            <el-date-picker v-model="form.planned_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="submitting" />
          </el-form-item>
        </template>
        <template v-if="isSlotAction">
          <el-form-item label="手术间 / 台次（必填）" required>
            <el-input v-model="form.theater_slot" maxlength="128" placeholder="例如 OR-2 第 3 台" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="授权医生工号（必填）" required>
            <el-input v-model="form.slot_authorized_by" maxlength="64" placeholder="例如 DOC_001" :disabled="submitting" />
          </el-form-item>
        </template>
        <template v-if="form.action === 'START'">
          <el-form-item label="独立第二执行者医生工号（必填）" required class="sp-grid-full">
            <el-input v-model="form.secondary_actor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="submitting" />
          </el-form-item>
        </template>

        <template v-if="form.action === 'COMPLETE'">
          <el-form-item label="手术经过摘要（必填）" required class="sp-grid-full">
            <el-input v-model="form.surgery_summary" type="textarea" :rows="2" maxlength="8000" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="术后评估（必填）" required class="sp-grid-full">
            <el-input v-model="form.post_op_assessment" type="textarea" :rows="2" maxlength="4000" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="麻醉方式（必填）" required>
            <el-input v-model="form.anesthesia_method" maxlength="128" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="麻醉医生工号（必填）" required>
            <el-input v-model="form.anesthesia_provider_id" maxlength="64" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="麻醉开始时间（必填）" required>
            <el-date-picker v-model="form.anesthesia_started_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="麻醉结束时间（必填）" required>
            <el-date-picker v-model="form.anesthesia_ended_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="submitting" />
          </el-form-item>
        </template>

        <template v-if="form.action === 'TO_RECOVERY'">
          <el-form-item label="恢复室接收人工号（必填，需独立于交班医生）" required>
            <el-input v-model="form.recovery_receiver_id" maxlength="64" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="恢复室位置（必填）" required>
            <el-input v-model="form.recovery_location" maxlength="128" placeholder="例如 PACU-3 床" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="恢复室交接评估（必填）" required class="sp-grid-full">
            <el-input v-model="form.recovery_assessment" type="textarea" :rows="2" maxlength="2000" :disabled="submitting" />
          </el-form-item>
        </template>

        <template v-if="form.action === 'RETURN_WARD'">
          <el-form-item label="病房接收人工号（必填，需独立于交班医生）" required>
            <el-input v-model="form.ward_receiver_id" maxlength="64" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="目标病区编号（必填）" required>
            <el-input v-model="form.target_ward_id" maxlength="64" :disabled="submitting" />
          </el-form-item>
        </template>
      </div>
      <div v-if="form.action === 'START'" class="ca-dialog-tip">
        开始手术前，该手术申请须已完成独立双人手术安全核查。
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="submitting" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">确认执行</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { transitionDoctorSurgery } from '@/api/inpatient'
import {
  INPATIENT_RECORD_STATUS_LABELS,
  SURGERY_ACTIONS,
  SURGERY_ACTION_LABELS,
  labelOf,
  recordDataOf,
  specialtyActionOptions,
  toEpochMs
} from '@/utils/caseAssistant'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  encounter: { type: Object, required: true },
  target: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'submitted', 'conflict'])

const submitting = ref(false)
const error = ref('')
const form = reactive({
  action: '',
  reason: '',
  planned_at: null,
  theater_slot: '',
  slot_authorized_by: '',
  secondary_actor_id: '',
  surgery_summary: '',
  post_op_assessment: '',
  anesthesia_method: '',
  anesthesia_provider_id: '',
  anesthesia_started_at: null,
  anesthesia_ended_at: null,
  recovery_receiver_id: '',
  recovery_location: '',
  recovery_assessment: '',
  ward_receiver_id: '',
  target_ward_id: ''
})

const dataOf = computed(() => recordDataOf(props.target))
const actions = computed(() => specialtyActionOptions(SURGERY_ACTIONS, props.target))
const needsPlannedAt = computed(() => ['SCHEDULE', 'ADD_ON', 'EMERGENCY_INSERT'].includes(form.action))
const isSlotAction = computed(() => ['ADD_ON', 'EMERGENCY_INSERT'].includes(form.action))

function actionLabel(action) {
  return SURGERY_ACTION_LABELS[action] || action
}

watch(() => props.modelValue, (visible) => {
  if (!visible || !props.target) return
  const first = actions.value[0] || ''
  Object.assign(form, {
    action: first,
    reason: '',
    planned_at: ['ADD_ON', 'EMERGENCY_INSERT'].includes(first) ? new Date(Date.now() + 3600000) : null,
    theater_slot: '',
    slot_authorized_by: '',
    secondary_actor_id: '',
    surgery_summary: '',
    post_op_assessment: '',
    anesthesia_method: dataOf.value.anesthesia_method || '',
    anesthesia_provider_id: '',
    anesthesia_started_at: null,
    anesthesia_ended_at: null,
    recovery_receiver_id: '',
    recovery_location: '',
    recovery_assessment: '',
    ward_receiver_id: '',
    target_ward_id: props.encounter?.ward_id || ''
  })
  error.value = ''
})

async function submit() {
  if (submitting.value || !props.target) return null
  error.value = ''
  const action = form.action
  if (!action) {
    error.value = '请选择目标操作'
    return null
  }
  if (!form.reason.trim()) {
    error.value = '请填写操作原因'
    return null
  }
  const payload = {
    action,
    reason: form.reason.trim(),
    expected_version: props.target.version
  }
  if (needsPlannedAt.value) {
    const plannedAt = toEpochMs(form.planned_at)
    if (!plannedAt) {
      error.value = '请填写计划手术时间'
      return null
    }
    if (['SCHEDULE', 'ADD_ON'].includes(action) && plannedAt <= Date.now()) {
      error.value = '计划手术时间必须晚于当前时间'
      return null
    }
    if (action === 'EMERGENCY_INSERT' && plannedAt < Date.now() - 300000) {
      error.value = '紧急加台时间不能早于当前时间 5 分钟以上'
      return null
    }
    payload.planned_at_ms = plannedAt
  }
  const data = {}
  if (isSlotAction.value) {
    if (!form.theater_slot.trim() || !form.slot_authorized_by.trim()) {
      error.value = '加台/紧急加台必须填写手术间台次和授权医生工号'
      return null
    }
    data.theater_slot = form.theater_slot.trim()
    data.slot_authorized_by = form.slot_authorized_by.trim()
  }
  if (action === 'START') {
    if (!form.secondary_actor_id.trim()) {
      error.value = '开始手术必须填写独立第二执行者医生工号'
      return null
    }
    payload.secondary_actor_id = form.secondary_actor_id.trim()
  }
  if (action === 'COMPLETE') {
    const startedAt = toEpochMs(form.anesthesia_started_at)
    const endedAt = toEpochMs(form.anesthesia_ended_at)
    if (!form.surgery_summary.trim() || !form.post_op_assessment.trim()) {
      error.value = '完成手术必须填写手术经过摘要和术后评估'
      return null
    }
    if (!form.anesthesia_method.trim() || !form.anesthesia_provider_id.trim()) {
      error.value = '完成手术必须填写麻醉方式和麻醉医生工号'
      return null
    }
    if (!startedAt || !endedAt || endedAt <= startedAt) {
      error.value = '请填写完整的麻醉起止时间，且结束时间必须晚于开始时间'
      return null
    }
    data.surgery_summary = form.surgery_summary.trim()
    data.post_op_assessment = form.post_op_assessment.trim()
    data.anesthesia_summary_json = JSON.stringify({
      anesthesia_method: form.anesthesia_method.trim(),
      provider_id: form.anesthesia_provider_id.trim(),
      started_at_ms: startedAt,
      ended_at_ms: endedAt
    })
  }
  if (action === 'TO_RECOVERY') {
    if (!form.recovery_receiver_id.trim() || !form.recovery_location.trim() || !form.recovery_assessment.trim()) {
      error.value = '转入恢复室必须填写接收人、恢复室位置和交接评估'
      return null
    }
    data.recovery_handoff_json = JSON.stringify({
      received_by_id: form.recovery_receiver_id.trim(),
      recovery_location: form.recovery_location.trim(),
      assessment: form.recovery_assessment.trim()
    })
  }
  if (action === 'RETURN_WARD') {
    if (!form.ward_receiver_id.trim() || !form.target_ward_id.trim()) {
      error.value = '术后返回病房必须填写病房接收人工号和目标病区编号'
      return null
    }
    data.ward_handoff_json = JSON.stringify({
      received_by_id: form.ward_receiver_id.trim(),
      ward_id: form.target_ward_id.trim()
    })
  }
  if (Object.keys(data).length > 0) payload.data_json = JSON.stringify(data)
  submitting.value = true
  try {
    await transitionDoctorSurgery(props.target.record_id, payload)
    emit('update:modelValue', false)
    ElMessage.success(`已执行：${actionLabel(action)}`)
    emit('submitted')
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      error.value = '手术申请版本已变化，已刷新最新列表；请关闭后重新打开核对最新状态与版本。'
      emit('conflict')
    } else {
      error.value = failure?.message || '执行手术状态转换失败'
    }
    return null
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.sp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.sp-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) { .sp-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
