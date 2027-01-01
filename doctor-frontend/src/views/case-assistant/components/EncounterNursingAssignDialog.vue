<template>
  <el-dialog v-model="visible" title="改派护理任务" width="500px" :close-on-click-modal="false">
    <div v-if="task" class="ca-dialog-help-row">
      <span class="ca-meta">
        任务“{{ task.title }}”当前负责人工号：<span class="ca-mono">{{ task.assigned_staff_id || '待分派' }}</span>，
        第 {{ task.version }} 版。
      </span>
      <CaHelpTip label="改派护理任务说明" text="新负责人必须是该病区具备护理执行资格的护士。" />
    </div>
    <div v-if="formError" class="ca-dialog-error" role="alert">{{ formError }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitAssign">
      <el-form-item label="新负责人工号（必填）" required>
        <el-input v-model="form.assigned_staff_id" maxlength="64" placeholder="例如 CARE_DEMO_NURSE" :disabled="assigning" />
      </el-form-item>
      <el-form-item label="改派原因（必填）" required>
        <el-input v-model="form.reason" maxlength="500" placeholder="例如 调整当班责任护士" :disabled="assigning" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="assigning" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="assigning" @click="submitAssign">确认改派</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { assignDoctorNursingTask } from '@/api/inpatient'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  task: { type: Object, default: null },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'updated'])

const assigning = ref(false)
const formError = ref('')
const form = reactive({ assigned_staff_id: '', reason: '' })

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

async function submitAssign() {
  if (assigning.value || !props.task) return
  formError.value = ''
  if (props.disabled) {
    formError.value = '当前住院记录已关闭或不在院，不能改派护理任务'
    return
  }
  const staffId = form.assigned_staff_id.trim()
  if (!staffId) {
    formError.value = '请填写新负责人工号'
    return
  }
  if (!form.reason.trim()) {
    formError.value = '请填写改派原因'
    return
  }
  assigning.value = true
  try {
    const data = await assignDoctorNursingTask(props.task.task_id, {
      assigned_staff_id: staffId,
      expected_version: props.task.version,
      reason: form.reason.trim()
    })
    ElMessage.success('护理任务已改派')
    visible.value = false
    emit('updated', data?.task || null)
  } catch (failure) {
    formError.value = failure?.message || '改派护理任务失败'
  } finally {
    assigning.value = false
  }
}

watch(
  () => props.modelValue,
  (isVisible) => {
    if (!isVisible) return
    form.assigned_staff_id = props.task?.assigned_staff_id || ''
    form.reason = ''
    formError.value = ''
  }
)
</script>
