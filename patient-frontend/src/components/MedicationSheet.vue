<template>
  <view v-if="eligible" class="sheet">
    <view class="head">
      <text class="title">用药说明单</text>
      <!-- #ifdef H5 -->
      <button class="link" @tap="printSheet">打印说明单</button>
      <!-- #endif -->
    </view>
    <view ref="paper" class="instructions">
      <text class="print-title">用药说明单</text>
      <text class="meta">{{ prescriptionSource(order) }}　{{ timestamp(order.created_at_ms) }}</text>
      <text class="meta">处方编号　{{ order.prescription_id }}</text>
      <view v-for="drug in order.items" :key="drug.drug_id" class="item">
        <text class="name">{{ drug.drug_name || '药品编号 ' + drug.drug_id }}</text>
        <text>规格　{{ drug.spec || '未记录' }}</text>
        <text>用量　{{ drug.dosage || '未记录' }}</text>
        <text>频次　{{ drug.frequency || '未记录' }}</text>
        <text>疗程　{{ drug.duration || '未记录' }}</text>
      </view>
      <text class="meta">以上内容摘自本次签署的处方。用法不明确时请咨询医生或药师。</text>
    </view>

    <template v-if="order.status === 'PICKED_UP' && options.length">
      <button class="reminder-toggle" :disabled="loading" @tap="toggle">
        {{ opened ? '收起用药提醒' : '查看或设置用药提醒' }}
      </button>
      <view v-if="opened" class="settings">
        <text class="meta">请按医嘱自行选择每次时间。仅在本机打开此页时显示到时提醒，不发送系统通知。</text>
        <picker :range="options" range-key="drug_name" :value="index" @change="index = Number($event.detail.value)">
          <view class="field picker-field"><text>药品　{{ options[index]?.drug_name }}　{{ options[index]?.spec }}</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
        </picker>
        <view class="row">
          <picker mode="date" :start="today" :value="date" @change="date = $event.detail.value">
            <view class="field picker-field"><text>{{ date }}</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
          </picker>
          <picker mode="time" :value="time" @change="time = $event.detail.value">
            <view class="field picker-field"><text>{{ time || '选择时间' }}</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
          </picker>
          <button class="link" :disabled="!time" @tap="add">添加</button>
        </view>
        <view v-for="entry in reminders" :key="entry.at + '-' + entry.drugId" class="entry">
          <text class="name">{{ drugLabel(entry.drugId) }}</text>
          <text>{{ localTime(entry.at) }}</text>
          <view class="row">
            <text :class="{ due: !entry.done && entry.at <= now }">
              {{ entry.done ? '已记录' : entry.at <= now ? '已到提醒时间' : '待提醒' }}
            </text>
            <button class="link" @tap="update(entry, 'check')">{{ entry.done ? '撤销记录' : '标记已用药' }}</button>
            <button class="link" @tap="update(entry, 'delete')">删除</button>
          </view>
        </view>
      </view>
    </template>
    <text v-if="error" class="error" role="alert">{{ error }}</text>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { getWallet, isExamOrder, type BillingOrder } from '@/api/gateway-billing'
import { prescriptionSource } from '@/api/gateway-prescriptions'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { timestamp } from '@/pages/billing/shared'

interface Reminder { drugId: number; at: number; done: boolean }
const props = defineProps<{ order: BillingOrder }>()
const options = computed(() => (props.order.items || []).filter(item =>
  item.drug_name && item.dosage && item.frequency && item.duration))
const eligible = computed(() => !isExamOrder(props.order) && ['PAID', 'PICKED_UP'].includes(props.order.status) && options.value.length > 0)
const paper = ref<{ $el?: HTMLElement } | HTMLElement>()
const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
const opened = ref(false)
const loading = ref(false)
const error = ref('')
const reminders = ref<Reminder[]>([])
const now = ref(Date.now())
const today = computed(() => localTime(now.value).slice(0, 10))
const date = ref(today.value)
const time = ref('')
const index = ref(0)
let key = ''
let timer: ReturnType<typeof setInterval> | undefined

function localTime(ms: number) {
  const value = new Date(ms)
  return new Date(ms - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' ')
}

function drugLabel(id: number) {
  const drug = options.value.find(item => item.drug_id === id)
  return drug ? [drug.drug_name, drug.spec].filter(Boolean).join('　') : ''
}

function close() {
  clearInterval(timer)
  opened.value = false
  reminders.value = []
  key = ''
  error.value = time.value = ''
  index.value = 0
}

watch(() => [props.order.status, props.order.order_no, props.order.prescription_id, props.order.order_type ?? ''].join('/'), close)
onUnmounted(close)

function current() {
  if (token && token === uni.getStorageSync(PATIENT_TOKEN_KEY)) return true
  close()
  error.value = '登录信息已变化，请重新打开订单。'
  return false
}

