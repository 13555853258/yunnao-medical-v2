<template>
  <el-dialog
    :model-value="modelValue"
    title="办理出院（出院申请与双人确认）"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-tip">
      正式出院必须先生成出院申请，再执行双人确认。服务端会在确认时重新检查：出院小结已签署、病案首页已确认、无阻断缺陷、无未完成医嘱/申请、无未关闭安全事件、费用已结清及护理设备处置已确认。
    </div>
    <div v-if="!canOperate" class="ca-dialog-warn">
      当前住院状态为“{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter?.status) }}”，不能新建、取消或确认出院申请，仅可查看历史记录。
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>

    <div class="ca-section-title" style="display: flex; align-items: center; gap: 8px">
      <span>出院申请记录</span>
      <el-button size="small" text type="primary" :loading="loading" @click="loadApplications">刷新</el-button>
    </div>

    <div v-if="loading && applications.length === 0" class="ca-empty">正在加载出院申请…</div>
    <el-table v-else :data="applications" size="small" empty-text="尚未创建出院申请">
      <el-table-column label="申请编号 / 版本" min-width="185">
        <template #default="{ row }">
          <div class="ca-mono">{{ row.record_id }}</div>
          <div class="ca-meta">{{ row.business_no }} · v{{ row.version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="105">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="DISCHARGE_APPLICATION_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(DISCHARGE_APPLICATION_STATUS_LABELS, row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="原因 / 数据" min-width="210">
        <template #default="{ row }">
          <div class="ca-pre">{{ row.summary || describeRecord(row) }}</div>
          <div class="ca-meta">更新 {{ formatDateTime(row.updated_at_ms) }}</div>
        </template>
      </el-table-column>
    </el-table>

    <template v-if="canOperate">
      <div v-if="activeApplication">
        <div class="ca-section-title">确认正式出院（需独立第二执行者）</div>
        <div class="ca-hint">
          待确认申请 <span class="ca-mono">{{ activeApplication.record_id }}</span>（v{{ activeApplication.version }}）。
          第二执行者必须是另一位具备本病区权限的医生，不能与当前登录医生相同。
        </div>
        <div v-if="confirmError" class="ca-dialog-error" role="alert">{{ confirmError }}</div>
        <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitConfirm">
          <div class="dis-grid">
            <el-form-item label="第二执行者医生 ID（必填）" required>
              <el-input v-model="confirmForm.secondary_actor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="busy" />
            </el-form-item>
            <el-form-item label="出院生效时间（可选，默认服务器时间）">
              <el-date-picker v-model="confirmForm.effective_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="busy" />
            </el-form-item>
            <el-form-item label="确认出院原因（必填）" required class="dis-grid-full">
              <el-input v-model="confirmForm.reason" maxlength="500" placeholder="例如 患者病情稳定，准予出院" :disabled="busy" />
            </el-form-item>
            <el-form-item label="护理设备离院处置确认（只读）" class="dis-grid-full">
              <el-tag size="small" effect="plain" :type="activeDeviceDispositionConfirmed ? 'success' : 'warning'">
                {{ activeDeviceDispositionConfirmed ? '已确认' : '未确认' }}
              </el-tag>
              <div class="ca-meta" style="margin-top: 4px">
                {{ activeDeviceDispositionConfirmed
                  ? '该申请创建时已勾选确认护理设备离院处置；确认环节只读取创建申请时保存的状态。'
                  : '该申请创建时未勾选护理设备离院处置确认；确认环节不可补勾。' }}
              </div>
              <div v-if="!activeDeviceDispositionConfirmed" class="ca-warn-text" role="alert" style="margin-top: 4px">
                若存在使用中的约束/管路等护理设备，服务端会阻断确认；请先取消本次申请，再重新创建出院申请并勾选“已确认使用中的约束/管路等护理设备离院处置”。
              </div>
            </el-form-item>
          </div>
          <div class="dis-actions">
            <el-button type="primary" :loading="busy" @click="submitConfirm">双人确认出院</el-button>
          </div>
        </el-form>

        <div class="ca-section-title">取消本次出院申请</div>
        <div v-if="cancelError" class="ca-dialog-error" role="alert">{{ cancelError }}</div>
        <div class="dis-cancel-row">
          <el-input v-model="cancelForm.reason" maxlength="500" placeholder="取消原因，例如 患者要求继续治疗" :disabled="busy" />
          <el-button plain :loading="busy" @click="submitCancel">取消出院申请</el-button>
        </div>
      </div>

      <template v-else>
        <div class="ca-section-title">新建出院申请</div>
        <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
        <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
          <div class="dis-grid">
            <el-form-item label="计划出院时间（可选）">
              <el-date-picker v-model="createForm.effective_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="busy" />
            </el-form-item>
            <el-form-item label="申请原因（必填）" required>
              <el-input v-model="createForm.reason" maxlength="500" placeholder="例如 患者病情稳定，拟出院" :disabled="busy" />
            </el-form-item>
            <el-form-item class="dis-grid-full">
              <el-checkbox v-model="createForm.device_disposition_confirmed" :disabled="busy">
                已确认使用中的约束/管路等护理设备离院处置
              </el-checkbox>
              <div class="ca-meta" style="margin-top: 4px">
                存在活动约束/管路时需在创建申请时勾选确认；确认出院时只读取本申请创建时保存的确认状态，事后补勾无效。
              </div>
              <div
                v-if="!createForm.device_disposition_confirmed"
                class="ca-warn-text"
                role="alert"
                style="margin-top: 4px"
              >
                未勾选时若存在活动约束/管路，确认出院会被服务端阻断；需取消本次申请后重新创建并勾选。
              </div>
            </el-form-item>
          </div>
          <div class="dis-actions">
            <el-button type="primary" :loading="busy" @click="submitCreate">创建出院申请</el-button>
          </div>
        </el-form>
      </template>
    </template>

    <template #footer>
      <el-button :disabled="busy" @click="$emit('update:modelValue', false)">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createDoctorRecord,
  listDoctorRecords,
  transitionDoctorRecord
} from '@/api/inpatient'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  DISCHARGE_APPLICATION_STATUS_LABELS,
  DISCHARGE_APPLICATION_STATUS_TONES,
  ENCOUNTER_STATUS_LABELS,
  formatDateTime,
  formatInpatientRecordData,
  labelOf,
  parseJsonObject,
  toEpochMs
} from '@/utils/caseAssistant'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  encounter: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'discharged', 'refresh-encounter'])

