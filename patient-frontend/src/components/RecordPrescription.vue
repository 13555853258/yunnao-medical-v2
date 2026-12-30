<template>
  <PrescriptionItems :prescription="current">
    <navigator v-if="orderNo" :url="orderDetailUrl(orderNo)" class="order-link">
      查看药费订单
    </navigator>
    <view v-else-if="outpatient?.status === 'PENDING'">
      <text class="note">{{ error || '药费订单正在生成，稍后可在“我的处方”查看。' }}</text>
      <button class="refresh" :disabled="loading" @tap="refresh">刷新订单状态</button>
    </view>
    <text v-else-if="outpatient?.status === 'FAILED'" class="note warning" role="alert">
      订单生成失败，请联系接诊医生。{{ outpatient.error_message || '' }}
    </text>
    <navigator v-else url="/pages/billing/orders" class="order-link">查看药费订单列表</navigator>
  </PrescriptionItems>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import PrescriptionItems from './PrescriptionItems.vue'
import type { OnlinePrescription, OutpatientPrescription } from '@/api/gateway-prescriptions'
import { getOutpatientRecord } from '@/api/gateway-visit-records'
import { orderDetailUrl } from '@/api/gateway-billing'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'

const props = defineProps<{
  prescription: OnlinePrescription | OutpatientPrescription
  encounterId?: string
}>()
const current = ref(props.prescription)
const outpatient = computed(() => 'status' in current.value ? current.value : undefined)
const orderNo = computed(() => {
  const rx = current.value
  if ('status' in rx) return rx.status === 'ORDERED' ? rx.order_no : undefined
  return rx.pay_order_no
})
const error = ref('')
const loading = ref(false)
const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
let timer: ReturnType<typeof setTimeout> | undefined
let attempts = 0
let disposed = false

// Only pending outpatient orders need a new snapshot. Billing owns payment and pickup status.
function schedule() {
  if (!disposed && outpatient.value?.status === 'PENDING' && attempts < 6) timer = setTimeout(refresh, 3500)
}
async function refresh() {
  if (!props.encounterId || loading.value) return
  clearTimeout(timer)
  loading.value = true
  attempts++
  try {
    if (token !== uni.getStorageSync(PATIENT_TOKEN_KEY)) throw Error('账号已变更，请重新打开病历。')
    const visit = await getOutpatientRecord(props.encounterId)
    if (token !== uni.getStorageSync(PATIENT_TOKEN_KEY) || visit.demo || visit.id !== props.encounterId ||
        visit.prescription?.prescription_id !== current.value.prescription_id) {
      throw Error('未能核对本次处方，请重新打开病历。')
    }
    current.value = visit.prescription
    error.value = ''
    schedule()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '暂时无法读取药费订单。'
  } finally {
    loading.value = false
  }
}
schedule()
onUnmounted(() => {
  disposed = true
  clearTimeout(timer)
})
</script>

<style scoped>
.order-link, .refresh { display: block; margin-top: 16rpx; border-radius: 8rpx; font-size: 28rpx; line-height: 78rpx; text-align: center; }
.order-link { color: var(--yn-accent-ink); background: var(--yn-accent); }
.refresh { border: 1rpx solid var(--yn-teal-mark); color: var(--yn-teal-mark); background: var(--yn-paper); }
.note { display: block; color: var(--yn-muted); font-size: 25rpx; line-height: 1.6; }
.warning { color: #a33123; }
</style>
