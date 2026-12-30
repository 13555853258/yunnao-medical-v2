<template>
  <el-popover placement="bottom-end" :width="400" trigger="click" @show="load">
    <template #reference>
      <el-badge :value="notifications.length" :hidden="!notifications.length" :max="99">
        <el-button :loading="loading" title="住院通知与待办">
          通知{{ notifications.length ? `（${notifications.length}）` : '' }}
        </el-button>
      </el-badge>
    </template>
    <div class="notice-panel">
      <div class="notice-head">
        <strong>住院通知 / 待办</strong>
        <el-button link type="primary" size="small" :loading="loading" @click="load">刷新</el-button>
      </div>
      <div v-if="error" class="notice-error" role="alert">{{ error }}</div>
      <div v-else-if="!notifications.length" class="notice-empty">
        {{ loading ? '正在读取通知…' : '暂无待确认的住院通知' }}
      </div>
      <div v-for="item in notifications" :key="item.notification_id" class="notice-item">
        <div class="notice-title">
          <el-tag size="small" :type="notificationSeverityTone(item.severity)" effect="plain">
            {{ notificationSeverityLabel(item.severity) }}
          </el-tag>
          <span>{{ notificationDisplayTitle(item) }}</span>
        </div>
        <div class="notice-meta">
          <span v-if="item.encounter_no">住院号 {{ item.encounter_no }}</span>
          <span>{{ notificationSourceLabel(item.source_type) }}</span>
          <span>{{ formatDateTime(item.created_at_ms) }}</span>
        </div>
        <div v-if="ackId === item.notification_id" class="notice-ack">
          <el-input
            v-model="ackReason"
            size="small"
            maxlength="500"
            placeholder="确认说明（必填），例如 已核对并完成处置"
            :disabled="Boolean(acking)"
          />
          <div class="notice-ack-actions">
            <el-button size="small" :disabled="Boolean(acking)" @click="cancelAck">取消</el-button>
            <el-button size="small" type="primary" :loading="acking === item.notification_id" @click="submitAck(item)">
              提交确认
            </el-button>
          </div>
        </div>
        <div v-else class="notice-actions">
          <el-button
            v-if="item.encounter_no"
            size="small"
            link
            type="primary"
            @click="openEncounter(item)"
            >进入患者页</el-button
          >
          <el-button size="small" @click="startAck(item)">确认通知</el-button>
        </div>
      </div>
    </div>
  </el-popover>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { acknowledgeDoctorNotification, listDoctorNotifications } from '@/api/inpatient'
import {
  formatDateTime,
  notificationDisplayTitle,
  notificationSeverityLabel,
  notificationSeverityTone,
  notificationSourceLabel
} from '@/utils/caseAssistant'

const props = defineProps({
  wardId: { type: String, default: '' }
})
const router = useRouter()
const notifications = ref([])
const loading = ref(false)
const error = ref('')
const ackId = ref('')
const ackReason = ref('')
const acking = ref('')
let seq = 0
let timer

async function load() {
  const current = ++seq
  loading.value = true
  error.value = ''
  try {
    const data = await listDoctorNotifications({
      ward_id: props.wardId || undefined,
      status: 'OPEN',
      limit: 20,
      offset: 0
    })
    if (current !== seq) return
    notifications.value = Array.isArray(data?.notifications) ? data.notifications : []
  } catch (failure) {
    if (current !== seq) return
    error.value = failure?.message || '读取住院通知失败，请稍后重试'
  } finally {
    if (current === seq) loading.value = false
  }
}

function startAck(item) {
  ackId.value = item.notification_id
  ackReason.value = ''
}

function cancelAck() {
  ackId.value = ''
  ackReason.value = ''
}

async function submitAck(item) {
  if (!item || acking.value) return
  const reason = ackReason.value.trim()
  if (!reason) {
    ElMessage.warning('请填写确认说明')
    return
  }
  acking.value = item.notification_id
  try {
    await acknowledgeDoctorNotification(item.notification_id, {
      expected_version: item.version,
      reason
    })
    ElMessage.success('通知已确认')
    cancelAck()
    await load()
  } catch (failure) {
    if (failure?.code === 40901) {
      ElMessage.warning('通知已被更新，已刷新最新列表')
      cancelAck()
      await load()
    } else {
      ElMessage.error(failure?.message || '确认通知失败')
    }
  } finally {
    acking.value = ''
  }
}

function openEncounter(item) {
  if (!item?.encounter_no) return
  router.push({ name: 'CaseAssistantEncounter', params: { encounterNo: item.encounter_no } })
}

onMounted(() => {
  load()
  timer = setInterval(load, 60000)
})
onUnmounted(() => {
  clearInterval(timer)
  seq += 1
})
</script>

<style scoped>
.notice-panel {
  max-height: 420px;
  overflow-y: auto;
}
.notice-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 1px solid #e5ebe6;
}
.notice-empty,
.notice-error {
  padding: 14px 0;
  color: #68716b;
  font-size: 13px;
  text-align: center;
}
.notice-error {
  color: #9c2a2a;
}
.notice-item {
  padding: 10px 0;
  border-bottom: 1px solid #eef2ee;
}
.notice-item:last-child {
  border-bottom: 0;
}
.notice-title {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: #242724;
  font-size: 13px;
  line-height: 1.5;
}
.notice-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-top: 4px;
  color: #68716b;
  font-size: 12px;
}
.notice-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}
.notice-ack {
  margin-top: 8px;
}
.notice-ack-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}
</style>
