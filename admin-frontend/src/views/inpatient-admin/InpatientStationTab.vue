<template>
  <div>
    <section class="ipa-card">
      <div class="ipa-card-title">护士站管理</div>
      <div class="ipa-hint">护士站归属于病区，医生创建护理任务与 STAFF 端看板依赖护士站编号；支持按病区筛选并创建新的护士站。</div>
      <div class="ipa-toolbar">
        <el-input v-model="stationForm.ward_id" maxlength="64" placeholder="所属病区 ID（必填）" style="width: 180px" :disabled="stationBusy" />
        <el-input v-model="stationForm.name" maxlength="128" placeholder="护士站名称（必填）" :disabled="stationBusy" />
        <el-button type="primary" :loading="stationBusy" :disabled="!token || stationBusy" @click="submitStation">创建护士站</el-button>
      </div>
      <div class="ipa-toolbar">
        <el-input v-model="stationWardFilter" clearable placeholder="按病区 ID 筛选" style="width: 180px" @keyup.enter="reloadStations" />
        <el-checkbox v-model="stationIncludeDisabled" @change="reloadStations">包含停用</el-checkbox>
        <el-button :loading="stationLoading" :disabled="!token" @click="reloadStations">查询</el-button>
      </div>
      <div v-if="stationError" class="ipa-error" role="alert">{{ stationError }}</div>
      <el-table v-loading="stationLoading" :data="stations" empty-text="暂无护士站数据">
        <el-table-column label="护士站名称 / ID" min-width="200">
          <template #default="{ row }">
            <div>{{ row.name }}</div>
            <div class="ipa-meta ipa-mono">{{ row.nurse_station_id }} · 病区 {{ row.ward_id }}</div>
          </template>
        </el-table-column>
        <el-table-column label="状态 / 版本" min-width="140">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="row.enabled ? 'success' : 'info'">{{ row.enabled ? '启用' : '停用' }}</el-tag>
            <span v-if="row.demo" class="ipa-meta" style="margin-left: 6px">演示数据</span>
          </template>
        </el-table-column>
        <el-table-column label="更新时间" min-width="160">
          <template #default="{ row }">{{ formatTime(row.updated_at_ms) }}</template>
        </el-table-column>
      </el-table>
      <AdminListPager
        :page="stationPage"
        :limit="limit"
        :count="stations.length"
        :loading="stationLoading"
        :has-next="stationHasNext"
        @update:page="changeStationPage"
      />
    </section>

    <section class="ipa-card">
      <div class="ipa-card-title">床位归属护士站</div>
      <div class="ipa-hint">将床位绑定到所属护士站，需要填写床位最新版本号（来自床位查询）并在版本冲突时刷新核对。</div>
      <div v-if="bedError" class="ipa-error" role="alert">{{ bedError }}</div>
      <div v-if="bedResult" class="ipa-result" role="status">
        床位 <span class="ipa-mono">{{ bedResult.bed_id || bedForm.bed_id }}</span> 已归属护士站
        <span class="ipa-mono">{{ bedResult.nurse_station_id || bedForm.nurse_station_id }}</span>。
      </div>
      <el-form label-position="top" @submit.prevent="submitBed">
        <div class="ipa-form-grid">
          <el-form-item label="床位 ID（必填）" required>
            <el-input v-model="bedForm.bed_id" maxlength="64" placeholder="例如 BED_001" :disabled="bedBusy" />
          </el-form-item>
          <el-form-item label="护士站 ID（必填）" required>
            <el-input v-model="bedForm.nurse_station_id" maxlength="64" placeholder="例如 NS_001" :disabled="bedBusy" />
          </el-form-item>
          <el-form-item label="床位最新版本号（必填）" required>
            <el-input-number v-model="bedForm.expected_version" :min="1" :step="1" style="width: 100%" :disabled="bedBusy" />
          </el-form-item>
          <el-form-item label="变更原因（必填）" required>
            <el-input v-model="bedForm.reason" maxlength="500" placeholder="例如 病区床位调整" :disabled="bedBusy" />
          </el-form-item>
        </div>
      </el-form>
      <div class="ipa-actions">
        <el-button type="primary" :loading="bedBusy" :disabled="!token || bedBusy" @click="submitBed">保存床位归属</el-button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  assignBedNurseStation,
  createNurseStation,
  listNurseStations,
  type NurseStationDTO
} from '@/api/inpatientAdmin'
import AdminListPager from './AdminListPager.vue'
import { formatTime, hasTokenValue, slicePage } from './shared'
import { useIdempotentRequest } from './useIdempotentRequest'

const props = defineProps<{ token: string }>()
const limit = 20
const PAGE_SIZE = limit + 1

// 护士站
const stations = ref<NurseStationDTO[]>([])
const stationLoading = ref(false)
const stationBusy = ref(false)
const stationError = ref('')
const stationPage = ref(1)
const stationHasNext = ref(false)
const stationWardFilter = ref('')
const stationAppliedWardId = ref('')
const stationIncludeDisabled = ref(true)
const stationForm = reactive({ ward_id: '', name: '' })
const stationRequest = useIdempotentRequest(() => props.token)
let stationLoadSeq = 0

