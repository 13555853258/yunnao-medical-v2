<template>
  <view class="page">
    <view class="header">
      <text class="title">预存钱包</text>
      <button class="link" :disabled="busy" @tap="load">刷新余额</button>
    </view>
    <text v-if="error" role="alert" class="error">{{ error }}</text>
    <view v-if="!account && busy" class="empty">正在查询余额…</view>
    <template v-if="account">
      <view class="panel">
        <view class="header">
          <text class="label">可用余额</text>
          <navigator class="text-link" url="/pages/billing/orders">
            <view class="navigator-inline"><text>门诊缴费</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
          </navigator>
        </view>
        <text class="amount">{{ money(account.balance_cents) }}</text>
        <view class="actions">
          <button class="primary" :disabled="busy || !!pending" @tap="edit('recharge')">充值</button>
          <button :disabled="busy || !!pending || !account.balance_cents" @tap="edit('withdraw')">提现</button>
        </view>
        <view v-if="pending" class="transfer">
          <text>上次{{ labels[pending.action] }} {{ money(pending.cents) }} 的结果待确认</text>
          <text class="muted">请核对余额和收支明细。继续原申请会复用同一笔交易，不会重复扣款。</text>
          <view class="actions">
            <button :disabled="busy" @tap="dismiss">已核对</button>
            <button class="primary" :disabled="busy" @tap="submit">继续原申请</button>
          </view>
        </view>
        <view v-else-if="mode" class="transfer">
          <view class="header">
            <text>{{ labels[mode] }}金额（元）</text>
            <button v-if="mode === 'withdraw'" class="link" @tap="amount = (account.balance_cents / 100).toFixed(2)">全部提现</button>
          </view>
          <input v-model="amount" class="field" type="digit" :maxlength="12" :disabled="busy" placeholder="请输入金额，最多两位小数" />
          <text v-if="amount && !valid" class="error">{{ !cents ? '请填写大于 0 的金额，最多两位小数。' : '提现金额不能超过余额。' }}</text>
          <view class="actions">
            <button :disabled="busy" @tap="mode = undefined">取消</button>
            <button class="primary" :disabled="busy || !valid" @tap="submit">确认{{ labels[mode] }}</button>
          </view>
        </view>
        <view class="row settings">
          <view>
            <text>缴费自动扣款</text>
            <text class="muted">开启后，开具处方或检查时余额充足将直接扣款。余额不足时需手动缴费。</text>
          </view>
          <button class="link" :disabled="busy" @tap="toggle">{{ account.auto_deduct ? '关闭' : '开启' }}</button>
        </view>
        <text class="muted">演示环境使用模拟支付，充值和提现不涉及真实资金。</text>
      </view>
      <view class="panel">
        <text class="section">最近收支</text>
        <view v-for="entry in account.recent_ledgers" :key="entry.ledger_id" class="row">
          <view>
            <text>{{ ledgerTitle[entry.change_type] || '余额变动' }}</text>
            <text class="muted">{{ timestamp(entry.created_at_ms) }}</text>
            <navigator v-if="entry.related_order_no" :url="orderDetailUrl(entry.related_order_no)" class="text-link">
              <view class="navigator-inline"><text>查看订单</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
            </navigator>
          </view>
          <view class="value">
            <text class="delta">{{ entry.delta_cents > 0 ? '+' : '−' }}{{ money(Math.abs(entry.delta_cents)) }}</text>
            <text class="muted">余额 {{ money(entry.balance_after_cents) }}</text>
          </view>
        </view>
        <text v-if="!account.recent_ledgers?.length" class="muted">暂无收支记录</text>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { amountCents, getWallet, money, orderDetailUrl, setAutoDeduct, transfer } from '@/api/gateway-billing'
import type { Transfer, Wallet } from '@/api/gateway-billing'
import { newBookingRequestId } from '@/api/gateway-triage'
import { confirmAction, isCurrent, requirePatient, timestamp, billingError } from './shared'

