<template>
  <el-dialog
    :model-value="modelValue"
    title="记录输血过程观察"
    width="640px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div v-if="target" class="ca-dialog-tip">
      记录编号 <span class="ca-mono">{{ target.record_id }}</span> · 血袋 {{ dataOf.blood_bag_no || '—' }} ·
      当前状态 {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, target.status) }} · v{{ target.version }}
    </div>
    <div class="ca-dialog-help-row">
      <span class="ca-meta">说明</span>
      <CaHelpTip label="记录输血过程观察说明" text="过程观察时间需晚于上一次记录，剩余血量不能大于上一次记录；生命体征需按 JSON 对象填写且不能为空。" />
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submit">
      <div class="sp-grid">
        <el-form-item label="观察时间（必填）" required>
          <el-date-picker v-model="form.observed_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="submitting" />
        </el-form-item>
        <el-form-item label="输注滴速 ml/min（必填，0–2000）" required>
          <el-input-number v-model="form.infusion_rate_ml_min" :min="0.1" :max="2000" :step="1" style="width: 100%" :disabled="submitting" />
        </el-form-item>
        <el-form-item label="剩余血量 ml（必填，0–10000）" required>
          <el-input-number v-model="form.remaining_volume_ml" :min="0" :max="10000" :step="1" style="width: 100%" :disabled="submitting" />
        </el-form-item>
        <el-form-item label="观察内容（必填）" required class="sp-grid-full">
          <el-input v-model="form.content" type="textarea" :rows="2" maxlength="1000" placeholder="例如 输注顺利，无寒战发热" :disabled="submitting" />
        </el-form-item>
        <el-form-item label="生命体征（必填，高级）" required class="sp-grid-full">
          <el-input v-model="form.vital_signs_json" type="textarea" :rows="2" placeholder='例如 {"hr":80,"bp":"120/80","spo2":98}' :disabled="submitting" />
          <div class="ca-meta">请按 JSON 对象格式填写生命体征，通常使用系统预填内容即可；例如心率、血压、血氧饱和度。</div>
        </el-form-item>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="submitting" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">保存过程记录</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { appendDoctorTransfusionProcess } from '@/api/inpatient'
import {
  INPATIENT_RECORD_STATUS_LABELS,
  labelOf,
  recordDataOf,
  toEpochMs
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  target: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'submitted', 'conflict'])

const submitting = ref(false)
const error = ref('')
const form = reactive({
  observed_at: null,
  infusion_rate_ml_min: 60,
  remaining_volume_ml: 0,
  content: '',
  vital_signs_json: '{"hr":80,"bp":"120/80","spo2":98}'
})

const dataOf = computed(() => recordDataOf(props.target))

watch(() => props.modelValue, (visible) => {
  if (!visible || !props.target) return
  const data = dataOf.value
  const entries = Array.isArray(data.process_entries) ? data.process_entries : []
  const previous = entries.length > 0 ? entries[entries.length - 1] : null
  const initialRemaining = Number(data.issued_quantity || data.quantity || 1) * 200
  Object.assign(form, {
    observed_at: new Date(),
    infusion_rate_ml_min: 60,
    remaining_volume_ml: previous ? Number(previous.remaining_volume_ml) : initialRemaining,
    content: '',
    vital_signs_json: '{"hr":80,"bp":"120/80","spo2":98}'
  })
  error.value = ''
})

async function submit() {
  if (submitting.value || !props.target) return null
  error.value = ''
  const observedAt = toEpochMs(form.observed_at)
  if (!observedAt || observedAt <= 0) {
    error.value = '请选择观察时间'
    return null
  }
  const rate = Number(form.infusion_rate_ml_min)
  if (!Number.isFinite(rate) || rate <= 0 || rate > 2000) {
    error.value = '输注滴速必须大于 0 且不超过 2000 ml/min'
    return null
  }
  const remaining = Number(form.remaining_volume_ml)
  if (!Number.isFinite(remaining) || remaining < 0 || remaining > 10000) {
    error.value = '剩余血量必须在 0–10000 ml 之间'
    return null
  }
  if (!form.content.trim()) {
    error.value = '请填写观察内容'
    return null
  }
  let vitalSigns = ''
  try {
    const parsed = JSON.parse(form.vital_signs_json.trim())
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length === 0) {
      throw new Error('empty')
    }
    vitalSigns = JSON.stringify(parsed)
  } catch {
    error.value = '生命体征格式不正确，请填写非空的 JSON 对象'
    return null
  }
  submitting.value = true
  try {
    await appendDoctorTransfusionProcess(props.target.record_id, {
      observed_at_ms: observedAt,
      infusion_rate_ml_min: rate,
      remaining_volume_ml: remaining,
      vital_signs_json: vitalSigns,
      content: form.content.trim(),
      expected_version: props.target.version
    })
    emit('update:modelValue', false)
    ElMessage.success('已记录输血过程观察')
    emit('submitted')
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      error.value = '输血记录版本已变化，已刷新最新列表；请关闭后重新打开再记录。'
      emit('conflict')
    } else {
      error.value = failure?.message || '记录输血过程失败'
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
