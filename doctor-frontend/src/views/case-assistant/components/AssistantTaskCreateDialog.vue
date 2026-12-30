<template>
  <el-dialog
    :model-value="modelValue"
    title="创建一次性病历助手智能体任务"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-tip">
      创建成功只代表任务已受理。智能体输出始终是候选结果或未确认草稿，不能视为权威病历已完成；
      请根据任务状态轮询结果，必要时停止任务或转人工流程，模型失败不得当作成功。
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
            能力 {{ kindCapability(form.task_kind) }} 已启用（能力目录 enabled=true）。
          </div>
          <div v-else class="ca-warn-text" style="margin-top: 4px" role="alert">
            能力不可用：{{ availability(form.task_kind).reason }}。前端不会在能力未启用时提交任务。
          </div>
        </el-form-item>
        <el-form-item label="患者 ID（除保存草稿外必填）">
          <el-input v-model="form.patient_id" maxlength="64" placeholder="例如 P10001" :disabled="creating" />
        </el-form-item>
        <el-form-item label="住院周期号（必填）" required>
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
        <el-form-item label="输入参数 JSON 对象（可选，由能力 Schema 校验）" class="ag-grid-full">
          <el-input
            v-model="form.input_json"
            type="textarea"
            :rows="5"
            placeholder='例如 {"doc_type":"DAILY_PROGRESS_NOTE","limit":50}'
            :disabled="creating"
          />
        </el-form-item>
        <el-form-item label="任务过期时间（可选，留空默认 15 分钟）">
          <el-date-picker
            v-model="form.expires_at"
            type="datetime"
            placeholder="可留空；填写时须晚于当前时间"
            style="width: 100%"
            :disabled="creating"
            :disabled-date="disabledExpiresDate"
          />
          <div class="ca-meta" style="margin-top: 4px">
            不能选择过去的日期；若选择当天，具体时间必须晚于当前时间，否则不会提交任务。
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
import { newRequestId, toEpochMs } from '@/utils/caseAssistant'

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
  },
  {
    value: 'DOCTOR_DOCUMENT_DRAFT_SAVE',
    label: '保存带明确来源的未确认草稿',
    capability: 'doctor.document.unconfirmed_draft.save',
    template: '{\n  "doc_type": "DAILY_PROGRESS_NOTE",\n  "content": "",\n  "source_evidence": []\n}'
  }
]

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  capabilities: { type: Array, default: () => [] }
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
    return { enabled: false, reason: `能力目录中未找到 ${capabilityId || '对应能力'}` }
  }
  if (capability.enabled !== true) {
    return { enabled: false, reason: capability.unavailable_reason || capabilityId + ' 当前未启用' }
  }
  return { enabled: true, reason: '' }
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
    form.patient_id = ''
    form.encounter_no = ''
    form.goal = ''
    form.input_json = templateFor(form.task_kind)
    form.expires_at = null
    error.value = ''
    requestId = ''
  }
)

async function submit() {
  if (creating.value) return
  error.value = ''
  const available = availability(form.task_kind)
  if (!available.enabled) {
    error.value = `当前任务能力不可用：${available.reason}`
    return
  }
  if (form.task_kind !== 'DOCTOR_DOCUMENT_DRAFT_SAVE' && !form.patient_id.trim()) {
    error.value = '该任务类型必须填写患者 ID'
    return
  }
  if (!form.encounter_no.trim()) {
    error.value = '请填写住院周期号'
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
      error.value = '输入参数必须是合法的 JSON 对象'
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
    if (!data?.task?.task_id) throw new Error('服务端未返回智能体任务编号')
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
