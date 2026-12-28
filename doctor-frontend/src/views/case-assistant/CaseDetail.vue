<template>
  <div class="ca-page">
    <button type="button" class="ca-back" @click="router.push({ name: 'CaseAssistantCases' })">← 返回病案列表</button>

    <div v-if="loading && !caseData" class="ca-card"><div class="ca-empty">正在加载病案…</div></div>
    <div v-else-if="fatalError && !caseData" class="ca-card">
      <div class="ca-error">{{ fatalError }}</div>
      <el-button type="primary" @click="loadCase">重新加载</el-button>
    </div>

    <template v-else-if="caseData">
      <div class="ca-page-head">
        <div>
          <h1>
            病案号 {{ caseData.case_no }}
            <span v-if="caseData.demo" class="ca-demo" style="margin-left: 8px; vertical-align: middle">演示数据</span>
          </h1>
          <p>
            <template v-if="patientName">患者 {{ patientName }}（{{ caseData.patient_id }}）</template>
            <template v-else>患者编号 <span class="ca-mono">{{ caseData.patient_id }}</span></template>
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
            <h3>住院记录</h3>
            <p>每次住院生成一条住院记录。办理流程：在「预入院与床位」登记预入院并预留床位 → 确认入院 → 生成住院号后进入住院工作台。</p>
            <p v-if="activeEncounter" class="ca-warn-text" role="status">
              当前存在在院或有效住院记录 {{ activeEncounter.encounter_no }}（{{ labelOf(ENCOUNTER_STATUS_LABELS, activeEncounter.status) }}），不能重复办理入院。
            </p>
          </div>
          <el-button
            type="primary"
            :loading="admissionChecking"
            :title="activeEncounter ? '当前存在在院或有效住院记录，不能重复办理入院' : ''"
            @click="goAdmission"
          >办理入院</el-button>
        </div>

        <div v-if="encounterError" class="ca-error">{{ encounterError }}</div>

        <el-table v-loading="encountersLoading" :data="encounters" empty-text="该患者暂无住院记录">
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
          <el-table-column label="主治医生工号" min-width="110">
            <template #default="{ row }"><span class="ca-mono">{{ row.attending_doctor_id || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="护理 / 病情" min-width="130">
            <template #default="{ row }">
              <div>{{ labelOf(NURSING_LEVEL_LABELS, row.nursing_level) }}</div>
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

  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { getCase, listBeds, listEncounters, listWards } from '@/api/caseAssistant'
import {
  ACTIVE_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  ENCOUNTER_STATUS_TONES,
  NURSING_LEVEL_LABELS,
  formatDateTime,
  labelOf
} from '@/utils/caseAssistant'
import { casePatientName } from '@/utils/recordDisplay'
import CaPager from './components/CaPager.vue'
import CaseProfilePanel from './components/CaseProfilePanel.vue'
import CaseProfileDialog from './components/CaseProfileDialog.vue'
import CaseImportPanel from './components/CaseImportPanel.vue'
import WardBedDialog from './components/WardBedDialog.vue'

const props = defineProps({
  caseNo: { type: String, required: true }
})

const router = useRouter()

const caseData = ref(null)
const patientName = computed(() => casePatientName(caseData.value))
const loading = ref(false)
const fatalError = ref('')
const profileDialogVisible = ref(false)
const wardDialogVisible = ref(false)

const encounters = ref([])
const encountersLoading = ref(false)
const encounterError = ref('')
const encounterPage = ref(1)
const encounterLimit = ref(20)

const activeEncounter = computed(() => {
  return encounters.value.find((item) => ACTIVE_ENCOUNTER_STATUSES.includes(item?.status)) || null
})

const wardsCache = ref([])
const bedsCache = ref([])

function wardName(wardId) {
  const ward = wardsCache.value.find((item) => item.ward_id === wardId)
  return ward ? ward.name : (wardId || '—')
}

function bedName(bedId) {
  const bed = bedsCache.value.find((item) => item.bed_id === bedId)
  return bed ? `${bed.room_no} 房 ${bed.bed_no} 床` : (bedId || '—')
}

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
    fatalError.value = caseData.value ? '' : '未获取到病案数据，请稍后重试'
  } catch (failure) {
    if (seq !== caseSeq) return
    if (!caseData.value) fatalError.value = failure?.message || '加载病案失败'
    else ElMessage.error(failure?.message || '刷新病案失败')
  } finally {
    if (seq === caseSeq) loading.value = false
  }
}

async function refreshCaseForConflict() {
  await loadCase()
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
    encounterError.value = failure?.message || '加载住院记录失败'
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

const admissionChecking = ref(false)

function warnActiveEncounter(active) {
  ElMessage.warning(
    `该病案已存在在院/有效住院记录（${active.encounter_no}，${labelOf(ENCOUNTER_STATUS_LABELS, active.status)}），不能重复办理入院；请进入该住院工作台处理`
  )
}

async function findActiveEncounterAcrossPages(caseNo) {
  const results = await Promise.all(
    ACTIVE_ENCOUNTER_STATUSES.map((status) =>
      listEncounters({ case_no: caseNo, status, limit: 1, offset: 0 })
    )
  )
  for (const data of results) {
    const list = Array.isArray(data?.encounters) ? data.encounters : []
    const active = list.find((item) => ACTIVE_ENCOUNTER_STATUSES.includes(item?.status))
    if (active) return active
  }
  return null
}

async function goAdmission() {
  if (admissionChecking.value) return
  if (activeEncounter.value) {
    warnActiveEncounter(activeEncounter.value)
    return
  }
  const caseNo = caseData.value?.case_no || props.caseNo
  if (!caseNo) {
    ElMessage.warning('未找到病案编号，请刷新后重试')
    return
  }
  admissionChecking.value = true
  try {
    // 当前分页之外的住院记录可能不在列表中，办理入院前按有效状态补查，避免漏判重复入院。
    let active = null
    try {
      active = await findActiveEncounterAcrossPages(caseNo)
    } catch {
      ElMessage.warning('暂时无法确认该病案是否存在有效在院记录，请刷新后重试')
      return
    }
    if (active) {
      warnActiveEncounter(active)
      return
    }
    router.push({
      name: 'CaseAssistantAdmissions',
      query: {
        case_no: caseNo,
        patient_id: caseData.value?.patient_id || ''
      }
    })
  } finally {
    admissionChecking.value = false
  }
}

function handleCaseUpdated(updated) {
  if (updated) caseData.value = updated
}

let resettingEncounterPage = false
watch(
  () => props.caseNo,
  () => {
    caseData.value = null
    encounters.value = []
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
</style>