const store = useCaseAssistantStore()
const applications = ref([])
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const createError = ref('')
const confirmError = ref('')
const cancelError = ref('')

const createForm = reactive({ reason: '', effective_at: null, device_disposition_confirmed: false })
const confirmForm = reactive({ secondary_actor_id: '', reason: '', effective_at: null })
const cancelForm = reactive({ reason: '' })

const canOperate = computed(() =>
  ['ADMITTED', 'IN_HOSPITAL', 'DISCHARGE_PENDING'].includes(props.encounter?.status)
)
const activeApplication = computed(() =>
  applications.value.find((item) => item.status === 'REQUESTED') || null
)
const activeDeviceDispositionConfirmed = computed(() => {
  const data = parseJsonObject(activeApplication.value?.data_json, {})
  return Boolean(data.device_disposition_confirmed)
})

function describeRecord(record) {
  const data = parseJsonObject(record?.data_json, {})
  const parts = []
  if (data.device_disposition_confirmed) parts.push('护理设备离院处置已确认')
  if (data.patient_response?.action) parts.push(`患者响应：${data.patient_response.action}`)
  return formatInpatientRecordData(record) || parts.join('；') || '—'
}

let loadSeq = 0
async function loadApplications() {
  const encounterNo = props.encounter?.encounter_no
  if (!encounterNo) {
    applications.value = []
    return
  }
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const data = await listDoctorRecords({
      encounter_no: encounterNo,
      resource_type: 'DISCHARGE_APPLICATION',
      limit: 100,
      offset: 0
    })
    if (seq !== loadSeq) return
    applications.value = Array.isArray(data?.records) ? data.records : []
  } catch (failure) {
    if (seq !== loadSeq) return
    applications.value = []
    error.value = failure?.message || '加载出院申请失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function resetForms() {
  createForm.reason = ''
  createForm.effective_at = null
  createForm.device_disposition_confirmed = false
  confirmForm.secondary_actor_id = ''
  confirmForm.reason = ''
  confirmForm.effective_at = null
  cancelForm.reason = ''
  createError.value = ''
  confirmError.value = ''
  cancelError.value = ''
  error.value = ''
}

