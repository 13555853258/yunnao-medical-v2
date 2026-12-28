<template>
  <el-dialog
    :model-value="modelValue"
    title="输血状态转换"
    width="680px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div v-if="target" class="ca-dialog-tip">
      {{ bloodProductTypeLabel(dataOf.product_type) }} × {{ dataOf.quantity || '—' }} ·
      记录编号 <span class="ca-mono">{{ target.record_id }}</span> ·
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

        <template v-if="form.action === 'CROSSMATCH'">
          <el-form-item label="配血结果（必填）" required class="sp-grid-full">
            <el-input v-model="form.crossmatch_result" maxlength="64" placeholder="例如 主侧相容 / 次侧相容" :disabled="submitting" />
          </el-form-item>
        </template>

        <template v-if="form.action === 'ISSUE'">
          <el-form-item label="血袋编号（必填）" required>
            <el-input v-model="form.blood_bag_no" maxlength="128" placeholder="例如 BB-20261227-001" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="发血量（可选，正整数）">
            <el-input-number v-model="form.quantity" :min="1" :max="100" style="width: 100%" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="血液有效期（必填）" required class="sp-grid-full">
            <el-date-picker v-model="form.product_expiry" type="datetime" placeholder="选择有效期" style="width: 100%" :disabled="submitting" />
          </el-form-item>
        </template>

        <template v-if="form.action === 'START'">
          <el-form-item label="独立第二执行者医生工号（必填）" required class="sp-grid-full">
            <el-input v-model="form.secondary_actor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="submitting" />
          </el-form-item>
        </template>

        <template v-if="form.action === 'DISCARD'">
          <el-form-item label="血袋处置方式（必填）" required>
            <el-input v-model="form.disposition" maxlength="500" placeholder="例如 已输注完毕空袋回收" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="退回/废弃容量 ml（必填，正数）" required>
            <el-input-number v-model="form.returned_volume" :min="1" :max="10000" style="width: 100%" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="独立第二执行者医生工号（必填）" required class="sp-grid-full">
            <el-input v-model="form.secondary_actor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="submitting" />
          </el-form-item>
        </template>

        <template v-if="form.action === 'REACTION'">
          <el-form-item label="反应描述（必填）" required class="sp-grid-full">
            <el-input v-model="form.reaction_description" type="textarea" :rows="3" maxlength="4000" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="立即处理措施（必填）" required class="sp-grid-full">
            <el-input v-model="form.reaction_action" type="textarea" :rows="2" maxlength="2000" :disabled="submitting" />
          </el-form-item>
        </template>

        <template v-if="form.action === 'COMPLETE'">
          <el-form-item label="输注结果（必填）" required class="sp-grid-full">
            <el-input v-model="form.infusion_result" maxlength="500" placeholder="例如 输注顺利，无不良反应" :disabled="submitting" />
          </el-form-item>
        </template>
      </div>
      <div v-if="form.action === 'START'" class="ca-dialog-tip">
        开始输注需要该输血申请存在已完成的独立双人输血核对记录，且核对血袋号与已发血袋号一致。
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
import { transitionDoctorTransfusion } from '@/api/inpatient'
import {
  INPATIENT_RECORD_STATUS_LABELS,
  TRANSFUSION_ACTIONS,
  TRANSFUSION_ACTION_LABELS,
  labelOf,
  recordDataOf,
  specialtyActionOptions,
  toEpochMs
} from '@/utils/caseAssistant'
import { bloodProductTypeLabel } from '@/utils/specialtyLabels'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  target: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'submitted', 'conflict'])

const submitting = ref(false)
const error = ref('')
const form = reactive({
  action: '',
  reason: '',
  crossmatch_result: '',
  blood_bag_no: '',
  quantity: 1,
  product_expiry: null,
  secondary_actor_id: '',
  disposition: '',
  returned_volume: 1,
  reaction_description: '',
  reaction_action: '',
  infusion_result: ''
})

const dataOf = computed(() => recordDataOf(props.target))
const actions = computed(() => specialtyActionOptions(TRANSFUSION_ACTIONS, props.target))

function actionLabel(action) {
  return TRANSFUSION_ACTION_LABELS[action] || action
}

watch(() => props.modelValue, (visible) => {
  if (!visible || !props.target) return
  Object.assign(form, {
    action: actions.value[0] || '',
    reason: '',
    crossmatch_result: '',
    blood_bag_no: '',
    quantity: dataOf.value.quantity || 1,
    product_expiry: null,
    secondary_actor_id: '',
    disposition: '',
    returned_volume: 1,
    reaction_description: '',
    reaction_action: '',
    infusion_result: ''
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
  const data = {}
  const payload = {
    action,
    reason: form.reason.trim(),
    expected_version: props.target.version
  }
  if (action === 'CROSSMATCH') {
    if (!form.crossmatch_result.trim()) {
      error.value = '请填写配血结果'
      return null
    }
    data.crossmatch_result = form.crossmatch_result.trim()
  }
  if (action === 'ISSUE') {
    if (!form.blood_bag_no.trim()) {
      error.value = '请填写血袋编号'
      return null
    }
    const expiry = toEpochMs(form.product_expiry)
    if (!expiry) {
      error.value = '请选择血液有效期'
      return null
    }
    payload.blood_bag_no = form.blood_bag_no.trim()
    if (Number(form.quantity) > 0) payload.quantity = Number(form.quantity)
    data.product_expiry = new Date(expiry).toISOString()
  }
  if (action === 'START' || action === 'DISCARD') {
    if (!form.secondary_actor_id.trim()) {
      error.value = `${actionLabel(action)}必须填写独立第二执行者医生工号`
      return null
    }
    payload.secondary_actor_id = form.secondary_actor_id.trim()
    if (action === 'START' && dataOf.value.blood_bag_no) {
      payload.blood_bag_no = dataOf.value.blood_bag_no
    }
  }
  if (action === 'DISCARD') {
    const volume = Number(form.returned_volume)
    if (!form.disposition.trim()) {
      error.value = '请填写血袋处置方式'
      return null
    }
    if (!Number.isFinite(volume) || volume <= 0) {
      error.value = '退回/废弃容量必须大于 0'
      return null
    }
    data.disposition = form.disposition.trim()
    data.returned_or_wasted_volume_ml = volume
  }
  if (action === 'REACTION') {
    if (!form.reaction_description.trim() || !form.reaction_action.trim()) {
      error.value = '上报输血反应必须填写反应描述和立即处理措施'
      return null
    }
    data.reaction_description = form.reaction_description.trim()
    data.reaction_action = form.reaction_action.trim()
  }
  if (action === 'COMPLETE') {
    if (!form.infusion_result.trim()) {
      error.value = '请填写输注结果'
      return null
    }
    data.infusion_result = form.infusion_result.trim()
  }
  if (Object.keys(data).length > 0) payload.data_json = JSON.stringify(data)
  submitting.value = true
  try {
    await transitionDoctorTransfusion(props.target.record_id, payload)
    emit('update:modelValue', false)
    ElMessage.success(`已执行：${actionLabel(action)}`)
    emit('submitted')
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      error.value = '输血申请版本已变化，已刷新最新列表；请关闭后重新打开核对最新状态与版本。'
      emit('conflict')
    } else {
      error.value = failure?.message || '执行输血状态转换失败'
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
