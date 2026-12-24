<template>
  <view class="page">
    <view class="header">
      <text class="title">{{ order ? orderStatusLabel(order.status) : '药费详情' }}</text>
      <button class="link" :disabled="busy" @tap="load">刷新订单</button>
    </view>
    <text v-if="error" class="error" role="alert">{{ error }}</text>
    <view v-if="busy && !order" class="empty">正在查询订单…</view>
    <template v-if="order">
      <view v-if="order.status === 'PAID'" class="panel pickup">
        <text>取药码</text>
        <image v-if="pickupQR" class="qr" :src="pickupQR" mode="aspectFit" aria-label="取药二维码" />
        <text selectable class="code">{{ order.pickup_code || '暂未生成' }}</text>
        <text class="muted">请在自助取药机扫描二维码或输入取药码。取药后不可退款，请勿转发此码。</text>
        <view class="actions">
          <button class="primary" :disabled="busy || !order.pickup_code" @tap="pickup">模拟取药</button>
        </view>
      </view>

      <view class="panel">
        <view class="header">
          <text class="amount">{{ money(order.total_amount_cents) }}</text>
          <navigator class="text-link" :url="recordDetailUrl(order.session_id, order.source === 'OUTPATIENT' ? 'outpatient' : 'consult')">
            <text>{{ order.source === 'OUTPATIENT' ? '门诊病历' : '在线问诊记录' }}</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
          </navigator>
        </view>
        <template v-if="canPay">
          <view class="row">
            <navigator class="text-link" url="/pages/billing/wallet"><text>预存余额 {{ money(order.current_balance_cents) }}</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></navigator>
            <label class="toggle">
              <text>优先抵扣</text>
              <switch color="#477F6B" :checked="useBalance" :disabled="busy || !order.current_balance_cents" @change="useBalance = !useBalance" />
            </label>
          </view>
          <view class="row"><text>预计余额抵扣</text><text>{{ money(balancePayment) }}</text></view>
          <view class="row"><text>模拟支付</text><text>{{ money(order.total_amount_cents - balancePayment) }}</text></view>
          <view class="actions">
            <button class="primary" :disabled="busy" @tap="pay">支付 {{ money(order.total_amount_cents) }}</button>
          </view>
          <text class="muted">演示环境不会扣除真实资金。余额抵扣以结算时为准。</text>
          <button class="link cancel" :disabled="busy" @tap="cancel">取消订单</button>
        </template>
        <template v-else>
          <view v-if="order.paid_at_ms" class="row"><text class="label">支付时间</text><text>{{ timestamp(order.paid_at_ms) }}</text></view>
          <view v-if="order.balance_paid_cents" class="row"><text class="label">余额抵扣</text><text>{{ money(order.balance_paid_cents) }}</text></view>
          <view v-if="order.channel_paid_cents" class="row"><text class="label">模拟支付</text><text>{{ money(order.channel_paid_cents) }}</text></view>
          <text v-if="order.status === 'REFUNDED'" class="muted">退款已完成，取药码已失效。</text>
          <text v-else-if="order.status === 'CANCELLED'" class="muted">订单已取消，未扣款。</text>
          <view v-else-if="processing" class="actions">
            <button :disabled="busy" @tap="retry">{{ retryLabel }}</button>
          </view>
        </template>
      </view>

      <PrescriptionItems :prescription="order" />
      <MedicationSheet :key="order.order_no" :order="order" />
      <view class="panel">
        <view class="row"><text class="label">开单时间</text><text>{{ timestamp(order.created_at_ms) }}</text></view>
        <view class="row"><text class="label">订单编号</text><text selectable class="value">{{ order.order_no }}</text></view>
      </view>
      <view v-if="order.status === 'PAID'" class="panel">
        <text class="section">未取药退款</text>
        <textarea v-model="reason" class="field" :maxlength="255" :disabled="busy" placeholder="退款原因（选填）" />
        <view class="actions">
          <button :disabled="busy" @tap="refund">申请退款</button>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { markViewed } from '@/utils/timeline-notices'
