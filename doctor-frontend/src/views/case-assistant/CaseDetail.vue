<template>
  <div class="ca-page">
    <button type="button" class="ca-back" @click="router.push({ name: 'CaseAssistantCases' })">← 返回住院病案列表</button>

    <div v-if="loading && !caseData" class="ca-card"><div class="ca-empty">正在加载病案…</div></div>
    <div v-else-if="fatalError && !caseData" class="ca-card">
      <div class="ca-error">{{ fatalError }}</div>
      <el-button type="primary" @click="loadCase">重新加载</el-button>
    </div>

    <template v-else-if="caseData">
      <div class="ca-page-head">
        <div>
          <h1>
            病案 {{ caseData.case_no }}
            <span v-if="caseData.demo" class="ca-demo" style="margin-left: 8px; vertical-align: middle">演示数据</span>
          </h1>
          <p>
            患者 ID <span class="ca-mono">{{ caseData.patient_id }}</span>
            · 当前版本 v{{ caseData.version }}
            · 最近更新 {{ formatDateTime(caseData.updated_at_ms || caseData.created_at_ms) }}
          </p>
        </div>
        <div class="ca-page-actions">
          <el-button :loading="loading" @click="reloadAll">刷新</el-button>
          <el-button plain @click="wardDialogVisible = true">病区与床位管理</el-button>
          <el-button type="primary" @click="profileDialogVisible = true">编辑病案资料</el-button>
        </div>
      </div>

      <div v-if="fatalError" class="ca-error">{{ fatalError }}</div>

      <div class="ca-card">
        <div class="ca-card-head">
          <div>
            <h3>患者病案资料</h3>
            <p>姓名、过敏史、既往史等来自健康档案导入或医生人工维护，字段状态用于区分“明确无”和“未知”。</p>
          </div>
        </div>
        <CaseProfilePanel :case-data="caseData" />
      </div>

      <div class="ca-card">
        <CaseImportPanel :case-data="caseData" @updated="handleCaseUpdated" />
      </div>

      <div class="ca-card">
        <div class="ca-card-head">
          <div>
            <h3>住院周期</h3>
            <p>每次实际住院生成一个独立住院周期；入院时由服务端原子占用床位。</p>
            <p v-if="activeEncounter" class="ca-warn-text" role="status">
              当前存在在院/有效住院周期 {{ activeEncounter.encounter_no }}（{{ labelOf(ENCOUNTER_STATUS_LABELS, activeEncounter.status) }}），不能重复办理入院。
            </p>
          </div>
          <el-button
            type="primary"
            :title="activeEncounter ? '当前存在在院/有效住院周期，不能重复办理入院' : ''"
            @click="openAdmit"
          >办理入院</el-button>
        </div>

        <div v-if="encounterError" class="ca-error">{{ encounterError }}</div>

        <el-table v-loading="encountersLoading" :data="encounters" empty-text="该患者暂无住院周期">
          <el-table-column label="住院号" min-width="180">
            <template #default="{ row }">
              <router-link
                class="ca-link"
                :to="{ name: 'CaseAssistantEncounter', params: { encounterNo: row.encounter_no } }"
              >{{ row.encounter_no }}</router-link>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="130">
            <template #default="{ row }">
              <el-tag size="small" effect="plain" :type="ENCOUNTER_STATUS_TONES[row.status] || 'info'">
                {{ labelOf(ENCOUNTER_STATUS_LABELS, row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="科室 / 病区 / 床位" min-width="200">
            <template #default="{ row }">
              <div>{{ row.department || '—' }}</div>
              <div class="ca-meta">
                病区 {{ wardName(row.ward_id) }} · 床位 {{ bedName(row.bed_id) }}
              </div>
            </template>
          </el-table-column>
          <el-table-column label="主治医生" min-width="110">
            <template #default="{ row }"><span class="ca-mono">{{ row.attending_doctor_id || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="护理 / 病情" min-width="130">
            <template #default="{ row }">
              <div>{{ row.nursing_level || '—' }}</div>
              <div class="ca-meta">{{ row.condition_level || '—' }}</div>
            </template>
          </el-table-column>
          <el-table-column label="入院时间" min-width="140">
            <template #default="{ row }">{{ formatDateTime(row.admitted_at_ms) }}</template>
          </el-table-column>
          <el-table-column label="出院时间" min-width="140">
            <template #default="{ row }">{{ formatDateTime(row.discharged_at_ms) }}</template>
          </el-table-column>
          <el-table-column label="标记" width="82">
            <template #default="{ row }">
              <span v-if="row.demo" class="ca-demo">演示数据</span>
              <span v-else class="ca-meta">—</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="110" fixed="right">
            <template #default="{ row }">
              <el-button
                size="small"
                type="primary"
                link
                @click="router.push({ name: 'CaseAssistantEncounter', params: { encounterNo: row.encounter_no } })"
              >进入工作台</el-button>
            </template>
          </el-table-column>
        </el-table>

        <CaPager
          v-model:page="encounterPage"
          v-model:limit="encounterLimit"
          :count="encounters.length"
          :loading="encountersLoading"
          may-have-more
        />
      </div>
    </template>

    <CaseProfileDialog
      v-model="profileDialogVisible"
      :case-data="caseData || { version: 0, profile: {} }"
      @saved="handleCaseUpdated"
      @refresh-requested="refreshCaseForConflict"
    />

    <WardBedDialog v-model="wardDialogVisible" />

    <el-dialog v-model="admitVisible" title="办理入院" width="680px" :close-on-click-modal="false">
      <div v-if="admitActiveEncounter" class="ca-dialog-warn" role="alert">
        该病案已存在在院/有效住院周期 {{ admitActiveEncounter.encounter_no }}（{{ labelOf(ENCOUNTER_STATUS_LABELS, admitActiveEncounter.status) }}），不能重复办理入院。请先办理出院，或进入该住院周期工作台处理。
      </div>
      <div v-if="admitError" class="ca-dialog-error">{{ admitError }}</div>
      <div class="ca-dialog-tip">
        办理入院会原子占用所选床位，并生成住院周期及入院记录、首次病程记录的服务器权威时限。
      </div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitAdmit">
        <div class="admit-grid">
          <el-form-item label="病区（必填）" required>
            <el-select
              v-model="admitForm.ward_id"
              placeholder="请选择病区"
              style="width: 100%"
              :loading="admitWardsLoading"
              @change="loadAdmitBeds"
            >
              <el-option
                v-for="ward in admitWards"
                :key="ward.ward_id"
                :label="`${ward.name}（${ward.department}）${ward.demo ? ' · 演示' : ''}`"
                :value="ward.ward_id"
              />
            </el-select>
            <div v-if="!admitWardsLoading && admitWards.length === 0" class="ca-meta" style="margin-top: 4px">
              暂无可选病区，请先关闭本窗口，在页面右上角打开「病区与床位管理」创建病区与床位。
            </div>
          </el-form-item>
          <el-form-item label="空闲床位（必填）" required>
            <el-select
              v-model="admitForm.bed_id"
              placeholder="请选择空闲床位"
              style="width: 100%"
              :loading="admitBedsLoading"
              :disabled="!admitForm.ward_id"
            >
              <el-option
                v-for="bed in admitBeds"
                :key="bed.bed_id"
                :label="`${bed.room_no} 房 ${bed.bed_no} 床 · ${labelOf(GENDER_LABELS_MAP, bed.allowed_gender)}${bed.isolation_kind ? ' · ' + bed.isolation_kind : ''}${bed.demo ? ' · 演示' : ''}`"
                :value="bed.bed_id"
              />
            </el-select>
            <div v-if="admitForm.ward_id && !admitBedsLoading && admitBeds.length === 0" class="ca-meta" style="margin-top: 4px">
              该病区当前没有符合患者性别的空闲床位；床位可能刚被占用，请刷新或更换病区。
            </div>
          </el-form-item>
          <el-form-item label="主治医生 ID（必填）" required>
            <el-input v-model="admitForm.attending_doctor_id" placeholder="例如 DOC_001" maxlength="64" />
          </el-form-item>
          <el-form-item label="责任护理资源（可选）">
            <el-input v-model="admitForm.responsible_nursing_resource" placeholder="例如 病区责任护士组" maxlength="128" />
          </el-form-item>
          <el-form-item label="护理级别（必填）" required>
            <el-select v-model="admitForm.nursing_level" filterable allow-create default-first-option style="width: 100%">
              <el-option v-for="item in NURSING_LEVEL_OPTIONS" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
          <el-form-item label="病情等级（必填）" required>
            <el-select v-model="admitForm.condition_level" filterable allow-create default-first-option style="width: 100%">
              <el-option v-for="item in CONDITION_LEVEL_OPTIONS" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
          <el-form-item label="主诉（必填）" required class="admit-grid-full">
            <el-input v-model="admitForm.chief_complaint" placeholder="例如 发热 2 天" maxlength="500" />
          </el-form-item>
          <el-form-item label="入院诊断（必填）" required class="admit-grid-full">
            <el-input v-model="admitForm.admission_diagnosis" placeholder="例如 发热待查" maxlength="500" />
          </el-form-item>
          <el-form-item label="入院生效时间（可选，默认以服务器时间为准）">
            <el-date-picker
              v-model="admitForm.effective_admitted_at"
              type="datetime"
              placeholder="选择时间（可留空）"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="入院原因（必填）" required>
            <el-input v-model="admitForm.reason" placeholder="例如 首次入院" maxlength="500" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="admitting" @click="admitVisible = false">取消</el-button>
        <el-button plain :disabled="admitting" @click="refreshAdmitFacility">刷新病区与床位</el-button>
        <el-button type="primary" :loading="admitting" @click="submitAdmit">确认入院</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  admitEncounter,
  getCase,
  listBeds,
  listEncounters,
  listWards,
  normalizeLegacyCaseGender
} from '@/api/caseAssistant'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  ACTIVE_ENCOUNTER_STATUSES,
  CONDITION_LEVEL_OPTIONS,
  ENCOUNTER_STATUS_LABELS,
  ENCOUNTER_STATUS_TONES,
  GENDER_LABELS_MAP,
  NURSING_LEVEL_OPTIONS,
  formatDateTime,
  labelOf,
  normalizePatientGender,
  toEpochMs,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'
import CaPager from './components/CaPager.vue'
import CaseProfilePanel from './components/CaseProfilePanel.vue'
import CaseProfileDialog from './components/CaseProfileDialog.vue'
import CaseImportPanel from './components/CaseImportPanel.vue'
import WardBedDialog from './components/WardBedDialog.vue'

const props = defineProps({
  caseNo: { type: String, required: true }
})

const router = useRouter()
const store = useCaseAssistantStore()

const caseData = ref(null)
const loading = ref(false)
const fatalError = ref('')
const profileDialogVisible = ref(false)
const wardDialogVisible = ref(false)

const encounters = ref([])
const encountersLoading = ref(false)
const encounterError = ref('')
const encounterPage = ref(1)
const encounterLimit = ref(20)

const wardsCache = ref([])
const bedsCache = ref([])

const admitVisible = ref(false)
const admitting = ref(false)
const admitError = ref('')
const admitWardsLoading = ref(false)
const admitBedsLoading = ref(false)
const admitWards = ref([])
const admitBeds = ref([])
const admitActiveEncounter = ref(null)
const admitForm = reactive({
  ward_id: '',
  bed_id: '',
  attending_doctor_id: '',
  responsible_nursing_resource: '',
  nursing_level: '二级护理',
  condition_level: '稳定',
  chief_complaint: '',
  admission_diagnosis: '',
  effective_admitted_at: null,
  reason: '首次入院'
})

function wardName(wardId) {
  const ward = wardsCache.value.find((item) => item.ward_id === wardId)
  return ward ? ward.name : (wardId || '—')
}

function bedName(bedId) {
  const bed = bedsCache.value.find((item) => item.bed_id === bedId)
  return bed ? `${bed.room_no} 房 ${bed.bed_no} 床` : (bedId || '—')
}

function findActiveEncounter(list) {
  return (Array.isArray(list) ? list : []).find((item) => ACTIVE_ENCOUNTER_STATUSES.includes(item?.status)) || null
}

const activeEncounter = computed(() => findActiveEncounter(encounters.value))

let caseSeq = 0
async function loadCase() {
  if (!props.caseNo) return
  const seq = ++caseSeq
  const caseNo = props.caseNo
  loading.value = true
  if (!caseData.value) fatalError.value = ''
  try {
    const data = await getCase(caseNo)
    if (seq !== caseSeq) return
    caseData.value = data?.inpatient_case || null
    fatalError.value = caseData.value ? '' : '服务端未返回病案数据'
  } catch (failure) {
    if (seq !== caseSeq) return
    if (!caseData.value) fatalError.value = failure?.message || '加载病案失败'
    else ElMessage.error(failure?.message || '刷新病案失败')
  } finally {
    if (seq === caseSeq) loading.value = false
  }
}

let encountersSeq = 0
async function loadEncounters() {
  if (!props.caseNo) return
  const seq = ++encountersSeq
  const caseNo = props.caseNo
  const limit = encounterLimit.value
  const offset = (encounterPage.value - 1) * limit
  encountersLoading.value = true
  encounterError.value = ''
  try {
    const data = await listEncounters({ case_no: caseNo, limit, offset })
    if (seq !== encountersSeq) return
    encounters.value = Array.isArray(data?.encounters) ? data.encounters : []
  } catch (failure) {
    if (seq !== encountersSeq) return
    encounterError.value = failure?.message || '加载住院周期失败'
  } finally {
    if (seq === encountersSeq) encountersLoading.value = false
  }
}

let facilitySeq = 0
async function loadFacilityLookup() {
  const seq = ++facilitySeq
  try {
    const [wardData, bedData] = await Promise.all([
      listWards({ include_disabled: true, limit: 100 }),
      listBeds({ limit: 100 })
    ])
    if (seq !== facilitySeq) return
    wardsCache.value = Array.isArray(wardData?.wards) ? wardData.wards : []
    bedsCache.value = Array.isArray(bedData?.beds) ? bedData.beds : []
  } catch {
    // 仅用于展示病区/床位名称，失败不影响主流程
  }
}

async function reloadAll() {
  await Promise.all([loadCase(), loadEncounters(), loadFacilityLookup()])
}

function handleCaseUpdated(updated) {
  if (updated) caseData.value = updated
}

function admitPatientGender() {
  const gender = normalizePatientGender(caseData.value?.profile?.gender)
  return ['MALE', 'FEMALE'].includes(gender) ? gender : ''
}

function bedAllowedForPatient(bed) {
  const allowed = String(bed.allowed_gender || 'ANY').toUpperCase()
  if (allowed === 'ANY' || !allowed) return true
  const gender = admitPatientGender()
  return Boolean(gender) && allowed === gender
}

async function refreshCaseForConflict() {
  await loadCase()
}

let admitWardsSeq = 0
async function loadAdmitWards() {
  const seq = ++admitWardsSeq
  admitWardsLoading.value = true
  try {
    const data = await listWards({ limit: 100 })
    if (seq !== admitWardsSeq) return
    admitWards.value = (Array.isArray(data?.wards) ? data.wards : []).filter((ward) => ward.enabled !== false)
  } catch (failure) {
    if (seq !== admitWardsSeq) return
    admitError.value = failure?.message || '加载病区失败'
    admitWards.value = []
  } finally {
    if (seq === admitWardsSeq) admitWardsLoading.value = false
  }
}

let admitBedsSeq = 0
async function loadAdmitBeds() {
  const seq = ++admitBedsSeq
  admitForm.bed_id = ''
  admitBeds.value = []
  if (!admitForm.ward_id) return
  admitBedsLoading.value = true
  try {
    const data = await listBeds({ ward_id: admitForm.ward_id, status: 'AVAILABLE', limit: 100 })
    if (seq !== admitBedsSeq) return
    admitBeds.value = (Array.isArray(data?.beds) ? data.beds : []).filter(bedAllowedForPatient)
  } catch (failure) {
    if (seq !== admitBedsSeq) return
    admitError.value = failure?.message || '加载空闲床位失败'
  } finally {
    if (seq === admitBedsSeq) admitBedsLoading.value = false
  }
}

async function refreshActiveEncounterForAdmit() {
  const fallback = findActiveEncounter(encounters.value)
  if (!props.caseNo || typeof listEncounters !== 'function') {
    admitActiveEncounter.value = fallback
    return fallback
  }
  try {
    const data = await listEncounters({ case_no: props.caseNo, limit: 100, offset: 0 })
    const list = Array.isArray(data?.encounters) ? data.encounters : []
    const active = findActiveEncounter(list)
    admitActiveEncounter.value = active
    return active
  } catch {
    admitActiveEncounter.value = fallback
    return fallback
  }
}

function activeEncounterBlockMessage(active) {
  return `该病案已存在在院/有效住院周期（${active.encounter_no}，${labelOf(ENCOUNTER_STATUS_LABELS, active.status)}），不能重复办理入院；请先办理出院或进入该住院周期工作台处理`
}

async function openAdmit() {
  if (!caseData.value) return
  admitError.value = ''
  admitActiveEncounter.value = findActiveEncounter(encounters.value)
  admitForm.ward_id = ''
  admitForm.bed_id = ''
  admitForm.attending_doctor_id = store.doctorId || ''
  admitForm.responsible_nursing_resource = ''
  admitForm.nursing_level = '二级护理'
  admitForm.condition_level = '稳定'
  admitForm.chief_complaint = ''
  admitForm.admission_diagnosis = ''
  admitForm.effective_admitted_at = null
  admitForm.reason = '首次入院'
  admitBeds.value = []
  admitVisible.value = true
  await Promise.all([loadAdmitWards(), refreshActiveEncounterForAdmit()])
  if (admitActiveEncounter.value) {
    admitError.value = activeEncounterBlockMessage(admitActiveEncounter.value)
  }
}

async function refreshAdmitFacility() {
  admitError.value = ''
  const previousWard = admitForm.ward_id
  const previousBed = admitForm.bed_id
  await loadAdmitWards()
  if (previousWard && admitWards.value.some((ward) => ward.ward_id === previousWard)) {
    admitForm.ward_id = previousWard
    await loadAdmitBeds()
    if (previousBed && admitBeds.value.some((bed) => bed.bed_id === previousBed)) {
      admitForm.bed_id = previousBed
    }
  } else {
    admitForm.ward_id = ''
    admitForm.bed_id = ''
    admitBeds.value = []
  }
}

async function submitAdmit() {
  if (admitting.value) return
  admitError.value = ''
  admitting.value = true
  try {
    // 先核对最新住院周期，存在在院/有效周期时直接阻止，避免只依赖后端含糊的 40901。
    const active = await refreshActiveEncounterForAdmit()
    if (active) {
      admitError.value = activeEncounterBlockMessage(active)
      return
    }
    if (!admitForm.ward_id) {
      admitError.value = '请选择病区'
      return
    }
    if (!admitForm.bed_id) {
      admitError.value = '请选择空闲床位'
      return
    }
    if (!admitForm.attending_doctor_id.trim()) {
      admitError.value = '请填写主治医生 ID'
      return
    }
    if (!admitForm.nursing_level.trim()) {
      admitError.value = '请选择护理级别'
      return
    }
    if (!admitForm.condition_level.trim()) {
      admitError.value = '请选择病情等级'
      return
    }
    if (!admitForm.chief_complaint.trim()) {
      admitError.value = '请填写主诉'
      return
    }
    if (!admitForm.admission_diagnosis.trim()) {
      admitError.value = '请填写入院诊断'
      return
    }
    if (!admitForm.reason.trim()) {
      admitError.value = '请填写入院原因'
      return
    }

    // 病案若保存了历史中文性别（男/女），后端按原值做床位性别校验会拒绝；先规范化为英文枚举。
    try {
      const synced = await normalizeLegacyCaseGender(caseData.value)
      if (synced.changed) caseData.value = synced.inpatient_case
    } catch (failure) {
      if (failure?.code === 40901) {
        admitError.value = '病案资料已被其他医生更新，已刷新最新资料；请重新确认后办理入院'
        await loadCase()
      } else {
        admitError.value = failure?.message || '同步患者性别资料失败，请稍后重试'
      }
      return
    }
    const data = await admitEncounter({
      case_no: caseData.value.case_no,
      ward_id: admitForm.ward_id,
      bed_id: admitForm.bed_id,
      attending_doctor_id: admitForm.attending_doctor_id.trim(),
      responsible_nursing_resource: admitForm.responsible_nursing_resource.trim() || undefined,
      nursing_level: admitForm.nursing_level.trim(),
      condition_level: admitForm.condition_level.trim(),
      chief_complaint: admitForm.chief_complaint.trim(),
      admission_diagnosis: admitForm.admission_diagnosis.trim(),
      effective_admitted_at_ms: toEpochMs(admitForm.effective_admitted_at),
      reason: admitForm.reason.trim()
    })
    const encounterNo = data?.encounter?.encounter_no
    if (!encounterNo) throw new Error('服务端未返回住院号')
    ElMessage.success('入院办理成功')
    admitVisible.value = false
    router.push({ name: 'CaseAssistantEncounter', params: { encounterNo } })
  } catch (failure) {
    const rawMessage = failure?.rawMessage || failure?.message || ''
    const translated = translateCaseAssistantMessage(rawMessage, failure?.code)
    const failureMessage = translated || failure?.message || '办理入院失败'
    admitError.value = failureMessage
    if (failure?.code === 40901 || failure?.code === 40902) {
      // 刷新住院周期、床位与病区名称，避免停留在旧状态反复提交同一冲突请求。
      await Promise.all([loadEncounters(), loadAdmitBeds(), loadFacilityLookup()])
      const active = await refreshActiveEncounterForAdmit()
      if (active) {
        admitError.value = `${activeEncounterBlockMessage(active)}（已刷新住院周期与床位）`
      } else {
        admitError.value = failureMessage
      }
    }
  } finally {
    admitting.value = false
  }
}

let resettingEncounterPage = false
watch(
  () => props.caseNo,
  () => {
    caseData.value = null
    encounters.value = []
    admitActiveEncounter.value = null
    admitVisible.value = false
    if (encounterPage.value !== 1) {
      resettingEncounterPage = true
      encounterPage.value = 1
    }
    reloadAll()
  }
)

watch(encounterPage, () => {
  if (resettingEncounterPage) {
    resettingEncounterPage = false
    return
  }
  loadEncounters()
})
watch(encounterLimit, () => {
  if (encounterPage.value === 1) loadEncounters()
  else encounterPage.value = 1
})

onMounted(reloadAll)
</script>

<style scoped>
.ca-link { color: #167346; font-weight: 600; text-decoration: none; }
.ca-link:hover { text-decoration: underline; }
.admit-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.admit-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .admit-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
