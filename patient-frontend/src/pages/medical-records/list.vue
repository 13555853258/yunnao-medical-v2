<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view class="hero">
      <text class="tag">MEDICAL RECORD</text>
      <text class="title">门诊/问诊病历</text>
    </view>

    <view class="record-toolbar">
      <view v-if="USE_UNIFIED_GATEWAY" class="record-types">
        <button size="mini" :class="{ selected: recordType === 'outpatient' }" :disabled="loading" @tap="switchType('outpatient')">门诊病历</button>
        <button size="mini" :class="{ selected: recordType === 'consult' }" :disabled="loading" @tap="switchType('consult')">在线问诊</button>
      </view>
      <text v-else>共 {{ total }} 条病历</text>
      <text>当前显示 {{ records.length }} 条</text>
    </view>

    <view v-for="item in records" :key="item.id" class="record-entry">
      <navigator
        :url="recordDetailUrl(item.id, recordType)"
        class="record-card"
        hover-class="record-pressed"
      >
        <view class="record-row">
          <view class="record-title">
            <text class="record-name">{{ item.title }}</text>
            <view class="record-meta">
              <text>{{ item.doctorName }}</text>
              <text>{{ item.date }}</text>
            </view>
          </view>
          <text class="status" :class="{ demo: item.demo }">{{ item.status }}</text>
          <image class="detail-arrow" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
        </view>
        <view v-if="item.appointmentId" class="appointment">
          <text>预约编号</text>
          <text class="appointment-id">{{ item.appointmentId }}</text>
        </view>
      </navigator>
      <navigator v-if="item.resume" :url="item.resume" class="resume-link">继续问诊 ›</navigator>
    </view>

    <view v-if="!records.length && loading" class="empty">正在加载病历…</view>
    <view v-else-if="!records.length && loadError" class="empty">
      <text>{{ loadError }}</text>
      <button class="load-more" @tap="loadData">重新加载</button>
    </view>
    <view v-else-if="!records.length" class="empty">
      <text class="empty-title">暂无门诊/问诊病历</text>
      <text>{{ recordType === 'consult' ? '在线问诊记录会显示在这里。' : '医生签署后，门诊病历会显示在这里。' }}</text>
    </view>

    <button v-if="hasMore" class="load-more" :loading="loading" @tap="loadData">加载更多</button>
    <view class="bottom-space"></view>
  </scroll-view>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { gatewayRecordStateLabel, getGatewayRecords, canResumeConsult, resumeConsultUrl } from '@/api/gateway-records'
import { getOutpatientRecords, outpatientStatus, recordDetailUrl } from '@/api/gateway-visit-records'
import { getMedicalRecords } from '@/api/patient'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

interface RecordListItem {
  id: number | string
  title: string
  doctorName: string
  date: string
  status: string
  demo?: boolean
  appointmentId?: string
  resume?: string
}

const pageSize = 10
const loading = ref(false)
const loadError = ref('')
const nextPage = ref(1)
const total = ref(0)
const hasMore = ref(false)
const records = ref<RecordListItem[]>([])
const recordType = ref<'outpatient' | 'consult'>('outpatient')

async function switchType(type: typeof recordType.value) {
  if (loading.value || type === recordType.value) return
  recordType.value = type
  records.value = []
  nextPage.value = 1
  hasMore.value = false
  await loadData()
}

