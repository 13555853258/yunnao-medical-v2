<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view v-if="loading" class="state">正在加载处方…</view>
    <view v-else-if="errorMessage" class="state">
      <text>{{ errorMessage }}</text>
      <button v-if="prescriptionId || orderNo" class="action-button" @tap="load">重新加载</button>
    </view>

    <template v-else-if="order">
      <view v-if="isExamOrder(order)" class="state">
        <text>此订单为检查费，不属于处方。</text>
        <navigator class="action-button primary" :url="orderDetailUrl(order.order_no)">查看检查费订单</navigator>
      </view>
      <view v-else-if="isInpatientOrder(order)" class="state">
        <text>此订单为住院费用结算，不属于处方。</text>
        <navigator class="action-button primary" :url="orderDetailUrl(order.order_no)">查看住院费用订单</navigator>
      </view>
      <view v-else-if="!isPrescriptionOrder(order)" class="state">
        <text>此订单为门诊挂号费，不属于处方。</text>
        <navigator class="action-button primary" :url="orderDetailUrl(order.order_no)">查看挂号缴费记录</navigator>
      </view>
      <template v-else>
        <view class="heading">
          <view class="heading-copy">
            <text class="title">{{ prescriptionSource(order) }}</text>
            <text class="metadata">开单时间　{{ timestamp(order.created_at_ms) }}</text>
          </view>
          <text class="status" :class="{ done: order.status === 'PAID', pending: order.status === 'UNPAID' }">
            {{ orderStatusLabel(order.status) }}
          </text>
        </view>
        <text v-if="order.status === 'CANCELLED' || order.status === 'REFUNDED'" class="inactive">
          此订单已失效，无法继续缴费或取药。请从本次病历核对最新处方。
        </text>
        <PrescriptionItems :prescription="order">
          <navigator class="action-button primary" :url="orderDetailUrl(order.order_no)">
            {{ order.status === 'UNPAID' || order.status === 'FAILED' ? '前往缴费' : order.status === 'PAID' ? '查看取药码' : '查看药费订单' }}
          </navigator>
        </PrescriptionItems>
        <MedicationSheet :key="order.order_no" :order="order" />
        <navigator v-if="order.session_id" class="action-button" :url="recordDetailUrl(order.session_id, order.source === 'OUTPATIENT' ? 'outpatient' : 'consult')">查看本次病历</navigator>
      </template>
    </template>

    <template v-else-if="prescription">
      <view class="heading">
        <view class="heading-copy">
          <text class="title">处方 {{ formatCareId(prescription.id, 'RX') }}</text>
          <text class="metadata">{{ prescription.doctorName || '医生' }}　{{ prescription.createTime?.slice(0, 10) || '暂无时间' }}</text>
        </view>
        <text class="status" :class="{ done: prescription.status === '已发药', pending: !prescription.status || prescription.status === '待发药' }">
          {{ prescription.status || '待发药' }}
        </text>
      </view>

      <view class="drug-section">
        <text class="section-title">药品明细</text>
        <view v-for="(drug, index) in drugs" :key="index" class="drug-row">
          <view class="drug-head">
            <text class="drug-name">{{ drug.medicineName || drug.name || '药品名称未填写' }}</text>
            <text v-if="drug.quantity != null" class="drug-quantity">×{{ drug.quantity }}{{ drug.unit || '' }}</text>
          </view>
          <text v-if="drug.specification" class="drug-meta">规格 {{ drug.specification }}</text>
          <text v-if="drug.dosage || drug.usage" class="drug-meta">用法 {{ drug.dosage || drug.usage }}</text>
        </view>
        <text v-if="!drugs.length" class="empty-drugs">暂无药品明细</text>
        <view class="total-row">
          <text>合计金额</text>
          <text class="total-amount">{{ totalAmount }}</text>
        </view>
      </view>

      <navigator
        v-if="prescription.status === '已发药'"
        class="action-button"
        :url="`/pages/ai/medication-detail?prescriptionId=${encodeURIComponent(prescription.id)}`"
      >{{ USE_UNIFIED_GATEWAY ? '用药指导' : 'AI 用药指导' }}</navigator>
    </template>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import MedicationSheet from '@/components/MedicationSheet.vue'
import PrescriptionItems from '@/components/PrescriptionItems.vue'
import { getOrder, isExamOrder, isInpatientOrder, orderDetailUrl, orderStatusLabel, type BillingOrder } from '@/api/gateway-billing'
import { isPrescriptionOrder, prescriptionSource } from '@/api/gateway-prescriptions'
import { recordDetailUrl } from '@/api/gateway-visit-records'
import { isCurrent, requirePatient, timestamp } from '../billing/shared'
import { formatCareId, getPrescriptionDetail, parseCareId, parsePrescriptionDrugs, type CareId, type CarePrescription } from '@/api/gateway-care'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

