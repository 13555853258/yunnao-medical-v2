<template>
  <div class="ca-page notif-page">
    <div class="ca-page-head">
      <div>
        <h1>医生通知</h1>
        <p>查看病区危急值、高风险观察与待办提醒；确认通知会记录原因与时间，并保留在审计历史中。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="loading" @click="loadNotifications">刷新</el-button>
      </div>
    </div>

    <div class="ca-hint">
      仅显示当前登录医生接收的通知（含已授权病区与临时覆盖病区）。通知按严重程度与到期时间排序，
      危急值等紧急提醒请优先处理；确认通知仅更新通知状态，不会替代对应的临床处置记录。
    </div>

    <div class="ca-toolbar">
      <el-input v-model="wardFilter" clearable placeholder="按病区编号筛选，例如 WARD_1" style="width: 220px" @keyup.enter="search" @clear="search" />
      <el-select v-model="statusFilter" clearable placeholder="全部状态" style="width: 150px" @change="search">
        <el-option v-for="(label, value) in NOTIFICATION_STATUS_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button type="primary" plain :loading="loading" @click="search">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
    </div>

    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

    <el-table v-loading="loading" :data="notifications" empty-text="暂无医生通知">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="notif-detail">
            <div class="ca-meta">
              通知编号 <span class="ca-mono">{{ row.notification_id }}</span> ·
              来源 <span class="ca-mono">{{ row.source_type || '—' }}</span> /
              <span class="ca-mono">{{ row.source_id || '—' }}</span> ·
              版本 v{{ row.version }}
            </div>
            <pre class="notif-json">{{ prettyJson(row.data_json) }}</pre>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="严重程度" width="110">
        <template #default="{ row }">
          <el-tag size="small" :type="NOTIFICATION_SEVERITY_TONES[row.severity] || 'info'" effect="plain">
            {{ labelOf(NOTIFICATION_SEVERITY_LABELS, row.severity, row.severity || '—') }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="通知内容 / 来源" min-width="260">
        <template #default="{ row }">
          <div class="notif-title">{{ row.title || '未命名通知' }}</div>
          <div class="ca-meta">
            来源 {{ labelOf(INPATIENT_RECORD_TYPE_LABELS, row.source_type, row.source_type || '—') }} ·
            <span class="ca-mono">{{ row.source_id || '—' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 接收人" min-width="150">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="NOTIFICATION_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(NOTIFICATION_STATUS_LABELS, row.status, row.status || '—') }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">
            {{ row.recipient_role || 'DOCTOR' }} · <span class="ca-mono">{{ row.recipient_id || '—' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="病区 / 患者 / 住院号" min-width="190">
        <template #default="{ row }">
          <div>病区 <span class="ca-mono">{{ row.ward_id || '—' }}</span></div>
          <div class="ca-meta">
            患者 <span class="ca-mono">{{ row.patient_id || '—' }}</span> ·
            住院 <span class="ca-mono">{{ row.encounter_no || '—' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="到期 / 确认时间" min-width="170">
        <template #default="{ row }">
          <div>到期 {{ formatDateTime(row.due_at_ms) }}</div>
          <div class="ca-meta">
            创建 {{ formatDateTime(row.created_at_ms) }}
            <template v-if="row.acknowledged_at_ms"> · 确认 {{ formatDateTime(row.acknowledged_at_ms) }}</template>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="110" fixed="right">
        <template #default="{ row }">
          <el-button v-if="row.status === 'OPEN'" size="small" type="primary" link @click="openAck(row)">确认通知</el-button>
          <span v-else class="ca-meta">已处理</span>
        </template>
      </el-table-column>
    </el-table>
    <CaPager v-model:page="page" v-model:limit="limit" :count="notifications.length" :loading="loading" />

    <el-dialog v-model="ackVisible" title="确认医生通知" width="560px" :close-on-click-modal="false">
      <div v-if="ackTarget" class="ca-dialog-tip">
        {{ ackTarget.title || '通知' }} · {{ labelOf(NOTIFICATION_SEVERITY_LABELS, ackTarget.severity, ackTarget.severity || '—') }}
        · v{{ ackTarget.version }}
      </div>
      <div v-if="ackError" class="ca-dialog-error" role="alert">{{ ackError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitAck">
        <el-form-item label="确认说明 / 处置原因（必填）" required>
          <el-input v-model="ackReason" type="textarea" :rows="3" maxlength="500" placeholder="例如 已核对危急值并完成处置" :disabled="acking" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="acking" @click="ackVisible = false">取消</el-button>
        <el-button type="primary" :loading="acking" @click="submitAck">确认已读</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { acknowledgeDoctorNotification, listDoctorNotifications } from '@/api/inpatient'
import {
  INPATIENT_RECORD_TYPE_LABELS,
  NOTIFICATION_SEVERITY_LABELS,
  NOTIFICATION_SEVERITY_TONES,
  NOTIFICATION_STATUS_LABELS,
  NOTIFICATION_STATUS_TONES,
  formatDateTime,
  labelOf,
  prettyJsonText
} from '@/utils/caseAssistant'
import CaPager from './components/CaPager.vue'

const notifications = ref([])
const loading = ref(false)
const error = ref('')
const wardFilter = ref('')
const statusFilter = ref('')
const page = ref(1)
const limit = ref(20)
let loadSeq = 0

async function loadNotifications() {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const data = await listDoctorNotifications({
      ward_id: wardFilter.value.trim() || undefined,
      status: statusFilter.value || undefined,
      limit: limit.value,
      offset: (page.value - 1) * limit.value
    })
    if (seq !== loadSeq) return
    notifications.value = Array.isArray(data?.notifications) ? data.notifications : []
  } catch (failure) {
    if (seq !== loadSeq) return
    notifications.value = []
    error.value = failure?.message || '加载医生通知失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function search() {
  if (page.value === 1) loadNotifications()
  else page.value = 1
}

function resetFilters() {
  wardFilter.value = ''
  statusFilter.value = ''
  search()
}

watch(page, loadNotifications)
watch(limit, () => (page.value === 1 ? loadNotifications() : (page.value = 1)))

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

// ---------------------------------------------------------------------------
// 确认通知
// ---------------------------------------------------------------------------
const ackVisible = ref(false)
const acking = ref(false)
const ackError = ref('')
const ackTarget = ref(null)
const ackReason = ref('')

function openAck(row) {
  ackTarget.value = row
  ackReason.value = ''
  ackError.value = ''
  ackVisible.value = true
}

async function submitAck() {
  if (acking.value || !ackTarget.value) return null
  ackError.value = ''
  if (!ackReason.value.trim()) {
    ackError.value = '请填写确认说明或处置原因'
    return null
  }
  acking.value = true
  try {
    await acknowledgeDoctorNotification(ackTarget.value.notification_id, {
      expected_version: ackTarget.value.version,
      reason: ackReason.value.trim()
    })
    ackVisible.value = false
    ElMessage.success('已确认通知')
    await loadNotifications()
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      ackError.value = '通知已被处理或版本已变化，已刷新最新列表；请关闭后核对。'
      await loadNotifications()
    } else {
      ackError.value = failure?.message || '确认通知失败'
    }
    return null
  } finally {
    acking.value = false
  }
}

onMounted(loadNotifications)
</script>

<style scoped>
.notif-page { width: min(1180px, calc(100% - 48px)); margin: 0 auto; }
.notif-detail { padding: 8px 16px 10px; }
.notif-title { font-weight: 600; color: #242724; line-height: 1.5; }
.notif-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
