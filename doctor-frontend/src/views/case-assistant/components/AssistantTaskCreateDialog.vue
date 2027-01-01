<template>
  <el-dialog
    :model-value="modelValue"
    title="用 AI 助手新建处理"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-help-row">
      <span class="ca-meta">操作说明</span>
      <CaHelpTip label="新建处理说明" :text="dialogHelpText" />
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submit">
      <div class="ag-grid">
        <el-form-item label="处理事项（必填）" required class="ag-grid-full">
          <template v-if="isWorkflowMode">
            <div class="ag-fixed-kind">
              <strong>诊疗记录整理</strong>
              <el-tag size="small" effect="plain" type="info">固定事项</el-tag>
            </div>
            <div class="ca-meta" style="margin-top: 4px">
              AI 会读取病案、病历、医嘱和检查结果，生成一份可修改的草稿并自动做基础检查；草稿不会自动变成正式记录，提交和签署仍由你完成。归档类事项还会重新检查归档条件，不满足时不会自动归档。
            </div>
            <div v-if="!workflowAnyAvailable" class="ca-warn-text" style="margin-top: 4px" role="alert">
              暂不可用：{{ workflowOverallUnavailableReason }}。请稍后再试。
            </div>
          </template>
          <template v-else>
            <div class="ag-fixed-kind">
              <strong>汇总住院资料（只读）</strong>
              <el-tag size="small" effect="plain" type="info">固定事项</el-tag>
            </div>
            <div v-if="availability().enabled" class="ca-meta" style="margin-top: 4px">
              只查看住院资料并汇总，不会修改病历。
            </div>
            <div v-else class="ca-warn-text" style="margin-top: 4px" role="alert">
              暂不可用：{{ availability().reason }}。请稍后再试。
            </div>
          </template>
        </el-form-item>
        <el-form-item label="患者编号（必填）" required>
          <el-input v-model="form.patient_id" maxlength="64" placeholder="例如 P10001" :disabled="creating" />
        </el-form-item>
        <el-form-item label="住院号（必填）" required>
          <el-input v-model="form.encounter_no" maxlength="64" placeholder="例如 ENC_20261226_0001" :disabled="creating" />
        </el-form-item>
        <el-form-item v-if="isWorkflowMode" label="要做什么（必填）" required class="ag-grid-full">
          <el-select
            v-model="form.rule_id"
            placeholder="请选择要做什么"
            style="width: 100%"
            :disabled="creating"
          >
            <el-option
              v-for="option in workflowOptions"
              :key="option.ruleId"
              :label="option.displayLabel"
              :value="option.ruleId"
              :disabled="!option.enabled"
            />
          </el-select>
          <div
            v-if="!workflowSelectedAvailability.enabled"
            class="ca-warn-text"
            style="margin-top: 4px"
            role="alert"
          >
            当前所选事项暂不可用：{{ workflowSelectedAvailability.reason }}。请稍后再试。
          </div>
        </el-form-item>
        <el-form-item label="补充要求（选填，最多 2000 字）" class="ag-grid-full">
          <el-input
            v-model="form.goal"
            type="textarea"
            :rows="2"
            maxlength="2000"
            placeholder="不填也可以，会使用默认要求"
            :disabled="creating"
          />
        </el-form-item>
        <details class="ca-advanced-settings ag-grid-full">
          <summary>高级设置（一般无需填写）</summary>
          <el-form-item v-if="!isWorkflowMode" label="补充参数（选填）">
            <el-input
              v-model="form.input_json"
              type="textarea"
              :rows="5"
              placeholder="通常无需修改，系统会使用默认配置"
              :disabled="creating"
            />
          </el-form-item>
          <el-form-item label="有效期（选填，默认 15 分钟）">
            <el-date-picker
              v-model="form.expires_at"
              type="datetime"
              placeholder="不填则默认 15 分钟内有效；选择时需晚于当前时间"
              style="width: 100%"
              :disabled="creating"
              :disabled-date="disabledExpiresDate"
            />
          </el-form-item>
        </details>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="creating" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button
        type="primary"
        :loading="creating"
        :disabled="creating || !availability().enabled"
        @click="submit"
      >开始处理</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createAgentTask } from '@/api/agentTasks'
