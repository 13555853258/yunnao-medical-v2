<template>
  <div class="ca-page">
    <div class="ca-page-head">
      <div>
        <h1>医生通知</h1>
        <p>集中查看危急值、异常观察、会诊超时与输血反应等待办提醒；确认通知会记录处置说明与时间，并保留在审计记录中。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="loading" @click="loadNotifications">刷新</el-button>
      </div>
    </div>

    <div class="ca-toolbar">
      <el-input v-model="wardFilter" clearable placeholder="按病区编号筛选（可选）" style="width: 220px" @keyup.enter="search" @clear="search" />
      <el-select v-model="statusFilter" clearable placeholder="全部状态" style="width: 150px" @change="search">
        <el-option v-for="(label, value) in NOTIFICATION_STATUS_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button type="primary" plain :loading="loading" @click="search">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
      <CaHelpTip class="ca-help-toolbar-end" label="医生通知说明" text="仅显示当前登录医生接收的通知（含已授权病区与临时覆盖病区）。通知按严重程度与到期时间排序，危急值等紧急提醒请优先处理；确认通知仅更新通知状态，不会替代对应的临床处置记录。" />
    </div>

    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

    <el-table v-loading="loading" :data="notifications" empty-text="暂无医生通知">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="notif-detail">
            <template v-if="notificationDetailRows(row).length">
              <div class="ca-section-title notif-detail-title">通知详情</div>
              <div class="ca-kv-grid notif-detail-grid">
                <div v-for="item in notificationDetailRows(row)" :key="item.label" class="ca-kv">
                  <span class="ca-kv-label">{{ item.label }}</span>
                  <div class="ca-kv-value">{{ item.value }}</div>
                </div>
              </div>
            </template>
            <div v-else class="ca-meta notif-detail-empty">暂无更多临床信息，可在下方技术信息中核对原始记录。</div>

            <div v-if="row.encounter_no" class="notif-detail-actions">
              <router-link class="notif-encounter-link" :to="encounterRoute(row)">前往住院工作台</router-link>
            </div>

            <details class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div class="notif-tech-grid">
                <div><span class="notif-tech-label">通知编号</span><span class="ca-mono">{{ row.notification_id || '—' }}</span></div>
                <div>
                  <span class="notif-tech-label">来源类型</span>{{ notificationSourceLabel(row) }}
                  <span class="ca-mono ca-muted">（{{ row.source_type || '—' }}）</span>
                </div>
                <div><span class="notif-tech-label">来源编号</span><span class="ca-mono">{{ row.source_id || '—' }}</span></div>
                <div><span class="notif-tech-label">版本</span><span>v{{ row.version ?? '—' }}</span></div>
              </div>
              <pre v-if="hasRawData(row.data_json)" class="notif-json">{{ prettyJson(row.data_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="严重程度" width="110">
        <template #default="{ row }">
          <el-tag size="small" :type="notificationSeverityTone(row.severity)" effect="plain">
            {{ notificationSeverityLabel(row.severity) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="通知内容 / 来源" min-width="260">
        <template #default="{ row }">
          <div class="notif-title">{{ notificationDisplayTitle(row) }}</div>
          <div class="ca-meta">来源：{{ notificationSourceLabel(row) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 接收人" min-width="150">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="notificationStatusTone(row.status)">
            {{ notificationStatusLabel(row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">
            {{ recipientRoleLabel(row.recipient_role) }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="病区 / 患者 / 住院号" min-width="210">
        <template #default="{ row }">
          <div>病区 {{ row.ward_id || '—' }}</div>
          <div class="ca-meta">患者 {{ row.patient_id || '—' }}</div>
          <div class="ca-meta">
            住院号
            <router-link
              v-if="row.encounter_no"
              class="notif-encounter-link"
              :to="encounterRoute(row)"
            >{{ row.encounter_no }}</router-link>
            <span v-else>—</span>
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
      <el-table-column label="操作" width="120" fixed="right">
        <template #default="{ row }">
          <el-button v-if="row.status === 'OPEN'" size="small" type="primary" link @click="openAck(row)">确认通知</el-button>
          <span v-else class="ca-meta">{{ notificationStatusLabel(row.status) }}</span>
        </template>
      </el-table-column>
    </el-table>
    <CaPager v-model:page="page" v-model:limit="limit" :count="notifications.length" :loading="loading" may-have-more />

    <el-dialog v-model="ackVisible" title="确认医生通知" width="560px" :close-on-click-modal="false">
      <div v-if="ackTarget" class="ca-dialog-tip">
        {{ notificationDisplayTitle(ackTarget) }} · {{ notificationSeverityLabel(ackTarget.severity) }}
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
        <el-button type="primary" :loading="acking" @click="submitAck">确认通知</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { acknowledgeDoctorNotification, listDoctorNotifications } from '@/api/inpatient'
import {
  NOTIFICATION_STATUS_LABELS,
  formatDateTime,
  notificationDetailRows,
  notificationDisplayTitle,
  notificationSeverityLabel,
  notificationSeverityTone,
  notificationSourceLabel,
  notificationStatusLabel,
  notificationStatusTone,
  prettyJsonText,
  recipientRoleLabel
} from '@/utils/caseAssistant'
import CaPager from './components/CaPager.vue'
import CaHelpTip from './components/CaHelpTip.vue'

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

function hasRawData(raw) {
  if (raw === undefined || raw === null) return false
  if (typeof raw === 'string') {
    const text = raw.trim()
    return Boolean(text) && text !== '{}' && text !== '[]'
  }
  if (typeof raw === 'object') return Object.keys(raw).length > 0
  return false
}

function encounterRoute(row) {
  return {
    name: 'CaseAssistantEncounter',
    params: { encounterNo: row.encounter_no },
    query: { tab: 'records', from: 'notifications' }
  }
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
.notif-detail { padding: 10px 16px 12px; }
.notif-detail-title { margin-top: 0; }
.notif-detail-grid { margin-bottom: 4px; }
.notif-detail-empty { padding: 2px 0 4px; }
.notif-detail-actions { margin: 10px 0 2px; }
.notif-encounter-link { color: #167346; font-weight: 500; text-decoration: underline; text-underline-offset: 2px; }
.notif-encounter-link:hover { color: #005128; }
.notif-title { font-weight: 600; color: #242724; line-height: 1.5; }
.ca-tech-details { margin-top: 10px; padding-top: 8px; border-top: 1px dashed #e1e7e2; }
.ca-tech-details summary { color: #68716b; font-size: 12px; line-height: 1.6; cursor: pointer; user-select: none; }
.notif-tech-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 16px; margin-top: 8px; color: #4f5a52; font-size: 12px; line-height: 1.7; }
.notif-tech-label { display: inline-block; margin-right: 6px; color: #68716b; }
.notif-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 720px) {
  .notif-tech-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
