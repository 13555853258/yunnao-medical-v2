<template>
  <div class="ca-page">
    <button type="button" class="ca-back" @click="goBack">{{ backTarget.label }}</button>

    <div v-if="loading && !encounter" class="ca-card"><div class="ca-empty">正在加载住院信息…</div></div>
    <div v-else-if="fatalError && !encounter" class="ca-card">
      <div class="ca-error">{{ fatalError }}</div>
      <el-button type="primary" @click="loadEncounter">重新加载</el-button>
    </div>

    <template v-else-if="encounter">
      <div class="ca-page-head">
        <div>
          <h1>
            住院号 {{ encounter.encounter_no }}
            <el-tag size="small" effect="plain" :type="ENCOUNTER_STATUS_TONES[encounter.status] || 'info'" style="margin-left: 8px; vertical-align: middle">
              {{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}
            </el-tag>
            <span v-if="encounter.demo" class="ca-demo" style="margin-left: 8px; vertical-align: middle">演示数据</span>
          </h1>
          <p>
            <template v-if="patientName">
              患者 {{ patientName }}（编号 <span class="ca-mono">{{ encounter.patient_id }}</span>）
            </template>
            <template v-else>
              患者编号 <span class="ca-mono">{{ encounter.patient_id }}</span>
            </template>
            · 病案号 <span class="ca-mono">{{ encounter.case_no }}</span>
            · 版本 v{{ encounter.version }} · 更新 {{ formatDateTime(encounter.updated_at_ms) }}
          </p>
        </div>
        <div class="ca-page-actions">
          <div class="ca-action-group">
            <InpatientNotificationsBell :ward-id="encounter.ward_id || ''" />
            <el-button plain @click="goAgentTasks">AI 助手</el-button>
          </div>
          <div class="ca-action-group">
            <el-button :loading="loading" @click="loadEncounter">刷新</el-button>
            <el-button plain @click="openProfileDialog">病案资料</el-button>
            <el-button plain @click="openImportDialog">导入门诊资料</el-button>
          </div>
          <div class="ca-action-group">
            <el-button plain :disabled="isClosed" :title="isClosed ? closedReason : ''" @click="openEditDialog">编辑住院信息</el-button>
            <el-button plain :disabled="isClosed" :title="isClosed ? closedReason : ''" @click="openTransferDialog">转床</el-button>
            <el-button type="primary" plain :disabled="isClosed" :title="isClosed ? closedReason : ''" @click="openDischargeDialog">办理出院</el-button>
          </div>
          <span v-if="isClosed" class="ca-meta" style="flex-basis: 100%; text-align: right">{{ closedReason }}</span>
        </div>
      </div>

      <div v-if="admissionSource" class="ca-meta" style="margin: -4px 0 12px">
        来源：{{ labelOf(PRE_ADMISSION_SOURCE_LABELS, admissionSource.source) }} · 预入院号
        <span class="ca-mono">{{ admissionSource.pre_admission_no || '—' }}</span>
        <template v-if="admissionSource.source_encounter_id">
          · 门诊就诊号 <span class="ca-mono">{{ admissionSource.source_encounter_id }}</span>
          <el-button link type="primary" size="small" @click="openOutpatientSource">查看门诊病历</el-button>
        </template>
      </div>

      <div v-if="fatalError" class="ca-error">{{ fatalError }}</div>
      <div v-if="isArchived" class="ca-warn">该住院病案已归档，正式内容只读；如确需更正，请通过已签署文书的修订流程处理。</div>

      <div class="ca-card">
        <div class="ca-card-head">
          <div>
            <h3>住院摘要</h3>
            <p>当前住院的基本信息与诊断摘要。</p>
          </div>
        </div>
        <div class="ca-kv-grid">
          <div class="ca-kv">
            <span class="ca-kv-label">科室</span>
            <div class="ca-kv-value">{{ encounter.department || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">主治医生工号</span>
            <div class="ca-kv-value"><span class="ca-mono">{{ encounter.attending_doctor_id || '—' }}</span></div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">病区 / 床位</span>
            <div class="ca-kv-value">
              {{ facility.wards[encounter.ward_id] || encounter.ward_id || '—' }}
              /
              {{ facility.beds[encounter.bed_id] || encounter.bed_id || '—' }}
            </div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">责任护士组/护理单元</span>
            <div class="ca-kv-value">{{ encounter.responsible_nursing_resource || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">护理级别</span>
            <div class="ca-kv-value">{{ labelOf(NURSING_LEVEL_LABELS, encounter.nursing_level) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">病情等级</span>
            <div class="ca-kv-value">{{ encounter.condition_level || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">入院时间</span>
            <div class="ca-kv-value">{{ formatDateTime(encounter.admitted_at_ms) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">出院时间</span>
            <div class="ca-kv-value">{{ formatDateTime(encounter.discharged_at_ms) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">主诉</span>
            <div class="ca-kv-value ca-pre">{{ encounter.chief_complaint || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">入院诊断</span>
            <div class="ca-kv-value ca-pre">{{ encounter.admission_diagnosis || '—' }}</div>
          </div>
        </div>
      </div>

      <div class="ca-card">
        <div class="ca-tabs-with-help">
          <el-tabs v-model="activeTab" @tab-change="onTabChange">
            <el-tab-pane label="病历文书" name="documents" lazy>
              <EncounterDocuments :key="encounter.encounter_no" :encounter="encounter" />
            </el-tab-pane>
            <el-tab-pane label="医嘱与记录" name="records" lazy>
              <EncounterClinical :key="`clinical-${encounter.encounter_no}`" :encounter="encounter" @refresh-encounter="loadEncounter" />
            </el-tab-pane>
            <el-tab-pane label="首页与归档" name="archive" lazy>
              <el-tabs v-model="archiveTab" class="workspace-subtabs">
                <el-tab-pane label="病案首页" name="homepage">
                  <EncounterHomepage :key="encounter.encounter_no" :encounter="encounter" />
                </el-tab-pane>
                <el-tab-pane label="出院归档与导出" name="archive">
                  <EncounterArchive :key="encounter.encounter_no" :encounter="encounter" @status-changed="loadEncounter" />
                </el-tab-pane>
              </el-tabs>
            </el-tab-pane>
          </el-tabs>
          <CaHelpTip class="ca-help-abs" label="住院页签说明" :text="TAB_GUIDE_TEXT" />
        </div>
      </div>

      <!-- 编辑住院信息 -->
      <el-dialog v-model="editVisible" title="编辑住院信息" width="640px" :close-on-click-modal="false">
        <div class="ca-dialog-help-row">
          <span class="ca-meta">说明</span>
          <CaHelpTip
            label="编辑住院信息说明"
            text="保存后会更新本次住院信息；病情变化和修改必须填写原因。护理级别在办理入院时确定，当前页面只读。"
          />
        </div>
        <div v-if="editConflict" class="ca-dialog-warn" role="alert">
          住院信息已被其他操作更新，已刷新最新住院信息。为避免覆盖他人修改，请关闭本窗口后重新打开并核对最新信息。
        </div>
        <div v-if="editError" class="ca-dialog-error" role="alert">{{ editError }}</div>
        <el-form class="ca-dialog-form" label-position="top">
          <div class="enc-grid">
            <el-form-item label="责任护士组/护理单元（可选）">
              <el-input v-model="editForm.responsible_nursing_resource" maxlength="128" />
            </el-form-item>
            <el-form-item label="护理级别（只读）">
              <div class="ca-kv-value">{{ labelOf(NURSING_LEVEL_LABELS, encounter?.nursing_level) }}</div>
              <div class="ca-meta" style="margin-top: 4px">护理级别在办理入院时确定，当前页面只读。</div>
            </el-form-item>
            <el-form-item label="病情等级（必填）" required>
              <el-select v-model="editForm.condition_level" filterable allow-create default-first-option style="width: 100%">
                <el-option v-for="item in CONDITION_LEVEL_OPTIONS" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
            <el-form-item label="主诉（必填）" required class="enc-grid-full">
              <el-input v-model="editForm.chief_complaint" maxlength="500" />
            </el-form-item>
            <el-form-item label="入院诊断（必填）" required class="enc-grid-full">
              <el-input v-model="editForm.admission_diagnosis" maxlength="500" />
            </el-form-item>
            <el-form-item label="修改原因（必填）" required class="enc-grid-full">
              <el-input v-model="editForm.reason" maxlength="500" placeholder="例如 患者病情变化，更新主诉与入院诊断" />
            </el-form-item>
          </div>
        </el-form>
        <template #footer>
          <el-button :disabled="saving" @click="editVisible = false">取消</el-button>
          <el-button type="primary" :loading="saving" @click="submitEdit">保存住院信息</el-button>
        </template>
      </el-dialog>

      <!-- 转床 -->
      <el-dialog v-model="transferVisible" title="办理转床" width="560px" :close-on-click-modal="false">
        <div class="ca-dialog-help-row">
          <span class="ca-meta">说明</span>
          <CaHelpTip label="转床说明" text="转床后会占用新床位并释放原床位；这里只列出当前空闲床位。" />
        </div>
        <div v-if="transferError" class="ca-dialog-error">{{ transferError }}</div>
        <el-form class="ca-dialog-form" label-position="top">
          <el-form-item label="目标病区（必填）" required>
            <el-select v-model="transferForm.ward_id" placeholder="请选择病区" style="width: 100%; margin-bottom: 8px" :loading="transferWardsLoading" @change="loadTransferBeds">
              <el-option
                v-for="ward in transferWards"
                :key="ward.ward_id"
                :label="`${ward.name}（${ward.department}）${ward.demo ? ' · 演示' : ''}`"
                :value="ward.ward_id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="空闲床位（必填）" required>
            <el-select v-model="transferForm.bed_id" placeholder="请选择空闲床位" style="width: 100%" :loading="transferBedsLoading" :disabled="!transferForm.ward_id">
              <el-option
                v-for="bed in transferBeds"
                :key="bed.bed_id"
                :label="`${bed.room_no} 房 ${bed.bed_no} 床 · ${labelOf(GENDER_LABELS_MAP, bed.allowed_gender)}${bed.isolation_kind ? ' · ' + bed.isolation_kind : ''}${bed.demo ? ' · 演示' : ''}`"
                :value="bed.bed_id"
              />
            </el-select>
            <div v-if="transferForm.ward_id && !transferBedsLoading && transferBeds.length === 0" class="ca-meta" style="margin-top: 4px">
              该病区当前没有符合患者性别的空闲床位，请刷新或更换病区。
            </div>
          </el-form-item>
          <el-form-item label="转床原因（必填）" required>
            <el-input v-model="transferForm.reason" maxlength="500" placeholder="例如 病情需要转入监护病区" />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button :disabled="transferring" @click="transferVisible = false">取消</el-button>
          <el-button plain :disabled="transferring" @click="reloadTransfer">刷新床位</el-button>
          <el-button type="primary" :loading="transferring" @click="submitTransfer">确认转床</el-button>
        </template>
      </el-dialog>

    </template>

    <EncounterDischargeDialog
      v-model="dischargeVisible"
      :encounter="encounter"
      @discharged="handleDischarged"
      @refresh-encounter="loadEncounter"
    />

    <CaseProfileDialog
      v-model="profileDialogVisible"
      :case-data="caseData || { version: 0, profile: {} }"
      @saved="handleProfileSaved"
      @refresh-requested="reloadProfileCase"
    />

    <CaseImportDialog
      v-if="encounter?.case_no"
      v-model="importVisible"
      :case-no="encounter.case_no"
      :case-data="caseData"
      :patient-id="encounter.patient_id"
      @updated="handleCaseImported"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { getCase, getEncounter, listBeds, listPreAdmissions, listWards } from '@/api/caseAssistant'
import {
  CONDITION_LEVEL_OPTIONS,
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  ENCOUNTER_STATUS_TONES,
  GENDER_LABELS_MAP,
  NURSING_LEVEL_LABELS,
  PRE_ADMISSION_SOURCE_LABELS,
  formatDateTime,
  labelOf
} from '@/utils/caseAssistant'
import { casePatientName, encounterBackTarget } from '@/utils/recordDisplay'
import { findAdmissionSource } from '@/utils/outpatientTransfer'
import EncounterDocuments from './components/EncounterDocuments.vue'
import EncounterClinical from './components/EncounterClinical.vue'
import EncounterHomepage from './components/EncounterHomepage.vue'
import EncounterArchive from './components/EncounterArchive.vue'
import EncounterDischargeDialog from './components/EncounterDischargeDialog.vue'
import CaseProfileDialog from './components/CaseProfileDialog.vue'
import CaseImportDialog from './components/CaseImportDialog.vue'
import InpatientNotificationsBell from './components/InpatientNotificationsBell.vue'
import { useEncounterActions } from './useEncounterActions'
import CaHelpTip from './components/CaHelpTip.vue'

const TAB_GUIDE_TEXT = '「病历文书」是入院记录、病程记录、出院小结等需要提交和签署的正式文书；「医嘱与记录」是日常医嘱、临床记录、生命体征和检查检验结果；「首页与归档」是病案首页、出院归档与导出；需要签名归档的正式病历请到「病历文书」页签。'

const props = defineProps({
  encounterNo: { type: String, required: true }
})

const route = useRoute()
const router = useRouter()

const TABS = ['documents', 'records', 'archive']
const LEGACY_TAB_MAP = {
  clinical: 'records',
  nursing: 'records',
  deadlines: 'documents',
  quality: 'archive',
  homepage: 'archive',
  timeline: 'records'
}

function normalizeTab(rawTab) {
  if (rawTab === 'archive') return { tab: 'archive', archiveTab: 'archive' }
  if (rawTab === 'homepage' || rawTab === 'quality') {
    return { tab: 'archive', archiveTab: rawTab === 'homepage' ? 'homepage' : 'archive' }
  }
  if (TABS.includes(rawTab)) return { tab: rawTab, archiveTab: 'homepage' }
  if (LEGACY_TAB_MAP[rawTab]) return { tab: LEGACY_TAB_MAP[rawTab], archiveTab: 'homepage' }
  return { tab: 'documents', archiveTab: 'homepage' }
}

const initialTab = normalizeTab(route.query?.tab)
const activeTab = ref(initialTab.tab)
const archiveTab = ref(initialTab.archiveTab)

watch(
  () => route.query?.tab,
  (tab) => {
    const next = normalizeTab(tab)
    if (next.tab !== activeTab.value) activeTab.value = next.tab
    if (next.archiveTab) archiveTab.value = next.archiveTab
  }
)

const encounter = ref(null)
const caseData = ref(null)
const patientName = ref('')
let patientNameSeq = 0
const loading = ref(false)
const fatalError = ref('')
const facility = reactive({ wards: {}, beds: {} })
const profileDialogVisible = ref(false)
const admissionSource = ref(null)
const importVisible = ref(false)
let admissionSourceSeq = 0

async function loadAdmissionSource(target) {
  const seq = ++admissionSourceSeq
  admissionSource.value = null
  if (!target?.encounter_no || !target?.patient_id) return
  try {
    const data = await listPreAdmissions({ patient_id: target.patient_id, limit: 100 })
    if (seq !== admissionSourceSeq) return
    admissionSource.value = findAdmissionSource(data?.pre_admissions, target.encounter_no)
  } catch {
    // 来源信息仅作展示，读取失败不阻塞住院工作台。
    if (seq === admissionSourceSeq) admissionSource.value = null
  }
}

function openOutpatientSource() {
  const encounterId = String(admissionSource.value?.source_encounter_id || '').trim()
  if (!encounterId) return
  router.push(`/outpatient/${encodeURIComponent(encounterId)}`)
}

function openImportDialog() {
  if (!encounter.value?.case_no) {
    ElMessage.warning('当前住院记录没有关联病案')
    return
  }
  importVisible.value = true
}

function handleCaseImported(updated) {
  if (!updated) return
  caseData.value = updated
  patientName.value = casePatientName(updated)
}

const isArchived = computed(() => encounter.value?.status === 'ARCHIVED')
const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(encounter.value?.status))
const closedReason = computed(() => {
  if (!isClosed.value) return ''
  if (encounter.value?.status === 'ARCHIVED') return '住院病案已归档，不能修改或办理出院'
  return `当前住院状态为「${labelOf(ENCOUNTER_STATUS_LABELS, encounter.value?.status)}」，仅可查看`
})
const dischargeVisible = ref(false)
const backTarget = computed(() => encounterBackTarget(route.query || {}, encounter.value?.case_no))

function onTabChange(name) {
  // 保留 from 等查询参数，避免切换页签后丢失来源信息。
  const nextQuery = { ...(route.query || {}), tab: name }
  delete nextQuery.from
  router.replace({ query: nextQuery })
}

function goBack() {
  router.push(backTarget.value.to)
}

function goAgentTasks() {
  if (!encounter.value) return
  // 归档页签下再细分病案首页/出院归档，返回时需带回具体子页签；其余页签直接使用当前页签。
  const currentTab = activeTab.value === 'archive'
    ? (archiveTab.value || 'archive')
    : (activeTab.value || 'documents')
  const query = {
    encounter_no: encounter.value.encounter_no,
    patient_id: encounter.value.patient_id,
    from: 'encounter',
    from_tab: currentTab
  }
  router.push({ name: 'InpatientAgentTasks', query })
}

async function loadPatientName(caseNo) {
  const seq = ++patientNameSeq
  const target = String(caseNo || '').trim()
  if (!target) {
    patientName.value = ''
    caseData.value = null
    return
  }
  try {
    const data = await getCase(target)
    if (seq !== patientNameSeq) return
    const currentCase = data?.inpatient_case || data || null
    caseData.value = currentCase
    patientName.value = casePatientName(currentCase)
  } catch {
    // 患者姓名/病案资料仅用于展示，读取失败不阻塞住院工作台。
    if (seq === patientNameSeq) {
      patientName.value = ''
    }
  }
}

async function openProfileDialog() {
  const target = String(encounter.value?.case_no || '').trim()
  if (!target) {
    ElMessage.warning('当前住院记录没有关联病案')
    return
  }
  try {
    const data = await getCase(target)
    const currentCase = data?.inpatient_case || data || null
    if (!currentCase) throw new Error('未获取到病案资料')
    caseData.value = currentCase
    profileDialogVisible.value = true
  } catch (failure) {
    ElMessage.error(failure?.message || '加载病案资料失败')
  }
}

async function reloadProfileCase() {
  const target = String(caseData.value?.case_no || encounter.value?.case_no || '').trim()
  if (!target) return
  try {
    const data = await getCase(target)
    const currentCase = data?.inpatient_case || data || null
    if (currentCase) {
      caseData.value = currentCase
      patientName.value = casePatientName(currentCase)
    }
  } catch (failure) {
    ElMessage.error(failure?.message || '刷新病案资料失败')
  }
}

function handleProfileSaved(updated) {
  if (updated) {
    caseData.value = updated
    patientName.value = casePatientName(updated)
  }
}

let facilitySeq = 0
async function loadFacility() {
  const seq = ++facilitySeq
  try {
    const [wardData, bedData] = await Promise.all([
      listWards({ include_disabled: true, limit: 100 }),
      listBeds({ limit: 100 })
    ])
    if (seq !== facilitySeq) return
    const wards = {}
    ;(wardData?.wards || []).forEach((ward) => { wards[ward.ward_id] = `${ward.name}（${ward.department}）` })
    const beds = {}
    ;(bedData?.beds || []).forEach((bed) => { beds[bed.bed_id] = `${bed.room_no} 房 ${bed.bed_no} 床` })
    facility.wards = wards
    facility.beds = beds
  } catch {
    // 仅用于显示名称，失败不影响业务
  }
}

let encounterSeq = 0
async function loadEncounter() {
  if (!props.encounterNo) return
  const seq = ++encounterSeq
  const encounterNo = props.encounterNo
  loading.value = true
  fatalError.value = ''
  try {
    const data = await getEncounter(encounterNo)
    if (seq !== encounterSeq) return
    encounter.value = data?.encounter || null
    if (!encounter.value) {
      fatalError.value = '未获取到住院信息，请稍后重试'
    } else {
      loadPatientName(encounter.value.case_no)
      loadAdmissionSource(encounter.value)
    }
  } catch (failure) {
    if (seq !== encounterSeq) return
    if (!encounter.value) fatalError.value = failure?.message || '加载住院信息失败'
    else ElMessage.error(failure?.message || '刷新住院信息失败')
  } finally {
    if (seq === encounterSeq) loading.value = false
  }
}

const {
  saving,
  editVisible,
  editError,
  editConflict,
  editForm,
  openEditDialog,
  submitEdit,
  transferVisible,
  transferring,
  transferError,
  transferWards,
  transferBeds,
  transferWardsLoading,
  transferBedsLoading,
  transferForm,
  openTransferDialog,
  loadTransferBeds,
  reloadTransfer,
  submitTransfer
} = useEncounterActions({
  encounter,
  isArchived,
  isClosed,
  loadEncounter,
  loadFacility
})

function openDischargeDialog() {
  if (!encounter.value) return
  if (isClosed.value) {
    ElMessage.warning(
      encounter.value.status === 'ARCHIVED'
        ? '住院病案已归档，不能办理出院'
        : '当前住院记录已关闭，不能重复办理出院'
    )
    return
  }
  dischargeVisible.value = true
}

async function handleDischarged() {
  await loadEncounter()
  if (isClosed.value) {
    activeTab.value = 'archive'
    archiveTab.value = 'archive'
    router.replace({ query: { ...(route.query || {}), tab: 'archive' } })
  }
  await loadFacility()
}

watch(
  () => props.encounterNo,
  () => {
    encounter.value = null
    patientName.value = ''
    patientNameSeq += 1
    admissionSourceSeq += 1
    admissionSource.value = null
    loadEncounter()
  }
)

onMounted(() => {
  loadEncounter()
  loadFacility()
})
</script>

<style scoped>
.ca-link { color: #167346; text-decoration: none; }
.ca-link:hover { text-decoration: underline; }
.enc-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.enc-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .enc-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