import { agentUnavailableReasonLabel, newRequestId, toEpochMs } from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const SUMMARY_TASK_KIND = 'DOCTOR_INPATIENT_SUMMARY'
const WORKFLOW_TASK_KIND = 'DOCTOR_TREATMENT_RECORD_WORKFLOW'
const SUMMARY_CAPABILITY_ID = 'doctor.inpatient_clinical.read'
const WORKFLOW_READ_CAPABILITY_ID = 'doctor.treatment_context.read'
const WORKFLOW_GENERATE_CAPABILITY_ID = 'doctor.treatment_record.generate'
const WORKFLOW_ARCHIVE_CAPABILITY_ID = 'doctor.inpatient.archive'
const CAPABILITY_MISSING_REASON = '管理员尚未开放'

const DEFAULT_GOAL = '汇总本次住院的临床资料，供医生快速了解病情'
const DEFAULT_WORKFLOW_GOAL = '整理本次住院的诊疗记录'
const DEFAULT_WORKFLOW_RULE = 'INPATIENT_PROGRESS_V1'
const DEFAULT_TEMPLATE = '{\n  "limit": 20\n}'
const DIALOG_HELP_TEXT = 'AI 只会读取你授权的住院资料，结果需要你核对后才能使用。提交后可以在列表中查看进度，也可以停止或转为手动处理。这里只做“汇总住院资料”，不会修改病历；需要正式文书初稿时，可在 AI 助手页点击「AI 写文书初稿」，或到患者页「病历文书」使用「AI 生成文书初稿」。'
const WORKFLOW_HELP_TEXT = 'AI 会读取你授权的住院资料，生成可修改的草稿并自动做基础检查，草稿不会自动变成正式记录。归档类事项还会检查是否满足归档条件，不满足时不会自动归档。提交后可以在列表中查看进度，也可以停止或转为手动处理。'

// 与后端 treatment_workflow.go 的预置规则和门控保持一致：
// - 所有规则都需要 doctor.treatment_context.read
// - 非 ARCHIVE_ONLY 规则还需要 doctor.treatment_record.generate
// - 含归档的规则（GENERATE_AND_ARCHIVE / ARCHIVE_ONLY）需要 doctor.inpatient.archive
// - ARCHIVE_SIGNED_RECORD_V1（ARCHIVE_ONLY）不能携带 doc_type
const WORKFLOW_OPTIONS = [
  {
    ruleId: 'INPATIENT_PROGRESS_V1',
    label: '生成日常病程记录草稿',
    mode: 'GENERATE_ONLY',
    docType: 'DAILY_PROGRESS_NOTE',
    requires: [WORKFLOW_READ_CAPABILITY_ID, WORKFLOW_GENERATE_CAPABILITY_ID]
  },
  {
    ruleId: 'INPATIENT_PROGRESS_ARCHIVE_V1',
    label: '生成日常病程记录草稿，并尝试归档',
    mode: 'GENERATE_AND_ARCHIVE',
    docType: 'DAILY_PROGRESS_NOTE',
    requires: [WORKFLOW_READ_CAPABILITY_ID, WORKFLOW_GENERATE_CAPABILITY_ID, WORKFLOW_ARCHIVE_CAPABILITY_ID]
  },
  {
    ruleId: 'DISCHARGE_SUMMARY_V1',
    label: '生成出院小结草稿',
    mode: 'GENERATE_ONLY',
    docType: 'DISCHARGE_SUMMARY',
    requires: [WORKFLOW_READ_CAPABILITY_ID, WORKFLOW_GENERATE_CAPABILITY_ID]
  },
  {
    ruleId: 'DISCHARGE_SUMMARY_ARCHIVE_V1',
    label: '生成出院小结草稿，并尝试归档',
    mode: 'GENERATE_AND_ARCHIVE',
    docType: 'DISCHARGE_SUMMARY',
    requires: [WORKFLOW_READ_CAPABILITY_ID, WORKFLOW_GENERATE_CAPABILITY_ID, WORKFLOW_ARCHIVE_CAPABILITY_ID]
  },
  {
    ruleId: 'ARCHIVE_SIGNED_RECORD_V1',
    label: '检查并办理归档（不生成新文书）',
    mode: 'ARCHIVE_ONLY',
    docType: '',
    requires: [WORKFLOW_READ_CAPABILITY_ID, WORKFLOW_ARCHIVE_CAPABILITY_ID]
  }
]

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  capabilities: { type: Array, default: () => [] },
  initialEncounterNo: { type: String, default: '' },
  initialPatientId: { type: String, default: '' },
  initialTaskKind: { type: String, default: '' },
  initialWorkflowRule: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue', 'created'])