async function handleConflict(message, targetRef) {
  targetRef.value = `${message}；已刷新最新出院申请，你的输入已保留，请核对后重新操作。`
  await Promise.all([loadApplications(), Promise.resolve(emit('refresh-encounter'))])
}

async function submitCreate() {
  if (busy.value || !props.encounter) return
  createError.value = ''
  if (!createForm.reason.trim()) {
    createError.value = '请填写出院申请原因'
    return
  }
  busy.value = true
  try {
    const data = await createDoctorRecord({
      resource_type: 'DISCHARGE_APPLICATION',
      business_no: `DISCH_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      encounter_no: props.encounter.encounter_no,
      priority: 'NORMAL',
      effective_at_ms: toEpochMs(createForm.effective_at) || 0,
      data_json: JSON.stringify({
        reason: createForm.reason.trim(),
        device_disposition_confirmed: Boolean(createForm.device_disposition_confirmed),
        requested_at_ms: Date.now()
      })
    })
    if (!data?.record) throw new Error('服务端未返回出院申请记录')
    ElMessage.success('出院申请已创建，请完成全部出院门禁后由第二位医生确认')
    await loadApplications()
  } catch (failure) {
    if (failure?.code === 40901) await handleConflict('出院申请状态已变化', createError)
    else createError.value = failure?.message || '创建出院申请失败'
  } finally {
    busy.value = false
  }
}

async function submitConfirm() {
  if (busy.value || !activeApplication.value) return
  confirmError.value = ''
  const secondary = confirmForm.secondary_actor_id.trim()
  if (!secondary) {
    confirmError.value = '请填写独立第二执行者医生 ID'
    return
  }
  if (store.doctorId && secondary === store.doctorId) {
    confirmError.value = '第二执行者不能是当前登录医生，请由另一位具备本病区权限的医生确认'
    return
  }
  if (!confirmForm.reason.trim()) {
    confirmError.value = '请填写确认出院原因'
    return
  }
  busy.value = true
  try {
    const data = await transitionDoctorRecord(activeApplication.value.record_id, {
      action: 'CONFIRM',
      expected_version: activeApplication.value.version,
      reason: confirmForm.reason.trim(),
      secondary_actor_id: secondary,
      effective_at_ms: toEpochMs(confirmForm.effective_at) || 0,
      // 确认环节只回传创建申请时持久化的设备处置确认状态，不接受确认弹窗临时改写。
      data_json: JSON.stringify({
        device_disposition_confirmed: activeDeviceDispositionConfirmed.value
      })
    })
    ElMessage.success('出院已确认，床位已释放并生成清洁任务；请继续完成病案归档')
    emit('discharged', data?.record || activeApplication.value)
    emit('update:modelValue', false)
    await loadApplications()
  } catch (failure) {
    if (failure?.code === 40901) await handleConflict('出院申请或住院周期版本已变化', confirmError)
    else confirmError.value = failure?.message || '确认出院失败'
  } finally {
    busy.value = false
  }
}

async function submitCancel() {
  if (busy.value || !activeApplication.value) return
  cancelError.value = ''
  if (!cancelForm.reason.trim()) {
    cancelError.value = '请填写取消出院申请的原因'
    return
  }
  busy.value = true
  try {
    await transitionDoctorRecord(activeApplication.value.record_id, {
      action: 'CANCEL',
      expected_version: activeApplication.value.version,
      reason: cancelForm.reason.trim()
    })
    ElMessage.success('出院申请已取消')
    cancelForm.reason = ''
    await loadApplications()
  } catch (failure) {
    if (failure?.code === 40901) await handleConflict('出院申请版本已变化', cancelError)
    else cancelError.value = failure?.message || '取消出院申请失败'
  } finally {
    busy.value = false
  }
}

watch(
  () => [props.modelValue, props.encounter?.encounter_no],
  ([visible]) => {
    if (!visible) return
    resetForms()
    loadApplications()
  },
  { immediate: true }
)
</script>

<style scoped>
.dis-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.dis-grid-full { grid-column: 1 / -1; }
.dis-actions { display: flex; justify-content: flex-end; }
.dis-cancel-row { display: flex; gap: 10px; align-items: center; }
@media (max-width: 640px) {
  .dis-grid { grid-template-columns: minmax(0, 1fr); }
  .dis-cancel-row { flex-direction: column; align-items: stretch; }
}
</style>
