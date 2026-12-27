<template>
  <div>
    <section class="ipa-card">
      <div class="ipa-card-title">创建临时覆盖授权</div>
      <div class="ipa-hint">
        为请假、轮转或临时支援人员授予指定病区在有效期内的临时操作范围；覆盖授权不替代固定人员资质，
        到期自动失效，可随时按版本取消。
      </div>
      <div v-if="createError" class="ipa-error" role="alert">{{ createError }}</div>
      <el-form label-position="top" @submit.prevent="submitCreate">
        <div class="ipa-form-grid">
          <el-form-item label="人员 ID（必填）" required>
            <el-input v-model="createForm.staff_id" maxlength="64" placeholder="例如 DOC_001" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="人员类别（必填）" required>
            <el-select v-model="createForm.staff_kind" style="width: 100%" :disabled="createBusy">
              <el-option label="医生（DOCTOR）" value="DOCTOR" />
              <el-option label="护士（NURSE）" value="NURSE" />
              <el-option label="其他（OTHER）" value="OTHER" />
            </el-select>
          </el-form-item>
          <el-form-item label="病区 ID（必填）" required>
            <el-input v-model="createForm.ward_id" maxlength="64" placeholder="例如 WARD_1" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="护士站 ID（可选）">
            <el-input v-model="createForm.nurse_station_id" maxlength="64" placeholder="例如 NS_001" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="覆盖角色（必填）" required>
            <el-input v-model="createForm.coverage_role" maxlength="64" placeholder="例如 值班覆盖 / 临时支援" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="生效时间（必填）" required>
            <el-date-picker v-model="createForm.valid_from" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="失效时间（必填，需晚于生效时间）" required>
            <el-date-picker v-model="createForm.valid_until" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="覆盖操作范围（必填，逗号或换行分隔）" required class="ipa-full">
            <el-input v-model="createForm.scopes" type="textarea" :rows="2" placeholder="例如 INPATIENT_RECORD_VIEW, VITAL_SIGNS_RECORD" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="授权原因（必填）" required class="ipa-full">
            <el-input v-model="createForm.reason" maxlength="500" placeholder="例如 张医生休假期间由李医生覆盖夜班" :disabled="createBusy" />
          </el-form-item>
        </div>
      </el-form>
      <div class="ipa-actions">
        <el-button type="primary" :loading="createBusy" :disabled="!token || createBusy" @click="submitCreate">创建覆盖授权</el-button>
      </div>
    </section>

    <section class="ipa-card">
      <div class="ipa-card-title">覆盖授权列表</div>
      <div class="ipa-toolbar">
        <el-input v-model="filterForm.staff_id" clearable placeholder="按人员 ID 筛选" style="width: 180px" @keyup.enter="reload" />
        <el-input v-model="filterForm.ward_id" clearable placeholder="按病区 ID 筛选" style="width: 180px" @keyup.enter="reload" />
        <el-select v-model="filterForm.status" clearable placeholder="全部状态" style="width: 150px">
          <el-option label="生效中（ACTIVE）" value="ACTIVE" />
          <el-option label="已取消（CANCELLED）" value="CANCELLED" />
          <el-option label="已过期（EXPIRED）" value="EXPIRED" />
        </el-select>
        <el-button :loading="loading" :disabled="!token" @click="reload">查询</el-button>
      </div>
      <div v-if="error" class="ipa-error" role="alert">{{ error }}</div>
      <el-table v-loading="loading" :data="assignments" empty-text="暂无临时覆盖授权">
        <el-table-column label="人员 / 病区 / 角色" min-width="220">
          <template #default="{ row }">
            <div><strong>{{ row.staff_id }}</strong>（{{ row.staff_kind }}）→ {{ row.coverage_role }}</div>
            <div class="ipa-meta">病区 {{ row.ward_id }} · 护士站 {{ row.nurse_station_id || '未指定' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="覆盖范围" min-width="220">
          <template #default="{ row }">
            <span v-for="scope in row.scopes || []" :key="scope" class="el-tag el-tag--small el-tag--plain" style="margin: 0 4px 4px 0">{{ scope }}</span>
            <div class="ipa-meta">原因：{{ row.reason || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="有效期" min-width="190">
          <template #default="{ row }">
            <div>{{ formatTime(row.valid_from_ms) }}</div>
            <div class="ipa-meta">至 {{ formatTime(row.valid_until_ms) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="状态 / 版本" min-width="120">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{ row.status }}</el-tag>
            <div class="ipa-meta">v{{ row.version }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="110" fixed="right">
          <template #default="{ row }">
            <el-button v-if="row.status === 'ACTIVE'" size="small" type="danger" link :disabled="!token" @click="openCancel(row)">取消授权</el-button>
            <span v-else class="ipa-meta">只读</span>
          </template>
        </el-table-column>
      </el-table>
      <AdminListPager
        :page="page"
        :limit="limit"
        :count="assignments.length"
        :loading="loading"
        :has-next="hasNext"
        @update:page="changePage"
      />
    </section>

    <el-dialog v-model="cancelVisible" title="取消临时覆盖授权" width="520px" :close-on-click-modal="false">
      <div v-if="cancelTarget" class="ipa-hint">
        {{ cancelTarget.staff_id }} 在病区 {{ cancelTarget.ward_id }} 的覆盖授权（{{ cancelTarget.coverage_id }} · v{{ cancelTarget.version }}）
      </div>
      <div v-if="cancelError" class="ipa-error" role="alert">{{ cancelError }}</div>
      <el-form label-position="top" @submit.prevent="submitCancel">
        <el-form-item label="取消原因（必填）" required>
          <el-input v-model="cancelReason" maxlength="500" placeholder="例如 被覆盖人员已返岗" :disabled="cancelBusy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="cancelBusy" @click="cancelVisible = false">返回</el-button>
        <el-button type="danger" :loading="cancelBusy" @click="submitCancel">确认取消授权</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  cancelCoverageAssignment,
  createCoverageAssignment,
  listCoverageAssignments,
  type CoverageAssignmentDTO
} from '@/api/inpatientAdmin'
import AdminListPager from './AdminListPager.vue'
import { formatTime, hasTokenValue, slicePage, splitList, toMs } from './shared'
import { useIdempotentRequest } from './useIdempotentRequest'

const props = defineProps<{ token: string }>()
const limit = 20
const PAGE_SIZE = limit + 1

const createBusy = ref(false)
const createError = ref('')
const createForm = reactive({
  staff_id: '',
  staff_kind: 'DOCTOR',
  ward_id: '',
  nurse_station_id: '',
  coverage_role: '',
  scopes: '',
  valid_from: new Date() as Date | null,
  valid_until: null as Date | null,
  reason: ''
})
const createRequest = useIdempotentRequest(() => props.token)

const assignments = ref<CoverageAssignmentDTO[]>([])
const loading = ref(false)
const error = ref('')
const page = ref(1)
const hasNext = ref(false)
const filterForm = reactive({ staff_id: '', ward_id: '', status: '' })
const appliedFilters = reactive({ staff_id: '', ward_id: '', status: '' })
let loadSeq = 0

async function loadAssignments() {
  if (!hasTokenValue(props.token)) return
  const token = props.token
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const data = await listCoverageAssignments(token, {
      staff_id: appliedFilters.staff_id || undefined,
      ward_id: appliedFilters.ward_id || undefined,
      status: appliedFilters.status || undefined,
      limit: PAGE_SIZE,
      offset: (page.value - 1) * limit
    })
    if (seq !== loadSeq || token !== props.token) return
    const pageData = slicePage(data?.assignments, limit)
    assignments.value = pageData.items
    hasNext.value = pageData.hasMore
  } catch (failure) {
    if (seq !== loadSeq || token !== props.token) return
    assignments.value = []
    hasNext.value = false
    error.value = failure instanceof Error ? failure.message : '加载覆盖授权失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function reload() {
  appliedFilters.staff_id = filterForm.staff_id.trim()
  appliedFilters.ward_id = filterForm.ward_id.trim()
  appliedFilters.status = filterForm.status || ''
  page.value = 1
  loadAssignments()
}

function changePage(next: number) {
  if (next < 1 || next === page.value) return
  page.value = next
  loadAssignments()
}

async function submitCreate() {
  if (createBusy.value) return
  createError.value = ''
  if (!hasTokenValue(props.token)) {
    createError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const staffId = createForm.staff_id.trim()
  const wardId = createForm.ward_id.trim()
  const role = createForm.coverage_role.trim()
  const scopes = splitList(createForm.scopes)
  const fromMs = toMs(createForm.valid_from)
  const untilMs = toMs(createForm.valid_until)
  if (!staffId || !wardId) {
    createError.value = '请填写人员 ID 和病区 ID'
    return
  }
  if (!role) {
    createError.value = '请填写覆盖角色'
    return
  }
  if (scopes.length === 0) {
    createError.value = '请至少填写一项覆盖操作范围'
    return
  }
  if (fromMs <= 0 || untilMs <= 0) {
    createError.value = '请填写生效时间与失效时间'
    return
  }
  if (untilMs <= fromMs) {
    createError.value = '失效时间必须晚于生效时间'
    return
  }
  if (!createForm.reason.trim()) {
    createError.value = '请填写授权原因'
    return
  }
  const token = props.token
  const payload = {
    staff_id: staffId,
    staff_kind: createForm.staff_kind,
    ward_id: wardId,
    nurse_station_id: createForm.nurse_station_id.trim() || undefined,
    coverage_role: role,
    scopes,
    valid_from_ms: fromMs,
    valid_until_ms: untilMs,
    reason: createForm.reason.trim()
  }
  const requestId = createRequest.take(payload)
  createBusy.value = true
  try {
    await createCoverageAssignment(token, payload, requestId)
    if (token !== props.token) return
    createRequest.reset()
    createForm.reason = ''
    ElMessage.success('临时覆盖授权已创建')
    reload()
  } catch (failure) {
    if (token !== props.token) return
    createError.value = failure instanceof Error ? failure.message : '创建覆盖授权失败'
  } finally {
    if (token === props.token) createBusy.value = false
  }
}

const cancelVisible = ref(false)
const cancelBusy = ref(false)
const cancelError = ref('')
const cancelTarget = ref<CoverageAssignmentDTO | null>(null)
const cancelReason = ref('')
const cancelRequest = useIdempotentRequest(() => props.token)

function openCancel(row: CoverageAssignmentDTO) {
  cancelTarget.value = row
  cancelReason.value = ''
  cancelError.value = ''
  cancelRequest.reset()
  cancelVisible.value = true
}

async function submitCancel() {
  if (cancelBusy.value || !cancelTarget.value) return
  cancelError.value = ''
  if (!hasTokenValue(props.token)) {
    cancelError.value = '请先填写管理令牌 AdminToken'
    return
  }
  if (!cancelReason.value.trim()) {
    cancelError.value = '请填写取消原因'
    return
  }
  const token = props.token
  const target = cancelTarget.value
  const payload = {
    expected_version: target.version,
    reason: cancelReason.value.trim()
  }
  const requestId = cancelRequest.take({ coverage_id: target.coverage_id, ...payload })
  cancelBusy.value = true
  try {
    await cancelCoverageAssignment(token, target.coverage_id, payload, requestId)
    if (token !== props.token) return
    cancelVisible.value = false
    cancelRequest.reset()
    ElMessage.success('覆盖授权已取消')
    await loadAssignments()
  } catch (failure: unknown) {
    if (token !== props.token) return
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      cancelError.value = '覆盖授权版本已变化，已刷新列表；请关闭后重新核对。'
      await loadAssignments()
    } else {
      cancelError.value = err?.message || '取消覆盖授权失败'
    }
  } finally {
    if (token === props.token) cancelBusy.value = false
  }
}

function resetCreateState() {
  createBusy.value = false
  createError.value = ''
  Object.assign(createForm, {
    staff_id: '',
    staff_kind: 'DOCTOR',
    ward_id: '',
    nurse_station_id: '',
    coverage_role: '',
    scopes: '',
    valid_from: new Date(),
    valid_until: null,
    reason: ''
  })
  createRequest.reset()
}

function resetListState() {
  loadSeq += 1
  assignments.value = []
  hasNext.value = false
  loading.value = false
  error.value = ''
  page.value = 1
  Object.assign(filterForm, { staff_id: '', ward_id: '', status: '' })
  Object.assign(appliedFilters, { staff_id: '', ward_id: '', status: '' })
}

function resetCancelState() {
  cancelVisible.value = false
  cancelBusy.value = false
  cancelError.value = ''
  cancelTarget.value = null
  cancelReason.value = ''
  cancelRequest.reset()
}

function resetAll() {
  resetCreateState()
  resetListState()
  resetCancelState()
}

watch(
  () => props.token,
  (next, previous) => {
    if (next === previous) return
    resetAll()
    if (hasTokenValue(next)) loadAssignments()
  }
)

onMounted(() => {
  if (hasTokenValue(props.token)) loadAssignments()
})
</script>
