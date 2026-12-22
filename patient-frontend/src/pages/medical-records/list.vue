<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view class="hero">
      <text class="tag">MEDICAL RECORD</text>
      <text class="title">电子病历</text>
      <text class="sub">{{ USE_UNIFIED_GATEWAY ? '选择一条记录，查看问诊详情。' : '选择一条病历，查看诊疗详情。' }}</text>
    </view>

    <view class="summary">
      <view v-if="!USE_UNIFIED_GATEWAY">
        <text class="summary-count">{{ total }}</text>
        <text class="summary-label">病历总数</text>
      </view>
      <view>
        <text class="summary-count">{{ records.length }}</text>
        <text class="summary-label">当前显示</text>
      </view>
    </view>

    <navigator
      v-for="item in records"
      :key="item.id"
      :url="`/pages/medical-records/detail?id=${encodeURIComponent(item.id)}`"
      class="record-card"
      hover-class="record-pressed"
    >
      <view class="record-title">
        <text class="record-name">{{ item.title }}</text>
        <text class="record-meta">{{ item.doctorName }} · {{ item.date }}</text>
      </view>
      <text class="status">{{ item.status }}</text>
      <text class="detail-arrow" aria-hidden="true">›</text>
    </navigator>

    <view v-if="!records.length && loading" class="empty">正在加载病历…</view>
    <view v-else-if="!records.length && loadError" class="empty">
      <text>{{ loadError }}</text>
      <button class="load-more" @tap="loadData">重新加载</button>
    </view>
    <view v-else-if="!records.length" class="empty">
      <text class="empty-title">暂无电子病历</text>
      <text>{{ USE_UNIFIED_GATEWAY ? '问诊记录会显示在这里。' : '医生保存的病历会显示在这里。' }}</text>
    </view>

    <button v-if="hasMore" class="load-more" :loading="loading" @tap="loadData">加载更多</button>
    <view class="bottom-space"></view>
  </scroll-view>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { gatewayRecordStateLabel, getGatewayRecords } from '@/api/gateway-records'
import { getMedicalRecords } from '@/api/patient'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

interface RecordListItem {
  id: number | string
  title: string
  doctorName: string
  date: string
  status: string
}

const pageSize = 10
const loading = ref(false)
const loadError = ref('')
const nextPage = ref(1)
const total = ref(0)
const hasMore = ref(false)
const records = ref<RecordListItem[]>([])

async function loadData() {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    if (USE_UNIFIED_GATEWAY) {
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
.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx; background: var(--yn-hover); color: var(--yn-ink); }
.hero { padding: 0 0 20rpx; border-bottom: 2rpx solid var(--yn-line); }
.tag, .title, .sub { display: block; }
.tag { color: var(--yn-muted); font-size: 18rpx; letter-spacing: 2rpx; }
.title { margin: 8rpx 0; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); font-size: 38rpx; font-weight: 750; }
.sub { color: var(--yn-muted); font-size: 24rpx; line-height: 1.55; }
.summary, .record-card, .empty { border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); }
.summary { display: flex; margin: 16rpx 0; padding: 20rpx 0; }
.summary view { position: relative; flex: 1; text-align: center; }
.summary view + view::before { position: absolute; top: 8rpx; bottom: 8rpx; left: 0; width: 1rpx; background: var(--yn-line); content: ''; }
.summary-count { display: block; color: var(--yn-teal-mark); font-size: 32rpx; font-weight: 750; line-height: 1.2; }
.summary-label { display: block; margin-top: 8rpx; color: var(--yn-muted); font-size: 22rpx; }
.record-card { display: flex; align-items: center; gap: 14rpx; margin-top: 14rpx; padding: 22rpx; }
.record-pressed { background: var(--yn-hover); }
.record-title { flex: 1; min-width: 0; }
.record-name { display: block; overflow: hidden; font-size: 32rpx; font-weight: 750; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.record-meta { display: block; margin-top: 6rpx; color: var(--yn-muted); font-size: 24rpx; line-height: 1.4; }
.status { flex: none; padding: 6rpx 11rpx; border-radius: 4rpx; background: var(--yn-teal-light); color: var(--yn-teal-mark); font-size: 22rpx; font-weight: 650; }
.detail-arrow { flex: none; color: var(--yn-teal-mark); font-size: 36rpx; line-height: 1; }
.empty { margin-top: 18rpx; padding: 42rpx 24rpx; color: var(--yn-muted); text-align: center; font-size: 23rpx; line-height: 1.65; }
.empty-title { display: block; margin-bottom: 8rpx; color: var(--yn-ink); font-size: 28rpx; font-weight: 700; }
.load-more { margin: 20rpx 0 0; border-radius: 8rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-weight: 700; }
.bottom-space { height: 36rpx; }
</style>