const labels = { recharge: '充值', withdraw: '提现' }
const ledgerTitle: Record<string, string> = {
  RECHARGE: '钱包充值', BALANCE_WITHDRAW: '余额提现', ORDER_PAY: '缴费支出',
  ORDER_REFUND: '缴费退款', ORDER_PAY_ROLLBACK: '支付撤回',
}
const account = ref<Wallet>()
const mode = ref<Transfer['action']>()
const amount = ref('')
const pending = ref<Transfer>()
const busy = ref(false)
const error = ref('')
const cents = computed(() => amountCents(amount.value))
const valid = computed(() => cents.value && (mode.value === 'recharge' || cents.value <= (account.value?.balance_cents ?? 0)))
let owner: string | undefined
const pendingKey = (id: string) => 'yunnao_billing_transfer_' + id

function edit(action: Transfer['action']) {
  amount.value = error.value = ''
  mode.value = action
}

async function run(task: (token: string) => Promise<void>) {
  if (busy.value) return
  const token = requirePatient()
  if (!token || owner !== token) {
    account.value = pending.value = mode.value = undefined
    owner = token
    return
  }
  busy.value = true
  error.value = ''
  try {
    await task(token)
  } catch (e) {
    error.value = billingError(e)
  } finally {
    if (!isCurrent(token)) account.value = pending.value = mode.value = undefined
    busy.value = false
  }
}

function load() {
  const token = requirePatient()
  if (owner !== token) {
    account.value = pending.value = mode.value = undefined
    owner = token
  }
  if (!token) return
  return run(async () => {
    account.value = await getWallet()
    const saved: Transfer | undefined = uni.getStorageSync(pendingKey(account.value.patient_id))
    pending.value = saved && ['withdraw', 'recharge'].includes(saved.action)
      && Number.isSafeInteger(saved.cents) && saved.cents > 0 && typeof saved.requestId === 'string' && saved.requestId
      ? saved : undefined
  })
}

function clearPending(id: string) {
  const key = pendingKey(id)
  if (uni.getStorageSync(key)?.requestId === pending.value?.requestId) uni.removeStorageSync(key)
  pending.value = mode.value = undefined
  amount.value = ''
}

function dismiss() {
  return run(async token => {
    if (await confirmAction('已核对收支明细？', '清除提示后，再次申请将作为新交易处理。', '已核对') && isCurrent(token)) {
      clearPending(account.value!.patient_id)
    }
  })
}

function submit() {
  return run(async token => {
    if (!account.value || (!pending.value && (!mode.value || !valid.value))) return
    const transaction = pending.value ? { ...pending.value } : { action: mode.value!, cents: cents.value!, requestId: newBookingRequestId() }
    const verb = labels[transaction.action]
    if (!await confirmAction('确认' + verb, '模拟' + verb + ' ' + money(transaction.cents) + '，确认继续吗？', '确认' + verb)) return
    if (!isCurrent(token)) return
    const id = account.value.patient_id
    // Keep only the unfinished operation, never the token or wallet history.
    uni.setStorageSync(pendingKey(id), transaction)
    pending.value = transaction
    account.value = await transfer(transaction)
    clearPending(id)
    uni.showToast({ title: verb + '成功' })
  })
}

function toggle() {
  return run(async token => {
    if (!account.value) return
    const next = !account.value.auto_deduct
    const title = next ? '开启缴费自动扣款' : '关闭缴费自动扣款'
    const message = next ? '余额充足时，新处方或检查申请将自动从钱包扣款。' : '新处方或检查申请需手动支付，已结算的订单不受影响。'
    if (!await confirmAction(title, message, '确认') || !isCurrent(token)) return
    account.value = await setAutoDeduct(next)
    uni.showToast({ title: '设置已更新' })
  })
}

onShow(load)
</script>

<style scoped>
@import './shared.css';
.amount { display: block; font-size: 56rpx; }
.transfer, .settings { border-top: 1rpx solid var(--yn-rail); margin-top: 24rpx; padding-top: 24rpx; }
.field { height: 86rpx; margin-top: 14rpx; }
.delta { font-weight: 650; }
</style>
