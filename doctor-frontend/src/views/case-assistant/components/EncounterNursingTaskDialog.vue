<template>
  <el-dialog v-model="visible" title="新建护理任务" width="640px" :close-on-click-modal="false">
    <div class="ca-dialog-help-row">
      <span class="ca-meta">说明</span>
      <CaHelpTip
        label="新建护理任务说明"
        text="任务会进入护士站执行队列。负责人可选，填写时需为该病区具备护理执行资格的护士；勾选双人核对后，执行完成时需由另一位工作人员核对。"
      />
    </div>
    <div v-if="formError" class="ca-dialog-error" role="alert">{{ formError }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitTask">
      <div class="task-grid">
        <el-form-item label="护士站编号（必填）" required>
          <el-input v-model="taskForm.nurse_station_id" maxlength="64" placeholder="例如 NS_DEMO_01" :disabled="taskCreating" />
          <div class="ca-meta" style="margin-top: 4px">请填写管理员配置的护士站编号；系统会按当前医生记住上次填写。</div>
        </el-form-item>
        <el-form-item label="任务类型（必填）" required>
          <el-select
            v-model="taskForm.task_type"
            filterable
            allow-create
            default-first-option
            placeholder="选择或输入任务类型"
            style="width: 100%"
            :disabled="taskCreating"
          >
            <el-option
              v-for="item in DOCTOR_NURSING_TASK_TYPE_SUGGESTIONS"
              :key="item"
              :label="labelOf(DOCTOR_TASK_TYPE_LABELS, item)"
              :value="item"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="任务标题（必填）" required class="task-grid-full">
          <el-input v-model="taskForm.title" maxlength="200" placeholder="例如 每 4 小时测量生命体征" :disabled="taskCreating" />
        </el-form-item>
        <el-form-item label="护理要求（可选）" class="task-grid-full">
          <el-input v-model="taskForm.requirements" type="textarea" :rows="3" maxlength="2000" placeholder="记录具体执行要求与观察重点" :disabled="taskCreating" />
        </el-form-item>
        <el-form-item label="优先级（必填）" required>
          <el-select v-model="taskForm.priority" style="width: 100%" :disabled="taskCreating">
            <el-option
              v-for="value in INPATIENT_PRIORITY_OPTIONS"
              :key="value"
              :label="PRIORITY_LABELS[value] || '普通'"
              :value="value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="负责人工号（可选）">
          <el-input v-model="taskForm.assigned_staff_id" maxlength="64" placeholder="留空表示待护士站分派" :disabled="taskCreating" />
        </el-form-item>
        <el-form-item label="计划执行时间（必填）" required>
          <el-date-picker v-model="taskForm.planned_at" type="datetime" placeholder="选择计划时间" style="width: 100%" :disabled="taskCreating" />
        </el-form-item>
        <el-form-item label="完成期限（必填，必须晚于计划时间）" required>
          <el-date-picker v-model="taskForm.due_at" type="datetime" placeholder="选择期限" style="width: 100%" :disabled="taskCreating" />
        </el-form-item>
        <el-form-item label="标记" class="task-grid-full">
          <el-checkbox v-model="taskForm.double_check_required" :disabled="taskCreating">需要独立双人核对</el-checkbox>
          <el-checkbox v-model="taskForm.demo" :disabled="taskCreating" style="margin-left: 16px">演示数据</el-checkbox>
        </el-form-item>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="taskCreating" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="taskCreating" @click="submitTask">派发任务</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createDoctorNursingTask } from '@/api/inpatient'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  DOCTOR_NURSING_TASK_TYPE_SUGGESTIONS,
  DOCTOR_TASK_TYPE_LABELS,
  INPATIENT_PRIORITY_OPTIONS,
  PRIORITY_LABELS,
  labelOf,
  toEpochMs
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const STATION_STORAGE_PREFIX = 'case_assistant_nurse_station_id'
const store = useCaseAssistantStore()

function stationStorageKey() {
  const doctorId = store.doctorId || ''
  return doctorId ? `${STATION_STORAGE_PREFIX}:${doctorId}` : ''
}

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  encounter: { type: Object, required: true },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'created'])

const taskCreating = ref(false)
const formError = ref('')
const taskForm = reactive({
  nurse_station_id: '',
  task_type: 'VITAL_SIGNS',
  title: '',
  requirements: '',
  priority: 'NORMAL',
  planned_at: null,
  due_at: null,
  assigned_staff_id: '',
  double_check_required: false,
  demo: false
})

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

function readRememberedStation() {
  const key = stationStorageKey()
  if (!key) return ''
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function resetForm() {
  const now = Date.now()
  taskForm.nurse_station_id = readRememberedStation()
  taskForm.task_type = 'VITAL_SIGNS'
  taskForm.title = ''
  taskForm.requirements = ''
  taskForm.priority = 'NORMAL'
  taskForm.planned_at = new Date(now + 60000)
  taskForm.due_at = new Date(now + 60 * 60 * 1000)
  taskForm.assigned_staff_id = ''
  taskForm.double_check_required = false
  taskForm.demo = false
  formError.value = ''
}

async function submitTask() {
  if (taskCreating.value) return
  formError.value = ''
  if (props.disabled) {
    formError.value = '当前住院记录已关闭或不在院，不能派发护理任务'
    return
  }
  const station = taskForm.nurse_station_id.trim()
  if (!station) {
    formError.value = '请填写护士站编号'
    return
  }
  if (!taskForm.task_type.trim()) {
    formError.value = '请选择或填写任务类型'
    return
  }
  if (!taskForm.title.trim()) {
    formError.value = '请填写任务标题'
    return
  }
  const planned = toEpochMs(taskForm.planned_at)
  const due = toEpochMs(taskForm.due_at)
  if (!planned || !due) {
    formError.value = '请选择计划执行时间和完成期限'
    return
  }
  if (due <= planned) {
    formError.value = '完成期限必须晚于计划执行时间'
    return
  }
  taskCreating.value = true
  try {
    await createDoctorNursingTask({
      encounter_no: props.encounter.encounter_no,
      nurse_station_id: station,
      task_type: taskForm.task_type.trim(),
      title: taskForm.title.trim(),
      requirements: taskForm.requirements.trim() || undefined,
      priority: taskForm.priority,
      planned_at_ms: planned,
      due_at_ms: due,
      assigned_staff_id: taskForm.assigned_staff_id.trim() || undefined,
      double_check_required: taskForm.double_check_required,
      demo: taskForm.demo
    })
    const storageKey = stationStorageKey()
    if (storageKey) {
      try {
        localStorage.setItem(storageKey, station)
      } catch {
        // 忽略本地存储不可用
      }
    }
    ElMessage.success('护理任务已派发到护士站')
    visible.value = false
    emit('created')
  } catch (failure) {
    formError.value = failure?.message || '创建护理任务失败'
  } finally {
    taskCreating.value = false
  }
}

watch(
  () => props.modelValue,
  (isVisible) => {
    if (isVisible) resetForm()
  }
)
</script>

<style scoped>
.task-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.task-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .task-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
