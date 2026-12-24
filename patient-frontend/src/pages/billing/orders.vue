<template>
  <view class="page">
    <view class="header">
      <text class="title">药费订单</text>
      <navigator class="text-link" url="/pages/billing/wallet"><text>预存钱包</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></navigator>
    </view>
    <view class="header">
      <text class="muted">共 {{ total }} 笔订单，按开单时间排序</text>
      <button class="link" :disabled="loading" @tap="load(false)">刷新</button>
    </view>
    <text v-if="error" class="error" role="alert">{{ error }}</text>
    <navigator v-for="order in orders" :key="order.order_no" :url="orderDetailUrl(order.order_no)" class="panel order">
      <view class="header">
        <text class="source">{{ order.source === 'OUTPATIENT' ? '线下门诊' : '在线问诊' }}</text>
        <text class="status" :class="{ due: ['UNPAID','FAILED'].includes(order.status) }">{{ orderStatusLabel(order.status) }}</text>
      </view>
      <text class="drugs">{{ orderDrugs(order) }}</text>
      <text class="muted">开单时间　{{ timestamp(order.created_at_ms) }}</text>
      <text class="muted">订单编号　{{ order.order_no }}</text>
      <view class="row">
        <text class="price">{{ money(order.total_amount_cents) }}</text>
        <view class="text-link"><text>{{ order.status === 'PAID' ? '查看取药码' : ['UNPAID','FAILED'].includes(order.status) ? '去缴费' : '查看详情' }}</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
      </view>
    </navigator>
    <view v-if="!orders.length && !error" class="empty">{{ loading ? '正在查询药费订单…' : '暂无药费订单' }}</view>
    <button v-if="orders.length < total" class="more" :loading="loading" :disabled="loading" @tap="load(true)">加载更多</button>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { listOrders, money, orderDetailUrl, orderStatusLabel } from '@/api/gateway-billing'
import type { BillingOrder } from '@/api/gateway-billing'
import { isCurrent, requirePatient, timestamp, billingError } from './shared'

const orders = ref<BillingOrder[]>([])
const total = ref(0)
const error = ref('')
const loading = ref(false)
let owner: string | undefined
let revision = 0

function orderDrugs(order: BillingOrder) {
  return order.items?.map(item => item.drug_name || '药品编号 ' + item.drug_id).join('、') || '处方药品'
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
  try {
    const page = await listOrders(20, append ? orders.value.length : 0)
    if (current !== revision || !isCurrent(token)) return
    const rows = append ? orders.value.concat(page.orders || []) : page.orders || []
    orders.value = Array.from(new Map(rows.map(order => [order.order_no, order])).values())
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

onShow(() => load(false))
</script>

<style scoped>
@import './shared.css';
.order { margin-top: 12rpx; overflow-wrap: anywhere; }
.source, .price { font-size: 31rpx; font-weight: 700; }
.status { color: var(--yn-teal-mark); font-size: 26rpx; }
.due { color: #a64a20; }
.drugs { display: block; margin-top: 16rpx; }
.row { padding-bottom: 0; margin-top: 20rpx; border-top: 1rpx solid var(--yn-rail); }
.page .more { margin-top: 20rpx; }
</style>