const orderNo = ref('')
const order = ref<BillingOrder>()
const prescription = ref<CarePrescription>()
const prescriptionId = ref<CareId>()
const loading = ref(false)
const errorMessage = ref('')

const drugs = computed(() => parsePrescriptionDrugs(prescription.value?.drugs))

const totalAmount = computed(() => {
  const amount = prescription.value?.totalAmount
  const numericAmount = Number(amount)
  return amount != null && Number.isFinite(numericAmount) ? `￥${numericAmount.toFixed(2)}` : '未记录'
})

async function load() {
  if (loading.value) return
  const token = USE_UNIFIED_GATEWAY ? requirePatient() : undefined
  if (USE_UNIFIED_GATEWAY && !token) return
  order.value = prescription.value = undefined
  loading.value = true
  errorMessage.value = ''
  try {
    if (orderNo.value) {
      const result = await getOrder(orderNo.value)
      if (result.order_no !== orderNo.value) throw Error('处方与订单不匹配，请返回列表重试。')
      if (token && isCurrent(token)) order.value = result
    } else if (prescriptionId.value) {
      const result = await getPrescriptionDetail(prescriptionId.value)
      if (!token || isCurrent(token)) prescription.value = result
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载处方失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

onLoad(query => {
  if (USE_UNIFIED_GATEWAY && query?.orderNo !== undefined) {
    if (/^ORD_[a-zA-Z0-9_-]{1,60}$/.test(query.orderNo)) orderNo.value = query.orderNo
    else errorMessage.value = '订单编号无效，请返回列表重新选择。'
    return
  }
  const id = parseCareId(query?.id)
  if (id === undefined) {
    errorMessage.value = '处方编号无效，请返回列表重新选择。'
    return
  }
  prescriptionId.value = id
})

onShow(() => {
  if (orderNo.value || prescriptionId.value) void load()
})
</script>

<style scoped>
.inactive { display: block; margin-top: 18rpx; font-size: 26rpx; line-height: 1.6; color: #8a4725; }
.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx calc(38rpx + env(safe-area-inset-bottom)); background: var(--yn-hover); color: var(--yn-ink); }
.heading { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; padding: 4rpx 0 22rpx; border-bottom: 2rpx solid var(--yn-line); }
.action-button.primary { background: var(--yn-accent); color: var(--yn-accent-ink); }
.heading-copy { overflow-wrap: anywhere; flex: 1; min-width: 0; }
.title { display: block; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); font-size: 36rpx; font-weight: 750; line-height: 1.3; }
.metadata { display: block; margin-top: 10rpx; color: var(--yn-muted); font-size: 24rpx; }
.status { flex: none; padding: 6rpx 11rpx; border-radius: 4rpx; background: var(--yn-neutral); color: var(--yn-muted); font-size: 22rpx; font-weight: 650; }
.status.done { background: var(--yn-teal-light); color: var(--yn-teal-mark); }
.status.pending { background: #FBF1E1; color: #A96C20; }
.drug-section, .state { margin-top: 18rpx; padding: 0 22rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); }
.section-title { display: block; padding: 20rpx 0; border-bottom: 1rpx solid var(--yn-line); font-size: 30rpx; font-weight: 750; }
.drug-row { padding: 19rpx 0; border-bottom: 1rpx solid var(--yn-line); }
.drug-head, .total-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16rpx; }
.drug-name { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 28rpx; font-weight: 700; }
.drug-quantity { flex: none; font-size: 25rpx; }
.drug-meta { display: block; margin-top: 6rpx; color: var(--yn-muted); font-size: 24rpx; line-height: 1.5; }
.empty-drugs { display: block; padding: 22rpx 0; border-bottom: 1rpx solid var(--yn-line); color: var(--yn-muted); font-size: 24rpx; }
.total-row { padding: 21rpx 0; color: var(--yn-muted); font-size: 25rpx; }
.total-amount { color: var(--yn-ink); font-size: 30rpx; font-weight: 750; }
.state { padding: 30rpx 22rpx; color: var(--yn-muted); font-size: 26rpx; text-align: center; }
.action-button { display: block; margin-top: 20rpx; padding: 20rpx; border: 1rpx solid var(--yn-teal-mark); border-radius: 8rpx; background: var(--yn-paper); color: var(--yn-teal-mark); font-size: 26rpx; font-weight: 700; line-height: 1.3; text-align: center; }
.action-button::after { border: 0; }
</style>