const creating = ref(false)
const error = ref('')
let requestId = ''
const form = reactive({
  task_kind: SUMMARY_TASK_KIND,
  rule_id: DEFAULT_WORKFLOW_RULE,
  patient_id: '',
  encounter_no: '',
  goal: DEFAULT_GOAL,
  input_json: DEFAULT_TEMPLATE,
  expires_at: null
})

const isWorkflowMode = computed(() => props.initialTaskKind === WORKFLOW_TASK_KIND)
const dialogHelpText = computed(() => (isWorkflowMode.value ? WORKFLOW_HELP_TEXT : DIALOG_HELP_TEXT))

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

function capabilityAvailability(capabilityId) {
  const capability = capabilityMap.value[capabilityId]
  if (!capability) {
    return { enabled: false, reason: CAPABILITY_MISSING_REASON }
  }
  if (capability.enabled !== true) {
    return {
      enabled: false,
      reason: agentUnavailableReasonLabel(capability.unavailable_reason) || CAPABILITY_MISSING_REASON
    }
  }
  return { enabled: true, reason: '' }
}

const summaryAvailability = computed(() => capabilityAvailability(SUMMARY_CAPABILITY_ID))

function workflowRuleState(ruleId) {
  const option = WORKFLOW_OPTIONS.find((item) => item.ruleId === ruleId) || WORKFLOW_OPTIONS[0]
  for (const capabilityId of option.requires) {
    const state = capabilityAvailability(capabilityId)
    if (!state.enabled) return state
  }
  return { enabled: true, reason: '' }
}

const workflowOptions = computed(() =>
  WORKFLOW_OPTIONS.map((option) => {
    const state = workflowRuleState(option.ruleId)
    return {
      ...option,
      enabled: state.enabled,
      reason: state.reason,
      displayLabel: state.enabled ? option.label : `${option.label}（暂不可用：${state.reason}）`
    }
  })
)

const workflowSelectedOption = computed(
  () => WORKFLOW_OPTIONS.find((item) => item.ruleId === form.rule_id) || WORKFLOW_OPTIONS[0]
)
const workflowSelectedAvailability = computed(() => workflowRuleState(workflowSelectedOption.value.ruleId))
const workflowAnyAvailable = computed(() => WORKFLOW_OPTIONS.some((item) => workflowRuleState(item.ruleId).enabled))
const workflowOverallUnavailableReason = computed(() => {
  if (workflowAnyAvailable.value) return ''
  for (const option of WORKFLOW_OPTIONS) {
    const state = workflowRuleState(option.ruleId)
    if (!state.enabled && state.reason) return state.reason
  }
  return CAPABILITY_MISSING_REASON
})

function availability() {
  return isWorkflowMode.value ? workflowSelectedAvailability.value : summaryAvailability.value
}

function normalizeWorkflowRule(value) {
  const raw = String(value || '').trim()
  return WORKFLOW_OPTIONS.some((item) => item.ruleId === raw) ? raw : DEFAULT_WORKFLOW_RULE
}

function disabledExpiresDate(date) {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  return date.getTime() < todayStart.getTime()
}

function resetForm() {
  const workflow = isWorkflowMode.value
  form.task_kind = workflow ? WORKFLOW_TASK_KIND : SUMMARY_TASK_KIND
  form.rule_id = workflow ? normalizeWorkflowRule(props.initialWorkflowRule) : DEFAULT_WORKFLOW_RULE
  form.patient_id = props.initialPatientId || ''
  form.encounter_no = props.initialEncounterNo || ''
  form.goal = workflow ? DEFAULT_WORKFLOW_GOAL : DEFAULT_GOAL
  form.input_json = DEFAULT_TEMPLATE
  form.expires_at = null
  error.value = ''
  requestId = ''
}

