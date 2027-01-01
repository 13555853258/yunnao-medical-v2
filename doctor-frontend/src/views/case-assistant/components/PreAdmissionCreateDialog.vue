<template>
  <el-dialog
    :model-value="modelValue"
    title="新建预入院"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-help-row">
      <span class="ca-meta">说明</span>
      <CaHelpTip
        label="新建预入院说明"
        text="正式入院前需先登记预入院。选择床位后，登记时会为您预留该床位；不指定床位时进入所选病区的床位等待队列。预留过期时间可选，留空默认 24 小时，最长 7 天。"
      />
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="$emit('submit')">
      <div class="pre-grid">
        <el-form-item label="病案号（必填）" required>
          <el-input v-model="form.case_no" placeholder="例如 CASE_..." maxlength="64" :disabled="creating" />
        </el-form-item>
        <el-form-item label="入院来源（必填）" required>
          <el-select v-model="form.source" style="width: 100%" :disabled="creating">
            <el-option v-for="(label, value) in selectableSources" :key="value" :label="label" :value="value" />
          </el-select>
          <div class="ca-meta" style="margin-top: 4px">
            门诊来源需关联门诊就诊，请从门诊接诊发起；此处仅提供手工登记来源。
          </div>
        </el-form-item>
        <el-form-item label="目标病区（必填）" required>
          <el-select
            :model-value="form.ward_id"
            placeholder="请选择病区"
            style="width: 100%"
            :disabled="creating"
            @update:model-value="$emit('ward-change', $event)"
          >
            <el-option
              v-for="ward in enabledWards"
              :key="ward.ward_id"
              :label="`${ward.name}（${ward.department}）${ward.demo ? ' · 演示' : ''}`"
              :value="ward.ward_id"
            />
          </el-select>
          <div v-if="enabledWards.length === 0 && facilityLoaded" class="ca-meta" style="margin-top: 4px">
            当前没有可用病区，请先在「病区与床位管理」中创建或启用病区。
          </div>
        </el-form-item>
        <el-form-item label="科室（必填）" required>
          <el-input v-model="form.department" placeholder="选择病区后自动填充，可修改" maxlength="128" :disabled="creating" />
        </el-form-item>
        <el-form-item label="优先级别（必填）" required>
          <el-select v-model="form.priority" style="width: 100%" :disabled="creating">
            <el-option
              v-for="value in INPATIENT_PRIORITY_OPTIONS"
              :key="value"
              :label="PRIORITY_LABELS[value] || value"
              :value="value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="空闲床位（可选，不选则进入等待队列）">
          <el-select
            v-model="form.bed_id"
            clearable
            placeholder="不指定床位 / 选择空闲床位"
            style="width: 100%"
            :disabled="creating || !form.ward_id"
          >
            <el-option
              v-for="bed in wardBeds"
              :key="bed.bed_id"
              :label="bedLabel(bed)"
              :value="bed.bed_id"
            />
          </el-select>
          <div v-if="form.ward_id && wardBeds.length === 0" class="ca-meta" style="margin-top: 4px">
            该病区当前没有符合患者性别的空闲床位，可先不选床位，登记后进入等待队列。
          </div>
        </el-form-item>
        <el-form-item label="入院原因（必填）" required class="pre-grid-full">
          <el-input v-model="form.admission_reason" maxlength="1000" placeholder="例如 胸闷气促待查" :disabled="creating" />
        </el-form-item>
        <el-form-item label="初步诊断（可选）" class="pre-grid-full">
          <el-input v-model="form.preliminary_diagnosis" maxlength="1000" placeholder="例如 冠心病？" :disabled="creating" />
        </el-form-item>
        <el-form-item label="预计入院时间（可选）">
          <el-date-picker v-model="form.expected_admitted_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="creating" />
        </el-form-item>
        <el-form-item v-if="form.bed_id" label="床位预留过期时间（可选，默认 24 小时）">
          <el-date-picker
            v-model="form.reservation_expires_at"
            type="datetime"
            placeholder="可留空"
            style="width: 100%"
            :disabled="creating"
            :disabled-date="disablePastDate"
          />
        </el-form-item>
        <el-form-item label="注意事项（可选）" class="pre-grid-full">
          <el-input v-model="form.attention" type="textarea" :rows="2" maxlength="1000" placeholder="例如 需隔离、需备血等" :disabled="creating" />
        </el-form-item>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="creating" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="creating" @click="$emit('submit')">
        {{ form.bed_id ? '登记并预留床位' : '登记并进入等待队列' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed } from 'vue'
import {
  GENDER_LABELS_MAP,
  PRE_ADMISSION_SOURCE_LABELS,
  INPATIENT_PRIORITY_OPTIONS,
  PRIORITY_LABELS,
  bedAllowedForPatient,
  labelOf
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  form: { type: Object, required: true },
  wards: { type: Array, default: () => [] },
  beds: { type: Array, default: () => [] },
  patientGender: { type: String, default: '' },
  creating: { type: Boolean, default: false },
  error: { type: String, default: '' },
  facilityLoaded: { type: Boolean, default: true }
})

defineEmits(['update:modelValue', 'submit', 'ward-change'])

const enabledWards = computed(() => props.wards.filter((ward) => ward.enabled !== false))

// 后端要求门诊来源必须携带门诊就诊号；该手工登记表单不采集 source_encounter_id，
// 因此只提供 DIRECT / EMERGENCY / 转科 / 外院转入等可直接登记的来源。
const selectableSources = computed(() => {
  const entries = Object.entries(PRE_ADMISSION_SOURCE_LABELS).filter(([key]) => key !== 'OUTPATIENT')
  if (props.form?.source === 'OUTPATIENT') entries.push(['OUTPATIENT', PRE_ADMISSION_SOURCE_LABELS.OUTPATIENT])
  return Object.fromEntries(entries)
})

const wardBeds = computed(() =>
  props.beds.filter(
    (bed) =>
      bed.ward_id === props.form.ward_id &&
      bed.status === 'AVAILABLE' &&
      bedAllowedForPatient(bed, props.patientGender)
  )
)

function bedLabel(bed) {
  const gender = labelOf(GENDER_LABELS_MAP, bed.allowed_gender || 'ANY')
  const isolation = bed.isolation_kind ? ` · ${bed.isolation_kind}` : ''
  return `${bed.room_no} 房 ${bed.bed_no} 床 · ${gender}${isolation}${bed.demo ? ' · 演示' : ''}`
}

function disablePastDate(date) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return date.getTime() < today.getTime()
}
</script>

<style scoped>
.pre-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.pre-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .pre-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
