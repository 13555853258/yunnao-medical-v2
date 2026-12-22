<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view class="hero">
      <text class="tag">PRESCRIPTIONS</text>
      <text class="title">我的处方</text>
      <text class="sub">选择处方，查看药品明细与发药状态。</text>
    </view>

    <view class="summary">
      <view>
        <text class="summary-count">{{ total }}</text>
        <text class="summary-label">处方总数</text>
      </view>
      <view>
        <text class="summary-count">{{ dispensedCount }}</text>
        <text class="summary-label">已发药</text>
      </view>
      <view>
        <text class="summary-count">{{ pendingCount }}</text>
        <text class="summary-label">待发药</text>
      </view>
    </view>

    <navigator
      v-for="item in prescriptions"
      :key="item.id"
      :url="`/pages/prescriptions/detail?id=${encodeURIComponent(item.id)}`"
      class="prescription-card"
      hover-class="prescription-pressed"
    >
      <view class="prescription-title">
        <text class="prescription-name">处方 {{ formatCareId(item.id, 'RX') }}</text>
        <text class="prescription-meta">{{ item.doctorName || '医生' }} · {{ formatTime(item.createTime) }}{{ item.demo ? ' · 演示数据' : '' }}</text>
      </view>
      <text class="status" :class="{ done: item.status === '已发药', pending: !item.status || item.status === '待发药' }">
        {{ item.status || '待发药' }}
      </text>
      <text class="detail-arrow" aria-hidden="true">›</text>
    </navigator>

    <view v-if="!loading && !prescriptions.length" class="empty">
      <text class="empty-title">暂无处方记录</text>
      <text>医生开具的处方会显示在这里。</text>
    </view>

    <button v-if="hasMore" class="load-more" :loading="loading" @tap="loadMore">加载更多</button>
    <view class="bottom-space"></view>
  </scroll-view>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { formatCareId } from '@/api/gateway-care'
import { usePrescriptionsStore } from '@/stores/prescriptions'
import { showError } from '@/utils/request'

const prescriptionStore = usePrescriptionsStore()
const { records: prescriptions, loading, total, hasMore, dispensedCount, pendingCount } = storeToRefs(prescriptionStore)

function formatTime(value?: string) {
  if (!value) return '暂无时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 10)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
async function loadMore() {
  try { await prescriptionStore.loadMore() } catch (error) { showError(error) }
}
onMounted(async () => {
  try { await prescriptionStore.load(true) } catch (error) { showError(error) }
})
</script>

<style scoped>
.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx; background: var(--yn-hover); color: var(--yn-ink); }
.hero { padding: 0 0 20rpx; border-bottom: 2rpx solid var(--yn-line); }
.tag, .title, .sub { display: block; }
.tag { color: var(--yn-muted); font-size: 18rpx; letter-spacing: 2rpx; }
.title { margin: 8rpx 0; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); font-size: 38rpx; font-weight: 750; }
.sub { color: var(--yn-muted); font-size: 24rpx; line-height: 1.55; }
.summary, .prescription-card, .empty { border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); }
.summary { display: grid; grid-template-columns: repeat(3, 1fr); margin: 16rpx 0; padding: 20rpx 0; }
.summary view { position: relative; text-align: center; }
.summary view + view::before { position: absolute; top: 8rpx; bottom: 8rpx; left: 0; width: 1rpx; background: var(--yn-line); content: ''; }
.summary-count { display: block; color: var(--yn-teal-mark); font-size: 32rpx; font-weight: 750; line-height: 1.2; }
.summary-label { display: block; margin-top: 8rpx; color: var(--yn-muted); font-size: 22rpx; }
.prescription-card { display: flex; align-items: center; gap: 14rpx; margin-top: 14rpx; padding: 22rpx; }
.prescription-pressed { background: var(--yn-hover); }
.prescription-title { flex: 1; min-width: 0; }
.prescription-name { display: block; font-size: 32rpx; font-weight: 750; line-height: 1.35; }
.prescription-meta { display: block; margin-top: 6rpx; color: var(--yn-muted); font-size: 24rpx; line-height: 1.4; }
.status { flex: none; padding: 6rpx 11rpx; border-radius: 4rpx; background: var(--yn-neutral); color: var(--yn-muted); font-size: 22rpx; font-weight: 650; }
.status.done { background: var(--yn-teal-light); color: var(--yn-teal-mark); }
.status.pending { background: #FBF1E1; color: #A96C20; }
.detail-arrow { flex: none; color: var(--yn-teal-mark); font-size: 36rpx; line-height: 1; }
.empty { margin-top: 18rpx; padding: 42rpx 24rpx; color: var(--yn-muted); text-align: center; font-size: 23rpx; line-height: 1.65; }
.empty-title { display: block; margin-bottom: 8rpx; color: var(--yn-ink); font-size: 28rpx; font-weight: 700; }
.load-more { margin: 20rpx 0 0; border-radius: 8rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-weight: 700; }
.bottom-space { height: 36rpx; }
</style>

