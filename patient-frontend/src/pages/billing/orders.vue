<template>
  <view class="page">
    <view class="header">
      <text class="title">缴费记录</text>
      <navigator class="text-link" url="/pages/billing/wallet">
        <view class="navigator-inline"><text>预存钱包</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
      </navigator>
    </view>
    <view class="header">
      <text class="muted">共 {{ shownTotal }} 笔订单，按开单时间排序</text>
      <button class="link" :disabled="loading" @tap="load(false)">刷新</button>
    </view>
    <view class="filters">
      <view v-for="item in filters" :key="item.key" class="filter" :class="{ active: filter === item.key }" @tap="setFilter(item.key)">{{ item.label }}</view>
    </view>
    <text v-if="error" class="error" role="alert">{{ error }}</text>
    <navigator v-for="order in visibleOrders" :key="order.order_no" :url="orderDetailUrl(order.order_no)" class="panel order">
      <view class="header">
        <text class="source">{{ orderSource(order) }}</text>
        <text class="status" :class="{ due: ['UNPAID','FAILED'].includes(order.status) }">{{ orderStatusLabel(order.status, order) }}</text>
      </view>
      <text class="drugs">{{ orderProject(order) }}</text>
      <text class="muted">开单时间　{{ timestamp(order.created_at_ms) }}</text>
      <text class="muted">订单编号　{{ order.order_no }}</text>
      <view class="row">
        <text class="price">{{ money(order.total_amount_cents) }}</text>
        <view class="text-link"><text>{{ actionLabel(order) }}</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
      </view>
    </navigator>
    <view v-if="!visibleOrders.length && !error" class="empty">{{ loading ? '正在查询缴费订单…' : emptyLabel }}</view>
    <button v-if="hasMore" class="more" :loading="loading" :disabled="loading" @tap="load(true)">加载更多</button>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { isExamOrder, isInpatientOrder, isRegistrationOrder, listOrders, money, orderDetailUrl, orderStatusLabel } from '@/api/gateway-billing'
import type { BillingOrder, OrderCategory } from '@/api/gateway-billing'
import { isCurrent, requirePatient, timestamp, billingError } from './shared'

type FilterKey = 'all' | OrderCategory

const filters: { key: FilterKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'unpaid', label: '待缴费' },
  { key: 'paid', label: '已缴费' },
  { key: 'pickup', label: '待取药' },
  { key: 'refunded', label: '已退款' },
]

const orders = ref<BillingOrder[]>([])
const total = ref(0)
const filter = ref<FilterKey>('all')
const error = ref('')
const loading = ref(false)
let owner: string | undefined
let revision = 0

// The server paginates by category; keep the non-drug guard so those orders are never offered as pickup.
const visibleOrders = computed(() => filter.value === 'pickup'
  ? orders.value.filter(order => !isExamOrder(order) && !isInpatientOrder(order) && !isRegistrationOrder(order)) : orders.value)
const shownTotal = computed(() => total.value)
const hasMore = computed(() => orders.value.length < total.value)
const emptyLabel = computed(() => filter.value === 'all' ? '暂无缴费订单' : '暂无符合条件的订单')

function orderSource(order: BillingOrder) {
  if (isInpatientOrder(order)) return '住院结算'
  if (isRegistrationOrder(order)) return '门诊挂号'
  if (isExamOrder(order)) return '门诊检查'
  return order.source === 'OUTPATIENT' ? '线下门诊' : '在线问诊'
}

function orderProject(order: BillingOrder) {
  if (isInpatientOrder(order)) return '住院费用结算'
  if (isRegistrationOrder(order)) return '门诊挂号费'
  if (isExamOrder(order)) return order.exam_name || '检查项目'
  return order.items?.map(item => item.drug_name || '药品编号 ' + item.drug_id).join('、') || '处方药品'
}

function actionLabel(order: BillingOrder) {
  if (['UNPAID', 'FAILED'].includes(order.status)) return '去缴费'
  if (isInpatientOrder(order) || isRegistrationOrder(order)) return '查看详情'
  if (isExamOrder(order)) return order.status === 'PAID' ? '查看检查' : '查看详情'
  return order.status === 'PAID' ? '查看取药码' : '查看详情'
}

function mergeOrders(rows: BillingOrder[]) {
  return Array.from(new Map(rows.map(order => [order.order_no, order])).values())
}

async function load(append: boolean) {
  const token = requirePatient()
  if (!token || token !== owner) {
    orders.value = []
    total.value = 0
    owner = token
  }
  if (!token || (append && loading.value)) return
  const current = ++revision
  error.value = ''
  loading.value = true
  if (!append) {
    orders.value = []
    total.value = 0
  }
  try {
    const category = filter.value === 'all' ? undefined : filter.value
    const page = await listOrders(20, append ? orders.value.length : 0, '', category)
    if (current !== revision || !isCurrent(token)) return
    const rows = append ? orders.value.concat(page.orders || []) : page.orders || []
    orders.value = mergeOrders(rows)
    total.value = page.total
  } catch (e) {
    if (current === revision) error.value = billingError(e)
  } finally {
    if (current === revision) {
      if (!isCurrent(token)) {
        orders.value = []
        total.value = 0
      }
      loading.value = false
    }
  }
}

function setFilter(next: FilterKey) {
  if (filter.value === next) return
  filter.value = next
  void load(false)
}

onShow(() => load(false))
</script>

<style scoped>
@import './shared.css';
.filters { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 16rpx; }
.filter { padding: 10rpx 22rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: var(--yn-paper); color: var(--yn-muted); font-size: 24rpx; }
.filter.active { border-color: var(--yn-teal-mark); background: var(--yn-teal-light); color: var(--yn-teal-mark); font-weight: 650; }
.order { margin-top: 12rpx; overflow-wrap: anywhere; }
.source, .price { font-size: 31rpx; font-weight: 700; }
.status { color: var(--yn-teal-mark); font-size: 26rpx; }
.due { color: #a64a20; }
.drugs { display: block; margin-top: 16rpx; }
.row { padding-bottom: 0; margin-top: 20rpx; border-top: 1rpx solid var(--yn-rail); }
.page .more { margin-top: 20rpx; }
</style>
