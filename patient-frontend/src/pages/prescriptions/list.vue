<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view class="hero">
      <text class="title">我的处方</text>
      <text class="sub">查看用药说明、药费与取药状态。</text>
    </view>

    <view v-if="USE_UNIFIED_GATEWAY" class="tabs">
      <button size="mini" :class="{ selected: !archive }" @tap="switchList(false)">就诊处方</button>
      <button size="mini" :class="{ selected: archive }" @tap="switchList(true)">历史处方</button>
    </view>

    <template v-if="!archive">
      <view class="list-heading">
        <text>{{ hasMoreOrders ? '已加载' : '共' }} {{ orders.length }} 张处方</text>
        <button class="refresh" :disabled="loadingOrders" @tap="loadOrders(false)">刷新</button>
      </view>
      <navigator v-for="order in orders" :key="order.order_no" :url="prescriptionDetailUrl(order)"
        class="prescription-card" hover-class="prescription-pressed">
        <view class="prescription-title">
          <text class="prescription-name">{{ prescriptionSource(order) }}</text>
          <text class="prescription-meta">{{ medicationNames(order) }}</text>
          <text class="prescription-meta">{{ timestamp(order.created_at_ms) }}　{{ money(order.total_amount_cents) }}</text>
        </view>
        <text class="status" :class="{ done: order.status === 'PAID', pending: order.status === 'UNPAID' }">{{ orderStatusLabel(order.status) }}</text>
        <image class="detail-arrow" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
      </navigator>
      <view v-if="ordersError" class="empty" role="alert">{{ ordersError }}</view>
      <view v-else-if="!orders.length" class="empty">{{ loadingOrders ? '正在查询处方…' : '暂无已生成药费订单的处方。' }}</view>
      <button v-if="hasMoreOrders" class="load-more" :loading="loadingOrders" :disabled="loadingOrders" @tap="loadOrders(true)">加载更多</button>
      <navigator class="record-link" url="/pages/medical-records/list">
        <view class="navigator-inline"><text>刚签署的门诊处方可在本次病历中查看</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
      </navigator>
    </template>
    <template v-else>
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
          <text class="prescription-meta">{{ item.doctorName || '医生' }}　{{ formatTime(item.createTime) }}</text>
        </view>
        <text class="status" :class="{ done: item.status === '已发药', pending: !item.status || item.status === '待发药' }">
          {{ item.status || '待发药' }}
        </text>
        <image class="detail-arrow" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
      </navigator>

      <view v-if="!loading && !prescriptions.length" class="empty">
        <text class="empty-title">暂无处方记录</text>
        <text>医生开具的处方会显示在这里。</text>
      </view>

      <button v-if="hasMore" class="load-more" :loading="loading" @tap="loadMore">加载更多</button>
    </template>
    <view class="bottom-space"></view>
  </scroll-view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { isExamOrder, listOrders, orderStatusLabel, money, type BillingOrder } from '@/api/gateway-billing'
import { isPrescriptionOrder, prescriptionDetailUrl, prescriptionSource } from '@/api/gateway-prescriptions'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { isCurrent, requirePatient, timestamp } from '../billing/shared'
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
const archive = ref(!USE_UNIFIED_GATEWAY)
const orders = ref<BillingOrder[]>([])
const orderOffset = ref(0)
const hasMoreOrders = ref(false)
const loadingOrders = ref(false)
const ordersError = ref('')

function medicationNames(order: BillingOrder) {
  return order.items?.map(item => item.drug_name).filter(Boolean).join('、') || order.prescription_id
}

async function loadOrders(append: boolean) {
  if (loadingOrders.value) return
  if (!append) {
    orders.value = []
    orderOffset.value = 0
    hasMoreOrders.value = false
  }
  const token = requirePatient()
  if (!token) return
  loadingOrders.value = true
  ordersError.value = ''
  try {
    const result = await listOrders(20, orderOffset.value)
    if (!isCurrent(token)) return
    const rows = result.orders ?? []
    const merged = [...orders.value, ...rows.filter(isPrescriptionOrder)]
    orders.value = Array.from(new Map(merged.map(order => [order.order_no, order])).values())
    orderOffset.value += rows.length
    hasMoreOrders.value = rows.length > 0 && orderOffset.value < (result.total ?? orderOffset.value)
  } catch (error) {
    ordersError.value = error instanceof Error ? error.message : '加载处方失败，请刷新重试。'
  } finally {
    if (!isCurrent(token)) {
      orders.value = []
      orderOffset.value = 0
      hasMoreOrders.value = false
    }
    loadingOrders.value = false
  }
}

async function switchList(showArchive: boolean) {
  archive.value = showArchive
  if (!showArchive) return loadOrders(false)
  try { await prescriptionStore.load(true) } catch (error) { showError(error) }
}
onShow(() => switchList(archive.value))
</script>

<style scoped>
.tabs, .list-heading { display: flex; align-items: center; gap: 16rpx; }
.tabs button { margin: 0; background: var(--yn-paper); color: var(--yn-ink); border: 1rpx solid var(--yn-line); }
.tabs .selected { background: var(--yn-accent); color: var(--yn-accent-ink); }
.list-heading { justify-content: space-between; margin-top: 20rpx; color: var(--yn-muted); font-size: 25rpx; }
.refresh, .record-link { background: transparent; padding: 0; color: var(--yn-teal-mark); font-size: 25rpx; margin: 0; }
.refresh::after { border: 0; }
.record-link { display: flex; align-items: center; justify-content: center; gap: 6rpx; margin-top: 28rpx; text-align: center; }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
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
.prescription-title { overflow-wrap: anywhere; flex: 1; min-width: 0; }
.prescription-name { display: block; font-size: 32rpx; font-weight: 750; line-height: 1.35; }
.prescription-meta { display: block; margin-top: 6rpx; color: var(--yn-muted); font-size: 24rpx; line-height: 1.4; }
.status { flex: none; padding: 6rpx 11rpx; border-radius: 4rpx; background: var(--yn-neutral); color: var(--yn-muted); font-size: 22rpx; font-weight: 650; }
.status.done { background: var(--yn-teal-light); color: var(--yn-teal-mark); }
.status.pending { background: #FBF1E1; color: #A96C20; }
.detail-arrow { width: 28rpx; height: 28rpx; flex: none; display: block; }
.empty { margin-top: 18rpx; padding: 42rpx 24rpx; color: var(--yn-muted); text-align: center; font-size: 23rpx; line-height: 1.65; }
.empty-title { display: block; margin-bottom: 8rpx; color: var(--yn-ink); font-size: 28rpx; font-weight: 700; }
.load-more { margin: 20rpx 0 0; border-radius: 8rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-weight: 700; }
.bottom-space { height: 36rpx; }
</style>

