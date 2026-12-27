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
      <AdminListPager :page="page" :limit="limit" :count="shifts.length" :loading="loading" @update:page="changePage" />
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
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { newAdminRequestId } from '@/api/medicalRecordAdmin'
import {
  createWardShift,
  listWardShifts,
  setWardShiftPublished,
  type WardShiftDTO
} from '@/api/inpatientAdmin'
import AdminListPager from './AdminListPager.vue'

const props = defineProps<{ token: string }>()
const limit = 20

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

function labelOf(map: Record<string, string>, value: string) {
  return map[value] || value || '—'
}

function formatTime(ms: number) {
  if (!ms) return '—'
  return new Date(ms).toLocaleString('zh-CN', { hour12: false })
}

function toMs(value: Date | string | number | null | undefined) {
  if (!value) return 0
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 0 : value.getTime()
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime()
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
let createRequestId = ''

async function submitCreate() {
  if (createBusy.value) return
  createError.value = ''
  if (!props.token) {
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
  createBusy.value = true
  createRequestId = createRequestId || newAdminRequestId()
  try {
    await createWardShift(props.token, {
      ward_id: wardId,
      shift_type: createForm.shift_type,
      coverage_scope: scope,
      primary_staff_id: primary,
      backup_staff_id: createForm.backup_staff_id.trim() || undefined,
      escalation_staff_id: createForm.escalation_staff_id.trim() || undefined,
      starts_at_ms: startsAt,
      ends_at_ms: endsAt,
      reason: createForm.reason.trim()
    }, createRequestId)
    createRequestId = ''
    createForm.reason = ''
    ElMessage.success('病房排班草稿已保存')
    await loadShifts()
  } catch (failure) {
    createError.value = failure instanceof Error ? failure.message : '创建病房排班失败'
  } finally {
    createBusy.value = false
  }
}

// 列表
const shifts = ref<WardShiftDTO[]>([])
const loading = ref(false)
const error = ref('')
const page = ref(1)
const filters = reactive({ ward_id: '', status: '' })

async function loadShifts() {
  if (!props.token) return
  loading.value = true
  error.value = ''
  try {
    const data = await listWardShifts(props.token, {
      ward_id: filters.ward_id.trim() || undefined,
      status: filters.status || undefined,
      limit,
      offset: (page.value - 1) * limit
    })
    shifts.value = Array.isArray(data?.shifts) ? data.shifts : []
  } catch (failure) {
    shifts.value = []
    error.value = failure instanceof Error ? failure.message : '加载病房排班失败'
  } finally {
    loading.value = false
  }
}

function reload() {
  page.value = 1
  loadShifts()
}

function changePage(next: number) {
  page.value = next
  loadShifts()
}

// 发布/撤回
const publishVisible = ref(false)
const publishBusy = ref(false)
const publishError = ref('')
const publishTarget = ref<WardShiftDTO | null>(null)
const publishReason = ref('')
let publishRequestId = ''

function openPublish(row: WardShiftDTO) {
  publishTarget.value = row
  publishReason.value = ''
  publishError.value = ''
  publishRequestId = ''
  publishVisible.value = true
}

async function submitPublish() {
  if (publishBusy.value || !publishTarget.value) return
  publishError.value = ''
  if (!props.token) {
    publishError.value = '请先填写管理令牌 AdminToken'
    return
  }
  if (!publishReason.value.trim()) {
    publishError.value = '请填写操作原因'
    return
  }
  publishBusy.value = true
  publishRequestId = publishRequestId || newAdminRequestId()
  try {
    const published = publishTarget.value.status !== 'PUBLISHED'
    await setWardShiftPublished(props.token, publishTarget.value.shift_id, {
      published,
      expected_version: publishTarget.value.version,
      reason: publishReason.value.trim()
    }, publishRequestId)
    publishVisible.value = false
    publishRequestId = ''
    ElMessage.success(published ? '病房排班已发布' : '病房排班已撤回发布')
    await loadShifts()
  } catch (failure: unknown) {
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      publishError.value = '排班版本已变化，已刷新列表；请关闭后核对最新版本。'
      await loadShifts()
    } else {
      publishError.value = err?.message || '更新排班发布状态失败'
    }
  } finally {
    publishBusy.value = false
  }
}

onMounted(() => {
  if (props.token) loadShifts()
})
</script>