async function loadStations() {
  if (!hasTokenValue(props.token)) return
  const token = props.token
  const seq = ++stationLoadSeq
  stationLoading.value = true
  stationError.value = ''
  try {
    const data = await listNurseStations(token, {
      ward_id: stationAppliedWardId.value || undefined,
      include_disabled: stationIncludeDisabled.value,
      limit: PAGE_SIZE,
      offset: (stationPage.value - 1) * limit
    })
    if (seq !== stationLoadSeq || token !== props.token) return
    const pageData = slicePage(data?.nurse_stations, limit)
    stations.value = pageData.items
    stationHasNext.value = pageData.hasMore
  } catch (failure) {
    if (seq !== stationLoadSeq || token !== props.token) return
    stations.value = []
    stationHasNext.value = false
    stationError.value = failure instanceof Error ? failure.message : '加载护士站失败'
  } finally {
    if (seq === stationLoadSeq) stationLoading.value = false
  }
}

function reloadStations() {
  stationAppliedWardId.value = stationWardFilter.value.trim()
  stationPage.value = 1
  loadStations()
}

function changeStationPage(page: number) {
  if (page < 1 || page === stationPage.value) return
  stationPage.value = page
  loadStations()
}

async function submitStation() {
  if (stationBusy.value) return
  stationError.value = ''
  if (!hasTokenValue(props.token)) {
    stationError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const wardId = stationForm.ward_id.trim()
  const name = stationForm.name.trim()
  if (!wardId || !name) {
    stationError.value = '请填写所属病区 ID 和护士站名称'
    return
  }
  const token = props.token
  const payload = { ward_id: wardId, name }
  const requestId = stationRequest.take(payload)
  stationBusy.value = true
  try {
    await createNurseStation(token, payload, requestId)
    if (token !== props.token) return
    stationForm.name = ''
    stationRequest.reset()
    ElMessage.success('护士站已创建')
    await loadStations()
  } catch (failure) {
    if (token !== props.token) return
    stationError.value = failure instanceof Error ? failure.message : '创建护士站失败'
  } finally {
    if (token === props.token) stationBusy.value = false
  }
}

// 床位归属
const bedBusy = ref(false)
const bedError = ref('')
const bedResult = ref<Record<string, unknown> | null>(null)
const bedForm = reactive({
  bed_id: '',
  nurse_station_id: '',
  expected_version: 1,
  reason: ''
})
const bedRequest = useIdempotentRequest(() => props.token)

async function submitBed() {
  if (bedBusy.value) return
  bedError.value = ''
  bedResult.value = null
  if (!hasTokenValue(props.token)) {
    bedError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const bedId = bedForm.bed_id.trim()
  const stationId = bedForm.nurse_station_id.trim()
  if (!bedId || !stationId) {
    bedError.value = '请填写床位 ID 和护士站 ID'
    return
  }
  if (!bedForm.reason.trim()) {
    bedError.value = '请填写变更原因'
    return
  }
  if (!Number.isInteger(bedForm.expected_version) || bedForm.expected_version < 1) {
    bedError.value = '请填写床位最新版本号'
    return
  }
  const token = props.token
  const payload = {
    nurse_station_id: stationId,
    expected_version: bedForm.expected_version,
    reason: bedForm.reason.trim()
  }
  const requestId = bedRequest.take({ bed_id: bedId, ...payload })
  bedBusy.value = true
  try {
    const data = await assignBedNurseStation(token, bedId, payload, requestId)
    if (token !== props.token) return
    bedResult.value = (data?.bed as Record<string, unknown>) || {}
    bedRequest.reset()
    ElMessage.success('床位护士站归属已保存')
  } catch (failure: unknown) {
    if (token !== props.token) return
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      bedError.value = '床位版本已变化，请重新查询床位最新版本后再提交。'
    } else {
      bedError.value = err?.message || '保存床位归属失败'
    }
  } finally {
    if (token === props.token) bedBusy.value = false
  }
}

function resetStationState() {
  stationLoadSeq += 1
  stations.value = []
  stationHasNext.value = false
  stationLoading.value = false
  stationBusy.value = false
  stationError.value = ''
  stationPage.value = 1
  stationWardFilter.value = ''
  stationAppliedWardId.value = ''
  stationIncludeDisabled.value = true
  stationForm.ward_id = ''
  stationForm.name = ''
  stationRequest.reset()
}

function resetBedState() {
  bedBusy.value = false
  bedError.value = ''
  bedResult.value = null
  Object.assign(bedForm, { bed_id: '', nurse_station_id: '', expected_version: 1, reason: '' })
  bedRequest.reset()
}

function resetAll() {
  resetStationState()
  resetBedState()
}

watch(
  () => props.token,
  (next, previous) => {
    if (next === previous) return
    resetAll()
    if (hasTokenValue(next)) loadStations()
  }
)

onMounted(() => {
  if (hasTokenValue(props.token)) loadStations()
})
</script>
