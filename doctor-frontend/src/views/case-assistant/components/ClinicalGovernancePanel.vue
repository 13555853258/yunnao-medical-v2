<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院周期已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），护理等级、主管医生交接与终末离院均只读。</div>
    <el-tabs v-model="activeTab">
      <el-tab-pane label="护理等级" name="nursing">
        <div class="ca-toolbar">
          <el-button type="primary" :disabled="isClosed" @click="openLevel">切换护理等级</el-button>
          <el-button :loading="levelLoading" @click="loadLevels">刷新</el-button>
          <span class="ca-meta">护理等级以服务端版本化区间记录为准，切换需要住院周期最新版本 {{ encounter.version }}。</span>
        </div>
        <div v-if="levelError" class="ca-error" role="alert">{{ levelError }}</div>
        <el-table v-loading="levelLoading" :data="levels" empty-text="尚未记录护理等级历史">
          <el-table-column label="护理等级" min-width="130">
            <template #default="{ row }">{{ labelOf(NURSING_LEVEL_LABELS, row.nursing_level) }}</template>
          </el-table-column>
          <el-table-column label="依据" min-width="230">
            <template #default="{ row }"><span class="ca-pre">{{ row.basis || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="生效区间" min-width="200">
            <template #default="{ row }">
              <div>{{ formatDateTime(row.effective_from_ms) }}</div>
              <div class="ca-meta">至 {{ row.effective_until_ms ? formatDateTime(row.effective_until_ms) : '当前' }}</div>
            </template>
          </el-table-column>
          <el-table-column label="下达医生" min-width="180">
            <template #default="{ row }">
              <span class="ca-mono">{{ row.ordered_by || '—' }}</span>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="主管医生交接" name="handover">
        <div class="ca-hint">
          发起交接只会登记待确认交接单，目标医生必须在本人登录会话中确认后才生效；生效前仍由原主管医生负责。
        </div>
        <div class="ca-toolbar">
          <el-button type="primary" :disabled="isClosed" @click="openChange">发起主管医生交接</el-button>
          <el-button plain :disabled="isClosed" @click="openAccept">确认交接（目标医生）</el-button>
          <span class="ca-meta">当前主管医生 <span class="ca-mono">{{ encounter.attending_doctor_id || '—' }}</span></span>
        </div>
        <div v-if="changeResult" class="ca-card" style="padding: 12px 14px; margin-bottom: 12px">
          <strong>最近发起的交接</strong>
          <div class="ca-meta" style="margin-top: 6px">
            交接单 <span class="ca-mono">{{ changeResult.change_id }}</span> →
            目标医生 <span class="ca-mono">{{ changeResult.to_doctor_id }}</span> ·
            状态 {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, changeResult.status) }} · v{{ changeResult.version }}
          </div>
          <div class="ca-meta">待目标医生登录后使用“确认交接”完成接受。</div>
        </div>
      </el-tab-pane>

      <el-tab-pane label="终末离院" name="terminal">
        <div class="ca-hint">
          死亡、转院或自动离院必须通过终末流程；死亡与自动离院需要独立第二复核人，自动离院还需已告知风险并取得患者/家属确认，转院需填写接收机构确认。
          终末状态（已死亡/已转院/自动离院）会关闭住院周期，之后不能再编辑住院信息、转床、发文书或质控。
        </div>
        <div class="ca-toolbar">
          <el-button type="danger" plain :disabled="isClosed" @click="openTerminate">办理终末离院</el-button>
          <span class="ca-meta">当前状态：{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}</span>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 切换护理等级 -->
    <el-dialog v-model="levelVisible" title="切换护理等级" width="600px" :close-on-click-modal="false">
      <div v-if="levelFormError" class="ca-dialog-error" role="alert">{{ levelFormError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitLevel">
        <div class="gov-grid">
          <el-form-item label="护理等级（必填）" required>
            <el-select v-model="levelForm.nursing_level" style="width: 100%" :disabled="saving">
              <el-option v-for="item in NURSING_LEVEL_CODES" :key="item" :label="`${NURSING_LEVEL_LABELS[item]}（${item}）`" :value="item" />
            </el-select>
          </el-form-item>
          <el-form-item label="生效时间（可选，必须晚于上一等级）">
            <el-date-picker v-model="levelForm.effective_from" type="datetime" placeholder="可留空" style="width: 100%" :disabled="saving" />
          </el-form-item>
          <el-form-item label="护理依据（必填）" required class="gov-grid-full">
            <el-input v-model="levelForm.basis" type="textarea" :rows="2" maxlength="1000" placeholder="例如 患者术后病情稳定，生活部分自理" :disabled="saving" />
          </el-form-item>
          <el-form-item label="变更原因（必填）" required class="gov-grid-full">
            <el-input v-model="levelForm.reason" maxlength="500" placeholder="例如 医嘱调整护理级别" :disabled="saving" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="levelVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitLevel">确认切换</el-button>
      </template>
    </el-dialog>

    <!-- 发起交接 -->
    <el-dialog v-model="changeVisible" title="发起主管医生交接" width="600px" :close-on-click-modal="false">
      <div v-if="changeError" class="ca-dialog-error" role="alert">{{ changeError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitChange">
        <div class="gov-grid">
          <el-form-item label="目标医生 ID（必填）" required>
            <el-input v-model="changeForm.to_doctor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="saving" />
          </el-form-item>
          <el-form-item label="计划生效时间（可选）">
            <el-date-picker v-model="changeForm.effective_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="saving" />
          </el-form-item>
          <el-form-item label="待交接事项 JSON 对象（必填，无事项填 {}）" required class="gov-grid-full">
            <el-input v-model="changeForm.pending_items_json" type="textarea" :rows="3" placeholder='例如 {"pending_orders":["复查血常规"],"notes":"关注血压"}' :disabled="saving" />
          </el-form-item>
          <el-form-item label="交接原因（必填）" required class="gov-grid-full">
            <el-input v-model="changeForm.reason" maxlength="500" :disabled="saving" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="changeVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitChange">发起交接</el-button>
      </template>
    </el-dialog>

    <!-- 确认交接 -->
    <el-dialog v-model="acceptVisible" title="确认主管医生交接（目标医生本人）" width="520px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">必须由目标医生本人登录确认；服务端会校验当前医生是否为目标医生及当前版本。</div>
      <div v-if="acceptError" class="ca-dialog-error" role="alert">{{ acceptError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitAccept">
        <el-form-item label="交接单编号（必填）" required>
          <el-input v-model="acceptForm.change_id" maxlength="64" placeholder="ATCHG_..." :disabled="saving" />
        </el-form-item>
        <el-form-item label="交接单版本（必填）" required>
          <el-input-number v-model="acceptForm.expected_version" :min="1" :precision="0" style="width: 100%" :disabled="saving" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="acceptVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitAccept">确认接受</el-button>
      </template>
    </el-dialog>

    <!-- 终末离院 -->
    <el-dialog v-model="terminateVisible" title="办理终末离院" width="680px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">终末离院不可在医生端撤销；提交后服务端会关闭住院周期并生成终末记录。</div>
      <div v-if="terminateError" class="ca-dialog-error" role="alert">{{ terminateError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitTerminate">
        <div class="gov-grid">
          <el-form-item label="终末类型（必填）" required>
            <el-select v-model="terminateForm.termination_type" style="width: 100%" :disabled="saving">
              <el-option v-for="(label, value) in TERMINATION_TYPE_LABELS" :key="value" :label="label" :value="value" />
            </el-select>
          </el-form-item>
          <el-form-item label="发生时间（必填）" required>
            <el-date-picker v-model="terminateForm.occurred_at" type="datetime" style="width: 100%" :disabled="saving" />
          </el-form-item>
          <el-form-item v-if="terminateForm.termination_type !== 'TRANSFER'" label="独立第二复核人医生 ID（必填）" required>
            <el-input v-model="terminateForm.secondary_actor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="saving" />
          </el-form-item>
          <el-form-item v-if="terminateForm.termination_type === 'TRANSFER'" label="接收机构确认信息（必填）" required>
            <el-input v-model="terminateForm.receiver_confirmation" maxlength="128" placeholder="例如 市一医院急诊科已接收" :disabled="saving" />
          </el-form-item>
          <el-form-item label="原因（必填）" required class="gov-grid-full">
            <el-input v-model="terminateForm.reason" maxlength="1000" :disabled="saving" />
          </el-form-item>
          <el-form-item label="离院/终末摘要（必填）" required class="gov-grid-full">
            <el-input v-model="terminateForm.summary" type="textarea" :rows="2" maxlength="2000" :disabled="saving" />
          </el-form-item>
          <el-form-item label="通知/告知证据（至少勾选一项并填写说明）" class="gov-grid-full">
            <el-checkbox v-model="terminateForm.family_notified" :disabled="saving">已通知患者/家属</el-checkbox>
            <el-checkbox v-if="terminateForm.termination_type === 'AUTO_DISCHARGE'" v-model="terminateForm.risk_explained" :disabled="saving" style="margin-left: 12px">已告知离院风险</el-checkbox>
            <el-checkbox v-if="terminateForm.termination_type === 'AUTO_DISCHARGE'" v-model="terminateForm.family_confirmed" :disabled="saving" style="margin-left: 12px">患者/家属已确认</el-checkbox>
            <el-input v-model="terminateForm.evidence_note" maxlength="500" placeholder="通知方式、时间及知情人说明" :disabled="saving" style="margin-top: 8px" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="terminateVisible = false">取消</el-button>
        <el-button type="danger" :loading="saving" @click="submitTerminate">确认终末离院</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  acceptAttendingDoctorChange,
  changeAttendingDoctor,
  listInpatientNursingLevels,
  setInpatientNursingLevel,
  terminateInpatientStay
} from '@/api/inpatient'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  NURSING_LEVEL_CODES,
  NURSING_LEVEL_LABELS,
  TERMINATION_TYPE_LABELS,
  formatDateTime,
  labelOf,
  toEpochMs
} from '@/utils/caseAssistant'

const props = defineProps({
  encounter: { type: Object, required: true }
})
const emit = defineEmits(['refresh-encounter'])

const store = useCaseAssistantStore()
const activeTab = ref('nursing')
const saving = ref(false)
const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))

// 护理等级
const levels = ref([])
const levelLoading = ref(false)
const levelError = ref('')
const levelVisible = ref(false)
const levelFormError = ref('')
const levelForm = reactive({ nursing_level: 'LEVEL_2', effective_from: null, basis: '', reason: '' })

let levelSeq = 0
async function loadLevels() {
  const seq = ++levelSeq
  levelLoading.value = true
  levelError.value = ''
  try {
    const data = await listInpatientNursingLevels(props.encounter.encounter_no, {
      include_history: true,
      limit: 100,
      offset: 0
    })
    if (seq !== levelSeq) return
    levels.value = Array.isArray(data?.levels) ? data.levels : []
  } catch (failure) {
    if (seq !== levelSeq) return
    levels.value = []
    levelError.value = failure?.message || '加载护理等级历史失败'
  } finally {
    if (seq === levelSeq) levelLoading.value = false
  }
}

function openLevel() {
  levelForm.nursing_level = 'LEVEL_2'
  levelForm.effective_from = null
  levelForm.basis = ''
  levelForm.reason = ''
  levelFormError.value = ''
  levelVisible.value = true
}

async function submitLevel() {
  if (saving.value) return
  levelFormError.value = ''
  if (!levelForm.basis.trim()) {
    levelFormError.value = '请填写护理依据'
    return
  }
  if (!levelForm.reason.trim()) {
    levelFormError.value = '请填写变更原因'
    return
  }
  saving.value = true
  try {
    await setInpatientNursingLevel(props.encounter.encounter_no, {
      nursing_level: levelForm.nursing_level,
      basis: levelForm.basis.trim(),
      effective_from_ms: toEpochMs(levelForm.effective_from) || 0,
      expected_version: props.encounter.version,
      reason: levelForm.reason.trim()
    })
    levelVisible.value = false
    ElMessage.success('护理等级已切换')
    emit('refresh-encounter')
    await loadLevels()
  } catch (failure) {
    levelFormError.value = failure?.message || '切换护理等级失败'
    if (failure?.code === 40901) emit('refresh-encounter')
  } finally {
    saving.value = false
  }
}

// 主管医生交接
const changeVisible = ref(false)
const changeError = ref('')
const changeResult = ref(null)
const changeForm = reactive({ to_doctor_id: '', effective_at: null, pending_items_json: '{}', reason: '' })

function openChange() {
  changeForm.to_doctor_id = ''
  changeForm.effective_at = null
  changeForm.pending_items_json = '{}'
  changeForm.reason = ''
  changeError.value = ''
  changeVisible.value = true
}

async function submitChange() {
  if (saving.value) return
  changeError.value = ''
  if (!changeForm.to_doctor_id.trim()) {
    changeError.value = '请填写目标医生 ID'
    return
  }
  if (changeForm.to_doctor_id.trim() === store.doctorId) {
    changeError.value = '目标医生不能是当前主管医生本人'
    return
  }
  let pending = {}
  try {
    pending = JSON.parse(changeForm.pending_items_json || '{}')
    if (!pending || typeof pending !== 'object' || Array.isArray(pending)) throw new Error('invalid')
  } catch {
    changeError.value = '待交接事项必须是合法的 JSON 对象'
    return
  }
  if (!changeForm.reason.trim()) {
    changeError.value = '请填写交接原因'
    return
  }
  saving.value = true
  try {
    const data = await changeAttendingDoctor(props.encounter.encounter_no, {
      to_doctor_id: changeForm.to_doctor_id.trim(),
      effective_at_ms: toEpochMs(changeForm.effective_at) || 0,
      pending_items_json: JSON.stringify(pending),
      reason: changeForm.reason.trim(),
      expected_version: props.encounter.version
    })
    changeResult.value = data?.change || null
    changeVisible.value = false
    ElMessage.success('主管医生交接已发起，等待目标医生确认')
  } catch (failure) {
    changeError.value = failure?.message || '发起主管医生交接失败'
  } finally {
    saving.value = false
  }
}

const acceptVisible = ref(false)
const acceptError = ref('')
const acceptForm = reactive({ change_id: '', expected_version: 1 })

function openAccept() {
  if (isClosed.value) {
    ElMessage.warning('住院周期已关闭，不能确认主管医生交接')
    return
  }
  acceptForm.change_id = changeResult.value?.change_id || ''
  acceptForm.expected_version = changeResult.value?.version || 1
  acceptError.value = ''
  acceptVisible.value = true
}

async function submitAccept() {
  if (saving.value) return
  if (isClosed.value) {
    acceptError.value = '住院周期已关闭，不能确认主管医生交接'
    ElMessage.warning(acceptError.value)
    return
  }
  acceptError.value = ''
  if (!acceptForm.change_id.trim()) {
    acceptError.value = '请填写交接单编号'
    return
  }
  if (!Number.isInteger(Number(acceptForm.expected_version)) || Number(acceptForm.expected_version) < 1) {
    acceptError.value = '请填写正确的交接单版本'
    return
  }
  saving.value = true
  try {
    const data = await acceptAttendingDoctorChange(acceptForm.change_id.trim(), {
      expected_version: Number(acceptForm.expected_version)
    })
    acceptVisible.value = false
    if (data?.change) changeResult.value = data.change
    ElMessage.success('主管医生交接已确认')
    emit('refresh-encounter')
  } catch (failure) {
    acceptError.value = failure?.message || '确认主管医生交接失败'
  } finally {
    saving.value = false
  }
}

// 终末离院
const terminateVisible = ref(false)
const terminateError = ref('')
const terminateForm = reactive({
  termination_type: 'TRANSFER',
  occurred_at: null,
  secondary_actor_id: '',
  receiver_confirmation: '',
  reason: '',
  summary: '',
  family_notified: false,
  risk_explained: false,
  family_confirmed: false,
  evidence_note: ''
})

function openTerminate() {
  terminateForm.termination_type = 'TRANSFER'
  terminateForm.occurred_at = new Date()
  terminateForm.secondary_actor_id = ''
  terminateForm.receiver_confirmation = ''
  terminateForm.reason = ''
  terminateForm.summary = ''
  terminateForm.family_notified = false
  terminateForm.risk_explained = false
  terminateForm.family_confirmed = false
  terminateForm.evidence_note = ''
  terminateError.value = ''
  terminateVisible.value = true
}

function validateTerminate() {
  const type = terminateForm.termination_type
  const occurred = toEpochMs(terminateForm.occurred_at)
  if (!occurred) return '请选择发生时间'
  if (occurred > Date.now() + 5 * 60 * 1000) return '发生时间不能晚于当前时间'
  if (!terminateForm.reason.trim()) return '请填写终末离院原因'
  if (!terminateForm.summary.trim()) return '请填写离院/终末摘要'
  if (type === 'TRANSFER') {
    if (!terminateForm.receiver_confirmation.trim()) return '转院必须填写接收机构确认信息'
  } else {
    const secondary = terminateForm.secondary_actor_id.trim()
    if (!secondary) return `${labelOf(TERMINATION_TYPE_LABELS, type)}必须填写独立第二复核人`
    if (store.doctorId && secondary === store.doctorId) return '第二复核人不能是当前登录医生'
  }
  if (type === 'AUTO_DISCHARGE' && (!terminateForm.risk_explained || !terminateForm.family_confirmed)) {
    return '自动离院必须确认已告知风险并取得患者/家属确认'
  }
  if (type !== 'TRANSFER' && !terminateForm.family_notified && !terminateForm.evidence_note.trim()) {
    return '请勾选已通知患者/家属或填写通知证据说明'
  }
  return ''
}

async function submitTerminate() {
  if (saving.value) return
  terminateError.value = validateTerminate()
  if (terminateError.value) return
  const occurred = toEpochMs(terminateForm.occurred_at)
  const evidence = {
    patient_or_family_notified: terminateForm.family_notified,
    risk_explained: terminateForm.risk_explained,
    patient_or_family_confirmed: terminateForm.family_confirmed,
    note: terminateForm.evidence_note.trim(),
    recorded_at_ms: Date.now()
  }
  saving.value = true
  try {
    const data = await terminateInpatientStay(props.encounter.encounter_no, {
      termination_type: terminateForm.termination_type,
      occurred_at_ms: occurred,
      reason: terminateForm.reason.trim(),
      summary_json: JSON.stringify({ summary: terminateForm.summary.trim() }),
      notification_evidence_json: JSON.stringify(evidence),
      receiver_confirmation:
        terminateForm.termination_type === 'TRANSFER' ? terminateForm.receiver_confirmation.trim() : undefined,
      secondary_actor_id:
        terminateForm.termination_type !== 'TRANSFER' ? terminateForm.secondary_actor_id.trim() : undefined
    })
    terminateVisible.value = false
    ElMessage.success(`终末离院已办理：${labelOf(ENCOUNTER_STATUS_LABELS, data?.encounter?.status)}`)
    emit('refresh-encounter')
    await loadLevels()
  } catch (failure) {
    terminateError.value = failure?.message || '办理终末离院失败'
  } finally {
    saving.value = false
  }
}

onMounted(loadLevels)
</script>

<style scoped>
.gov-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.gov-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .gov-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
