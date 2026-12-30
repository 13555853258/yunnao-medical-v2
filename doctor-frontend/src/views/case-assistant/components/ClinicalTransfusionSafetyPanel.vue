<template>
  <div class="blood-safety">
    <div class="ca-section-title">输血核对（独立双人）</div>
    <div class="ca-toolbar">
      <el-button size="small" type="primary" :disabled="disabled || selectableTransfusions.length === 0" @click="openCreate">登记输血核对</el-button>
      <el-button size="small" :loading="checksLoading" @click="loadChecks">刷新</el-button>
      <span class="ca-meta">核对记录 {{ visibleChecks.length }} 条</span>
      <CaHelpTip class="ca-help-toolbar-end" label="输血核对说明" text="输血核对仅可绑定已发血且已填写血袋编号的输血申请；完成核对必须由独立第二执行者操作，血袋编号锁定为绑定申请发血记录中的血袋编号。开始输注前系统会校验核对记录与血袋号一致。" />
    </div>
    <div v-if="selectableTransfusions.length === 0" class="ca-meta">
      当前暂无可登记核对的输血申请：请先完成输血申请发血并取得血袋编号。
    </div>
    <div v-if="checksError" class="ca-error" role="alert">{{ checksError }}</div>
    <el-table v-loading="checksLoading" :data="visibleChecks" empty-text="暂无输血核对记录">
      <el-table-column label="绑定输血申请" min-width="220">
        <template #default="{ row }">
          <div>{{ transfusionLabel(row.source_id) }}</div>
          <div class="ca-meta">核对单 <span class="ca-mono">{{ row.record_id }}</span></div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 版本" min-width="120">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">v{{ row.version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="核对内容" min-width="300">
        <template #default="{ row }">
          <div class="ca-meta">
            患者 {{ dataOf(row).patient_confirmed ? '✓' : '—' }} ·
            配血 {{ dataOf(row).crossmatch_confirmed ? '✓' : '—' }} ·
            血袋 {{ dataOf(row).blood_bag_confirmed ? '✓' : '—' }} ·
            有效期 {{ dataOf(row).expiry_confirmed ? '✓' : '—' }}
          </div>
          <div class="ca-meta">
            血袋号 <span class="ca-mono">{{ dataOf(row).blood_bag_no || '—' }}</span> ·
            双人签名工号 {{ dataOf(row).primary_actor_id || '—' }} / {{ dataOf(row).secondary_actor_id || '—' }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="120" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'PENDING'"
            size="small"
            type="primary"
            link
            :disabled="disabled"
            @click="openComplete(row)"
          >完成核对</el-button>
          <span v-else class="ca-meta">只读</span>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="createVisible" title="登记输血核对" width="600px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="登记输血核对说明" text="登记后核对单状态为待处理，需再填写四项确认、血袋号与独立第二执行者完成核对。" />
      </div>
      <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <el-form-item label="绑定输血申请（必填）" required>
          <el-select v-model="createForm.transfusion_record_id" style="width: 100%" :disabled="creating">
            <el-option
              v-for="item in selectableTransfusions"
              :key="item.record_id"
              :label="transfusionLabel(item.record_id)"
              :value="item.record_id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="备注（可选）">
          <el-input v-model="createForm.note" type="textarea" :rows="2" maxlength="500" :disabled="creating" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">登记核对单</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="completeVisible" title="完成输血核对" width="640px" :close-on-click-modal="false">
      <div v-if="completeTarget" class="ca-dialog-tip">
        核对单 <span class="ca-mono">{{ completeTarget.record_id }}</span> · 绑定输血申请 {{ transfusionLabel(completeTarget.source_id) }} · v{{ completeTarget.version }}
      </div>
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="完成输血核对说明" text="血袋号锁定为绑定输血申请的发血记录，不能手工改写；不一致时开始输注将无法通过核对。" />
      </div>
      <div v-if="completeBagIssue" class="ca-warn">{{ completeBagIssue }}</div>
      <div v-if="completeError" class="ca-dialog-error" role="alert">{{ completeError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitComplete">
        <el-form-item label="血袋编号（绑定发血记录，只读）" required>
          <el-input
            v-model="completeForm.blood_bag_no"
            maxlength="128"
            placeholder="请先完成发血并取得血袋编号"
            :disabled="true"
          />
        </el-form-item>
        <el-form-item label="核对确认项（四项均需确认）" required>
          <el-checkbox v-model="completeForm.patient_confirmed" :disabled="completing">患者身份已确认</el-checkbox>
          <el-checkbox v-model="completeForm.crossmatch_confirmed" :disabled="completing">交叉配血结果已确认</el-checkbox>
          <el-checkbox v-model="completeForm.blood_bag_confirmed" :disabled="completing">血袋信息已确认</el-checkbox>
          <el-checkbox v-model="completeForm.expiry_confirmed" :disabled="completing">血液有效期已确认</el-checkbox>
        </el-form-item>
        <el-form-item label="独立第二执行者医生工号（必填）" required>
          <el-input v-model="completeForm.secondary_actor_id" maxlength="64" placeholder="例如 DOC_002，不能与当前登录医生相同" :disabled="completing" />
        </el-form-item>
        <el-form-item label="核对原因（必填）" required>
          <el-input v-model="completeForm.reason" maxlength="500" placeholder="例如 输血前双人核对完成" :disabled="completing" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="completing" @click="completeVisible = false">取消</el-button>
        <el-button type="primary" :loading="completing" @click="submitComplete">确认完成核对</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { createDoctorRecord, transitionDoctorRecord } from '@/api/inpatient'
import {
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  labelOf,
  recordDataOf
} from '@/utils/caseAssistant'
import { bloodProductTypeLabel } from '@/utils/specialtyLabels'
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  encounter: { type: Object, required: true },
  transfusions: { type: Array, default: () => [] },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['refresh'])

const {
  records: checks, loading: checksLoading, error: checksError, load: loadChecks
} = useSpecialtyRecords({ encounter: props.encounter, resourceType: 'BLOOD_PRODUCT_CHECK' })

const transfusionIds = computed(() => new Set(props.transfusions.map((item) => item.record_id)))
const visibleChecks = computed(() => {
  if (transfusionIds.value.size === 0) return []
  return checks.value.filter((item) => transfusionIds.value.has(item.source_id))
})
// 仅已发血（ISSUED）且有血袋编号的输血申请可登记/完成核对，避免提前核对或核对无血袋号的申请。
const selectableTransfusions = computed(() => props.transfusions.filter((item) => (
  item.status === 'ISSUED' && Boolean(String(dataOf(item).blood_bag_no || '').trim())
)))

function dataOf(row) {
  return recordDataOf(row)
}

function transfusionLabel(recordId) {
  const matched = props.transfusions.find((item) => item.record_id === recordId)
  if (!matched) return '未知输血申请'
  const label = `${bloodProductTypeLabel(dataOf(matched).product_type)} × ${dataOf(matched).quantity || '—'}`
  return matched.business_no ? `${label}（${matched.business_no}）` : `${label}（记录编号 ${recordId}）`
}

// ---------------------------------------------------------------------------
// 登记核对单
// ---------------------------------------------------------------------------
const createVisible = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = reactive({ transfusion_record_id: '', note: '' })

function openCreate() {
  if (selectableTransfusions.value.length === 0) {
    ElMessage.warning('暂无可登记核对的输血申请，请先完成发血并取得血袋编号')
    return
  }
  createForm.transfusion_record_id = selectableTransfusions.value[0]?.record_id || ''
  createForm.note = ''
  createError.value = ''
  createVisible.value = true
}

function boundTransfusionBag(sourceId) {
  const matched = props.transfusions.find((item) => item.record_id === sourceId)
  if (!matched || matched.status !== 'ISSUED') return ''
  return String(dataOf(matched).blood_bag_no || '').trim()
}

async function submitCreate() {
  if (creating.value) return null
  createError.value = ''
  if (!createForm.transfusion_record_id) {
    createError.value = '请选择要绑定的输血申请'
    return null
  }
  const selectable = selectableTransfusions.value.some((item) => item.record_id === createForm.transfusion_record_id)
  if (!selectable) {
    createError.value = '仅已发血且已填写血袋编号的输血申请可登记核对'
    return null
  }
  creating.value = true
  try {
    await createDoctorRecord({
      resource_type: 'BLOOD_PRODUCT_CHECK',
      business_no: `BLOODCHK_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`.toUpperCase(),
      encounter_no: props.encounter.encounter_no,
      priority: 'NORMAL',
      source_type: 'CLINICAL_REQUEST',
      source_id: createForm.transfusion_record_id,
      data_json: JSON.stringify(createForm.note.trim() ? { note: createForm.note.trim() } : {})
    })
    createVisible.value = false
    ElMessage.success('已登记输血核对单')
    await loadChecks()
    emit('refresh')
    return true
  } catch (failure) {
    createError.value = failure?.message || '登记输血核对失败'
    return null
  } finally {
    creating.value = false
  }
}

// ---------------------------------------------------------------------------
// 完成核对单
// ---------------------------------------------------------------------------
const completeVisible = ref(false)
const completing = ref(false)
const completeError = ref('')
const completeTarget = ref(null)
const completeForm = reactive({
  blood_bag_no: '',
  patient_confirmed: false,
  crossmatch_confirmed: false,
  blood_bag_confirmed: false,
  expiry_confirmed: false,
  secondary_actor_id: '',
  reason: ''
})

const completeExpectedBag = computed(() => boundTransfusionBag(completeTarget.value?.source_id))
const completeBagIssue = computed(() => {
  if (!completeTarget.value) return ''
  if (!completeExpectedBag.value) return '绑定的输血申请尚未发血或缺少血袋编号，请先完成发血并取得血袋编号。'
  const typed = completeForm.blood_bag_no.trim()
  if (typed && typed !== completeExpectedBag.value) return '血袋编号与绑定输血申请的发血记录不一致，请先完成发血并取得血袋编号后核对。'
  return ''
})

function openComplete(row) {
  completeTarget.value = row
  Object.assign(completeForm, {
    blood_bag_no: boundTransfusionBag(row.source_id),
    patient_confirmed: false,
    crossmatch_confirmed: false,
    blood_bag_confirmed: false,
    expiry_confirmed: false,
    secondary_actor_id: '',
    reason: ''
  })
  completeError.value = ''
  completeVisible.value = true
}

async function submitComplete() {
  if (completing.value || !completeTarget.value) return null
  completeError.value = ''
  const form = completeForm
  const expectedBag = completeExpectedBag.value
  if (!expectedBag) {
    completeError.value = '绑定的输血申请尚未发血或缺少血袋编号，请先完成发血并取得血袋编号'
    return null
  }
  if (!form.blood_bag_no.trim()) {
    completeError.value = '血袋编号为空，请先完成发血并取得血袋编号'
    return null
  }
  if (form.blood_bag_no.trim() !== expectedBag) {
    completeError.value = '血袋编号与绑定输血申请的发血记录不一致，请先完成发血并取得血袋编号后核对'
    return null
  }
  if (!form.patient_confirmed || !form.crossmatch_confirmed || !form.blood_bag_confirmed || !form.expiry_confirmed) {
    completeError.value = '请完成全部四项输血核对确认（患者身份、交叉配血、血袋信息、有效期）'
    return null
  }
  if (!form.secondary_actor_id.trim()) {
    completeError.value = '请填写独立第二执行者医生工号'
    return null
  }
  if (!form.reason.trim()) {
    completeError.value = '请填写核对原因'
    return null
  }
  completing.value = true
  try {
    await transitionDoctorRecord(completeTarget.value.record_id, {
      action: 'COMPLETE',
      expected_version: completeTarget.value.version,
      reason: form.reason.trim(),
      secondary_actor_id: form.secondary_actor_id.trim(),
      data_json: JSON.stringify({
        blood_bag_no: expectedBag,
        patient_confirmed: true,
        crossmatch_confirmed: true,
        blood_bag_confirmed: true,
        expiry_confirmed: true
      })
    })
    completeVisible.value = false
    ElMessage.success('已完成输血核对')
    await loadChecks()
    emit('refresh')
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      completeError.value = '核对单版本已变化，已刷新列表；请关闭后重新打开最新核对单。'
      await loadChecks()
    } else {
      completeError.value = failure?.message || '完成输血核对失败'
    }
    return null
  } finally {
    completing.value = false
  }
}

onMounted(loadChecks)
</script>

<style scoped>
.blood-safety { margin-top: 22px; padding-top: 8px; border-top: 1px dashed #dfe3df; }
</style>
