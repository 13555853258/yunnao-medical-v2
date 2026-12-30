<template>
  <div class="surg-safety">
    <div class="ca-section-title">手术安全核查与知情同意</div>
    <div class="ca-toolbar">
      <el-button size="small" type="primary" :disabled="disabled || selectableSurgeries.length === 0" @click="openCreate">登记安全核查</el-button>
      <el-button size="small" :loading="checksLoading || consentsLoading" @click="reload">刷新</el-button>
      <span class="ca-meta">已确认手术知情同意 {{ surgeryConsents.length }} 份 · 核查记录 {{ visibleChecks.length }} 条</span>
      <CaHelpTip class="ca-help-toolbar-end" label="手术安全核查说明" text="手术安全核查需绑定到具体手术申请；完成核查必须由独立第二执行者操作，且需关联已确认的手术知情同意记录。患者确认知情同意后，此处才会出现可选记录。" />
    </div>
    <div v-if="checksError || consentsError" class="ca-error" role="alert">{{ checksError || consentsError }}</div>
    <el-table v-loading="checksLoading" :data="visibleChecks" empty-text="暂无手术安全核查记录">
      <el-table-column label="绑定手术" min-width="210">
        <template #default="{ row }">
          <div>{{ surgeryLabel(row.source_id) }}</div>
          <div class="ca-meta">核查单 <span class="ca-mono">{{ row.record_id }}</span></div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 版本" min-width="130">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">v{{ row.version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="核查内容" min-width="280">
        <template #default="{ row }">
          <div class="ca-meta">
            身份 {{ dataOf(row).identity_confirmed ? '✓' : '—' }} ·
            部位 {{ dataOf(row).site_confirmed ? '✓' : '—' }} ·
            术式 {{ dataOf(row).procedure_confirmed ? '✓' : '—' }} ·
            麻醉 {{ dataOf(row).anesthesia_confirmed ? '✓' : '—' }}
          </div>
          <div class="ca-meta">
            知情同意记录 <span class="ca-mono">{{ dataOf(row).consent_record_id || '—' }}</span> ·
            双人签名工号 {{ dataOf(row).primary_actor_id || '—' }} / {{ dataOf(row).secondary_actor_id || '—' }}
          </div>
          <div v-if="dataOf(row).note" class="ca-meta">备注：{{ dataOf(row).note }}</div>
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
          >完成核查</el-button>
          <span v-else class="ca-meta">只读</span>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="createVisible" title="登记手术安全核查" width="600px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="登记手术安全核查说明" text="登记后核查单状态为待处理，需再填写四项确认、知情同意记录与独立第二执行者完成核查。" />
      </div>
      <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <el-form-item label="绑定手术申请（必填）" required>
          <el-select v-model="createForm.surgery_record_id" style="width: 100%" :disabled="creating">
            <el-option
              v-for="item in selectableSurgeries"
              :key="item.record_id"
              :label="surgeryLabel(item.record_id)"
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
        <el-button type="primary" :loading="creating" @click="submitCreate">登记核查单</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="completeVisible" title="完成手术安全核查" width="640px" :close-on-click-modal="false">
      <div v-if="completeTarget" class="ca-dialog-tip">
        核查单 <span class="ca-mono">{{ completeTarget.record_id }}</span> · 绑定手术 {{ surgeryLabel(completeTarget.source_id) }} · v{{ completeTarget.version }}
      </div>
      <div v-if="surgeryConsents.length === 0" class="ca-warn">
        当前住院记录尚无已确认的手术知情同意，无法完成手术安全核查；请先在临床记录中创建，并由患者在患者端确认。
      </div>
      <div v-else-if="surgeryConsents.length > 1" class="ca-warn">
        当前存在多份已确认手术知情同意，请逐份核对术式与手术编码是否与本台手术一致后手动选择，不会自动默认选中。
      </div>
      <div v-if="completeError" class="ca-dialog-error" role="alert">{{ completeError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitComplete">
        <el-form-item label="已确认的手术知情同意记录（必填）" required>
          <el-select v-model="completeForm.consent_record_id" style="width: 100%" :disabled="completing" placeholder="选择已确认的手术知情同意">
            <el-option
              v-for="item in surgeryConsents"
              :key="item.record_id"
              :label="`${item.record_id} · ${dataOf(item).title || '手术知情同意'} · 手术编码 ${dataOf(item).procedure_code || '未填'}`"
              :value="item.record_id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="核查确认项（四项均需确认）" required>
          <el-checkbox v-model="completeForm.identity_confirmed" :disabled="completing">患者身份已确认</el-checkbox>
          <el-checkbox v-model="completeForm.site_confirmed" :disabled="completing">手术部位/侧别已确认</el-checkbox>
          <el-checkbox v-model="completeForm.procedure_confirmed" :disabled="completing">手术方式已确认</el-checkbox>
          <el-checkbox v-model="completeForm.anesthesia_confirmed" :disabled="completing">麻醉方式已确认</el-checkbox>
        </el-form-item>
        <el-form-item label="独立第二执行者医生工号（必填）" required>
          <el-input v-model="completeForm.secondary_actor_id" maxlength="64" placeholder="例如 DOC_002，不能与当前登录医生相同" :disabled="completing" />
        </el-form-item>
        <el-form-item label="核查原因（必填）" required>
          <el-input v-model="completeForm.reason" maxlength="500" placeholder="例如 术前三方核查完成" :disabled="completing" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="completing" @click="completeVisible = false">取消</el-button>
        <el-button type="primary" :loading="completing" @click="submitComplete">确认完成核查</el-button>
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
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  encounter: { type: Object, required: true },
  surgeries: { type: Array, default: () => [] },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['refresh'])

const {
  records: checks, loading: checksLoading, error: checksError, load: loadChecks
} = useSpecialtyRecords({ encounter: props.encounter, resourceType: 'SURGERY_SAFETY_CHECK' })
const {
  records: consents, loading: consentsLoading, error: consentsError, load: loadConsents
} = useSpecialtyRecords({ encounter: props.encounter, resourceType: 'INFORMED_CONSENT' })

const surgeryIds = computed(() => new Set(props.surgeries.map((item) => item.record_id)))
const visibleChecks = computed(() => {
  if (surgeryIds.value.size === 0) return []
  return checks.value.filter((item) => surgeryIds.value.has(item.source_id))
})
const surgeryConsents = computed(() => consents.value.filter((item) => (
  item.status === 'CONFIRMED' && String(recordDataOf(item).consent_type || '').toUpperCase() === 'SURGERY'
)))
const selectableSurgeries = computed(() => props.surgeries.filter((item) => !['CANCELLED', 'CLOSED'].includes(item.status)))

function dataOf(row) {
  return recordDataOf(row)
}

function surgeryLabel(recordId) {
  const matched = props.surgeries.find((item) => item.record_id === recordId)
  if (!matched) return '未知手术申请'
  const label = dataOf(matched).procedure_name || '手术申请'
  return matched.business_no ? `${label}（${matched.business_no}）` : `${label}（记录编号 ${recordId}）`
}

async function reload() {
  await Promise.all([loadChecks(), loadConsents()])
}

// ---------------------------------------------------------------------------
// 登记核查单
// ---------------------------------------------------------------------------
const createVisible = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = reactive({ surgery_record_id: '', note: '' })

function openCreate() {
  if (props.disabled) return
  if (selectableSurgeries.value.length === 0) {
    ElMessage.warning('当前没有可用的手术申请（已取消或已关闭的手术不可绑定安全核查）')
    return
  }
  createForm.surgery_record_id = selectableSurgeries.value[0]?.record_id || ''
  createForm.note = ''
  createError.value = ''
  createVisible.value = true
}

async function submitCreate() {
  if (creating.value) return null
  createError.value = ''
  if (!createForm.surgery_record_id) {
    createError.value = '请选择要绑定的手术申请'
    return null
  }
  creating.value = true
  try {
    await createDoctorRecord({
      resource_type: 'SURGERY_SAFETY_CHECK',
      business_no: `SURGCHK_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`.toUpperCase(),
      encounter_no: props.encounter.encounter_no,
      priority: 'NORMAL',
      source_type: 'CLINICAL_REQUEST',
      source_id: createForm.surgery_record_id,
      data_json: JSON.stringify(createForm.note.trim() ? { note: createForm.note.trim() } : {})
    })
    createVisible.value = false
    ElMessage.success('已登记手术安全核查单')
    await reload()
    emit('refresh')
    return true
  } catch (failure) {
    createError.value = failure?.message || '登记手术安全核查失败'
    return null
  } finally {
    creating.value = false
  }
}

// ---------------------------------------------------------------------------
// 完成核查单
// ---------------------------------------------------------------------------
const completeVisible = ref(false)
const completing = ref(false)
const completeError = ref('')
const completeTarget = ref(null)
const completeForm = reactive({
  consent_record_id: '',
  identity_confirmed: false,
  site_confirmed: false,
  procedure_confirmed: false,
  anesthesia_confirmed: false,
  secondary_actor_id: '',
  reason: ''
})

function openComplete(row) {
  completeTarget.value = row
  Object.assign(completeForm, {
    // 仅当只有一份已确认手术知情同意时自动选中；多份时必须由医生核对术式与编码后显式选择。
    consent_record_id: surgeryConsents.value.length === 1 ? surgeryConsents.value[0].record_id : '',
    identity_confirmed: false,
    site_confirmed: false,
    procedure_confirmed: false,
    anesthesia_confirmed: false,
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
  if (!form.consent_record_id) {
    completeError.value = '请选择已确认的手术知情同意记录'
    return null
  }
  if (!form.identity_confirmed || !form.site_confirmed || !form.procedure_confirmed || !form.anesthesia_confirmed) {
    completeError.value = '请完成全部四项核查确认（患者身份、手术部位、手术方式、麻醉方式）'
    return null
  }
  if (!form.secondary_actor_id.trim()) {
    completeError.value = '请填写独立第二执行者医生工号'
    return null
  }
  if (!form.reason.trim()) {
    completeError.value = '请填写核查原因'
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
        identity_confirmed: true,
        site_confirmed: true,
        procedure_confirmed: true,
        anesthesia_confirmed: true,
        consent_record_id: form.consent_record_id
      })
    })
    completeVisible.value = false
    ElMessage.success('已完成手术安全核查')
    await reload()
    emit('refresh')
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      completeError.value = '核查单版本已变化，已刷新列表；请关闭后重新打开最新核查单。'
      await reload()
    } else {
      completeError.value = failure?.message || '完成手术安全核查失败'
    }
    return null
  } finally {
    completing.value = false
  }
}

onMounted(reload)
</script>

<style scoped>
.surg-safety { margin-top: 22px; padding-top: 8px; border-top: 1px dashed #dfe3df; }
</style>
