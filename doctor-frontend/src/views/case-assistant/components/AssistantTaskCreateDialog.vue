<template>
  <el-dialog
    :model-value="modelValue"
    title="创建一次性病历助手智能体任务"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-tip">
      创建成功仅表示任务已受理。智能体输出仅作为候选结果或未确认草稿，需由医生审核确认；
      可在任务详情中查看执行进度，必要时停止任务或转人工处理。
      通用创建弹窗当前仅支持住院临床资料汇总与未确认文书草稿；保存带来源草稿请在业务内流程中完成。
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submit">
      <div class="ag-grid">
        <el-form-item label="任务类型（必填）" required class="ag-grid-full">
          <el-select v-model="form.task_kind" style="width: 100%" :disabled="creating">
            <el-option
              v-for="kind in doctorKinds"
              :key="kind.value"
              :label="`${kind.label}${availability(kind.value).enabled ? '' : '（不可用）'}`"
              :value="kind.value"
            />
          </el-select>
          <div v-if="availability(form.task_kind).enabled" class="ca-meta" style="margin-top: 4px">
            已选能力：{{ availability(form.task_kind).displayName }} · 风险：{{ agentRiskLevelLabel(availability(form.task_kind).riskLevel) }}
          </div>
          <div v-else class="ca-warn-text" style="margin-top: 4px" role="alert">
            能力不可用：{{ availability(form.task_kind).reason }}。当前无法提交该类型任务，请选择其他可用任务类型。
          </div>
        </el-form-item>
        <el-form-item label="患者编号（必填）" required>
          <el-input v-model="form.patient_id" maxlength="64" placeholder="例如 P10001" :disabled="creating" />
        </el-form-item>
        <el-form-item label="住院号（必填）" required>
          <el-input v-model="form.encounter_no" maxlength="64" placeholder="例如 ENC_20261226_0001" :disabled="creating" />
        </el-form-item>
        <el-form-item label="任务目标（必填，最多 2000 字）" required class="ag-grid-full">
          <el-input
            v-model="form.goal"
            type="textarea"
            :rows="2"
            maxlength="2000"
            placeholder="例如 根据当前授权资料生成今日病程候选草稿，供医生审核"
            :disabled="creating"
          />
        </el-form-item>
        <el-form-item label="补充参数（选填，高级）" class="ag-grid-full">
          <el-input
            v-model="form.input_json"
            type="textarea"
            :rows="5"
            placeholder="留空即可（系统使用默认参数）"
            :disabled="creating"
          />
          <div class="ca-meta" style="margin-top: 4px">
            通常无需填写，留空使用系统默认参数；仅高级用户按模板填写。
          </div>
        </el-form-item>
        <el-form-item label="任务过期时间（选填，默认 15 分钟）">
          <el-date-picker
            v-model="form.expires_at"
            type="datetime"
            placeholder="可留空；填写时须晚于当前时间"
            style="width: 100%"
            :disabled="creating"
            :disabled-date="disabledExpiresDate"
          />
          <div class="ca-meta" style="margin-top: 4px">
            默认 15 分钟内有效；若选择当天，具体时间需晚于当前时间。
          </div>
        </el-form-item>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="creating" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button
        type="primary"
        :loading="creating"
        :disabled="creating || !availability(form.task_kind).enabled"
        @click="submit"
      >创建任务</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createAgentTask } from '@/api/agentTasks'
import { agentRiskLevelLabel, agentUnavailableReasonLabel, newRequestId, toEpochMs } from '@/utils/caseAssistant'

const doctorKinds = [
  {
    value: 'DOCTOR_INPATIENT_SUMMARY',
    label: '住院临床资料汇总（只读）',
    capability: 'doctor.inpatient_clinical.read',
    template: '{\n  "limit": 20\n}'
  },
  {
    value: 'DOCTOR_DOCUMENT_DRAFT',
    label: '生成带来源的未确认文书草稿',
    capability: 'doctor.inpatient_clinical.read',
    template: '{\n  "doc_type": "DAILY_PROGRESS_NOTE",\n  "limit": 50\n}'
  }
]
// DOCTOR_DOCUMENT_DRAFT_SAVE 需要结构化字段（encounter_no / expected_version / doc_type / title /
// sections / narrative / citations_json / reason），与通用 JSON 表单不匹配，创建会失败，
// 已从通用创建弹窗移除，不在可选任务类型中提供。

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  capabilities: { type: Array, default: () => [] },
  initialEncounterNo: { type: String, default: '' },
  initialPatientId: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue', 'created'])

