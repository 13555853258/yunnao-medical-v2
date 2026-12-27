<template>
  <div>
    <div class="ca-hint">
      约束具与各类管路由医生登记和复核；每日复核会生成下一次复核护理任务。使用中的设备在确认出院前必须明确处置并勾选离院处置确认。
    </div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="openPlace">登记护理设备</el-button>
      <el-select v-model="statusFilter" clearable placeholder="全部状态" style="width: 150px" @change="search">
        <el-option v-for="(label, value) in CARE_DEVICE_STATUS_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button :loading="loading" @click="loadDevices">刷新</el-button>
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

    <el-table v-loading="loading" :data="devices" empty-text="暂无约束或管路设备">
      <el-table-column label="设备 / 标识" min-width="190">
        <template #default="{ row }">
          <div>{{ labelOf(CARE_DEVICE_TYPE_LABELS, row.device_type) }}</div>
          <div class="ca-meta">{{ row.device_identifier }} · <span class="ca-mono">{{ row.device_id }}</span></div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 版本" min-width="120">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="row.status === 'ACTIVE' ? 'warning' : 'info'">
            {{ labelOf(CARE_DEVICE_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">v{{ row.version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="置入 / 复核" min-width="200">
        <template #default="{ row }">
          <div>置入 {{ formatDateTime(row.placed_at_ms) }} · <span class="ca-mono">{{ row.placed_by || '—' }}</span></div>
          <div class="ca-meta">
            下次复核 {{ formatDateTime(row.review_due_at_ms) }}
            <template v-if="row.last_reviewed_at_ms"> · 上次 {{ formatDateTime(row.last_reviewed_at_ms) }}</template>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="移除信息" min-width="180">
        <template #default="{ row }">
          <template v-if="row.status === 'REMOVED'">
            <div>{{ formatDateTime(row.removed_at_ms) }} · <span class="ca-mono">{{ row.removed_by || '—' }}</span></div>
            <div class="ca-meta">{{ row.removal_reason || '—' }}</div>
          </template>
          <span v-else class="ca-meta">使用中</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="130" fixed="right">
        <template #default="{ row }">
          <template v-if="row.status === 'ACTIVE' && !isClosed">
            <el-button size="small" type="primary" link @click="openReview(row)">每日复核</el-button>
            <el-button size="small" type="danger" link @click="openRemove(row)">移除</el-button>
          </template>
          <span v-else class="ca-meta">—</span>
        </template>
      </el-table-column>
    </el-table>
    <CaPager v-model:page="page" v-model:limit="limit" :count="devices.length" :loading="loading" may-have-more />

    <el-dialog v-model="placeVisible" title="登记约束 / 管路设备" width="600px" :close-on-click-modal="false">
      <div v-if="placeError" class="ca-dialog-error" role="alert">{{ placeError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitPlace">
        <div class="dev-grid">
          <el-form-item label="设备类型（必填）" required>
            <el-select v-model="placeForm.device_type" style="width: 100%" :disabled="saving">
              <el-option v-for="(label, value) in CARE_DEVICE_TYPE_LABELS" :key="value" :label="label" :value="value" />
            </el-select>
          </el-form-item>
          <el-form-item label="设备标识（必填，如导管位置/编号）" required>
            <el-input v-model="placeForm.device_identifier" maxlength="128" placeholder="例如 右颈内 CVC 20cm" :disabled="saving" />
          </el-form-item>
          <el-form-item label="置入时间（必填）" required>
            <el-date-picker v-model="placeForm.placed_at" type="datetime" style="width: 100%" :disabled="saving" />
          </el-form-item>
          <el-form-item label="下次复核时间（可选，默认 24 小时，最长 72 小时）">
            <el-date-picker v-model="placeForm.review_due_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="saving" />
          </el-form-item>
          <el-form-item label="备注（可选）" class="dev-grid-full">
            <el-input v-model="placeForm.note" type="textarea" :rows="2" maxlength="500" :disabled="saving" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="placeVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitPlace">确认登记</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="actionVisible"
      :title="actionMode === 'review' ? '护理设备每日复核' : '移除护理设备'"
      width="560px"
      :close-on-click-modal="false"
    >
      <div v-if="actionTarget" class="ca-dialog-tip">
        {{ labelOf(CARE_DEVICE_TYPE_LABELS, actionTarget.device_type) }} · {{ actionTarget.device_identifier }} · v{{ actionTarget.version }}
      </div>
      <div v-if="actionError" class="ca-dialog-error" role="alert">{{ actionError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitAction">
        <el-form-item v-if="actionMode === 'review'" label="下次复核时间（必填，晚于当前且不超过 72 小时）" required>
          <el-date-picker v-model="actionForm.next_review_due_at" type="datetime" style="width: 100%" :disabled="saving" />
        </el-form-item>
        <el-form-item label="操作原因（必填）" required>
          <el-input v-model="actionForm.reason" maxlength="500" :disabled="saving" />
        </el-form-item>
        <el-form-item label="备注（可选）">
          <el-input v-model="actionForm.note" type="textarea" :rows="2" maxlength="500" :disabled="saving" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="actionVisible = false">取消</el-button>
        <el-button :type="actionMode === 'review' ? 'primary' : 'danger'" :loading="saving" @click="submitAction">
          {{ actionMode === 'review' ? '确认复核' : '确认移除' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  listDoctorCareDevices,
  placeDoctorCareDevice,
  removeDoctorCareDevice,
  reviewDoctorCareDevice
} from '@/api/inpatient'
import {
  CARE_DEVICE_STATUS_LABELS,
  CARE_DEVICE_TYPE_LABELS,
  CLOSED_ENCOUNTER_STATUSES,
  formatDateTime,
  labelOf,
  toEpochMs
} from '@/utils/caseAssistant'
import CaPager from './CaPager.vue'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const devices = ref([])
const loading = ref(false)
const error = ref('')
const statusFilter = ref('ACTIVE')
const page = ref(1)
const limit = ref(20)
const saving = ref(false)
const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))

let listSeq = 0
async function loadDevices() {
  const seq = ++listSeq
  loading.value = true
  error.value = ''
  try {
    const data = await listDoctorCareDevices({
      encounter_no: props.encounter.encounter_no,
      status: statusFilter.value || undefined,
      limit: limit.value,
      offset: (page.value - 1) * limit.value
    })
    if (seq !== listSeq) return
    devices.value = Array.isArray(data?.devices) ? data.devices : []
  } catch (failure) {
    if (seq !== listSeq) return
    devices.value = []
    error.value = failure?.message || '加载护理设备失败'
  } finally {
    if (seq === listSeq) loading.value = false
  }
}

function search() {
  if (page.value === 1) loadDevices()
  else page.value = 1
}

const placeVisible = ref(false)
const placeError = ref('')
const placeForm = reactive({ device_type: 'CVC', device_identifier: '', placed_at: null, review_due_at: null, note: '' })

function openPlace() {
  placeForm.device_type = 'CVC'
  placeForm.device_identifier = ''
  placeForm.placed_at = new Date()
  placeForm.review_due_at = null
  placeForm.note = ''
  placeError.value = ''
  placeVisible.value = true
}

async function submitPlace() {
  if (saving.value) return
  placeError.value = ''
  if (!placeForm.device_identifier.trim()) {
    placeError.value = '请填写设备标识'
    return
  }
  const placed = toEpochMs(placeForm.placed_at)
  if (!placed) {
    placeError.value = '请选择置入时间'
    return
  }
  const reviewDue = toEpochMs(placeForm.review_due_at)
  saving.value = true
  try {
    await placeDoctorCareDevice({
      encounter_no: props.encounter.encounter_no,
      device_type: placeForm.device_type,
      device_identifier: placeForm.device_identifier.trim(),
      placed_at_ms: placed,
      review_due_at_ms: reviewDue || undefined,
      data_json: JSON.stringify({ note: placeForm.note.trim() })
    })
    placeVisible.value = false
    ElMessage.success('护理设备已登记，并生成复核护理任务')
    await loadDevices()
  } catch (failure) {
    placeError.value = failure?.message || '登记护理设备失败'
  } finally {
    saving.value = false
  }
}

const actionVisible = ref(false)
const actionMode = ref('review')
const actionTarget = ref(null)
const actionError = ref('')
const actionForm = reactive({ next_review_due_at: null, reason: '', note: '' })

function openReview(device) {
  actionMode.value = 'review'
  actionTarget.value = device
  actionForm.next_review_due_at = new Date(Date.now() + 24 * 60 * 60 * 1000)
  actionForm.reason = '每日复核设备位置及必要性'
  actionForm.note = ''
  actionError.value = ''
  actionVisible.value = true
}

function openRemove(device) {
  actionMode.value = 'remove'
  actionTarget.value = device
  actionForm.reason = ''
  actionForm.note = ''
  actionError.value = ''
  actionVisible.value = true
}

async function submitAction() {
  if (saving.value || !actionTarget.value) return
  actionError.value = ''
  if (!actionForm.reason.trim()) {
    actionError.value = '请填写操作原因'
    return
  }
  const dataJson = JSON.stringify({ note: actionForm.note.trim() })
  saving.value = true
  try {
    if (actionMode.value === 'review') {
      const nextDue = toEpochMs(actionForm.next_review_due_at)
      if (!nextDue) {
        actionError.value = '请选择下次复核时间'
        saving.value = false
        return
      }
      await reviewDoctorCareDevice(actionTarget.value.device_id, {
        next_review_due_at_ms: nextDue,
        data_json: dataJson,
        expected_version: actionTarget.value.version,
        reason: actionForm.reason.trim()
      })
      ElMessage.success('设备复核已记录，并生成下次复核护理任务')
    } else {
      await removeDoctorCareDevice(actionTarget.value.device_id, {
        data_json: dataJson,
        expected_version: actionTarget.value.version,
        reason: actionForm.reason.trim()
      })
      ElMessage.success('护理设备已移除')
    }
    actionVisible.value = false
    await loadDevices()
  } catch (failure) {
    actionError.value = failure?.message || '操作护理设备失败'
    if (failure?.code === 40901) await loadDevices()
  } finally {
    saving.value = false
  }
}

watch(page, loadDevices)
watch(limit, () => (page.value === 1 ? loadDevices() : (page.value = 1)))
onMounted(loadDevices)
</script>

<style scoped>
.dev-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.dev-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .dev-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