async function loadData() {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    if (USE_UNIFIED_GATEWAY && recordType.value === 'outpatient') {
      const offset = (nextPage.value - 1) * pageSize
      const result = await getOutpatientRecords(pageSize, offset)
      records.value = records.value.concat(result.items.map(item => ({
        id: item.id, title: item.diagnosis || '门诊病历', doctorName: item.doctor_name || '接诊医生未记录',
        date: item.created_at_ms > 0 ? new Date(item.created_at_ms + 8 * 3600000).toISOString().slice(0, 10) : '暂无时间',
        status: outpatientStatus(item), demo: item.demo,
        appointmentId: !item.demo && item.appointment_id || undefined,
      })))
      hasMore.value = offset + result.items.length < result.total
    } else if (USE_UNIFIED_GATEWAY) {
      const result = await getGatewayRecords(pageSize + 1, (nextPage.value - 1) * pageSize)
      const sessions = result.sessions ?? []
      records.value = records.value.concat(sessions.slice(0, pageSize).map(session => ({
        id: session.session_id,
        title: session.diagnosis_summary || session.chief_complaint || '问诊记录',
        doctorName: session.doctor_name || (session.consult_mode === 'AI' ? 'AI 问诊' : '接诊医生未记录'),
        date: session.created_at_ms > 0
          ? new Date(session.created_at_ms).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })
          : '暂无时间',
        status: gatewayRecordStateLabel(session.final_state),
        resume: canResumeConsult(session.final_state) ? resumeConsultUrl(session.session_id) : undefined,
      })))
      hasMore.value = sessions.length > pageSize
    } else {
      const result = await getMedicalRecords({ page: nextPage.value, size: pageSize })
      records.value = records.value.concat((result.content ?? []).map(item => ({
        id: item.id,
        title: item.diagnosis || '门诊病历',
        doctorName: item.doctorName || '医生',
        date: item.createTime?.slice(0, 10) || '暂无时间',
        status: '已归档',
      })))
      total.value = result.totalElements ?? records.value.length
      hasMore.value = nextPage.value < result.totalPages
    }
    nextPage.value += 1
  } catch (error) {
    if (records.value.length) showError(error)
    else loadError.value = error instanceof Error ? error.message : '加载病历失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.page {
  height: calc(100vh - var(--window-top, 0px));
  box-sizing: border-box;
  padding: 24rpx;
  background: var(--yn-hover);
  color: var(--yn-ink);
}
.tag, .title { display: block; }
.tag { color: var(--yn-muted); font-size: 18rpx; letter-spacing: 2rpx; }
.title { margin-top: 8rpx; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); font-size: 38rpx; font-weight: 750; }
.record-toolbar, .record-types, .record-row { display: flex; align-items: center; gap: 16rpx; }
.record-toolbar {
  justify-content: space-between;
  flex-wrap: wrap;
  margin: 24rpx 0;
  font-size: 24rpx;
  color: var(--yn-muted);
}
.record-types button {
  margin: 0;
  padding: 0 24rpx;
  line-height: 64rpx;
  font-size: 26rpx;
  border: 1px solid var(--yn-line);
  border-radius: 6px;
  color: var(--yn-ink);
  background: var(--yn-paper);
}
.record-types button::after { border: none; }
.record-types .selected { background: var(--yn-accent); border-color: var(--yn-accent); color: #fff; }
.record-entry, .empty { border: 1px solid var(--yn-line); border-radius: 8px; background: var(--yn-paper); overflow: hidden; }
.record-entry + .record-entry { margin-top: 18rpx; }
.record-card { display: block; padding: 24rpx; }
.record-pressed { background: var(--yn-hover); }
.record-title { flex: 1; min-width: 0; }
.record-name { display: block; font-size: 32rpx; font-weight: 750; line-height: 1.4; overflow-wrap: anywhere; }
.record-meta, .appointment {
  display: flex;
  flex-wrap: wrap;
  gap: 4rpx 20rpx;
  margin-top: 10rpx;
  color: var(--yn-muted);
  font-size: 24rpx;
  line-height: 1.5;
}
.appointment { gap: 4rpx 12rpx; font-size: 22rpx; }
.appointment-id { overflow-wrap: anywhere; }
.status { flex: none; padding: 6rpx 12rpx; border-radius: 6rpx; background: var(--yn-teal-light); color: var(--yn-teal-mark); font-size: 22rpx; font-weight: 650; }
.status.demo { color: #825813; background: #FFF4DC; }
.detail-arrow { flex: none; width: 24rpx; height: 24rpx; }
.resume-link { display: block; border-top: 1px solid var(--yn-rail); padding: 16rpx 24rpx; color: var(--yn-teal-text); text-align: right; font-size: 26rpx; }
.empty { margin-top: 18rpx; padding: 42rpx 24rpx; color: var(--yn-muted); text-align: center; font-size: 23rpx; line-height: 1.65; }
.empty-title { display: block; margin-bottom: 8rpx; color: var(--yn-ink); font-size: 28rpx; font-weight: 700; }
.load-more { margin: 20rpx 0 0; border-radius: 8rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-weight: 700; }
.bottom-space { height: 36rpx; }
</style>