const creating = ref(false)
const error = ref('')
let requestId = ''
const form = reactive({
  task_kind: 'DOCTOR_INPATIENT_SUMMARY',
  patient_id: '',
  encounter_no: '',
  goal: '',
  input_json: '',
  expires_at: null
})

const capabilityMap = computed(() => {
  const map = {}
  for (const item of props.capabilities || []) {
    if (!item?.capability_id) continue
    const current = map[item.capability_id]
    if (!current || Number(item.capability_version || 0) > Number(current.capability_version || 0)) {
      map[item.capability_id] = item
    }
  }
  return map
})

function kindCapability(kind) {
  return doctorKinds.find((item) => item.value === kind)?.capability || ''
}

function availability(kind) {
  const capabilityId = kindCapability(kind)
  const capability = capabilityMap.value[capabilityId]
  if (!capability) {
    return {
      enabled: false,
      capability: null,
      displayName: '',
      riskLevel: '',
      reason: '能力目录中未找到对应能力'
    }
  }
  if (capability.enabled !== true) {
    return {
      enabled: false,
      capability,
      displayName: capability.display_name || '病历助手能力',
      riskLevel: capability.risk_level || '',
      reason: agentUnavailableReasonLabel(capability.unavailable_reason) || '当前未启用'
    }
  }
  return {
    enabled: true,
    capability,
    displayName: capability.display_name || '病历助手能力',
    riskLevel: capability.risk_level || '',
    reason: ''
  }
}

function templateFor(kind) {
  return doctorKinds.find((item) => item.value === kind)?.template || ''
}

function disabledExpiresDate(date) {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  return date.getTime() < todayStart.getTime()
}

watch(
  () => form.task_kind,
  (kind) => {
    if (props.modelValue) form.input_json = templateFor(kind)
  }
)

watch(
  () => [form.task_kind, form.patient_id, form.encounter_no, form.goal, form.input_json, form.expires_at],
  () => {
    if (!creating.value) requestId = ''
  }
)

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    const firstAvailable = doctorKinds.find((item) => availability(item.value).enabled)
    form.task_kind = firstAvailable?.value || doctorKinds[0].value
    form.patient_id = props.initialPatientId || ''
    form.encounter_no = props.initialEncounterNo || ''
    form.goal = ''
    form.input_json = templateFor(form.task_kind)
    form.expires_at = null
    error.value = ''
    requestId = ''
  },
  { immediate: true }
)

watch(
  () => [props.initialEncounterNo, props.initialPatientId],
  ([encounterNo, patientId]) => {
    if (!props.modelValue) return
    if (encounterNo && !form.encounter_no.trim()) form.encounter_no = encounterNo
    if (patientId && !form.patient_id.trim()) form.patient_id = patientId
  }
)

async function submit() {
  if (creating.value) return
  error.value = ''
  const available = availability(form.task_kind)
  if (!available.enabled) {
    error.value = `当前任务类型不可用：${available.reason}`
    return
  }
  if (!form.patient_id.trim()) {
    error.value = '该任务类型必须填写患者编号'
    return
  }
  if (!form.encounter_no.trim()) {
    error.value = '请填写住院号'
    return
  }
  if (!form.goal.trim()) {
    error.value = '请填写任务目标'
    return
  }
  let inputJson
  const rawInput = form.input_json.trim()
  if (rawInput) {
    try {
      const parsed = JSON.parse(rawInput)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not object')
      inputJson = JSON.stringify(parsed)
    } catch {
      error.value = '请留空，或填写有效的补充参数（JSON 对象）'
      return
    }
  }
  let expiresAtMs
  if (form.expires_at !== null && form.expires_at !== undefined && form.expires_at !== '') {
    expiresAtMs = toEpochMs(form.expires_at)
    if (!expiresAtMs || expiresAtMs <= Date.now()) {
      error.value = '任务过期时间必须晚于当前时间，请重新选择'
      return
    }
  }
  creating.value = true
  if (!requestId) requestId = newRequestId()
  try {
    const data = await createAgentTask({
      task_kind: form.task_kind,
      patient_id: form.patient_id.trim() || undefined,
      encounter_no: form.encounter_no.trim(),
      goal: form.goal.trim(),
      expires_at_ms: expiresAtMs,
      input_json: inputJson,
      requestId
    })
    if (!data?.task?.task_id) throw new Error('未获取到智能体任务编号，请重试')
    ElMessage.success('任务已受理；请查看任务详情并等待执行结果')
    emit('created', data.task)
    emit('update:modelValue', false)
    requestId = ''
  } catch (failure) {
    error.value = failure?.message || '创建智能体任务失败'
  } finally {
    creating.value = false
  }
}
</script>

<style scoped>
.ag-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.ag-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .ag-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
