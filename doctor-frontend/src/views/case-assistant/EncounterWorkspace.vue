<template>
  <div class="ca-page">
    <button type="button" class="ca-back" @click="goBackToCase">← 返回病案详情</button>

    <div v-if="loading && !encounter" class="ca-card"><div class="ca-empty">正在加载住院周期…</div></div>
    <div v-else-if="fatalError && !encounter" class="ca-card">
      <div class="ca-error">{{ fatalError }}</div>
      <el-button type="primary" @click="loadEncounter">重新加载</el-button>
    </div>

    <template v-else-if="encounter">
      <div class="ca-page-head">
        <div>
          <h1>
            住院 {{ encounter.encounter_no }}
            <el-tag size="small" effect="plain" :type="ENCOUNTER_STATUS_TONES[encounter.status] || 'info'" style="margin-left: 8px; vertical-align: middle">
              {{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}
            </el-tag>
            <span v-if="encounter.demo" class="ca-demo" style="margin-left: 8px; vertical-align: middle">演示数据</span>
          </h1>
          <p>
            患者 ID <span class="ca-mono">{{ encounter.patient_id }}</span>
            · 病案
            <router-link class="ca-link" :to="{ name: 'CaseAssistantCaseDetail', params: { caseNo: encounter.case_no } }">
              {{ encounter.case_no }}
            </router-link>
            · 版本 v{{ encounter.version }} · 更新 {{ formatDateTime(encounter.updated_at_ms) }}
          </p>
        </div>
        <div class="ca-page-actions">
          <el-button :loading="loading" @click="loadEncounter">刷新</el-button>
          <el-button plain :disabled="isClosed" @click="openEditDialog">编辑住院信息</el-button>
          <el-button plain :disabled="isClosed" @click="openTransferDialog">转床</el-button>
          <el-button type="primary" plain :disabled="isClosed" @click="openDischargeDialog">办理出院</el-button>
        </div>
      </div>

      <div v-if="fatalError" class="ca-error">{{ fatalError }}</div>
      <div v-if="isArchived" class="ca-warn">该住院病案已归档，正式内容只读；如确需更正，请通过已签署文书的修订流程处理。</div>

      <div class="ca-card">
        <div class="ca-card-head">
          <div>
            <h3>住院摘要</h3>
            <p>住院周期绑定唯一病案与床位；状态、护理级别与诊断来自服务端返回。</p>
          </div>
        </div>
        <div class="ca-kv-grid">
          <div class="ca-kv">
            <span class="ca-kv-label">科室</span>
            <div class="ca-kv-value">{{ encounter.department || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">主治医生</span>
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
            <span class="ca-kv-label">责任护理资源</span>
            <div class="ca-kv-value">{{ encounter.responsible_nursing_resource || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">护理级别</span>
            <div class="ca-kv-value">{{ encounter.nursing_level || '—' }}</div>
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
        <el-tabs v-model="activeTab" @tab-change="onTabChange">
          <el-tab-pane label="医疗文书" name="documents" lazy>
            <EncounterDocuments :key="encounter.encounter_no" :encounter="encounter" />
          </el-tab-pane>
          <el-tab-pane label="文书时限" name="deadlines" lazy>
            <EncounterDeadlines :key="encounter.encounter_no" :encounter="encounter" />
          </el-tab-pane>
          <el-tab-pane label="质控与缺陷" name="quality" lazy>
            <EncounterQuality :key="encounter.encounter_no" :encounter="encounter" />
          </el-tab-pane>
          <el-tab-pane label="病案首页与编码" name="homepage" lazy>
            <EncounterHomepage :key="encounter.encounter_no" :encounter="encounter" />
          </el-tab-pane>
          <el-tab-pane label="护理任务" name="nursing" lazy>
            <EncounterNursing :key="encounter.encounter_no" :encounter="encounter" />
          </el-tab-pane>
          <el-tab-pane label="出院归档与导出" name="archive" lazy>
            <EncounterArchive :key="encounter.encounter_no" :encounter="encounter" @status-changed="loadEncounter" />
          </el-tab-pane>
          <el-tab-pane label="事件时间线" name="timeline" lazy>
            <EncounterTimeline :key="encounter.encounter_no" :encounter="encounter" />
          </el-tab-pane>
        </el-tabs>
      </div>

      <!-- 编辑住院信息 -->
      <el-dialog v-model="editVisible" title="编辑住院信息" width="640px" :close-on-click-modal="false">
        <div class="ca-dialog-tip">保存会按版本更新住院周期；医护分工、护理级别和病情变化必须填写原因。</div>
        <div v-if="editConflict" class="ca-dialog-warn" role="alert">
          住院信息已被其他操作更新，已刷新最新住院信息。为避免覆盖他人修改，请关闭本窗口后重新打开并核对最新信息。
        </div>
        <div v-if="editError" class="ca-dialog-error" role="alert">{{ editError }}</div>
        <el-form class="ca-dialog-form" label-position="top">
          <div class="enc-grid">
            <el-form-item label="责任护理资源（可选）">
              <el-input v-model="editForm.responsible_nursing_resource" maxlength="128" />
            </el-form-item>
            <el-form-item label="护理级别（必填）" required>
              <el-select v-model="editForm.nursing_level" filterable allow-create default-first-option style="width: 100%">
                <el-option v-for="item in NURSING_LEVEL_OPTIONS" :key="item" :label="item" :value="item" />
              </el-select>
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
              <el-input v-model="editForm.reason" maxlength="500" placeholder="例如 患者病情变化，调整为一级护理" />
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
        <div class="ca-dialog-tip">转床由服务端原子占用新床位并释放原床位；这里只列出空闲床位。</div>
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

      <!-- 出院 -->
      <el-dialog v-model="dischargeVisible" title="办理出院" width="520px" :close-on-click-modal="false">
        <div class="ca-dialog-tip">
          出院会释放当前床位并更新住院状态为“已出院（待归档）”。出院后请继续完成必需文书签署、病案首页确认、质控和归档。
        </div>
        <div v-if="dischargeConflict" class="ca-dialog-warn" role="alert">
          住院信息已被其他操作更新，已刷新最新住院状态。你的输入已保留，未提交；请核对最新状态后再次确认办理出院。
        </div>
        <div v-if="dischargeError" class="ca-dialog-error" role="alert">{{ dischargeError }}</div>
        <el-form class="ca-dialog-form" label-position="top">
          <el-form-item label="出院生效时间（可选，默认服务器时间）">
            <el-date-picker v-model="dischargeForm.effective_discharged_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="discharging" />
          </el-form-item>
          <el-form-item label="出院原因（必填）" required>
            <el-input v-model="dischargeForm.reason" maxlength="500" placeholder="例如 患者病情稳定，准予出院" :disabled="discharging" />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button :disabled="discharging" @click="dischargeVisible = false">取消</el-button>
          <el-button
            type="primary"
            :loading="discharging"
            :disabled="discharging || (dischargeConflict && isClosed)"
            @click="submitDischarge"
          >确认出院</el-button>
        </template>
      </el-dialog>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  dischargeEncounter,
  getCase,
  getEncounter,
  listBeds,
  listWards,
  normalizeLegacyCaseGender,
  transferEncounterBed,
  updateEncounter
} from '@/api/caseAssistant'
import {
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
import EncounterDocuments from './components/EncounterDocuments.vue'
import EncounterDeadlines from './components/EncounterDeadlines.vue'
import EncounterQuality from './components/EncounterQuality.vue'
import EncounterHomepage from './components/EncounterHomepage.vue'
import EncounterNursing from './components/EncounterNursing.vue'
import EncounterArchive from './components/EncounterArchive.vue'
import EncounterTimeline from './components/EncounterTimeline.vue'

const props = defineProps({
  encounterNo: { type: String, required: true }
})

const route = useRoute()
const router = useRouter()

const TABS = ['documents', 'deadlines', 'quality', 'homepage', 'nursing', 'archive', 'timeline']
const activeTab = ref(TABS.includes(route.query.tab) ? route.query.tab : 'documents')

watch(
  () => route.query.tab,
  (tab) => {
    const next = TABS.includes(tab) ? tab : 'documents'
    if (next !== activeTab.value) activeTab.value = next
  }
)

const encounter = ref(null)
const loading = ref(false)
const fatalError = ref('')
const facility = reactive({ wards: {}, beds: {} })

const saving = ref(false)
const editVisible = ref(false)
const editError = ref('')
const editConflict = ref(false)
const editForm = reactive({
  responsible_nursing_resource: '',
  nursing_level: '',
  condition_level: '',
  chief_complaint: '',
  admission_diagnosis: '',
  reason: ''
})

const transferVisible = ref(false)
const transferring = ref(false)
const transferError = ref('')
const transferWards = ref([])
const transferBeds = ref([])
const transferWardsLoading = ref(false)
const transferBedsLoading = ref(false)
const transferPatientGender = ref(null)
const transferCase = ref(null)
const transferForm = reactive({ ward_id: '', bed_id: '', reason: '' })

const dischargeVisible = ref(false)
const discharging = ref(false)
const dischargeConflict = ref(false)
const dischargeError = ref('')
const dischargeForm = reactive({ effective_discharged_at: null, reason: '' })

const isArchived = computed(() => encounter.value?.status === 'ARCHIVED')
const isClosed = computed(() => ['DISCHARGED', 'ARCHIVED'].includes(encounter.value?.status))

function onTabChange(name) {
  router.replace({ query: { ...route.query, tab: name } })
}

function goBackToCase() {
  const caseNo = encounter.value?.case_no
  if (caseNo) router.push({ name: 'CaseAssistantCaseDetail', params: { caseNo } })
  else router.push({ name: 'CaseAssistantCases' })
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
    if (!encounter.value) fatalError.value = '服务端未返回住院周期数据'
  } catch (failure) {
    if (seq !== encounterSeq) return
    if (!encounter.value) fatalError.value = failure?.message || '加载住院周期失败'
    else ElMessage.error(failure?.message || '刷新住院周期失败')
  } finally {
    if (seq === encounterSeq) loading.value = false
  }
}

function openEditDialog() {
  if (!encounter.value) return
  if (isClosed.value) {
    ElMessage.warning('已出院或已归档的住院周期不能修改住院信息')
    return
  }
  editForm.responsible_nursing_resource = encounter.value.responsible_nursing_resource || ''
  editForm.nursing_level = encounter.value.nursing_level || ''
  editForm.condition_level = encounter.value.condition_level || ''
  editForm.chief_complaint = encounter.value.chief_complaint || ''
  editForm.admission_diagnosis = encounter.value.admission_diagnosis || ''
  editForm.reason = ''
  editError.value = ''
  editConflict.value = false
  editVisible.value = true
}

async function submitEdit() {
  if (saving.value || !encounter.value) return
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，只读')
    return
  }
  if (editConflict.value) {
    ElMessage.warning('住院信息已被其他操作更新，请关闭本窗口后重新打开并核对最新信息')
    return
  }
  if (!editForm.nursing_level.trim()) {
    editError.value = '请填写护理级别'
    return
  }
  if (!editForm.condition_level.trim()) {
    editError.value = '请填写病情等级'
    return
  }
  if (!editForm.chief_complaint.trim()) {
    editError.value = '请填写主诉'
    return
  }
  if (!editForm.admission_diagnosis.trim()) {
    editError.value = '请填写入院诊断'
    return
  }
  if (!editForm.reason.trim()) {
    editError.value = '请填写修改原因'
    return
  }
  saving.value = true
  editError.value = ''
  try {
    const data = await updateEncounter(encounter.value.encounter_no, {
      expected_version: encounter.value.version,
      responsible_nursing_resource: editForm.responsible_nursing_resource.trim() || undefined,
      nursing_level: editForm.nursing_level.trim(),
      condition_level: editForm.condition_level.trim(),
      chief_complaint: editForm.chief_complaint.trim(),
      admission_diagnosis: editForm.admission_diagnosis.trim(),
      reason: editForm.reason.trim()
    })
    encounter.value = data?.encounter || encounter.value
    ElMessage.success('住院信息已更新')
    editVisible.value = false
  } catch (failure) {
    if (failure?.code === 40901) {
      editConflict.value = true
      editError.value = '住院周期版本已变化，已刷新最新住院信息。你的输入未保存，请关闭窗口后重新打开并核对。'
      await loadEncounter()
    } else {
      editError.value = failure?.message || '保存住院信息失败'
    }
  } finally {
    saving.value = false
  }
}

async function loadTransferWards() {
  transferWardsLoading.value = true
  try {
    const data = await listWards({ limit: 100 })
    transferWards.value = (data?.wards || []).filter((ward) => ward.enabled !== false)
  } catch (failure) {
    transferError.value = failure?.message || '加载病区失败'
    transferWards.value = []
  } finally {
    transferWardsLoading.value = false
  }
}

function bedAllowedForPatient(bed) {
  if (transferPatientGender.value === null) return true
  const allowed = String(bed.allowed_gender || 'ANY').toUpperCase()
  if (allowed === 'ANY' || !allowed) return true
  const gender = String(transferPatientGender.value || '').toUpperCase()
  return ['MALE', 'FEMALE'].includes(gender) && allowed === gender
}

async function loadTransferBeds() {
  transferForm.bed_id = ''
  transferBeds.value = []
  if (!transferForm.ward_id) return
  transferBedsLoading.value = true
  try {
    const data = await listBeds({ ward_id: transferForm.ward_id, status: 'AVAILABLE', limit: 100 })
    transferBeds.value = (Array.isArray(data?.beds) ? data.beds : []).filter(bedAllowedForPatient)
  } catch (failure) {
    transferError.value = failure?.message || '加载空闲床位失败'
  } finally {
    transferBedsLoading.value = false
  }
}

async function reloadTransfer() {
  transferError.value = ''
  await loadEncounter()
  await loadTransferWards()
  if (transferForm.ward_id && transferWards.value.some((ward) => ward.ward_id === transferForm.ward_id)) {
    await loadTransferBeds()
  } else {
    transferForm.ward_id = ''
    transferForm.bed_id = ''
    transferBeds.value = []
  }
}

async function refreshTransferPatient() {
  if (!encounter.value?.case_no) {
    transferCase.value = null
    transferPatientGender.value = null
    return
  }
  try {
    const caseData = await getCase(encounter.value.case_no)
    const caseItem = caseData?.inpatient_case || null
    if (!caseItem) {
      transferCase.value = null
      transferPatientGender.value = null
      return
    }
    transferCase.value = caseItem
    const gender = normalizePatientGender(caseItem.profile?.gender)
    transferPatientGender.value = ['MALE', 'FEMALE'].includes(gender) ? gender : ''
  } catch {
    // 无法读取患者性别时不过滤床位，仍由服务端做最终校验
    transferCase.value = null
    transferPatientGender.value = null
  }
}

async function openTransferDialog() {
  if (!encounter.value) return
  if (isClosed.value) {
    ElMessage.warning('已出院或已归档的住院周期不能转床')
    return
  }
  transferForm.ward_id = encounter.value.ward_id || ''
  transferForm.bed_id = ''
  transferForm.reason = ''
  transferBeds.value = []
  transferError.value = ''
  transferCase.value = null
  transferPatientGender.value = null
  transferVisible.value = true
  await refreshTransferPatient()
  await loadTransferWards()
  if (transferForm.ward_id) await loadTransferBeds()
}

async function submitTransfer() {
  if (transferring.value || !encounter.value) return
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，只读')
    return
  }
  transferError.value = ''
  if (!transferForm.ward_id) {
    transferError.value = '请选择目标病区'
    return
  }
  if (!transferForm.bed_id) {
    transferError.value = '请选择空闲床位'
    return
  }
  if (!transferForm.reason.trim()) {
    transferError.value = '请填写转床原因'
    return
  }
  transferring.value = true
  let stage = 'sync'
  try {
    let caseItem = transferCase.value
    if (!caseItem && encounter.value.case_no) {
      try {
        const data = await getCase(encounter.value.case_no)
        caseItem = data?.inpatient_case || null
        transferCase.value = caseItem
      } catch (failure) {
        if (failure?.code === 40901) throw failure
        caseItem = null
      }
    }
    const synced = await normalizeLegacyCaseGender(caseItem)
    if (synced.changed) {
      transferCase.value = synced.inpatient_case
      const gender = normalizePatientGender(synced.inpatient_case?.profile?.gender)
      transferPatientGender.value = ['MALE', 'FEMALE'].includes(gender) ? gender : ''
    }
    stage = 'transfer'
    const data = await transferEncounterBed(encounter.value.encounter_no, {
      bed_id: transferForm.bed_id,
      reason: transferForm.reason.trim(),
      expected_version: encounter.value.version
    })
    encounter.value = data?.encounter || encounter.value
    ElMessage.success('转床成功')
    transferVisible.value = false
    loadFacility()
  } catch (failure) {
    if (stage === 'sync') {
      if (failure?.code === 40901) {
        transferError.value = '病案资料已被其他医生更新，已刷新最新资料；请重新确认后转床'
        await loadEncounter()
        await refreshTransferPatient()
        await loadTransferBeds()
      } else {
        transferError.value = failure?.message || '同步患者性别资料失败，请稍后重试'
      }
      return
    }
    if (failure?.code === 40901 || failure?.code === 40902) {
      transferError.value = '住院周期或床位信息已变化，已刷新最新信息；请重新选择目标床位并确认'
      if (failure?.code === 40901) await loadEncounter()
      await loadTransferBeds()
    } else {
      transferError.value = failure?.message || '转床失败'
    }
  } finally {
    transferring.value = false
  }
}

function openDischargeDialog() {
  if (!encounter.value) return
  if (isClosed.value) {
    ElMessage.warning('已出院或已归档的住院周期不能重复办理出院')
    return
  }
  dischargeForm.effective_discharged_at = null
  dischargeForm.reason = ''
  dischargeError.value = ''
  dischargeConflict.value = false
  dischargeVisible.value = true
}

async function submitDischarge() {
  if (discharging.value || !encounter.value) return
  if (isArchived.value || isClosed.value) {
    const message = '当前住院状态已出院或归档，不能重复办理出院'
    dischargeConflict.value = true
    dischargeError.value = message
    ElMessage.warning(message)
    return
  }
  dischargeError.value = ''
  if (!dischargeForm.reason.trim()) {
    dischargeError.value = '请填写出院原因'
    return
  }
  dischargeConflict.value = false
  discharging.value = true
  try {
    const data = await dischargeEncounter(encounter.value.encounter_no, {
      reason: dischargeForm.reason.trim(),
      effective_discharged_at_ms: toEpochMs(dischargeForm.effective_discharged_at),
      expected_version: encounter.value.version
    })
    encounter.value = data?.encounter || encounter.value
    dischargeConflict.value = false
    ElMessage.success('已办理出院，请继续完成文书签署、病案首页确认与归档')
    dischargeVisible.value = false
    activeTab.value = 'archive'
    router.replace({ query: { ...route.query, tab: 'archive' } })
    loadFacility()
  } catch (failure) {
    if (failure?.code === 40901) {
      // 不关闭弹窗、不清空已填原因；刷新最新住院状态并保留输入，提示核对后再次确认。
      const previousVersion = encounter.value?.version
      dischargeConflict.value = true
      dischargeError.value = '住院周期版本已变化，正在刷新最新住院信息；你的输入已保留，请核对后再次确认办理出院。'
      await loadEncounter()
      if (isClosed.value) {
        dischargeError.value = '该住院周期已出院或归档，无需重复办理出院；已刷新最新状态。'
      } else if (encounter.value && encounter.value.version !== previousVersion) {
        dischargeError.value = `住院信息已更新为 v${encounter.value.version}（${labelOf(ENCOUNTER_STATUS_LABELS, encounter.value.status)}），已刷新最新状态。你的输入已保留，请核对后再次确认办理出院。`
      } else {
        dischargeError.value = '住院周期版本已变化，已尝试刷新最新住院信息。你的输入已保留，未提交；请核对最新状态后再次确认办理出院。'
      }
    } else {
      const rawMessage = failure?.rawMessage || failure?.message || ''
      dischargeError.value =
        translateCaseAssistantMessage(rawMessage, failure?.code) || failure?.message || '办理出院失败'
    }
  } finally {
    discharging.value = false
  }
}

watch(
  () => props.encounterNo,
  () => {
    encounter.value = null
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
