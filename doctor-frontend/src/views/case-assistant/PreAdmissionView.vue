<template>
  <div class="ca-page">
    <div class="ca-page-head">
      <div>
        <h1>预入院与床位运营</h1>
        <p>正式入院必须先登记预入院并预留有效床位；无空闲床位时进入等待队列，取消预入院会自动释放预留床位。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="loading" @click="refreshCurrent">刷新</el-button>
        <el-button type="primary" @click="openCreate">新建预入院</el-button>
      </div>
    </div>

    <div v-if="initialCaseNo" class="ca-hint">
      当前为病案 <span class="ca-mono">{{ initialCaseNo }}</span> 办理入院：请点击“新建预入院”，选择病区与可选床位；已预留床位后在本页确认入院。
    </div>

    <el-tabs v-model="activeTab" @tab-change="onTopTabChange">
      <el-tab-pane label="预入院列表" name="admissions">
        <div class="ca-card">
          <div class="ca-toolbar">
            <el-input
              v-model="patientFilter"
              placeholder="按患者 ID 筛选"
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
            <el-table-column label="预入院号 / 病案" min-width="190">
              <template #default="{ row }">
                <div class="ca-mono">{{ row.pre_admission_no }}</div>
                <div class="ca-meta">
                  病案 <span class="ca-mono">{{ row.case_no }}</span> · 患者 <span class="ca-mono">{{ row.patient_id }}</span>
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
                  <span v-if="['CANCELLED', 'EXPIRED', 'ADMITTED'].includes(row.status) && !row.encounter_no" class="ca-meta">不可操作</span>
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
      @submit-reserve="handleReserve"
      @submit-admit="handleAdmit"
      @submit-cancel="handleCancel"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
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
import { usePreAdmission } from './usePreAdmission'

const route = useRoute()
const router = useRouter()
const initialCaseNo = computed(() => (typeof route.query.case_no === 'string' ? route.query.case_no : ''))
const initialPatientId = computed(() => (typeof route.query.patient_id === 'string' ? route.query.patient_id : ''))

const activeTab = ref('admissions')
const wards = ref([])
const beds = ref([])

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
  onAdmitted: (encounter) => {
    router.push({ name: 'CaseAssistantEncounter', params: { encounterNo: encounter.encounter_no } })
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

function goEncounter(encounterNo) {
  router.push({ name: 'CaseAssistantEncounter', params: { encounterNo } })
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
async function loadFacility() {
  const seq = ++facilitySeq
  try {
    const [wardData, bedData] = await Promise.all([
      listWards({ include_disabled: true, limit: 100 }),
      listBeds({ limit: 100 })
    ])
    if (seq !== facilitySeq) return
    wards.value = Array.isArray(wardData?.wards) ? wardData.wards : []
    beds.value = Array.isArray(bedData?.beds) ? bedData.beds : []
    if (createForm.bed_id && !beds.value.some((bed) => bed.bed_id === createForm.bed_id && isSelectableCreateBed(bed))) {
      createForm.bed_id = ''
    }
  } catch {
    // 病区与床位仅用于展示与可选列表，失败时不覆盖已加载的新结果，仍可查询预入院。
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
  if (initialCaseNo.value) {
    router.replace({ name: 'CaseAssistantAdmissions', query: { patient_id: item.patient_id || initialPatientId.value } })
  }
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

onMounted(async () => {
  await Promise.all([loadFacility(), loadPreAdmissions()])
})
</script>

<style scoped>
.pre-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.pre-actions .el-button + .el-button { margin-left: 0; }
</style>
