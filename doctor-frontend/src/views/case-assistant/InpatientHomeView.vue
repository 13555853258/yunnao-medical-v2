<template>
  <div class="ca-page">
    <div class="ca-page-head">
      <div>
        <h1>住院管理</h1>
        <p>按待入院、在院和已出院查看患者；进入患者页后完成病历文书、医嘱记录、护理与归档。</p>
        <div v-if="aiStatus" class="home-ai-status" role="status">
          <span class="home-ai-status-label">AI 助手状态</span>
          <span class="home-ai-status-item">
            <span>AI 生成文书</span>
            <el-tag size="small" effect="plain" :type="aiReadinessTone(aiStatus.document_generation)">{{ aiReadinessText(aiStatus.document_generation) }}</el-tag>
          </span>
          <span class="home-ai-status-item">
            <span>AI 检查文书</span>
            <el-tag size="small" effect="plain" :type="aiReadinessTone(aiStatus.quality_ai)">{{ aiReadinessText(aiStatus.quality_ai) }}</el-tag>
          </span>
          <CaHelpTip label="AI 助手状态说明" :text="aiStatusHelpText" />
        </div>
      </div>
      <div class="ca-page-actions">
        <InpatientNotificationsBell />
        <el-button plain @click="goAgentTasks">AI 助手</el-button>
        <el-button :loading="refreshing" @click="refreshAll">刷新</el-button>
        <el-button plain @click="wardDialogVisible = true">病区/床位设置</el-button>
        <el-button type="primary" @click="openNewPatientDialog">新建住院</el-button>
      </div>
    </div>

    <div v-if="facilityError" class="ca-error" role="alert">
      {{ facilityError }}
      <el-button size="small" text type="primary" @click="loadFacility">重试</el-button>
    </div>

    <div class="ca-card">
      <el-tabs v-model="activeTab" @tab-change="onTabChange">
        <el-tab-pane :label="`待入院（${activePreAdmissions.length}）`" name="pending">
          <div class="ca-toolbar">
            <el-input
              v-model="patientFilter"
              class="ca-grow"
              placeholder="按患者编号筛选"
              clearable
              @keyup.enter="search"
              @clear="search"
            />
            <el-input
              v-model="pendingKeyword"
              class="ca-grow"
              placeholder="筛选预入院号 / 病案号 / 姓名 / 门诊就诊号 / 科室"
              clearable
            />
            <el-select v-model="statusFilter" clearable placeholder="全部待入院状态" style="width: 170px" @change="search">
              <el-option v-for="(label, value) in activeStatusOptions" :key="value" :label="label" :value="value" />
            </el-select>
            <el-select v-model="wardFilter" clearable placeholder="全部病区" style="width: 190px" @change="search">
              <el-option v-for="ward in wards" :key="ward.ward_id" :label="ward.name" :value="ward.ward_id" />
            </el-select>
            <el-button type="primary" plain :loading="preLoading" @click="search">查询</el-button>
            <el-button @click="resetPendingFilters">重置</el-button>
          </div>

          <div v-if="preError" class="ca-error" role="alert">{{ preError }}</div>

          <el-table v-loading="preLoading" :data="activePreAdmissions" empty-text="暂无待入院患者">
            <el-table-column label="患者 / 病案" min-width="190">
              <template #default="{ row }">
                <div>{{ patientLabel(row.patient_id) }}</div>
                <div class="ca-meta">
                  预入院号 <span class="ca-mono">{{ row.pre_admission_no }}</span>
                </div>
                <div class="ca-meta">
                  病案号 <span class="ca-mono">{{ row.case_no || '—' }}</span>
                </div>
                <div v-if="row.source === 'OUTPATIENT' && row.source_encounter_id" class="ca-meta">
                  门诊就诊号 <span class="ca-mono">{{ row.source_encounter_id }}</span>
                  <el-button link type="primary" size="small" @click="openOutpatientRecord(row.source_encounter_id)">查看门诊病历</el-button>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="状态 / 优先级" min-width="150">
              <template #default="{ row }">
                <el-tag size="small" effect="plain" :type="PRE_ADMISSION_STATUS_TONES[row.status] || 'info'">
                  {{ labelOf(PRE_ADMISSION_STATUS_LABELS, row.status) }}
                </el-tag>
                <div class="ca-meta" style="margin-top: 4px">
                  {{ labelOf(PRIORITY_LABELS, row.priority) }} · {{ labelOf(PRE_ADMISSION_SOURCE_LABELS, row.source) }}
                </div>
              </template>
            </el-table-column>
            <el-table-column label="病区 / 床位" min-width="210">
              <template #default="{ row }">
                <div>{{ wardName(row.preferred_ward_id) }} · {{ row.department || '—' }}</div>
                <div class="ca-meta">
                  <template v-if="row.reserved_bed_id">已预留：{{ bedName(row.reserved_bed_id) }}</template>
                  <template v-else-if="row.preferred_bed_id">意向：{{ bedName(row.preferred_bed_id) }}</template>
                  <template v-else>等待床位分配</template>
                </div>
                <div v-if="row.reserved_bed_id && row.reservation_expires_at_ms" class="ca-meta">
                  预留至 {{ formatDateTime(row.reservation_expires_at_ms) }}
                </div>
              </template>
            </el-table-column>
            <el-table-column label="入院原因 / 初步诊断" min-width="200">
              <template #default="{ row }">
                <div class="ca-pre">{{ row.admission_reason || '—' }}</div>
                <div class="ca-meta">{{ row.preliminary_diagnosis || '未填写初步诊断' }}</div>
              </template>
            </el-table-column>
            <el-table-column label="登记时间" min-width="150">
              <template #default="{ row }">
                <div>{{ formatDateTime(row.created_at_ms) }}</div>
                <div class="ca-meta">v{{ row.version }}</div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="330" fixed="right">
              <template #default="{ row }">
                <div class="pre-actions">
                  <el-button
                    v-if="row.status === 'RESERVED'"
                    size="small"
                    type="primary"
                    @click="openAdmit(row)"
                  >确认入院</el-button>
                  <el-button
                    v-else
                    size="small"
                    type="primary"
                    @click="openReserve(row)"
                  >预留床位</el-button>
                  <el-button size="small" plain @click="openProfile(row.case_no)">病案资料</el-button>
                  <el-button size="small" plain :disabled="!row.case_no" @click="openImport(row)">导入资料</el-button>
                  <el-button size="small" plain @click="openCancel(row)">取消</el-button>
                </div>
              </template>
            </el-table-column>
          </el-table>
          <CaPager
            v-model:page="prePage"
            v-model:limit="preLimit"
            :count="preAdmissions.length"
            :loading="preLoading"
            may-have-more
          />
        </el-tab-pane>

        <el-tab-pane :label="`在院（${inHospitalRows.length}）`" name="in">
          <div class="ca-toolbar">
            <el-input
              v-model="encounterKeyword"
              class="ca-grow"
              placeholder="按患者、住院号、病案号或科室筛选"
              clearable
            />
            <el-button :loading="encountersLoading" @click="loadEncounters">刷新</el-button>
            <span class="ca-meta">最多展示最近 100 条住院记录。</span>
          </div>
          <div v-if="encountersError" class="ca-error" role="alert">
            {{ encountersError }}
            <el-button size="small" text type="primary" @click="loadEncounters">重试</el-button>
          </div>
          <el-table v-loading="encountersLoading" :data="inHospitalRows" empty-text="当前没有在院患者">
            <el-table-column label="患者" min-width="150">
              <template #default="{ row }">
                <div>{{ patientLabel(row.patient_id) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="住院号 / 病案号" min-width="190">
              <template #default="{ row }">
                <div class="ca-mono">{{ row.encounter_no }}</div>
                <div class="ca-meta ca-mono">{{ row.case_no || '—' }}</div>
              </template>
            </el-table-column>
            <el-table-column label="状态" min-width="110">
              <template #default="{ row }">
                <el-tag size="small" effect="plain" :type="ENCOUNTER_STATUS_TONES[row.status] || 'info'">
                  {{ labelOf(ENCOUNTER_STATUS_LABELS, row.status) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="科室 / 病区 / 床位" min-width="220">
              <template #default="{ row }">
                <div>{{ row.department || '—' }}</div>
                <div class="ca-meta">{{ wardName(row.ward_id) }} · {{ bedName(row.bed_id) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="入院时间" min-width="150">
              <template #default="{ row }">{{ formatDateTime(row.admitted_at_ms) }}</template>
            </el-table-column>
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" @click="goEncounter(row.encounter_no)">进入患者页</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane :label="`已出院（${closedRows.length}）`" name="closed">
          <div class="ca-toolbar">
            <el-input
              v-model="encounterKeyword"
              class="ca-grow"
              placeholder="按患者、住院号、病案号或科室筛选"
              clearable
            />
            <el-button :loading="encountersLoading" @click="loadEncounters">刷新</el-button>
            <span class="ca-meta">已出院、归档及终末离院记录均在此查看。</span>
          </div>
          <div v-if="encountersError" class="ca-error" role="alert">
            {{ encountersError }}
            <el-button size="small" text type="primary" @click="loadEncounters">重试</el-button>
          </div>
          <el-table v-loading="encountersLoading" :data="closedRows" empty-text="暂无已出院患者">
            <el-table-column label="患者" min-width="150">
              <template #default="{ row }">
                <div>{{ patientLabel(row.patient_id) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="住院号 / 病案号" min-width="190">
              <template #default="{ row }">
                <div class="ca-mono">{{ row.encounter_no }}</div>
                <div class="ca-meta ca-mono">{{ row.case_no || '—' }}</div>
              </template>
            </el-table-column>
            <el-table-column label="状态" min-width="130">
              <template #default="{ row }">
                <el-tag size="small" effect="plain" :type="ENCOUNTER_STATUS_TONES[row.status] || 'info'">
                  {{ labelOf(ENCOUNTER_STATUS_LABELS, row.status) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="科室 / 病区" min-width="190">
              <template #default="{ row }">
                <div>{{ row.department || '—' }}</div>
                <div class="ca-meta">{{ wardName(row.ward_id) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="入院 / 出院时间" min-width="190">
              <template #default="{ row }">
                <div>入 {{ formatDateTime(row.admitted_at_ms) }}</div>
                <div class="ca-meta">出 {{ formatDateTime(row.discharged_at_ms) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" @click="goEncounter(row.encounter_no)">查看患者页</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 新建住院第一步：确定患者病案 -->
    <el-dialog v-model="newPatientVisible" title="新建住院：第一步 选择患者" width="500px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="新建住院选择患者说明" text="输入患者编号建立或打开病案，下一步填写预入院登记。患者已有病案时会直接复用，不会重复建档。" />
      </div>
      <div v-if="newPatientError" class="ca-dialog-error" role="alert">{{ newPatientError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitNewPatient">
        <el-form-item label="患者编号（必填）" required>
          <el-input v-model="newPatientForm.patient_id" placeholder="例如 P10001" maxlength="64" clearable :disabled="newPatientCreating" />
        </el-form-item>
        <el-form-item label="建档原因（可选）">
          <el-input v-model="newPatientForm.reason" placeholder="例如 首次住院评估" maxlength="500" :disabled="newPatientCreating" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="newPatientCreating" @click="newPatientVisible = false">取消</el-button>
        <el-button type="primary" :loading="newPatientCreating" @click="submitNewPatient">下一步：登记预入院</el-button>
      </template>
    </el-dialog>

    <PreAdmissionCreateDialog
      v-model="createVisible"
      :form="createForm"
      :wards="wards"
      :beds="beds"
      :patient-gender="createPatientGender"
      :creating="creating"
      :error="createError"
      :facility-loaded="facilityLoaded"
      @ward-change="onWardChange($event, wards)"
      @submit="handleCreate"
    />

    <PreAdmissionActionDialogs
      v-model:reserve-visible="reserveVisible"
      :reserve-target="reserveTarget"
      :reserve-form="reserveForm"
      :reserve-beds="reserveBeds"
      :reserving="reserving"
      :reserve-error="reserveError"
      v-model:admit-visible="admitVisible"
      :admit-target="admitTarget"
      :admit-form="admitForm"
      :admitting="admitting"
      :admit-error="admitError"
      v-model:cancel-visible="cancelVisible"
      :cancel-target="cancelTarget"
      :cancel-form="cancelForm"
      :cancelling="cancelling"
      :cancel-error="cancelError"
      :wards="wards"
      :bed-name="bedShortName"
      @submit-reserve="handleReserve"
      @submit-admit="handleAdmit"
      @submit-cancel="handleCancel"
    />

    <WardBedDialog v-model="wardDialogVisible" />

    <CaseProfileDialog
      v-model="profileDialogVisible"
      :case-data="profileCaseData"
      @saved="handleProfileSaved"
      @refresh-requested="reloadProfileCase"
    />

    <CaseImportDialog
      v-model="importVisible"
      :case-no="importCaseNo"
      :patient-id="importPatientId"
      @updated="handleCaseImported"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  createCase,
  getAssistantAiStatus,
  getCase,
  listBeds,
  listCases,
  listEncounters,
  listWards
} from '@/api/caseAssistant'
import {
  aiReadinessText,
  aiReadinessTone,
  documentAiReadinessNotice
} from '@/utils/documentLabels'
import {
  ACTIVE_ENCOUNTER_STATUSES,
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  ENCOUNTER_STATUS_TONES,
  PRE_ADMISSION_SOURCE_LABELS,
  PRE_ADMISSION_STATUS_LABELS,
  PRE_ADMISSION_STATUS_TONES,
  PRIORITY_LABELS,
  bedAllowedForPatient,
  formatDateTime,
  labelOf
} from '@/utils/caseAssistant'
import { casePatientName } from '@/utils/recordDisplay'
import CaPager from './components/CaPager.vue'
import PreAdmissionCreateDialog from './components/PreAdmissionCreateDialog.vue'
import PreAdmissionActionDialogs from './components/PreAdmissionActionDialogs.vue'
import WardBedDialog from './components/WardBedDialog.vue'
import CaseProfileDialog from './components/CaseProfileDialog.vue'
import CaseImportDialog from './components/CaseImportDialog.vue'
import InpatientNotificationsBell from './components/InpatientNotificationsBell.vue'
import CaHelpTip from './components/CaHelpTip.vue'
import { usePreAdmission } from './usePreAdmission'

const route = useRoute()
const router = useRouter()

const TAB_NAMES = ['pending', 'in', 'closed']
const initialTab = TAB_NAMES.includes(route.query?.tab) ? route.query.tab : 'pending'
const initialPatientId = computed(() =>
  typeof route.query?.patient_id === 'string' ? route.query.patient_id : ''
)
const activeTab = ref(initialTab)
const refreshing = ref(false)
const aiStatus = ref(null)
let aiStatusSeq = 0
let disposed = false

const aiReadinessNoticeText = computed(() => {
  const notice = documentAiReadinessNotice(aiStatus.value?.document_generation)
  if (notice) return notice
  if (aiStatus.value?.quality_ai?.ready === false) {
    return `AI 检查暂不可用：${aiReadinessText(aiStatus.value.quality_ai)}。基础规则检查仍然有效，人工文书可继续编辑；AI 生成的文书需 AI 检查就绪后才能提交。`
  }
  return ''
})

const aiStatusHelpText = computed(() => {
  const base = 'AI 病历助手可用（未配置模型时使用固定模板/规则）。'
  return aiReadinessNoticeText.value ? `${base}${aiReadinessNoticeText.value}` : base
})

function goAgentTasks() {
  router.push({ name: 'InpatientAgentTasks' })
}

async function loadAiStatus() {
  const seq = ++aiStatusSeq
  try {
    const data = await getAssistantAiStatus()
    if (disposed || seq !== aiStatusSeq) return
    if (data && typeof data === 'object' && (data.document_generation || data.quality_ai)) {
      aiStatus.value = data
    } else {
      aiStatus.value = null
    }
  } catch {
    // AI 状态仅作提示，接口失败或后端尚未部署时静默降级，不影响住院列表。
    if (disposed || seq !== aiStatusSeq) return
    aiStatus.value = null
  }
}

const wards = ref([])
const beds = ref([])
const facilityLoaded = ref(false)
const facilityError = ref('')
const wardDialogVisible = ref(false)

const patientNames = ref({})

const activeStatusOptions = {
  PENDING: PRE_ADMISSION_STATUS_LABELS.PENDING,
  WAITING: PRE_ADMISSION_STATUS_LABELS.WAITING,
  RESERVED: PRE_ADMISSION_STATUS_LABELS.RESERVED
}
const ACTIVE_PRE_STATUSES = Object.keys(activeStatusOptions)

const {
  preAdmissions,
  loading: preLoading,
  error: preError,
  statusFilter,
  wardFilter,
  patientFilter,
  page: prePage,
  limit: preLimit,
  loadPreAdmissions,
  search,
  resetFilters: resetPreFilters,
  createVisible,
  creating,
  createError,
  createForm,
  createPatientGender,
  openCreate,
  onWardChange,
  submitCreate,
  reserveVisible,
  reserving,
  reserveError,
  reserveTarget,
  reserveForm,
  reservePatientGender,
  openReserve,
  submitReserve,
  admitVisible,
  admitting,
  admitError,
  admitTarget,
  admitForm,
  openAdmit,
  submitAdmit,
  cancelVisible,
  cancelling,
  cancelError,
  cancelTarget,
  cancelForm,
  openCancel,
  submitCancel
} = usePreAdmission({
  initialPatientId: () => initialPatientId.value,
  onAdmitted: (encounter) => goEncounter(encounter.encounter_no)
})

const reserveBeds = computed(() => {
  if (!reserveTarget.value) return []
  return beds.value.filter(
    (bed) =>
      bed.ward_id === reserveTarget.value.preferred_ward_id &&
      bed.status === 'AVAILABLE' &&
      bedAllowedForPatient(bed, reservePatientGender.value)
  )
})

const pendingKeyword = ref('')
const activePreAdmissions = computed(() => {
  const list = preAdmissions.value.filter((item) => ACTIVE_PRE_STATUSES.includes(item?.status))
  const keyword = pendingKeyword.value.trim().toLowerCase()
  if (!keyword) return list
  return list.filter((row) =>
    [
      row.pre_admission_no,
      row.case_no,
      row.patient_id,
      patientNames.value[row.patient_id],
      row.source_encounter_id,
      row.department,
      row.admission_reason,
      row.preliminary_diagnosis,
      wards.value.find((item) => item.ward_id === row.preferred_ward_id)?.name
    ].some((value) => String(value || '').toLowerCase().includes(keyword))
  )
})

function resetPendingFilters() {
  pendingKeyword.value = ''
  resetPreFilters()
}

function openOutpatientRecord(encounterId) {
  const target = String(encounterId || '').trim()
  if (!target) return
  router.push(`/outpatient/${encodeURIComponent(target)}`)
}

// 新建住院第一步：选定/建立患者病案
const newPatientVisible = ref(false)
const newPatientCreating = ref(false)
const newPatientError = ref('')
const newPatientForm = reactive({ patient_id: '', reason: '' })

function openNewPatientDialog() {
  newPatientForm.patient_id = ''
  newPatientForm.reason = ''
  newPatientError.value = ''
  newPatientVisible.value = true
}

async function submitNewPatient() {
  if (newPatientCreating.value) return
  const patientId = newPatientForm.patient_id.trim()
  if (!patientId) {
    newPatientError.value = '请填写患者编号'
    return
  }
  newPatientCreating.value = true
  newPatientError.value = ''
  try {
    const data = await createCase({
      patient_id: patientId,
      reason: newPatientForm.reason.trim() || '建立住院病案'
    })
    const caseNo = data?.inpatient_case?.case_no
    if (!caseNo) throw new Error('未获取到病案号，请稍后重试')
    newPatientVisible.value = false
    ElMessage.success('病案已就绪，请继续登记预入院')
    // 复用预入院登记弹窗；纯手工新建住院默认使用“直接入院”来源。
    openCreate()
    createForm.case_no = caseNo
    createForm.source = 'DIRECT'
    loadCaseNames()
  } catch (failure) {
    if (failure?.code === 40401) {
      newPatientError.value = '未找到该患者，或当前账号暂无该患者的病案管理权限；请联系管理员确认授权后重试'
    } else {
      newPatientError.value = failure?.message || '创建病案失败'
    }
  } finally {
    newPatientCreating.value = false
  }
}

// 住院列表（在院 / 已出院）
const encounters = ref([])
const encountersLoading = ref(false)
const encountersError = ref('')
const encounterKeyword = ref('')

const inHospitalRows = computed(() =>
  filterEncounters(encounters.value.filter((item) => ACTIVE_ENCOUNTER_STATUSES.includes(item?.status)))
)
const closedRows = computed(() =>
  filterEncounters(encounters.value.filter((item) => CLOSED_ENCOUNTER_STATUSES.includes(item?.status)))
)

function filterEncounters(list) {
  const keyword = encounterKeyword.value.trim().toLowerCase()
  if (!keyword) return list
  return list.filter((row) =>
    [row.encounter_no, row.case_no, row.patient_id, row.department, patientNames.value[row.patient_id]]
      .some((value) => String(value || '').toLowerCase().includes(keyword))
  )
}

function patientLabel(patientId) {
  const name = patientNames.value[patientId]
  return name ? `${name}（${patientId}）` : (patientId || '—')
}

function wardName(wardId) {
  const ward = wards.value.find((item) => item.ward_id === wardId)
  return ward ? ward.name : (wardId || '—')
}

function bedName(bedId) {
  const bed = beds.value.find((item) => item.bed_id === bedId)
  return bed ? `${wardName(bed.ward_id)} · ${bed.room_no} 房 ${bed.bed_no} 床` : (bedId || '—')
}

function bedShortName(bedId) {
  const bed = beds.value.find((item) => item.bed_id === bedId)
  return bed ? `${bed.room_no} 房 ${bed.bed_no} 床` : (bedId || '—')
}

function goEncounter(encounterNo) {
  router.push({ name: 'CaseAssistantEncounter', params: { encounterNo } })
}

function onTabChange(name) {
  router.replace({ query: { ...(route.query || {}), tab: name } })
  if (name === 'pending') loadPreAdmissions()
  else loadEncounters()
}

let facilitySeq = 0
async function loadFacility() {
  const seq = ++facilitySeq
  facilityError.value = ''
  try {
    const [wardData, bedData] = await Promise.all([
      listWards({ include_disabled: true, limit: 100 }),
      listBeds({ limit: 100 })
    ])
    if (seq !== facilitySeq) return
    wards.value = Array.isArray(wardData?.wards) ? wardData.wards : []
    beds.value = Array.isArray(bedData?.beds) ? bedData.beds : []
    facilityLoaded.value = true
  } catch (failure) {
    if (seq !== facilitySeq) return
    facilityLoaded.value = false
    const detail = failure?.message ? `（${failure.message}）` : ''
    facilityError.value = `病区与床位信息加载失败，请重试${detail}`
  }
}

let encountersSeq = 0
async function loadEncounters() {
  const seq = ++encountersSeq
  encountersLoading.value = true
  encountersError.value = ''
  try {
    const data = await listEncounters({ limit: 100, offset: 0 })
    if (seq !== encountersSeq) return
    encounters.value = Array.isArray(data?.encounters) ? data.encounters : []
  } catch (failure) {
    if (seq !== encountersSeq) return
    encounters.value = []
    encountersError.value = failure?.message || '加载住院列表失败'
  } finally {
    if (seq === encountersSeq) encountersLoading.value = false
  }
}

async function loadCaseNames() {
  try {
    const map = {}
    let offset = 0
    // 逐页拉取病案姓名，避免患者数量超过 100 时列表只显示患者编号。
    for (let page = 0; page < 10; page += 1) {
      const data = await listCases({ limit: 100, offset })
      const items = Array.isArray(data?.cases) ? data.cases : []
      items.forEach((item) => {
        const name = casePatientName(item)
        if (item?.patient_id && name) map[item.patient_id] = name
      })
      offset += items.length
      if (items.length < 100) break
    }
    patientNames.value = map
  } catch {
    // 姓名仅作展示，加载失败不阻塞列表。
  }
}

async function handleCreate() {
  const item = await submitCreate()
  await loadFacility()
  if (!item) return
  await loadCaseNames()
}

async function handleReserve() {
  await submitReserve()
  await loadFacility()
}

async function handleAdmit() {
  await submitAdmit()
  await loadFacility()
}

async function handleCancel() {
  const wasVisible = cancelVisible.value
  const result = await submitCancel()
  if (result || (wasVisible && !cancelVisible.value)) await loadFacility()
  return result
}

// 病案资料弹窗：让医生在预入院阶段即可补全性别、过敏史等字段。
const profileDialogVisible = ref(false)
const profileCaseData = ref({ version: 0, profile: {} })

async function fetchCaseData(caseNo) {
  const data = await getCase(caseNo)
  const item = data?.inpatient_case || data
  if (!item) throw new Error('未获取到病案资料')
  return item
}

async function openProfile(caseNo) {
  if (!caseNo) {
    ElMessage.warning('当前预入院记录没有关联病案号')
    return
  }
  try {
    profileCaseData.value = await fetchCaseData(caseNo)
    profileDialogVisible.value = true
  } catch (failure) {
    ElMessage.error(failure?.message || '加载病案资料失败')
  }
}

async function reloadProfileCase() {
  const caseNo = profileCaseData.value?.case_no
  if (!caseNo) return
  try {
    profileCaseData.value = await fetchCaseData(caseNo)
  } catch (failure) {
    ElMessage.error(failure?.message || '刷新病案资料失败')
  }
}

function handleProfileSaved(updated) {
  if (updated) profileCaseData.value = updated
  loadCaseNames()
}

// 从健康档案/门诊病历导入资料（候选差异确认后写入病案）
const importVisible = ref(false)
const importCaseNo = ref('')
const importPatientId = ref('')

function openImport(row) {
  if (!row?.case_no) {
    ElMessage.warning('当前预入院记录没有关联病案号')
    return
  }
  importCaseNo.value = row.case_no
  importPatientId.value = row.patient_id || ''
  importVisible.value = true
}

function handleCaseImported() {
  loadCaseNames()
}

async function refreshAll() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    await Promise.all([loadPreAdmissions(), loadFacility(), loadEncounters(), loadCaseNames(), loadAiStatus()])
  } finally {
    refreshing.value = false
  }
}

watch(wardDialogVisible, (visible, previous) => {
  if (previous && !visible) loadFacility()
})

watch(
  () => route.query?.tab,
  (tab) => {
    if (TAB_NAMES.includes(tab) && tab !== activeTab.value) activeTab.value = tab
  }
)

onMounted(async () => {
  await Promise.all([loadFacility(), loadPreAdmissions(), loadEncounters(), loadCaseNames(), loadAiStatus()])
})

onBeforeUnmount(() => {
  disposed = true
  aiStatusSeq += 1
})
</script>

<style scoped>
.home-ai-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-top: 4px;
  margin-left: 18px;
  color: #68716b;
  font-size: 12px;
  line-height: 1.5;
}
.home-ai-status-label { color: #68716b; font-weight: 500; }
.home-ai-status-item { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.home-ai-status :deep(.el-tag) { height: 18px; padding: 0 5px; font-size: 11px; line-height: 16px; }
.home-ai-status :deep(.ca-help) { vertical-align: middle; }
.pre-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.pre-actions .el-button + .el-button { margin-left: 0; }
@media (max-width: 720px) {
  .pre-actions { gap: 4px; }
}
</style>
