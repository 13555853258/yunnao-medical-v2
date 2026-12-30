<template>
  <!-- 预留床位 -->
  <el-dialog
    :model-value="reserveVisible"
    title="预留床位"
    width="560px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:reserveVisible', $event)"
  >
    <div v-if="reserveTarget" class="ca-dialog-tip">
      预入院号 <span class="ca-mono">{{ reserveTarget.pre_admission_no }}</span> ·
      病区 {{ wardName(reserveTarget.preferred_ward_id) }} · 当前版本 v{{ reserveTarget.version }}
    </div>
    <div class="ca-dialog-help-row">
      <span class="ca-meta">说明</span>
      <CaHelpTip label="预留床位说明" text="仅显示目标病区当前空闲的床位。预留成功后状态变为“已预留床位”，需在有效期内确认入院。" />
    </div>
    <div v-if="reserveError" class="ca-dialog-error" role="alert">{{ reserveError }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="$emit('submit-reserve')">
      <el-form-item label="空闲床位（必填）" required>
        <el-select v-model="reserveForm.bed_id" placeholder="请选择空闲床位" style="width: 100%" :disabled="reserving">
          <el-option
            v-for="bed in reserveBeds"
            :key="bed.bed_id"
            :label="`${bed.room_no} 房 ${bed.bed_no} 床 · ${labelOf(GENDER_LABELS_MAP, bed.allowed_gender || 'ANY')}${bed.isolation_kind ? ' · ' + bed.isolation_kind : ''}${bed.demo ? ' · 演示' : ''}`"
            :value="bed.bed_id"
          />
        </el-select>
        <div v-if="reserveBeds.length === 0" class="ca-meta" style="margin-top: 4px">
          目标病区当前没有符合患者性别的空闲床位，可更换病区，或在「预入院与床位」的床位等待/清洁任务中处理。
        </div>
      </el-form-item>
      <el-form-item label="预留过期时间（可选，留空默认 24 小时，最长 7 天）">
        <el-date-picker
          v-model="reserveForm.expires_at"
          type="datetime"
          placeholder="可留空"
          style="width: 100%"
          :disabled="reserving"
          :disabled-date="disablePastDate"
        />
      </el-form-item>
      <el-form-item label="预留原因（必填）" required>
        <el-input v-model="reserveForm.reason" maxlength="500" :disabled="reserving" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="reserving" @click="$emit('update:reserveVisible', false)">取消</el-button>
      <el-button type="primary" :loading="reserving" @click="$emit('submit-reserve')">确认预留</el-button>
    </template>
  </el-dialog>

  <!-- 确认入院 -->
  <el-dialog
    :model-value="admitVisible"
    title="确认正式入院"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:admitVisible', $event)"
  >
    <div v-if="admitTarget" class="ca-dialog-tip">
      预入院号 <span class="ca-mono">{{ admitTarget.pre_admission_no }}</span> ·
      病区 {{ wardName(admitTarget.preferred_ward_id) }} ·
      床位 {{ admitBedText }} ·
      版本 v{{ admitTarget.version }}
    </div>
    <div class="ca-dialog-help-row">
      <span class="ca-meta">说明</span>
      <CaHelpTip label="确认正式入院说明" text="确认后将占用已预留床位，并生成住院号、入院记录与首次病程记录。" />
    </div>
    <div v-if="admitError" class="ca-dialog-error" role="alert">{{ admitError }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="$emit('submit-admit')">
      <div class="pre-grid">
        <el-form-item label="主治医生工号（必填）" required>
          <el-input v-model="admitForm.attending_doctor_id" maxlength="64" placeholder="例如 DOC_001" :disabled="admitting" />
        </el-form-item>
        <el-form-item label="责任护士组/护理单元（可选）">
          <el-input v-model="admitForm.responsible_nursing_resource" maxlength="128" placeholder="例如 病区责任护士组" :disabled="admitting" />
        </el-form-item>
        <el-form-item label="护理级别（必填）" required>
          <el-select v-model="admitForm.nursing_level" filterable default-first-option style="width: 100%" :disabled="admitting">
            <el-option
              v-for="code in NURSING_LEVEL_CODES"
              :key="code"
              :label="NURSING_LEVEL_LABELS[code] || code"
              :value="code"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="病情等级（必填）" required>
          <el-select v-model="admitForm.condition_level" filterable allow-create default-first-option style="width: 100%" :disabled="admitting">
            <el-option v-for="item in CONDITION_LEVEL_OPTIONS" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="主诉（必填）" required class="pre-grid-full">
          <el-input v-model="admitForm.chief_complaint" maxlength="2000" placeholder="例如 发热 2 天" :disabled="admitting" />
        </el-form-item>
        <el-form-item label="入院诊断（必填）" required class="pre-grid-full">
          <el-input v-model="admitForm.admission_diagnosis" maxlength="1000" placeholder="例如 发热待查" :disabled="admitting" />
        </el-form-item>
        <el-form-item label="入院生效时间（可选，默认当前时间）">
          <el-date-picker v-model="admitForm.effective_admitted_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="admitting" />
        </el-form-item>
        <el-form-item label="确认原因（必填）" required>
          <el-input v-model="admitForm.reason" maxlength="500" :disabled="admitting" />
        </el-form-item>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="admitting" @click="$emit('update:admitVisible', false)">取消</el-button>
      <el-button type="primary" :loading="admitting" @click="$emit('submit-admit')">确认入院</el-button>
    </template>
  </el-dialog>

  <!-- 取消预入院 -->
  <el-dialog
    :model-value="cancelVisible"
    title="取消预入院"
    width="500px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:cancelVisible', $event)"
  >
    <div v-if="cancelTarget" class="ca-dialog-tip">
      取消预入院 <span class="ca-mono">{{ cancelTarget.pre_admission_no }}</span> 会同时释放已预留床位；已正式入院的记录不能取消。
    </div>
    <div v-if="cancelError" class="ca-dialog-error" role="alert">{{ cancelError }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="$emit('submit-cancel')">
      <el-form-item label="取消原因（必填）" required>
        <el-input v-model="cancelForm.reason" maxlength="500" placeholder="例如 患者暂缓入院" :disabled="cancelling" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="cancelling" @click="$emit('update:cancelVisible', false)">暂不取消</el-button>
      <el-button type="danger" :loading="cancelling" @click="$emit('submit-cancel')">确认取消</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed } from 'vue'
import {
  CONDITION_LEVEL_OPTIONS,
  GENDER_LABELS_MAP,
  NURSING_LEVEL_CODES,
  NURSING_LEVEL_LABELS,
  labelOf
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  wards: { type: Array, default: () => [] },
  bedName: { type: [Function, String], default: null },
  reserveVisible: { type: Boolean, default: false },
  reserveTarget: { type: Object, default: null },
  reserveForm: { type: Object, required: true },
  reserveBeds: { type: Array, default: () => [] },
  reserving: { type: Boolean, default: false },
  reserveError: { type: String, default: '' },
  admitVisible: { type: Boolean, default: false },
  admitTarget: { type: Object, default: null },
  admitForm: { type: Object, required: true },
  admitting: { type: Boolean, default: false },
  admitError: { type: String, default: '' },
  cancelVisible: { type: Boolean, default: false },
  cancelTarget: { type: Object, default: null },
  cancelForm: { type: Object, required: true },
  cancelling: { type: Boolean, default: false },
  cancelError: { type: String, default: '' }
})

function wardName(wardId) {
  const ward = props.wards.find((item) => item.ward_id === wardId)
  return ward ? ward.name : (wardId || '—')
}

const admitBedText = computed(() => {
  const bedId = props.admitTarget?.reserved_bed_id || props.admitTarget?.preferred_bed_id
  if (!bedId) return '—'
  if (typeof props.bedName === 'function') {
    const label = props.bedName(bedId)
    if (label) return label
  } else if (typeof props.bedName === 'string' && props.bedName.trim()) {
    return props.bedName.trim()
  }
  return bedId
})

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
