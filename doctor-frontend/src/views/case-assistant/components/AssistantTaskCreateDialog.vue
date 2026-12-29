<template>
  <el-dialog
    :model-value="modelValue"
    title="用 AI 助手新建处理"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-tip">
      AI 只会读取你授权的住院资料，结果需要你核对后才能使用。提交后可以在列表中查看进度，也可以停止或转为手动处理。
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submit">
      <div class="ag-grid">
        <el-form-item label="要做的事（必填）" required class="ag-grid-full">
          <el-select v-model="form.task_kind" style="width: 100%" :disabled="creating">
            <el-option
              v-for="kind in doctorKinds"
              :key="kind.value"
              :label="`${kind.label}${availability(kind.value).enabled ? '' : '（暂不可用）'}`"
              :value="kind.value"
            />
          </el-select>
          <div v-if="availability(form.task_kind).enabled" class="ca-meta" style="margin-top: 4px">
            {{ kindHint(form.task_kind) }}
          </div>
          <div v-else class="ca-warn-text" style="margin-top: 4px" role="alert">
            暂不可用：{{ availability(form.task_kind).reason }}。请选择其他功能或稍后再试。
          </div>
        </el-form-item>
        <el-form-item label="患者编号（必填）" required>
          <el-input v-model="form.patient_id" maxlength="64" placeholder="例如 P10001" :disabled="creating" />
        </el-form-item>
        <el-form-item label="住院号（必填）" required>
          <el-input v-model="form.encounter_no" maxlength="64" placeholder="例如 ENC_20261226_0001" :disabled="creating" />
        </el-form-item>
        <el-form-item label="补充要求（选填，最多 2000 字）" class="ag-grid-full">
          <el-input
            v-model="form.goal"
            type="textarea"
            :rows="2"
            maxlength="2000"
            placeholder="不填也可以，系统会按所选功能自动填写默认要求"
            :disabled="creating"
          />
          <div class="ca-meta" style="margin-top: 4px">
            已按所选功能填好默认要求，可以直接修改；清空后提交时会自动使用默认要求。
          </div>
        </el-form-item>
        <details class="ca-advanced-settings ag-grid-full">
          <summary>高级设置（一般无需填写）</summary>
          <el-form-item label="补充参数（选填）">
            <el-input
              v-model="form.input_json"
              type="textarea"
              :rows="5"
              placeholder="通常无需修改，系统会使用默认配置"
              :disabled="creating"
            />
            <div class="ca-meta" style="margin-top: 4px">
              一般保持默认即可，系统会用默认配置；仅高级用户按模板调整。
            </div>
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
            <div class="ca-meta" style="margin-top: 4px">
              不填则默认 15 分钟内有效。
            </div>
          </el-form-item>
        </details>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="creating" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button
        type="primary"
        :loading="creating"
        :disabled="creating || !availability(form.task_kind).enabled"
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

const doctorKinds = [
  {
    value: 'DOCTOR_INPATIENT_SUMMARY',
    label: '汇总住院资料（只读）',
    capability: 'doctor.inpatient_clinical.read',
    template: '{\n  "limit": 20\n}',
    defaultGoal: '汇总本次住院的临床资料，供医生快速了解病情',
    hint: '只查看住院资料并汇总，不会修改病历。'
  },
  {
    value: 'DOCTOR_DOCUMENT_DRAFT',
    label: '生成病历初稿（需你核对）',
    capability: 'doctor.inpatient_clinical.read',
    template: '{\n  "doc_type": "DAILY_PROGRESS_NOTE",\n  "limit": 50\n}',
    defaultGoal: '根据已授权资料生成病历初稿，供医生审核',
    hint: '只生成一份未确认的病历初稿，不会自动写入正式病历；生成后需要你核对。'
  }
]
// DOCTOR_DOCUMENT_DRAFT_SAVE 需要结构化字段（encounter_no / expected_version / doc_type / title /
// sections / narrative / citations_json / reason），与通用 JSON 表单不匹配，创建会失败，
// 已从通用创建弹窗移除，不在可选任务类型中提供。

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  capabilities: { type: Array, default: () => [] },
  initialEncounterNo: { type: String, default: '' },
  initialPatientId: { type: String, default: '' },
  initialTaskKind: { type: String, default: '' }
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

function kindHint(kind) {
  return doctorKinds.find((item) => item.value === kind)?.hint || ''
}

function defaultGoalFor(kind) {
  return doctorKinds.find((item) => item.value === kind)?.defaultGoal || ''
}

function availability(kind) {
  const capabilityId = kindCapability(kind)
  const capability = capabilityMap.value[capabilityId]
  if (!capability) {
    return {
      enabled: false,
      capability: null,
      reason: '管理员尚未开放'
    }
  }
  if (capability.enabled !== true) {
    return {
      enabled: false,
      capability,
      reason: agentUnavailableReasonLabel(capability.unavailable_reason) || '管理员尚未开放'
    }
  }
  return {
    enabled: true,
    capability,
    reason: ''
  }
}

function templateFor(kind) {
  return doctorKinds.find((item) => item.value === kind)?.template || ''
}

function pickInitialKind() {
  const requested = doctorKinds.find((item) => item.value === props.initialTaskKind)
  if (requested && availability(requested.value).enabled) return requested.value
  const firstAvailable = doctorKinds.find((item) => availability(item.value).enabled)
  if (firstAvailable) return firstAvailable.value
  return requested?.value || doctorKinds[0].value
}

function disabledExpiresDate(date) {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  return date.getTime() < todayStart.getTime()
}

watch(
  () => form.task_kind,
  (kind) => {
    if (!props.modelValue) return
    form.input_json = templateFor(kind)
    form.goal = defaultGoalFor(kind)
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
    form.task_kind = pickInitialKind()
    form.patient_id = props.initialPatientId || ''
    form.encounter_no = props.initialEncounterNo || ''
    form.goal = defaultGoalFor(form.task_kind)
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

watch(
  () => props.initialTaskKind,
  (kind) => {
    if (!props.modelValue) return
    const match = doctorKinds.find((item) => item.value === kind)
    if (!match) return
    form.task_kind = match.value
    form.input_json = templateFor(match.value)
    form.goal = defaultGoalFor(match.value)
  }
)

async function submit() {
  if (creating.value) return
  error.value = ''
  const available = availability(form.task_kind)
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
  const goal = form.goal.trim() || defaultGoalFor(form.task_kind)
  let inputJson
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
    const data = await createAgentTask({
      task_kind: form.task_kind,
      patient_id: form.patient_id.trim() || undefined,
      encounter_no: form.encounter_no.trim(),
      goal,
      expires_at_ms: expiresAtMs,
      input_json: inputJson,
      requestId
    })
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
.ca-advanced-settings { margin-top: 4px; padding-top: 8px; border-top: 1px dashed #e1e7e2; }
.ca-advanced-settings summary { margin-bottom: 8px; color: #4f5a52; font-size: 13px; cursor: pointer; user-select: none; }
@media (max-width: 640px) {
  .ag-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
