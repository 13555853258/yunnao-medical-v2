<template>
  <view class="withdrawals">
    <text class="heading">已撤销处方</text>
    <view v-for="item in history" :key="item.prescription.prescription_id" class="entry">
      <text class="time">{{ timestamp(item.withdrawn_at_ms) }} 已撤销</text>
      <text class="reason">撤销原因　{{ item.reason }}</text>
      <text>本处方已失效，不能再凭此取药。</text>
      <PrescriptionItems :prescription="item.prescription" />
    </view>
  </view>
</template>

<script setup lang="ts">
import type { WithdrawnPrescription } from '@/api/gateway-visit-records'
import { timestamp } from '@/pages/billing/shared'
import PrescriptionItems from './PrescriptionItems.vue'
defineProps<{ history: WithdrawnPrescription[] }>()
</script>

<style scoped>
.withdrawals { margin: 24rpx 0; font-size: 26rpx; line-height: 1.6; color: var(--yn-muted); overflow-wrap: anywhere; }
.heading { display: block; padding-left: 12rpx; font-size: 30rpx; font-weight: 700; color: var(--yn-ink); border-left: 6rpx solid var(--yn-teal-mark); }
.entry { margin-top: 20rpx; }
.reason, .time { display: block; }
.time { color: #a33123; }
</style>
