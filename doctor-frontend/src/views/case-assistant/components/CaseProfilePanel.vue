<template>
  <div class="ca-profile-panel">
    <div class="ca-kv-grid">
      <div class="ca-kv">
        <span class="ca-kv-label">患者编号</span>
        <div class="ca-kv-value"><span class="ca-mono">{{ caseData.patient_id }}</span></div>
      </div>
      <div class="ca-kv">
        <span class="ca-kv-label">病案号</span>
        <div class="ca-kv-value"><span class="ca-mono">{{ caseData.case_no }}</span></div>
      </div>
      <div
        v-for="field in fields"
        :key="field"
        class="ca-kv"
        :class="{ 'ca-kv-full': longFields.includes(field) }"
      >
        <span class="ca-kv-label">{{ CASE_FIELD_LABELS[field] || field }}</span>
        <div class="ca-kv-value">
          <span :class="{ 'ca-pre': longFields.includes(field) }">
            {{ profileValueText(caseData.profile, caseData.field_states, field) }}
          </span>
          <span v-if="caseData.field_states?.[field]" class="ca-tags">
            <el-tag
              size="small"
              effect="plain"
              :type="FIELD_STATE_TONES[caseData.field_states[field]] || 'info'"
            >{{ profileFieldState(caseData.field_states[field]) }}</el-tag>
          </span>
        </div>
      </div>
    </div>
    <CaHelpTip
      class="ca-profile-help"
      label="病案资料字段状态说明"
      text="“来源未提供”“读取失败”“未记录”都表示不知道患者是否过敏或有无既往史，不能当作“无”。只有字段状态为“明确为无”或明确填写了内容时才可作为临床依据。"
    />
  </div>
</template>

<script setup>
import {
  CASE_FIELD_LABELS,
  CASE_FIELD_ORDER,
  CASE_LONG_TEXT_FIELDS,
  FIELD_STATE_TONES,
  profileFieldState,
  profileValueText
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

defineProps({
  caseData: { type: Object, required: true }
})

const fields = CASE_FIELD_ORDER
const longFields = CASE_LONG_TEXT_FIELDS
</script>

<style scoped>
.ca-profile-panel { position: relative; padding-right: 28px; }
.ca-profile-help { position: absolute; top: 8px; right: 0; }
</style>
