<template>
  <el-dialog
    :model-value="modelValue"
    title="出院申请与确认"
    width="720px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-help-row">
      <span class="ca-meta">说明</span>
      <CaHelpTip label="出院申请与确认说明" text="正式出院需先提交出院申请，再由另一位医生确认后生效。确认前系统会核对出院小结签署、病案首页确认、检查问题、未完成医嘱、费用结算与护理设备处置等条件。" />
    </div>
    <div v-if="!canOperate" class="ca-dialog-warn">
      当前住院状态为“{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter?.status) }}”，不能新建、取消或确认出院申请，仅可查看历史记录。
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
    <div v-if="confirmError" class="ca-dialog-error" role="alert">{{ confirmError }}</div>
    <div v-if="cancelError" class="ca-dialog-error" role="alert">{{ cancelError }}</div>

    <div class="dis-readiness">
      <div class="ca-section-title" style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
        <span>出院前检查</span>
        <el-button size="small" text type="primary" :loading="readiness.loading" @click="loadReadiness">刷新检查</el-button>
        <span class="ca-meta">基于当前已加载数据预检，最终以服务端门禁为准</span>
      </div>
      <div v-if="readiness.loading && !readiness.loaded" class="ca-meta">正在检查出院前条件…</div>
      <div v-else class="readiness-list">
        <div v-for="item in readinessItems" :key="item.key" class="readiness-item">
          <el-tag size="small" :type="item.tone" effect="plain">{{ item.badge }}</el-tag>
          <span class="readiness-label">{{ item.label }}</span>
          <span class="ca-meta readiness-detail">{{ item.detail }}</span>
        </div>
      </div>
    </div>

    <div class="ca-section-title" style="display: flex; align-items: center; gap: 8px">
      <span>出院申请记录</span>
      <el-button size="small" text type="primary" :loading="loading" @click="loadApplications">刷新</el-button>
    </div>

    <div v-if="loading && applications.length === 0" class="ca-empty">正在加载出院申请…</div>
    <el-table v-else :data="applications" size="small" empty-text="尚未创建出院申请">
      <el-table-column label="申请信息" min-width="185">
        <template #default="{ row }">
          <div>第 {{ row.version }} 版</div>
          <div class="ca-meta">申请时间 {{ formatDateTime(applicationRequestedAt(row)) }}</div>
          <details v-if="row.record_id || row.business_no" class="ca-tech-details">
            <summary>技术信息（仅供核对）</summary>
            <div class="ca-meta">申请编号 <span class="ca-mono">{{ row.record_id || '—' }}</span></div>
            <div class="ca-meta">业务编号 <span class="ca-mono">{{ row.business_no || '—' }}</span></div>
          </details>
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
          待确认申请（第 {{ activeApplication.version }} 版，申请时间 {{ formatDateTime(applicationRequestedAt(activeApplication)) }}）。
          第二执行者必须是另一位具备本病区权限的医生，不能与当前登录医生相同。
        </div>
        <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitConfirm">
          <div class="dis-grid">
            <el-form-item label="第二执行者医生工号（必填）" required>
              <el-input v-model="confirmForm.secondary_actor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="busy" />
            </el-form-item>
            <el-form-item label="实际出院时间（可选，默认当前时间）">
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
                若存在使用中的约束/管路等护理设备，将无法完成确认；请先取消本次申请，再重新创建出院申请并勾选“已确认使用中的约束/管路等护理设备离院处置”。
              </div>
            </el-form-item>
          </div>
          <div class="dis-actions">
            <el-button type="primary" :loading="busy" @click="submitConfirm">双人确认出院</el-button>
          </div>
        </el-form>

        <div class="ca-section-title">取消本次出院申请</div>
        <div class="dis-cancel-row">
          <el-input v-model="cancelForm.reason" maxlength="500" placeholder="取消原因，例如 患者要求继续治疗" :disabled="busy" />
          <el-button plain :loading="busy" @click="submitCancel">取消出院申请</el-button>
        </div>
      </div>

      <template v-else>
        <div class="ca-section-title">新建出院申请</div>
        <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
          <div class="dis-grid">
            <el-form-item label="计划出院时间（可选，默认当前时间）">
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
                存在活动约束/管路时需在创建申请时勾选确认；确认时以申请保存的确认状态为准。
              </div>
              <div
                v-if="!createForm.device_disposition_confirmed"
                class="ca-warn-text"
                role="alert"
                style="margin-top: 4px"
              >
                未勾选时若存在活动约束/管路，将无法确认出院；需取消本次申请后重新创建并勾选。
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
  listDocuments,
  listQualityDefects
} from '@/api/caseAssistant'
import {
  createDoctorRecord,
  listDoctorCareDevices,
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
  newRequestId,
  parseJsonObject,
  toEpochMs
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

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
// 同一份申请内容在提交失败后重试时复用同一业务编号与请求标识，避免超时后重复创建申请。
let createAttempt = null

const canOperate = computed(() =>
  ['ADMITTED', 'IN_HOSPITAL'].includes(props.encounter?.status)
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

function applicationRequestedAt(record) {
  const data = parseJsonObject(record?.data_json, {})
  const requestedAt = Number(data.requested_at_ms)
  if (Number.isFinite(requestedAt) && requestedAt > 0) return requestedAt
  return record?.created_at_ms || record?.updated_at_ms || 0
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
  createAttempt = null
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
  const reason = createForm.reason.trim()
  const effectiveAtMs = toEpochMs(createForm.effective_at) || 0
  const deviceConfirmed = Boolean(createForm.device_disposition_confirmed)
  const fingerprint = JSON.stringify([
    props.encounter.encounter_no,
    reason,
    effectiveAtMs,
    deviceConfirmed
  ])
  if (!createAttempt || createAttempt.fingerprint !== fingerprint) {
    createAttempt = {
      fingerprint,
      businessNo: `DISCH_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`.toUpperCase(),
      requestId: newRequestId()
    }
  }
  busy.value = true
  try {
    const data = await createDoctorRecord({
      resource_type: 'DISCHARGE_APPLICATION',
      business_no: createAttempt.businessNo,
      encounter_no: props.encounter.encounter_no,
      priority: 'NORMAL',
      effective_at_ms: effectiveAtMs,
      data_json: JSON.stringify({
        reason,
        device_disposition_confirmed: deviceConfirmed,
        requested_at_ms: Date.now()
      }),
      requestId: createAttempt.requestId
    })
    createAttempt = null
    if (!data?.record) throw new Error('未获取到出院申请记录，请重试')
    ElMessage.success('出院申请已创建，请完成出院前各项核对后由第二位医生确认')
    await Promise.all([loadApplications(), loadReadiness()])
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
    confirmError.value = '请填写第二执行者医生工号'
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
    if (failure?.code === 40901) await handleConflict('出院申请或住院记录版本已变化', confirmError)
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

// 出院前预检：仅聚合医生端可读取的数据用于提示，最终仍以服务端出院门禁为准。
const readiness = reactive({
  loading: false,
  loaded: false,
  documentsOk: false,
  recordsOk: false,
  defectsOk: false,
  devicesOk: false,
  documents: [],
  records: [],
  defects: [],
  activeDevices: []
})
let readinessSeq = 0

async function loadReadiness() {
  const encounterNo = props.encounter?.encounter_no
  if (!encounterNo) return
  const seq = ++readinessSeq
  readiness.loading = true
  const [documentsRes, recordsRes, defectsRes, devicesRes] = await Promise.allSettled([
    listDocuments({ encounter_no: encounterNo, limit: 100, offset: 0 }),
    listDoctorRecords({ encounter_no: encounterNo, limit: 100, offset: 0 }),
    listQualityDefects({ encounter_no: encounterNo, limit: 100, offset: 0 }),
    listDoctorCareDevices({ encounter_no: encounterNo, status: 'ACTIVE', limit: 100, offset: 0 })
  ])
  if (seq !== readinessSeq) return
  readiness.documentsOk =
    documentsRes.status === 'fulfilled' && Array.isArray(documentsRes.value?.documents)
  readiness.documents = readiness.documentsOk ? documentsRes.value.documents : []
  readiness.recordsOk = recordsRes.status === 'fulfilled' && Array.isArray(recordsRes.value?.records)
  readiness.records = readiness.recordsOk ? recordsRes.value.records : []
  readiness.defectsOk = defectsRes.status === 'fulfilled' && Array.isArray(defectsRes.value?.defects)
  readiness.defects = readiness.defectsOk ? defectsRes.value.defects : []
  readiness.devicesOk = devicesRes.status === 'fulfilled' && Array.isArray(devicesRes.value?.devices)
  readiness.activeDevices = readiness.devicesOk ? devicesRes.value.devices : []
  readiness.loaded = true
  readiness.loading = false
}

const READINESS_FINISHED_RECORD_TYPES = {
  ORDER: '医嘱',
  ORDER_GROUP: '成组医嘱',
  ORDER_SET: '医嘱套餐',
  MEDICATION_ORDER: '药品医嘱',
  MEDICATION_ADMINISTRATION: '给药记录',
  CLINICAL_REQUEST: '临床申请',
  SPECIMEN: '标本'
}
const READINESS_FINISHED_STATUSES = [
  'COMPLETED',
  'STOPPED',
  'CANCELLED',
  'REPORTED',
  'CLOSED',
  'VOIDED',
  'REVERSED',
  'SETTLED'
]
const READINESS_SAFETY_TYPES = ['CRITICAL_VALUE', 'SAFETY_EVENT', 'ISOLATION', 'ADVERSE_EVENT']
const READINESS_OPEN_DEFECT_STATUSES = ['OPEN', 'NEEDS_DOCTOR_DECISION', 'REMEDIATION_SUBMITTED']

function readinessItem(key, label, state, detail) {
  const badgeMap = { pass: '通过', warn: '待处理', unknown: '未确认', info: '提示' }
  const toneMap = { pass: 'success', warn: 'warning', unknown: 'info', info: 'info' }
  return { key, label, detail, tone: toneMap[state] || 'info', badge: badgeMap[state] || '提示' }
}

const readinessItems = computed(() => {
  const upper = (value) => String(value || '').toUpperCase()
  const hasSignedSummary =
    readiness.documentsOk &&
    readiness.documents.some(
      (doc) => upper(doc?.doc_type) === 'DISCHARGE_SUMMARY' && ['SIGNED', 'CONFIRMED'].includes(upper(doc?.status))
    )
  const hasConfirmedHomepage =
    readiness.documentsOk &&
    readiness.documents.some(
      (doc) => upper(doc?.doc_type) === 'HOMEPAGE' && ['SIGNED', 'CONFIRMED'].includes(upper(doc?.status))
    )
  const unfinished = readiness.recordsOk
    ? readiness.records.filter(
        (record) =>
          READINESS_FINISHED_RECORD_TYPES[upper(record?.resource_type)] &&
          !READINESS_FINISHED_STATUSES.includes(upper(record?.status))
      )
    : null
  const unresolvedSafety = readiness.recordsOk
    ? readiness.records.filter(
        (record) =>
          READINESS_SAFETY_TYPES.includes(upper(record?.resource_type)) &&
          !['CLOSED', 'CANCELLED'].includes(upper(record?.status))
      )
    : null
  const blockingDefects = readiness.defectsOk
    ? readiness.defects.filter(
        (defect) =>
          Boolean(defect?.blocking) && READINESS_OPEN_DEFECT_STATUSES.includes(upper(defect?.status))
      )
    : null
  const activeDeviceCount = readiness.devicesOk ? readiness.activeDevices.length : null
  const deviceDispositionConfirmed = activeApplication.value
    ? activeDeviceDispositionConfirmed.value
    : Boolean(createForm.device_disposition_confirmed)

  const countDetail = (label, list, unknownText) =>
    list === null ? unknownText : list.length === 0 ? `无${label}` : `存在 ${list.length} 项未完成/待处理${label}`

  return [
    readinessItem(
      'discharge-summary',
      '出院小结已签署',
      !readiness.documentsOk ? 'unknown' : hasSignedSummary ? 'pass' : 'warn',
      !readiness.documentsOk
        ? '文书列表读取失败，请刷新重试或直接尝试提交'
        : hasSignedSummary
          ? '已存在已签署的出院小结'
          : '尚未签署出院小结（DISCHARGE_SUMMARY）'
    ),
    readinessItem(
      'homepage',
      '病案首页已确认',
      !readiness.documentsOk ? 'unknown' : hasConfirmedHomepage ? 'pass' : 'warn',
      !readiness.documentsOk
        ? '文书列表读取失败，请刷新重试或直接尝试提交'
        : hasConfirmedHomepage
          ? '病案首页已确认/签署'
          : '病案首页尚未确认（可在“首页与归档”中确认）'
    ),
    readinessItem(
      'unfinished',
      '无未完成医嘱 / 申请 / 标本',
      unfinished === null ? 'unknown' : unfinished.length === 0 ? 'pass' : 'warn',
      countDetail('医嘱/申请/标本', unfinished, '临床记录读取失败，请刷新重试')
    ),
    readinessItem(
      'safety',
      '无未解决危急值 / 安全事件',
      unresolvedSafety === null ? 'unknown' : unresolvedSafety.length === 0 ? 'pass' : 'warn',
      countDetail('危急值/安全事件', unresolvedSafety, '临床记录读取失败，请刷新重试')
    ),
    readinessItem(
      'defects',
      '没有“必须先改”的检查问题',
      blockingDefects === null ? 'unknown' : blockingDefects.length === 0 ? 'pass' : 'warn',
      countDetail('必须先改的检查问题', blockingDefects, '检查问题读取失败，请刷新重试')
    ),
    readinessItem(
      'devices',
      '活动护理设备离院处置',
      activeDeviceCount === null
        ? 'unknown'
        : activeDeviceCount === 0
          ? 'pass'
          : deviceDispositionConfirmed
            ? 'pass'
            : 'warn',
      activeDeviceCount === null
        ? '护理设备读取失败，请刷新重试'
        : activeDeviceCount === 0
          ? '当前无活动约束/管路等护理设备'
          : deviceDispositionConfirmed
            ? `存在 ${activeDeviceCount} 项活动护理设备，已确认离院处置`
            : `存在 ${activeDeviceCount} 项活动护理设备，请在出院申请中勾选离院处置确认`
    ),
    readinessItem(
      'billing',
      '费用结算状态',
      'info',
      '医生端不展示费用结算状态；若存在未结清费用，服务端会拒绝确认出院，请先由收费/结算流程完成结算。'
    )
  ]
})

watch(
  () => [props.modelValue, props.encounter?.encounter_no],
  ([visible]) => {
    if (!visible) return
    resetForms()
    loadApplications()
    loadReadiness()
  },
  { immediate: true }
)
</script>

<style scoped>
.dis-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.dis-grid-full { grid-column: 1 / -1; }
.dis-actions { display: flex; justify-content: flex-end; }
.dis-readiness { margin-bottom: 14px; padding: 10px 12px; border: 1px solid #e1e8e2; border-radius: 4px; background: #fafcfa; }
.readiness-list { display: grid; gap: 6px; }
.readiness-item { display: grid; grid-template-columns: 62px 170px minmax(0, 1fr); gap: 8px; align-items: start; font-size: 13px; }
.readiness-label { color: #35553d; font-weight: 600; }
.readiness-detail { line-height: 1.5; }
@media (max-width: 640px) {
  .readiness-item { grid-template-columns: 62px minmax(0, 1fr); }
  .readiness-detail { grid-column: 1 / -1; }
}
.dis-cancel-row { display: flex; gap: 10px; align-items: center; }
.ca-tech-details { margin-top: 4px; color: #68716b; font-size: 12px; line-height: 1.6; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
@media (max-width: 640px) {
  .dis-grid { grid-template-columns: minmax(0, 1fr); }
  .dis-cancel-row { flex-direction: column; align-items: stretch; }
}
</style>
