<template>
  <div>
    <section class="ipa-card">
      <div class="ipa-card-title">创建病房排班草稿</div>
      <div class="ipa-hint">
        病房排班覆盖白班、夜班、节假日、备班与多病区支援，登记主班/备班/升级人员与起止时间；
        新排班为 DRAFT，发布后才能作为有效排班依据，可撤回为未发布状态（带最新版本号）。
      </div>
      <div v-if="createError" class="ipa-error" role="alert">{{ createError }}</div>
      <el-form label-position="top" @submit.prevent="submitCreate">
        <div class="ipa-form-grid">
          <el-form-item label="病区 ID（必填）" required>
            <el-input v-model="createForm.ward_id" maxlength="64" placeholder="例如 WARD_1" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="班次类型（必填）" required>
            <el-select v-model="createForm.shift_type" style="width: 100%" :disabled="createBusy">
              <el-option v-for="item in SHIFT_TYPE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="覆盖范围/职责（必填）" required class="ipa-full">
            <el-input v-model="createForm.coverage_scope" maxlength="1000" placeholder="例如 呼吸一病区夜间值守与急会诊联络" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="主班人员 ID（必填）" required>
            <el-input v-model="createForm.primary_staff_id" maxlength="64" placeholder="例如 DOC_001 / NURSE_001" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="备班人员 ID（可选）">
            <el-input v-model="createForm.backup_staff_id" maxlength="64" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="升级上报人员 ID（可选）">
            <el-input v-model="createForm.escalation_staff_id" maxlength="64" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="开始时间（必填）" required>
            <el-date-picker v-model="createForm.starts_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="结束时间（必填，需晚于开始时间）" required>
            <el-date-picker v-model="createForm.ends_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="排班原因（必填）" required class="ipa-full">
            <el-input v-model="createForm.reason" maxlength="500" placeholder="例如 新病区开科首周排班" :disabled="createBusy" />
          </el-form-item>
        </div>
      </el-form>
      <div class="ipa-actions">
        <el-button type="primary" :loading="createBusy" :disabled="!token || createBusy" @click="submitCreate">保存排班草稿</el-button>
      </div>
    </section>

    <section class="ipa-card">
      <div class="ipa-card-title">病房排班列表</div>
      <div class="ipa-toolbar">
        <el-input v-model="filters.ward_id" clearable placeholder="按病区 ID 筛选" style="width: 180px" @keyup.enter="reload" />
        <el-select v-model="filters.status" clearable placeholder="全部状态" style="width: 150px">
          <el-option label="草稿（DRAFT）" value="DRAFT" />
          <el-option label="已发布（PUBLISHED）" value="PUBLISHED" />
          <el-option label="已取消（CANCELLED）" value="CANCELLED" />
        </el-select>
        <el-button :loading="loading" :disabled="!token" @click="reload">查询</el-button>
      </div>
      <div v-if="error" class="ipa-error" role="alert">{{ error }}</div>
      <el-table v-loading="loading" :data="shifts" empty-text="暂无病房排班">
        <el-table-column label="病区 / 班次" min-width="170">
          <template #default="{ row }">
            <div>病区 {{ row.ward_id }} · {{ labelOf(SHIFT_TYPE_LABELS, row.shift_type) }}</div>
            <div class="ipa-meta"><span class="ipa-mono">{{ row.shift_id }}</span></div>
          </template>
        </el-table-column>
        <el-table-column label="人员 / 覆盖范围" min-width="230">
          <template #default="{ row }">
            <div>主班 {{ row.primary_staff_id }}<template v-if="row.backup_staff_id"> · 备班 {{ row.backup_staff_id }}</template></div>
            <div class="ipa-meta">
              升级上报 {{ row.escalation_staff_id || '—' }} · {{ row.coverage_scope || '—' }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="起止时间" min-width="190">
          <template #default="{ row }">
            <div>{{ formatTime(row.starts_at_ms) }}</div>
            <div class="ipa-meta">至 {{ formatTime(row.ends_at_ms) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="状态 / 版本" min-width="120">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="row.status === 'PUBLISHED' ? 'success' : row.status === 'DRAFT' ? 'warning' : 'info'">
              {{ labelOf(SHIFT_STATUS_LABELS, row.status) }}
            </el-tag>
            <div class="ipa-meta">v{{ row.version }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="110" fixed="right">
          <template #default="{ row }">
            <el-button v-if="row.status !== 'CANCELLED'" size="small" type="primary" link :disabled="!token" @click="openPublish(row)">
              {{ row.status === 'PUBLISHED' ? '撤回发布' : '发布排班' }}
            </el-button>
            <span v-else class="ipa-meta">只读</span>
          </template>
        </el-table-column>
      </el-table>
      <AdminListPager
        :page="page"
        :limit="limit"
        :count="shifts.length"
        :loading="loading"
        :has-next="hasNext"
        @update:page="changePage"
      />
    </section>

    <el-dialog v-model="publishVisible" :title="publishTarget?.status === 'PUBLISHED' ? '撤回排班发布' : '发布病房排班'" width="520px" :close-on-click-modal="false">
      <div v-if="publishTarget" class="ipa-hint">
        排班 <span class="ipa-mono">{{ publishTarget.shift_id }}</span> · {{ publishTarget.ward_id }} ·
        {{ labelOf(SHIFT_TYPE_LABELS, publishTarget.shift_type) }} · v{{ publishTarget.version }}
      </div>
      <div v-if="publishError" class="ipa-error" role="alert">{{ publishError }}</div>
      <el-form label-position="top" @submit.prevent="submitPublish">
        <el-form-item label="操作原因（必填）" required>
          <el-input v-model="publishReason" maxlength="500" :disabled="publishBusy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="publishBusy" @click="publishVisible = false">取消</el-button>
        <el-button type="primary" :loading="publishBusy" @click="submitPublish">
          {{ publishTarget?.status === 'PUBLISHED' ? '确认撤回' : '确认发布' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createWardShift,
  listWardShifts,
  setWardShiftPublished,
  type WardShiftDTO
} from '@/api/inpatientAdmin'
import AdminListPager from './AdminListPager.vue'
import { formatTime, hasTokenValue, labelOf, slicePage, toMs } from './shared'
import { useIdempotentRequest } from './useIdempotentRequest'

const props = defineProps<{ token: string }>()
const limit = 20
const PAGE_SIZE = limit + 1

const SHIFT_TYPE_OPTIONS = [
  { value: 'DAY', label: '白班（DAY）' },
  { value: 'NIGHT', label: '夜班（NIGHT）' },
  { value: 'HOLIDAY', label: '节假日（HOLIDAY）' },
  { value: 'ON_CALL', label: '备班（ON_CALL）' },
  { value: 'MULTI_WARD', label: '多病区（MULTI_WARD）' }
]
const SHIFT_TYPE_LABELS: Record<string, string> = {
  DAY: '白班', NIGHT: '夜班', HOLIDAY: '节假日', ON_CALL: '备班', MULTI_WARD: '多病区'
}
const SHIFT_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿', PUBLISHED: '已发布', CANCELLED: '已取消'
}

// 创建
const createBusy = ref(false)
const createError = ref('')
const createForm = reactive({
  ward_id: '',
  shift_type: 'DAY',
  coverage_scope: '',
  primary_staff_id: '',
  backup_staff_id: '',
  escalation_staff_id: '',
  starts_at: new Date() as Date | null,
  ends_at: null as Date | null,
  reason: ''
})
const createRequest = useIdempotentRequest(() => props.token)

function resetCreateState() {
  createBusy.value = false
  createError.value = ''
  Object.assign(createForm, {
    ward_id: '',
    shift_type: 'DAY',
    coverage_scope: '',
    primary_staff_id: '',
    backup_staff_id: '',
    escalation_staff_id: '',
    starts_at: new Date(),
    ends_at: null,
    reason: ''
  })
  createRequest.reset()
}

async function submitCreate() {
  if (createBusy.value) return
  createError.value = ''
  if (!hasTokenValue(props.token)) {
    createError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const wardId = createForm.ward_id.trim()
  const scope = createForm.coverage_scope.trim()
  const primary = createForm.primary_staff_id.trim()
  const startsAt = toMs(createForm.starts_at)
  const endsAt = toMs(createForm.ends_at)
  if (!wardId) {
    createError.value = '请填写病区 ID'
    return
  }
  if (!scope) {
    createError.value = '请填写覆盖范围/职责'
    return
  }
  if (!primary) {
    createError.value = '请填写主班人员 ID'
    return
  }
  if (startsAt <= 0 || endsAt <= 0) {
    createError.value = '请填写开始时间与结束时间'
    return
  }
  if (endsAt <= startsAt) {
    createError.value = '结束时间必须晚于开始时间'
    return
  }
  if (!createForm.reason.trim()) {
    createError.value = '请填写排班原因'
    return
  }
  const token = props.token
  const payload = {
    ward_id: wardId,
    shift_type: createForm.shift_type,
    coverage_scope: scope,
    primary_staff_id: primary,
    backup_staff_id: createForm.backup_staff_id.trim() || undefined,
    escalation_staff_id: createForm.escalation_staff_id.trim() || undefined,
    starts_at_ms: startsAt,
    ends_at_ms: endsAt,
    reason: createForm.reason.trim()
  }
  const requestId = createRequest.take(payload)
  createBusy.value = true
  try {
    await createWardShift(token, payload, requestId)
    if (token !== props.token) return
    createRequest.reset()
    createForm.reason = ''
    ElMessage.success('病房排班草稿已保存')
    await loadShifts()
  } catch (failure) {
    if (token !== props.token) return
    createError.value = failure instanceof Error ? failure.message : '创建病房排班失败'
  } finally {
    if (token === props.token) createBusy.value = false
  }
}

// 列表
const shifts = ref<WardShiftDTO[]>([])
const loading = ref(false)
const error = ref('')
const page = ref(1)
const hasNext = ref(false)
const filters = reactive({ ward_id: '', status: '' })
const appliedFilters = reactive({ ward_id: '', status: '' })
let loadSeq = 0

async function loadShifts() {
  if (!hasTokenValue(props.token)) return
  const token = props.token
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const data = await listWardShifts(token, {
      ward_id: appliedFilters.ward_id || undefined,
      status: appliedFilters.status || undefined,
      limit: PAGE_SIZE,
      offset: (page.value - 1) * limit
    })
    if (seq !== loadSeq || token !== props.token) return
    const pageData = slicePage(data?.shifts, limit)
    shifts.value = pageData.items
    hasNext.value = pageData.hasMore
  } catch (failure) {
    if (seq !== loadSeq || token !== props.token) return
    shifts.value = []
    hasNext.value = false
    error.value = failure instanceof Error ? failure.message : '加载病房排班失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function reload() {
  appliedFilters.ward_id = filters.ward_id.trim()
  appliedFilters.status = filters.status || ''
  page.value = 1
  loadShifts()
}

function changePage(next: number) {
  if (next < 1 || next === page.value) return
  page.value = next
  loadShifts()
}

// 发布/撤回
const publishVisible = ref(false)
const publishBusy = ref(false)
const publishError = ref('')
const publishTarget = ref<WardShiftDTO | null>(null)
const publishReason = ref('')
const publishRequest = useIdempotentRequest(() => props.token)

function openPublish(row: WardShiftDTO) {
  publishTarget.value = row
  publishReason.value = ''
  publishError.value = ''
  publishRequest.reset()
  publishVisible.value = true
}

async function submitPublish() {
  if (publishBusy.value || !publishTarget.value) return
  publishError.value = ''
  if (!hasTokenValue(props.token)) {
    publishError.value = '请先填写管理令牌 AdminToken'
    return
  }
  if (!publishReason.value.trim()) {
    publishError.value = '请填写操作原因'
    return
  }
  const token = props.token
  const target = publishTarget.value
  const published = target.status !== 'PUBLISHED'
  const payload = {
    published,
    expected_version: target.version,
    reason: publishReason.value.trim()
  }
  const requestId = publishRequest.take({ shift_id: target.shift_id, ...payload })
  publishBusy.value = true
  try {
    await setWardShiftPublished(token, target.shift_id, payload, requestId)
    if (token !== props.token) return
    publishVisible.value = false
    publishRequest.reset()
    ElMessage.success(published ? '病房排班已发布' : '病房排班已撤回发布')
    await loadShifts()
  } catch (failure: unknown) {
    if (token !== props.token) return
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      publishError.value = '排班版本已变化，已刷新列表；请关闭后核对最新版本。'
      await loadShifts()
    } else {
      publishError.value = err?.message || '更新排班发布状态失败'
    }
  } finally {
    if (token === props.token) publishBusy.value = false
  }
}

function resetListState() {
  loadSeq += 1
  shifts.value = []
  hasNext.value = false
  loading.value = false
  error.value = ''
  page.value = 1
  Object.assign(filters, { ward_id: '', status: '' })
  Object.assign(appliedFilters, { ward_id: '', status: '' })
}

function resetPublishState() {
  publishVisible.value = false
  publishBusy.value = false
  publishError.value = ''
  publishTarget.value = null
  publishReason.value = ''
  publishRequest.reset()
}

function resetAll() {
  resetCreateState()
  resetListState()
  resetPublishState()
}

watch(
  () => props.token,
  (next, previous) => {
    if (next === previous) return
    resetAll()
    if (hasTokenValue(next)) loadShifts()
  }
)

onMounted(() => {
  if (hasTokenValue(props.token)) loadShifts()
})
</script>
