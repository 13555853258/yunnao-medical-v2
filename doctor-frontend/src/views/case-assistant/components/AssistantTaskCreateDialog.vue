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
      <CaHelpTip label="新建处理说明" :text="DIALOG_HELP_TEXT" />
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submit">
      <div class="ag-grid">
        <el-form-item label="处理事项（必填）" required class="ag-grid-full">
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
            placeholder="不填也可以，会使用默认要求"
            :disabled="creating"
          />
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

const TASK_KIND = 'DOCTOR_INPATIENT_SUMMARY'
const CAPABILITY_ID = 'doctor.inpatient_clinical.read'
const DEFAULT_GOAL = '汇总本次住院的临床资料，供医生快速了解病情'
const DEFAULT_TEMPLATE = '{\n  "limit": 20\n}'
const DIALOG_HELP_TEXT = 'AI 只会读取你授权的住院资料，结果需要你核对后才能使用。提交后可以在列表中查看进度，也可以停止或转为手动处理。这里只提供“汇总住院资料”，不会修改病历；需要正式文书初稿请到患者页「病历文书」使用「AI 生成文书初稿」。'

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
  task_kind: TASK_KIND,
  patient_id: '',
  encounter_no: '',
  goal: DEFAULT_GOAL,
  input_json: DEFAULT_TEMPLATE,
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

function availability() {
  const capability = capabilityMap.value[CAPABILITY_ID]
  if (!capability) {
    return { enabled: false, reason: '管理员尚未开放' }
  }
  if (capability.enabled !== true) {
    return {
      enabled: false,
      reason: agentUnavailableReasonLabel(capability.unavailable_reason) || '管理员尚未开放'
    }
  }
  return { enabled: true, reason: '' }
}

function disabledExpiresDate(date) {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  return date.getTime() < todayStart.getTime()
}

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
    form.task_kind = TASK_KIND
    form.patient_id = props.initialPatientId || ''
    form.encounter_no = props.initialEncounterNo || ''
    form.goal = DEFAULT_GOAL
    form.input_json = DEFAULT_TEMPLATE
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
  const goal = form.goal.trim() || DEFAULT_GOAL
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
      task_kind: TASK_KIND,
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
.ag-fixed-kind { display: flex; align-items: center; gap: 8px; }
.ca-advanced-settings { margin-top: 4px; padding-top: 8px; border-top: 1px dashed #e1e7e2; }
.ca-advanced-settings summary { margin-bottom: 8px; color: #4f5a52; font-size: 13px; cursor: pointer; user-select: none; }
@media (max-width: 640px) {
  .ag-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