async function toggle() {
  if (opened.value) return close()
  if (loading.value || !current() || props.order.status !== 'PICKED_UP') return
  loading.value = true
  const orderNo = props.order.order_no
  try {
    const pinia = getActivePinia()
    const patient = (pinia && useAuthStore(pinia).gatewayProfile?.patient_id) || (await getWallet()).patient_id
    if (!current() || !patient || props.order.order_no !== orderNo || props.order.status !== 'PICKED_UP') return
    key = 'yn_medication_' + patient + '_' + orderNo
    const saved: unknown = uni.getStorageSync(key)
    reminders.value = Array.isArray(saved) ? saved.filter(item =>
      Number.isSafeInteger(item?.at) && item.at > 0 && item.at < 8640000000000000 &&
      typeof item.done === 'boolean' && drugLabel(item.drugId)) : []
    now.value = Date.now()
    date.value = today.value
    error.value = ''
    opened.value = true
    timer = setInterval(() => { if (current()) now.value = Date.now() }, 15000)
  } catch {
    error.value = '无法读取本机提醒，请稍后重试。'
  } finally {
    loading.value = false
  }
}

function save(entries: Reminder[]) {
  if (!current() || !key || props.order.status !== 'PICKED_UP') return
  try {
    // Device storage holds only item IDs, chosen times and check marks.
    if (entries.length) uni.setStorageSync(key, entries)
    else uni.removeStorageSync(key)
    reminders.value = entries
    error.value = ''
  } catch {
    error.value = '无法保存本机提醒，请检查设备存储空间。'
  }
}

function add() {
  const drugId = options.value[index.value]?.drug_id
  const at = new Date(date.value + 'T' + time.value + ':00').getTime()
  if (!drugId || !Number.isFinite(at) || at <= Date.now()) {
    error.value = '请选择将来的提醒时间。'
    return
  }
  if (reminders.value.some(r => r.at === at && r.drugId === drugId)) {
    error.value = '此药品已设置相同时间的提醒。'
    return
  }
  save([...reminders.value, { at, drugId, done: false }].sort((a, b) => a.at - b.at))
}

function update(entry: Reminder, action: 'check' | 'delete') {
  save(action === 'delete' ? reminders.value.filter(item => item !== entry)
    : reminders.value.map(item => item === entry ? { ...item, done: !item.done } : item))
}

// #ifdef H5
function printSheet() {
  if (!current() || !eligible.value || !paper.value) return
  const content = paper.value instanceof HTMLElement ? paper.value : paper.value.$el
  if (!content) return
  const copy = content.cloneNode(true) as HTMLElement
  copy.classList.add('medication-print')
  document.body.appendChild(copy)
  document.body.classList.add('printing-medication')
  try {
    window.print()
  } finally {
    copy.remove()
    document.body.classList.remove('printing-medication')
  }
}
// #endif
</script>

<style scoped>
.sheet { margin-top: 20rpx; padding: 22rpx; border: 1rpx solid var(--yn-line); border-radius: 8rpx; background: white; color: var(--yn-ink); overflow-wrap: anywhere; font-size: 26rpx; line-height: 1.6; }
.head, .row { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; flex-wrap: wrap; }
.title, .name { font-weight: 700; font-size: 28rpx; }
.meta { display: block; color: var(--yn-muted); font-size: 24rpx; margin-top: 8rpx; }
.item, .entry { margin-top: 14rpx; padding: 14rpx 0; border-top: 1rpx solid var(--yn-line); }
.item text, .entry .name { display: block; }
.link { padding: 8rpx 0; margin: 0; background: none; color: var(--yn-teal-mark); font-size: 26rpx; line-height: 1.5; }
.link::after { border: none; }
.reminder-toggle, .field { margin: 16rpx 0 0; border: 1rpx solid var(--yn-line); border-radius: 6rpx; padding: 12rpx; background: var(--yn-hover); font-size: 26rpx; line-height: 1.6; }
.picker-field { display: flex; align-items: center; gap: 8rpx; }
.picker-field text { flex: 1; min-width: 0; }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
.reminder-toggle { color: var(--yn-teal-mark); }
.due, .error { display: block; color: #a13d24; }
.print-title { display: none; }
/* #ifdef H5 */
.medication-print { display: none; }
@media print {
  :global(body.printing-medication > :not(.medication-print)) { display: none !important; }
  .medication-print { display: block !important; font: 12pt/1.6 sans-serif; color: black; overflow-wrap: anywhere; }
  .medication-print .item { display: grid; break-inside: avoid; border-top: 1px solid black; padding: 8pt 0; margin: 0; }
  .medication-print .print-title { display: block; font-size: 18pt; font-weight: bold; }
  .medication-print .meta, .medication-print .name { font-size: 12pt; color: black; }
}
/* #endif */
</style>
