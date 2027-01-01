<template>
  <el-dialog
    :model-value="modelValue"
    title="新建住院临床记录"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-help-row">
      <span class="ca-meta">说明</span>
      <CaHelpTip
        label="新建住院临床记录说明"
        text="临床记录由医生录入，后续操作按规范流程逐步推进。医嘱套餐、口头医嘱、手术/输血/抢救、MDT 等专用流程请使用对应专用入口；危急值、安全事件、隔离、不良事件与职业暴露可在此登记，并按规定确认、升级、解决或关闭。"
      />
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="$emit('submit')">
      <div class="rec-grid">
        <el-form-item label="记录类型（必填）" required>
          <el-select
            :model-value="type"
            style="width: 100%"
            :disabled="creating"
            @update:model-value="$emit('update:type', $event)"
          >
            <el-option
              v-for="item in createTypes"
              :key="item"
              :label="INPATIENT_RECORD_TYPE_LABELS[item] || '其他记录'"
              :value="item"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="优先级（必填）" required>
          <el-select v-model="form.priority" style="width: 100%" :disabled="creating">
            <el-option
              v-for="value in INPATIENT_PRIORITY_OPTIONS"
              :key="value"
              :label="PRIORITY_LABELS[value] || '普通'"
              :value="value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="生效时间（可选，默认当前时间）">
          <el-date-picker v-model="form.effective_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="creating" />
        </el-form-item>

        <template v-if="type === 'ORDER'">
          <el-form-item label="医嘱类型（必填）" required>
            <el-select v-model="form.order_kind" style="width: 100%" :disabled="creating">
              <el-option label="长期医嘱" value="LONG_TERM" />
              <el-option label="临时医嘱" value="TEMPORARY" />
            </el-select>
          </el-form-item>
          <el-form-item label="医嘱内容（必填）" required class="rec-grid-full">
            <el-input v-model="form.content" type="textarea" :rows="3" maxlength="2000" placeholder="例如 低盐低脂饮食；监测血压 q4h" :disabled="creating" />
          </el-form-item>
        </template>

        <template v-else-if="type === 'MEDICATION_ORDER'">
          <el-form-item label="药品名称（必填，需在药房目录中）" required class="rec-grid-full">
            <el-input v-model="form.drug_name" maxlength="128" placeholder="例如 阿莫西林胶囊" :disabled="creating" />
          </el-form-item>
          <el-form-item label="单次剂量（必填，含正数）" required>
            <el-input v-model="form.dose" maxlength="64" placeholder="例如 0.5 g" :disabled="creating" />
          </el-form-item>
          <el-form-item label="给药途径（必填）" required>
            <el-select v-model="form.route" filterable allow-create default-first-option style="width: 100%" :disabled="creating">
              <el-option v-for="item in ROUTE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="频次（必填）" required>
            <el-input v-model="form.frequency" maxlength="64" placeholder="例如 bid / q8h / qd" :disabled="creating" />
          </el-form-item>
          <el-form-item label="盒数（1–1000）" required>
            <el-input-number v-model="form.boxes" :min="1" :max="1000" :disabled="creating" style="width: 100%" />
          </el-form-item>
        </template>

        <template v-else-if="type === 'CLINICAL_REQUEST'">
          <el-form-item label="申请类别（必填）" required>
            <el-select v-model="form.request_kind" style="width: 100%" :disabled="creating">
              <el-option v-for="item in GENERAL_CLINICAL_REQUEST_KINDS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
            <div class="ca-meta" style="margin-top: 4px">通用入口仅支持检验/影像申请；手术、输血、会诊请使用对应专科面板。</div>
          </el-form-item>
          <el-form-item
            v-if="form.request_kind === 'IMAGING'"
            label="检查项目目录（建议选择）"
            class="rec-grid-full"
          >
            <el-select
              v-model="form.exam_item_id"
              filterable
              clearable
              placeholder="从检查项目目录选择，便于检查调度与检验工作台同步"
              style="width: 100%"
              :loading="examCatalogLoading"
              :disabled="creating"
              @change="$emit('exam-item-change', $event)"
            >
              <el-option
                v-for="item in examCatalog"
                :key="item.code"
                :label="`${item.name}（${item.code}）${item.price_cents != null ? ' · ￥' + (Number(item.price_cents) / 100).toFixed(2) : ''}`"
                :value="item.code"
              />
            </el-select>
            <div v-if="examCatalogError" class="ca-meta" style="margin-top: 4px">
              {{ examCatalogError }}
              <el-button link type="primary" size="small" :disabled="examCatalogLoading" @click="$emit('retry-catalog')">重试</el-button>
            </div>
            <div v-else class="ca-meta" style="margin-top: 4px">
              选择目录项目后会写入检查项目编码（exam_item_id）与名称，用于检查排程同步与检验端显示；目录不可用时可在下方手工填写项目名称。
            </div>
          </el-form-item>
          <el-form-item
            v-if="form.request_kind === 'IMAGING'"
            label="检查项目名称（目录不可用时手填，可选）"
            class="rec-grid-full"
          >
            <el-input
              v-model="form.exam_name"
              maxlength="120"
              placeholder="例如 胸部 CT 平扫"
              :disabled="creating || Boolean(form.exam_item_id)"
            />
          </el-form-item>
          <el-form-item label="申请项目（可选，每行或逗号分隔）">
            <el-input v-model="form.items" type="textarea" :rows="2" placeholder="例如 血常规、C反应蛋白" :disabled="creating" />
            <div class="ca-meta" style="margin-top: 4px">
              {{ form.request_kind === 'LAB' ? '检验项目清单会作为检验端工作台的显示名称（exam_name）。' : '可补充具体部位或说明。' }}
            </div>
          </el-form-item>
          <el-form-item label="申请内容摘要（必填）" required class="rec-grid-full">
            <el-input v-model="form.summary" maxlength="2000" placeholder="例如 发热待查，申请胸部 CT 平扫" :disabled="creating" />
          </el-form-item>
          <el-form-item label="临床指征（可选）" class="rec-grid-full">
            <el-input v-model="form.indication" maxlength="2000" :disabled="creating" />
          </el-form-item>
        </template>

        <template v-else-if="type === 'INFORMED_CONSENT'">
          <el-form-item label="知情同意类型（必填）" required>
            <el-select v-model="form.consent_type" style="width: 100%" :disabled="creating">
              <el-option v-for="item in INFORMED_CONSENT_TYPES" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </el-form-item>
          <el-form-item :label="form.consent_type === 'TREATMENT_REFUSAL' ? '操作编码（拒绝治疗可留空）' : '操作/手术编码（必填）'" :required="form.consent_type !== 'TREATMENT_REFUSAL'">
            <el-input v-model="form.procedure_code" maxlength="64" placeholder="请输入操作或手术编码" :disabled="creating" />
          </el-form-item>
          <el-form-item label="标题（必填）" required class="rec-grid-full">
            <el-input v-model="form.title" maxlength="128" :disabled="creating" />
          </el-form-item>
          <el-form-item label="告知内容（必填）" required class="rec-grid-full">
            <el-input v-model="form.statement" type="textarea" :rows="2" maxlength="20000" :disabled="creating" />
          </el-form-item>
          <el-form-item label="风险说明（必填）" required class="rec-grid-full">
            <el-input v-model="form.risks" type="textarea" :rows="2" maxlength="10000" :disabled="creating" />
          </el-form-item>
          <el-form-item label="替代方案（必填）" required class="rec-grid-full">
            <el-input v-model="form.alternatives" type="textarea" :rows="2" maxlength="10000" :disabled="creating" />
          </el-form-item>
        </template>

        <template v-else-if="type === 'PATIENT_CONFIRMATION'">
          <el-form-item label="确认项标题（必填）" required class="rec-grid-full">
            <el-input v-model="form.title" maxlength="128" placeholder="例如 入院须知确认" :disabled="creating" />
          </el-form-item>
          <el-form-item label="需患者确认的内容（必填）" required class="rec-grid-full">
            <el-input v-model="form.statement" type="textarea" :rows="4" maxlength="4000" :disabled="creating" />
          </el-form-item>
        </template>

        <template v-else-if="type === 'FOLLOW_UP'">
          <el-form-item label="随访标题（必填）" required>
            <el-input v-model="form.title" maxlength="128" placeholder="例如 出院后 7 天复诊" :disabled="creating" />
          </el-form-item>
          <el-form-item label="计划随访时间（可选）">
            <el-date-picker v-model="form.follow_up_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="随访计划（必填）" required class="rec-grid-full">
            <el-input v-model="form.plan" type="textarea" :rows="3" maxlength="2000" :disabled="creating" />
          </el-form-item>
        </template>

        <template v-else-if="type === 'CRITICAL_VALUE'">
          <el-form-item label="危急值标题（必填）" required class="rec-grid-full">
            <el-input v-model="form.title" maxlength="128" placeholder="例如 血钾 6.8 mmol/L 危急值" :disabled="creating" />
          </el-form-item>
          <el-form-item label="危急值结果/说明（必填）" required class="rec-grid-full">
            <el-input v-model="form.summary" type="textarea" :rows="3" maxlength="2000" :disabled="creating" />
          </el-form-item>
        </template>

        <template v-else-if="type === 'SAFETY_EVENT'">
          <el-form-item label="安全事件标题（必填）" required class="rec-grid-full">
            <el-input v-model="form.title" maxlength="128" placeholder="例如 病区跌倒事件" :disabled="creating" />
          </el-form-item>
          <el-form-item label="事件说明（必填）" required class="rec-grid-full">
            <el-input v-model="form.summary" type="textarea" :rows="3" maxlength="2000" :disabled="creating" />
          </el-form-item>
        </template>

        <template v-else-if="type === 'ISOLATION'">
          <el-form-item label="隔离类型标题（必填）" required class="rec-grid-full">
            <el-input v-model="form.title" maxlength="128" placeholder="例如 接触隔离" :disabled="creating" />
          </el-form-item>
          <el-form-item label="隔离要求/措施（必填）" required class="rec-grid-full">
            <el-input v-model="form.summary" type="textarea" :rows="3" maxlength="2000" :disabled="creating" />
          </el-form-item>
        </template>

        <template v-else-if="type === 'ADVERSE_EVENT' || type === 'OCCUPATIONAL_EXPOSURE'">
          <el-form-item label="事件类别（必填）" required>
            <el-input v-model="form.incident_category" maxlength="128" :placeholder="type === 'OCCUPATIONAL_EXPOSURE' ? '例如 针刺伤' : '例如 给药错误'" :disabled="creating" />
          </el-form-item>
          <el-form-item label="严重程度（必填）" required>
            <el-select v-model="form.incident_severity" style="width: 100%" :disabled="creating">
              <el-option label="轻度" value="MILD" />
              <el-option label="中度" value="MODERATE" />
              <el-option label="重度" value="SEVERE" />
              <el-option label="极危" value="CRITICAL" />
            </el-select>
          </el-form-item>
          <el-form-item label="事件描述（必填）" required class="rec-grid-full">
            <el-input v-model="form.description" type="textarea" :rows="3" maxlength="2000" :disabled="creating" />
          </el-form-item>
          <el-form-item label="立即处理措施（必填）" required class="rec-grid-full">
            <el-input v-model="form.immediate_action" type="textarea" :rows="2" maxlength="2000" :disabled="creating" />
          </el-form-item>
          <el-form-item label="发生时间（必填）" required>
            <el-date-picker v-model="form.occurred_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="发现时间（必填）" required>
            <el-date-picker v-model="form.discovered_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="creating" />
          </el-form-item>
        </template>

        <el-form-item label="补充说明（可选）" class="rec-grid-full">
          <el-input v-model="form.notes" type="textarea" :rows="2" maxlength="1000" :disabled="creating" />
        </el-form-item>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="creating" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="creating" @click="$emit('submit')">
        创建{{ INPATIENT_RECORD_TYPE_LABELS[type] || '记录' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { CLINICAL_CREATE_TYPES } from '../useClinicalRecords'
import CaHelpTip from './CaHelpTip.vue'
import {
  GENERAL_CLINICAL_REQUEST_KINDS,
  INFORMED_CONSENT_TYPES,
  INPATIENT_PRIORITY_OPTIONS,
  INPATIENT_RECORD_TYPE_LABELS,
  PRIORITY_LABELS
} from '@/utils/caseAssistant'

defineProps({
  modelValue: { type: Boolean, default: false },
  type: { type: String, default: 'ORDER' },
  form: { type: Object, required: true },
  creating: { type: Boolean, default: false },
  error: { type: String, default: '' },
  examCatalog: { type: Array, default: () => [] },
  examCatalogLoading: { type: Boolean, default: false },
  examCatalogError: { type: String, default: '' }
})
defineEmits(['update:modelValue', 'update:type', 'exam-item-change', 'retry-catalog', 'submit'])

const createTypes = CLINICAL_CREATE_TYPES
const ROUTE_OPTIONS = [
  { value: 'PO', label: '口服' },
  { value: 'IV', label: '静脉注射' },
  { value: 'IM', label: '肌内注射' },
  { value: 'SC', label: '皮下注射' },
  { value: 'IH', label: '吸入' },
  { value: 'INHALED', label: '雾化吸入' },
  { value: 'TOPICAL', label: '外用' },
  { value: 'RECTAL', label: '直肠给药' },
  { value: 'SL', label: '舌下含服' },
  { value: 'OTHER', label: '其他' }
]
</script>

<style scoped>
.rec-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.rec-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .rec-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