watch(
  () => [form.task_kind, form.rule_id, form.patient_id, form.encounter_no, form.goal, form.input_json, form.expires_at],
  () => {
    if (!creating.value) requestId = ''
  }
)

watch(
  () => [props.modelValue, props.initialTaskKind],
  ([visible]) => {
    if (!visible) return
    resetForm()
  },
  { immediate: true }
)

watch(
  () => props.initialWorkflowRule,
  (rule) => {
    if (!props.modelValue || !isWorkflowMode.value) return
    const normalized = normalizeWorkflowRule(rule)
    if (form.rule_id !== normalized) form.rule_id = normalized
  }
)

watch(
  () => [props.initialEncounterNo, props.initialPatientId],
  ([encounterNo, patientId]) => {
    if (!props.modelValue) return
    if (encounterNo && !form.encounter_no.trim()) form.encounter_no = encounterNo
    if (patientId && !form.patient_id.trim()) form.patient_id = patientId
  }
)

function buildWorkflowInput(option) {
  const input = {
    rule_id: option.ruleId,
    mode: option.mode
  }
  if (option.docType) input.doc_type = option.docType
  return input
}

async function submit() {
  if (creating.value) return
  error.value = ''
  const available = availability()
  if (!available.enabled) {
    error.value = `该功能暂不可用：${available.reason}`
    return
  }
  if (!form.patient_id.trim()) {
    error.value = '请填写患者编号'
    return
  }
  if (!form.encounter_no.trim()) {
    error.value = '请填写住院号'
    return
  }
  const workflow = isWorkflowMode.value
  const goal = form.goal.trim() || (workflow ? DEFAULT_WORKFLOW_GOAL : DEFAULT_GOAL)
  let inputJson
  if (workflow) {
    const option = WORKFLOW_OPTIONS.find((item) => item.ruleId === form.rule_id) || WORKFLOW_OPTIONS[0]
    const ruleState = workflowRuleState(option.ruleId)
    if (!ruleState.enabled) {
      error.value = `该功能暂不可用：${ruleState.reason}`
      return
    }
    inputJson = JSON.stringify(buildWorkflowInput(option))
  } else {
    const rawInput = form.input_json.trim()
    if (rawInput) {
      try {
        const parsed = JSON.parse(rawInput)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not object')
        inputJson = JSON.stringify(parsed)
      } catch {
        error.value = '补充参数需要填写有效的 JSON 对象，或保持默认'
        return
      }
    }
  }
  let expiresAtMs
  if (form.expires_at !== null && form.expires_at !== undefined && form.expires_at !== '') {
    expiresAtMs = toEpochMs(form.expires_at)
    if (!expiresAtMs || expiresAtMs <= Date.now()) {
      error.value = '有效期必须晚于当前时间，请重新选择'
      return
    }
  }
  creating.value = true
  if (!requestId) requestId = newRequestId()
  try {
    const payload = {
      task_kind: workflow ? WORKFLOW_TASK_KIND : SUMMARY_TASK_KIND,
      patient_id: form.patient_id.trim() || undefined,
      encounter_no: form.encounter_no.trim(),
      goal,
      input_json: inputJson,
      requestId
    }
    if (expiresAtMs) payload.expires_at_ms = expiresAtMs
    const data = await createAgentTask(payload)
    if (!data?.task?.task_id) throw new Error('未获取到处理编号，请重试')
    ElMessage.success('已提交，请稍后查看处理进度')
    emit('created', data.task)
    emit('update:modelValue', false)
    requestId = ''
  } catch (failure) {
    error.value = failure?.message || '新建处理失败'
  } finally {
    creating.value = false
  }
}
</script>

<style scoped>
.ag-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.ag-grid-full { grid-column: 1 / -1; }
.ag-fixed-kind { display: flex; align-items: center; gap: 8px; }
.ca-advanced-settings { margin-top: 4px; padding-top: 8px; border-top: 1px dashed #e1e7e2; }
.ca-advanced-settings summary { margin-bottom: 8px; color: #4f5a52; font-size: 13px; cursor: pointer; user-select: none; }
@media (max-width: 640px) {
  .ag-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
