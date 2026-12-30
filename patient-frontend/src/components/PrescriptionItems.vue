<template>
  <view class="rx">
    <view class="rx-heading">
      <text class="rx-title">处方明细</text>
      <text class="rx-id">{{ prescription.prescription_id }}</text>
    </view>
    <view v-for="item in prescription.items" :key="item.drug_id" class="rx-drug">
      <view class="drug-head">
        <text class="drug-name">{{ item.drug_name || '药品编号 ' + item.drug_id }}</text>
        <text class="quantity">{{ item.boxes }} 盒</text>
      </view>
      <text v-if="item.spec" class="drug-meta">{{ item.spec }}</text>
      <text v-if="item.dosage || item.frequency || item.duration" class="drug-meta">
        用法　{{ [item.dosage, item.frequency, item.duration].filter(Boolean).join('，') }}
      </text>
      <text v-if="item.unit_price_cents > 0" class="drug-meta">单价　{{ money(item.unit_price_cents) }} / 盒</text>
    </view>
    <text v-if="!prescription.items?.length" class="drug-meta">暂无药品明细，请查阅原就诊记录。</text>
    <view class="total">
      <text>药费合计</text>
      <text class="amount">{{ money(prescription.total_amount_cents) }}</text>
    </view>
    <slot />
  </view>
</template>

<script setup lang="ts">
import { money } from '@/api/gateway-billing'
import type { SignedPrescription } from '@/api/gateway-prescriptions'

defineProps<{ prescription: SignedPrescription }>()
</script>

<style scoped>
.rx { margin-top: 18rpx; padding: 0 22rpx 20rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); overflow-wrap: anywhere; }
.rx-heading, .rx-drug { padding: 20rpx 0; border-bottom: 1rpx solid var(--yn-rail); }
.rx-title, .amount { font-size: 30rpx; font-weight: 700; color: var(--yn-ink); }
.rx-id, .drug-meta { display: block; font-size: 24rpx; color: var(--yn-muted); margin-top: 6rpx; line-height: 1.55; }
.drug-head, .total { display: flex; justify-content: space-between; align-items: baseline; gap: 12rpx; }
.drug-name { font-size: 28rpx; font-weight: 700; }
.quantity { flex: none; font-size: 25rpx; }
.total { margin: 18rpx 0; font-size: 26rpx; color: var(--yn-muted); }
</style>
