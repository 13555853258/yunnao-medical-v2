<template>
  <el-dialog v-model="visible" title="新建护理任务" width="600px" :close-on-click-modal="false">
    <div v-if="enabledSources.length === 0" class="ca-dialog-warn">
      当前病区没有启用中的护理执行来源，请先创建来源后再派发任务。
    </div>
    <el-form class="ca-dialog-form" label-position="top">
      <el-form-item label="执行来源（必填）" required>
        <el-select v-model="taskForm.source_id" placeholder="请选择护理执行来源" style="width: 100%" :disabled="taskCreating" @change="onTaskSourceChange">
          <el-option
            v-for="source in enabledSources"
            :key="source.source_id"
            :label="`${source.name} · ${labelOf(CARE_SOURCE_TYPE_LABELS, source.source_type)}${source.demo ? ' · 演示数据' : ''}`"
            :value="source.source_id"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="护理任务名称（必填）" required>
        <el-input v-model="taskForm.task_name" maxlength="128" placeholder="例如 测量体温、脉搏、呼吸、血压" :disabled="taskCreating" />
      </el-form-item>
      <el-form-item label="任务类型（必填，来自所选来源允许的类别）" required>
        <el-select v-model="taskForm.task_kind" filterable placeholder="请先选择执行来源" style="width: 100%" :disabled="taskCreating || !taskForm.source_id || taskKindOptions.length === 0">
          <el-option v-for="item in taskKindOptions" :key="item" :label="`${labelOf(CARE_TASK_KIND_LABELS, item)}（${item}）`" :value="item" />
        </el-select>
        <div v-if="taskForm.source_id && taskKindOptions.length === 0" class="ca-meta" style="margin-top: 4px">
          所选来源没有配置任务类别，请先编辑来源补充类别。
        </div>
      </el-form-item>
      <el-form-item label="优先级（必填）" required>
        <el-select v-model="taskForm.priority" style="width: 100%" :disabled="taskCreating">
          <el-option v-for="(label, value) in CARE_PRIORITY_LABELS" :key="value" :label="label" :value="value" />
        </el-select>
      </el-form-item>
      <el-form-item label="完成期限（必填）" required>
        <el-date-picker v-model="taskForm.due_at" type="datetime" placeholder="选择期限" style="width: 100%" :disabled="taskCreating" />
      </el-form-item>
      <el-form-item label="护理要求（可选，最多 2000 字）">
        <el-input v-model="taskForm.requirements" type="textarea" :rows="3" maxlength="2000" :disabled="taskCreating" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="taskCreating" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="taskCreating" :disabled="enabledSources.length === 0 || taskKindOptions.length === 0" @click="submitTask">派发任务</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createCareTask } from '@/api/caseAssistant'
import {
  ACTIVE_ENCOUNTER_STATUSES,
  CARE_PRIORITY_LABELS,
  CARE_SOURCE_TYPE_LABELS,
  CARE_TASK_KIND_LABELS,
  labelOf,
  toEpochMs
} from '@/utils/caseAssistant'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  encounter: { type: Object, required: true },
  sources: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue', 'created', 'error'])

const taskCreating = ref(false)
const taskForm = reactive({ source_id: '', task_name: '', task_kind: '生命体征测量', priority: 'NORMAL', due_at: null, requirements: '' })

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})
const enabledSources = computed(() => props.sources.filter((source) => source.enabled !== false))
const isArchived = computed(() => props.encounter?.status === 'ARCHIVED')
const canCreateTask = computed(() => ACTIVE_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const selectedTaskSource = computed(() =>
  enabledSources.value.find((source) => source.source_id === taskForm.source_id) || null
)
const taskKindOptions = computed(() => {
  const categories = selectedTaskSource.value?.task_categories
  return Array.isArray(categories) ? categories.filter(Boolean) : []
})

function onTaskSourceChange() {
  taskForm.task_kind = taskKindOptions.value[0] || ''
}

function resetTaskForm() {
  taskForm.source_id = enabledSources.value[0]?.source_id || ''
  taskForm.task_name = ''
  taskForm.task_kind = ''
  taskForm.priority = 'NORMAL'
  taskForm.due_at = new Date(Date.now() + 60 * 60 * 1000)
  taskForm.requirements = ''
  onTaskSourceChange()
}

async function submitTask() {
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，不能派发新的护理任务')
    return
  }
  if (taskCreating.value) return
  if (!canCreateTask.value) {
    ElMessage.warning('当前住院状态不能派发新的护理任务')
    return
  }
  if (!taskForm.source_id) {
    ElMessage.warning('请选择护理执行来源')
    return
  }
  if (!taskForm.task_name.trim()) {
    ElMessage.warning('请填写护理任务名称')
    return
  }
  if (!taskForm.task_kind.trim()) {
    ElMessage.warning('请选择任务类型')
    return
  }
  if (!taskKindOptions.value.includes(taskForm.task_kind)) {
    ElMessage.warning('所选护理来源不支持该任务类型，请从来源允许的任务类别中选择')
    return
  }
  const dueMs = toEpochMs(taskForm.due_at)
  if (!dueMs) {
    ElMessage.warning('请选择完成期限')
    return
  }
  taskCreating.value = true
  emit('error', '')
  try {
    await createCareTask({
      encounter_no: props.encounter.encounter_no,
      task_name: taskForm.task_name.trim(),
      requirements: taskForm.requirements.trim() || undefined,
      task_kind: taskForm.task_kind.trim(),
      priority: taskForm.priority,
      due_at_ms: dueMs,
      source_id: taskForm.source_id
    })
    ElMessage.success('护理任务已派发')
    visible.value = false
    emit('created')
  } catch (failure) {
    const message = failure?.message || '创建护理任务失败'
    emit('error', message)
    ElMessage.error(message)
  } finally {
    taskCreating.value = false
  }
}

watch(
  () => props.modelValue,
  (visibleValue) => {
    if (visibleValue) resetTaskForm()
  }
)
</script>