import { computed, ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import qrcode from 'qrcode-generator'
import { cancelOrder, getOrder, money, orderStatusLabel, payOrder, pickupOrder, refundOrder } from '@/api/gateway-billing'
import type { BillingOrder } from '@/api/gateway-billing'
import MedicationSheet from '@/components/MedicationSheet.vue'
import PrescriptionItems from '@/components/PrescriptionItems.vue'
import { recordDetailUrl } from '@/api/gateway-visit-records'
import { confirmAction, isCurrent, requirePatient, timestamp, billingError } from './shared'

const order = ref<BillingOrder>()
const busy = ref(false)
const error = ref('')
const useBalance = ref(false)
const reason = ref('')
let orderNo = ''
let owner: string | undefined
let timer: ReturnType<typeof setInterval> | undefined
const pickupQR = computed(() => {
  const current = order.value
  if (current?.status !== 'PAID' || !current.pickup_code) return ''
  // Local image generation keeps the bearer code out of URLs and third-party services.
  const qr = qrcode(0, 'M')
  qr.addData(current.pickup_code)
  qr.make()
  return qr.createDataURL(8, 32)
})
const canPay = computed(() => order.value?.status === 'UNPAID' || order.value?.status === 'FAILED')
const balancePayment = computed(() => order.value && useBalance.value
  ? Math.min(order.value.total_amount_cents, order.value.current_balance_cents) : 0)
const processing = computed(() => ['PAYING', 'DISPENSE_PENDING', 'REFUNDING'].includes(order.value?.status ?? ''))
const retryLabel = computed(() => order.value?.status === 'REFUNDING' ? '继续退款'
  : order.value?.status === 'DISPENSE_PENDING' ? '重新申请配药' : '继续支付')

function applyOrder(data: BillingOrder) {
  if (data.order_no !== orderNo) throw new Error('订单编号不匹配，请返回订单列表重试。')
  order.value = data
  if (data.status === 'PAID' && data.pickup_code) markViewed('order:' + data.order_no)
  if (!data.current_balance_cents) useBalance.value = false
}

function reset() {
  order.value = undefined
  reason.value = ''
  useBalance.value = false
}

async function load() {
  if (!orderNo) {
    error.value = '缺少订单编号，请返回订单列表。'
    return
  }
  const token = requirePatient()
  if (owner !== token) {
    reset()
    owner = token
  }
  if (!token || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const current = await getOrder(orderNo)
    if (isCurrent(token)) applyOrder(current)
  } catch (e) {
    error.value = billingError(e)
  } finally {
    if (!isCurrent(token)) reset()
    busy.value = false
  }
}

async function perform(title: string, message: string, task: () => Promise<BillingOrder>) {
  if (busy.value || !order.value) return
  const token = requirePatient()
  if (!token || token !== owner) {
    reset()
    error.value = '登录信息已变化，请刷新订单。'
    return
  }
  busy.value = true
  error.value = ''
  try {
    if (!await confirmAction(title, message, '确认') || !isCurrent(token)) return
    const result = await task()
    if (isCurrent(token)) applyOrder(result)
  } catch (e) {
    // A timeout may follow a committed payment. Re-read before offering another action.
    if (isCurrent(token)) {
      try {
        const current = await getOrder(orderNo)
        if (isCurrent(token)) applyOrder(current)
      } catch {
        reset()
      }
    }
    error.value = order.value?.status === 'REFUNDED' ? '订单已退款，请核对收支明细。'
      : billingError(e)
  } finally {
    if (!isCurrent(token)) reset()
    busy.value = false
  }
}

function pay() {
  const current = order.value
  if (!current || !canPay.value) return
  const use = useBalance.value
  const summary = '本次药费 ' + money(current.total_amount_cents) + '，预计余额抵扣 ' + money(balancePayment.value)
    + '，模拟支付 ' + money(current.total_amount_cents - balancePayment.value) + '。'
  return perform('确认缴费', summary, () => payOrder(orderNo, use))
}

function cancel() {
  if (!canPay.value) return
  return perform('取消药费订单', '取消后无法继续支付或取药，确认取消吗？', () => cancelOrder(orderNo))
}

function refund() {
  const current = order.value
  if (current?.status !== 'PAID') return
  return perform('确认退款', '将退回 ' + money(current.total_amount_cents) + '，退款后取药码失效。', () => refundOrder(orderNo, reason.value.trim()))
}

function pickup() {
  const current = order.value
  if (current?.status !== 'PAID' || !current.pickup_code) return
  return perform('确认模拟取药', '核对取药码 ' + current.pickup_code + '，取药完成后不可退款。', () => pickupOrder(orderNo, current.pickup_code))
}

function retry() {
  const current = order.value
  if (!current || !processing.value) return
  const refunding = current.status === 'REFUNDING'
  return perform(retryLabel.value, '继续处理原订单，已付款的订单不会重复扣款。', () => refunding
    ? refundOrder(orderNo, reason.value.trim()) : payOrder(orderNo, current.balance_paid_cents > 0))
}

onLoad(query => { orderNo = String(query?.orderNo || '') })
onShow(() => {
  void load()
  clearInterval(timer)
  timer = setInterval(() => { if (processing.value || order.value?.status === 'PAID') void load() }, 5000)
})
function stop() { clearInterval(timer) }
onHide(stop)
onUnload(stop)
</script>

<style scoped>
@import './shared.css';
.pickup { text-align: center; }
.qr { display: block; width: 378rpx; height: 378rpx; margin: 8rpx auto; image-rendering: pixelated; }
.page .cancel { display: block; margin: 12rpx auto 0; }
.code { display: block; font-size: 46rpx; font-weight: 750; color: var(--patient-primary-dark); overflow-wrap: anywhere; }
.toggle { display: flex; align-items: center; gap: 12rpx; }
.toggle switch { transform: scale(.8); transform-origin: right; }
.field { height: 140rpx; }
</style>
