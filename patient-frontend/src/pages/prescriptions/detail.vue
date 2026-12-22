<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view v-if="loading" class="state">正在加载处方…</view>
    <view v-else-if="errorMessage" class="state">
      <text>{{ errorMessage }}</text>
      <button v-if="prescriptionId" class="action-button" @tap="load">重新加载</button>
    </view>

    <template v-else-if="prescription">
      <view class="heading">
        <view class="heading-copy">
          <text class="title">处方 {{ formatCareId(prescription.id, 'RX') }}</text>
          <text class="metadata">{{ prescription.doctorName || '医生' }} · {{ prescription.createTime?.slice(0, 10) || '暂无时间' }}{{ prescription.demo ? ' · 演示数据' : '' }}</text>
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
import { onLoad } from '@dcloudio/uni-app'
import { formatCareId, getPrescriptionDetail, parseCareId, type CareId, type CarePrescription } from '@/api/gateway-care'
import type { PrescriptionDrug } from '@/types/api'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

const prescription = ref<CarePrescription>()
const prescriptionId = ref<CareId>()
const loading = ref(false)
const errorMessage = ref('')

const drugs = computed<PrescriptionDrug[]>(() => {
  try {
    const parsed: unknown = JSON.parse(prescription.value?.drugs || '[]')
    return Array.isArray(parsed)
      ? parsed.filter(drug => drug && typeof drug === 'object' && !Array.isArray(drug))
      : []
  } catch {
    return []
  }
})

const totalAmount = computed(() => {
  const amount = prescription.value?.totalAmount
  const numericAmount = Number(amount)
  return amount != null && Number.isFinite(numericAmount) ? `￥${numericAmount.toFixed(2)}` : '未记录'
})

async function load() {
  if (loading.value || !prescriptionId.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    prescription.value = await getPrescriptionDetail(prescriptionId.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载处方失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

onLoad(query => {
  const id = parseCareId(query?.id)
  if (id === undefined) {
    errorMessage.value = '处方编号无效，请返回列表重新选择。'
    return
  }
  prescriptionId.value = id
  void load()
})
</script>

<style scoped>
.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx calc(38rpx + env(safe-area-inset-bottom)); background: var(--yn-hover); color: var(--yn-ink); }
.heading { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; padding: 4rpx 0 22rpx; border-bottom: 2rpx solid var(--yn-line); }
.heading-copy { flex: 1; min-width: 0; }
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
