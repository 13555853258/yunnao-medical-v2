<template>
  <div class="ca-page">
    <div class="ca-page-head">
      <div>
        <h1>预入院与床位</h1>
        <p>办理入院分三步：登记预入院 → 预留床位（无空闲床位时进入等待队列）→ 确认入院生成住院号并进入住院工作台。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="loading" @click="refreshCurrent">刷新</el-button>
        <el-button plain @click="wardDialogVisible = true">病区与床位管理</el-button>
        <el-button type="primary" @click="openCreate">新建预入院</el-button>
      </div>
    </div>

    <div v-if="initialCaseNo" class="ca-hint">
      正在为病案号 <span class="ca-mono">{{ initialCaseNo }}</span><template v-if="initialPatientId">（患者 {{ initialPatientId }}）</template>办理入院：登记预入院并预留床位后，点击“确认入院”生成住院号并进入住院工作台。
      <router-link
        class="ca-link"
        :to="{ name: 'CaseAssistantCaseDetail', params: { caseNo: initialCaseNo } }"
      >查看病案详情</router-link>
    </div>

    <div v-if="facilityError" class="ca-error" role="alert">
      {{ facilityError }}
      <el-button size="small" text type="primary" @click="loadFacility">重试</el-button>
    </div>

    <el-tabs v-model="activeTab" @tab-change="onTopTabChange">
      <el-tab-pane label="预入院列表" name="admissions">
        <div class="ca-card">
          <div class="ca-toolbar">
            <el-input
              v-model="patientFilter"
              placeholder="按患者编号筛选"
              clearable
              style="width: 190px"
              @keyup.enter="search"
              @clear="search"
            />
            <el-select v-model="statusFilter" clearable placeholder="全部状态" style="width: 160px" @change="search">
              <el-option v-for="(label, value) in PRE_ADMISSION_STATUS_LABELS" :key="value" :label="label" :value="value" />
            </el-select>
            <el-select v-model="wardFilter" clearable placeholder="全部病区" style="width: 190px" @change="search">
              <el-option v-for="ward in wards" :key="ward.ward_id" :label="ward.name" :value="ward.ward_id" />
            </el-select>
            <el-button type="primary" plain :loading="loading" @click="search">查询</el-button>
            <el-button @click="resetFilters">重置</el-button>
          </div>

          <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

          <el-table v-loading="loading" :data="preAdmissions" empty-text="暂无预入院记录">
            <el-table-column label="预入院号 / 病案号" min-width="190">
              <template #default="{ row }">
                <div class="ca-mono">{{ row.pre_admission_no }}</div>
                <div class="ca-meta">
                  病案号
                  <router-link
                    v-if="row.case_no"
                    class="ca-link ca-mono"
                    :to="{ name: 'CaseAssistantCaseDetail', params: { caseNo: row.case_no } }"
                  >{{ row.case_no }}</router-link>
                  <span v-else class="ca-mono">—</span>
                  · 患者编号 <span class="ca-mono">{{ row.patient_id }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="状态 / 优先级" min-width="140">
              <template #default="{ row }">
                <el-tag size="small" effect="plain" :type="PRE_ADMISSION_STATUS_TONES[row.status] || 'info'">
                  {{ labelOf(PRE_ADMISSION_STATUS_LABELS, row.status) }}
                </el-tag>
                <div class="ca-meta" style="margin-top: 4px">
                  {{ labelOf(PRIORITY_LABELS, row.priority) }} · {{ labelOf(PRE_ADMISSION_SOURCE_LABELS, row.source) }}
                </div>
                <div v-if="row.status === 'ADMITTED' && row.encounter_no" class="ca-meta" style="margin-top: 4px">
                  住院号
                  <router-link
                    class="ca-link ca-mono"
                    :to="{ name: 'CaseAssistantEncounter', params: { encounterNo: row.encounter_no }, query: { from: 'admissions' } }"
                  >{{ row.encounter_no }}</router-link>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="病区 / 床位" min-width="190">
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
            <el-table-column label="登记 / 更新" min-width="165">
              <template #default="{ row }">
                <div>{{ formatDateTime(row.created_at_ms) }}</div>
                <div class="ca-meta">v{{ row.version }} · {{ formatDateTime(row.updated_at_ms) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="210" fixed="right">
              <template #default="{ row }">
                <div class="pre-actions">
                  <el-button
                    v-if="['PENDING', 'WAITING'].includes(row.status)"
                    size="small"
                    type="primary"
                    @click="openReserve(row)"
                  >预留床位</el-button>
                  <el-button
                    v-if="row.status === 'RESERVED'"
                    size="small"
                    type="primary"
                    @click="openAdmit(row)"
                  >确认入院</el-button>
                  <el-button
                    v-if="['PENDING', 'WAITING', 'RESERVED'].includes(row.status)"
                    size="small"
                    plain
                    @click="openCancel(row)"
                  >取消</el-button>
                  <el-button
                    v-if="row.status === 'ADMITTED' && row.encounter_no"
                    size="small"
                    type="primary"
                    link
                    @click="goEncounter(row.encounter_no)"
                  >进入住院工作台</el-button>
                  <span v-else-if="row.status === 'ADMITTED'" class="ca-meta">已入院（缺少住院号）</span>
                  <span v-else-if="row.status === 'CANCELLED'" class="ca-meta">已取消</span>
                  <span v-else-if="row.status === 'EXPIRED'" class="ca-meta">已过期</span>
                  <span v-else-if="!['PENDING', 'WAITING', 'RESERVED'].includes(row.status)" class="ca-meta">—</span>
                </div>
              </template>
            </el-table-column>
          </el-table>
          <CaPager v-model:page="page" v-model:limit="limit" :count="preAdmissions.length" :loading="loading" may-have-more />
        </div>
      </el-tab-pane>

      <el-tab-pane label="等待队列 / 清洁 / 占用历史" name="beds">
        <div class="ca-card">
          <BedOperationsPanel :wards="wards" :beds="beds" @refresh-facility="loadFacility" />
        </div>
      </el-tab-pane>
    </el-tabs>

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
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { listBeds, listWards } from '@/api/caseAssistant'
import {
  PRE_ADMISSION_SOURCE_LABELS,
  PRE_ADMISSION_STATUS_LABELS,
  PRE_ADMISSION_STATUS_TONES,
  PRIORITY_LABELS,
  bedAllowedForPatient,
  formatDateTime,
  labelOf
} from '@/utils/caseAssistant'
import CaPager from './components/CaPager.vue'
import BedOperationsPanel from './components/BedOperationsPanel.vue'
import PreAdmissionCreateDialog from './components/PreAdmissionCreateDialog.vue'
import PreAdmissionActionDialogs from './components/PreAdmissionActionDialogs.vue'
import WardBedDialog from './components/WardBedDialog.vue'
import { usePreAdmission } from './usePreAdmission'

const route = useRoute()
const router = useRouter()
const initialCaseNo = computed(() => (typeof route.query.case_no === 'string' ? route.query.case_no : ''))
const initialPatientId = computed(() => (typeof route.query.patient_id === 'string' ? route.query.patient_id : ''))

const activeTab = ref('admissions')
const wards = ref([])
const beds = ref([])
const wardDialogVisible = ref(false)
const facilityLoaded = ref(false)
const facilityError = ref('')

const {
  preAdmissions,
  loading,
  error,
  statusFilter,
  wardFilter,
  patientFilter,
  page,
  limit,
  loadPreAdmissions,
  search,
  resetFilters,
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
  initialCaseNo: () => initialCaseNo.value,
  initialPatientId: () => initialPatientId.value,
  reserveBeds: () => reserveBeds.value,
  onAdmitted: (encounter) => {
    router.push({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: encounter.encounter_no },
      query: { from: 'admissions' }
    })
  }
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
  router.push({
    name: 'CaseAssistantEncounter',
    params: { encounterNo },
    query: { from: 'admissions' }
  })
}

let facilitySeq = 0
function isSelectableCreateBed(bed) {
  return (
    bed &&
    bed.ward_id === createForm.ward_id &&
    bed.status === 'AVAILABLE' &&
    bedAllowedForPatient(bed, createPatientGender.value)
  )
}
function isSelectableReserveBed(bed) {
  return (
    bed &&
    reserveTarget.value &&
    bed.ward_id === reserveTarget.value.preferred_ward_id &&
    bed.status === 'AVAILABLE' &&
    bedAllowedForPatient(bed, reservePatientGender.value)
  )
}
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
    if (createForm.bed_id && !beds.value.some((bed) => bed.bed_id === createForm.bed_id && isSelectableCreateBed(bed))) {
      createForm.bed_id = ''
    }
    if (
      reserveForm.bed_id &&
      reserveTarget.value &&
      !beds.value.some((bed) => bed.bed_id === reserveForm.bed_id && isSelectableReserveBed(bed))
    ) {
      reserveForm.bed_id = ''
    }
  } catch (failure) {
    if (seq !== facilitySeq) return
    // 失败时保留已加载的旧数据，但不再展示“暂无可用病区”的空态提示。
    facilityLoaded.value = false
    const detail = failure?.message ? `（${failure.message}）` : ''
    facilityError.value = `病区与床位信息加载失败，请重试${detail}`
  }
}

function refreshCurrent() {
  return Promise.all([loadPreAdmissions(), loadFacility()])
}

function onTopTabChange(name) {
  if (name === 'admissions') loadPreAdmissions()
  else loadFacility()
}

async function handleCreate() {
  const item = await submitCreate()
  // 无论创建成功或冲突失败都刷新病区/床位；冲突后页面需展示最新设施并清理已不可用的预选床位。
  await loadFacility()
  if (!item) return
  // 保留病案上下文，便于继续为该病案办理确认入院；空值参数不写入地址栏。
  const query = {}
  const caseNo = item.case_no || initialCaseNo.value
  const patientId = item.patient_id || initialPatientId.value
  if (caseNo) query.case_no = caseNo
  if (patientId) query.patient_id = patientId
  router.replace({ name: 'CaseAssistantAdmissions', query })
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

watch(wardDialogVisible, (visible, previous) => {
  if (previous && !visible) loadFacility()
})

onMounted(async () => {
  await Promise.all([loadFacility(), loadPreAdmissions()])
})
</script>

<style scoped>
.pre-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.pre-actions .el-button + .el-button { margin-left: 0; }
.ca-link { color: #167346; font-weight: 600; text-decoration: none; }
.ca-link:hover { text-decoration: underline; }
</style>
