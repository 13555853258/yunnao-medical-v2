<template>
  <view class="consult-card">
    <view v-if="summary" class="card-section summary-section">
      <view class="card-heading">
        <view class="heading-icon prescription-icon">
          <image src="/static/icons/care/note.svg" mode="aspectFit" aria-hidden="true" />
        </view>
        <view class="heading-copy">
          <text class="card-title">{{ ai ? 'AI 问诊小结' : '医生问诊小结' }}</text>
          <text v-if="ai" class="card-subtitle">AI 生成，供就医参考</text>
        </view>
      </view>
      <view class="field">
        <text class="field-label">初步判断</text>
        <text selectable class="field-value judgment">{{ summary.diagnosis }}</text>
      </view>
      <view v-for="(section, index) in sections" :key="index" class="field summary-part">
        <text class="field-label">{{ section.label }}</text>
        <text selectable class="field-value">{{ section.body }}</text>
      </view>
    </view>
    <view v-if="examAdvice" class="card-section exam-section">
      <view class="card-heading">
        <view class="heading-icon exam-icon">
          <image src="/static/icons/care/flask.svg" mode="aspectFit" aria-hidden="true" />
        </view>
        <view class="heading-copy">
          <text class="card-title">{{ ai ? 'AI 检查建议' : '医生检查建议' }}</text>
          <text class="card-subtitle">{{ ai ? '仅供参考，院内开单须经真人医生审核' : '确认院内项目后再缴费，也可上传已有报告' }}</text>
        </view>
      </view>
      <view v-if="examAdvice.preliminary_judgment" class="field">
        <text class="field-label">初步判断</text>
        <text class="field-value">{{ examAdvice.preliminary_judgment }}</text>
      </view>
      <view v-if="suggestedExams.length" class="field">
        <text class="field-label">建议检查</text>
        <view class="exam-list">
          <text v-for="(item, index) in suggestedExams" :key="item + '-' + index" class="exam-chip">{{ item }}</text>
        </view>
      </view>
      <view v-if="examAdvice.advice" class="field">
        <text class="field-label">检查说明</text>
        <text class="field-value">{{ examAdvice.advice }}</text>
      </view>
      <slot />
    </view>

    <view v-if="prescription" class="card-section prescription-section">
      <view class="card-heading">
        <view class="heading-icon prescription-icon">
          <image src="/static/icons/care/clipboard-pill.svg" mode="aspectFit" aria-hidden="true" />
        </view>
        <view class="heading-copy">
          <text class="card-title">医生处方</text>
          <text v-if="prescription.prescription_id" class="card-subtitle">处方编号 {{ prescription.prescription_id }}</text>
        </view>
        <text v-if="paymentLabel" class="status-tag">{{ paymentLabel }}</text>
      </view>
      <view v-if="prescription.diagnosis" class="field">
        <text class="field-label">诊断</text>
        <text class="field-value">{{ prescription.diagnosis }}</text>
      </view>
      <view v-if="prescription.advice" class="field">
        <text class="field-label">医嘱</text>
        <text class="field-value">{{ prescription.advice }}</text>
      </view>
      <view class="drug-list">
        <view v-for="item in drugs" :key="item.drug_id" class="drug-item">
          <view class="drug-head">
            <text class="drug-name">{{ item.drug_name || '药品编号 ' + item.drug_id }}</text>
            <text class="drug-quantity">× {{ item.boxes }} 盒</text>
          </view>
          <text v-if="item.spec" class="drug-meta">{{ item.spec }}</text>
          <text v-if="usage(item)" class="drug-meta">用法　{{ usage(item) }}</text>
          <text v-if="item.unit_price_cents > 0" class="drug-meta">单价　{{ money(item.unit_price_cents) }} / 盒</text>
        </view>
        <text v-if="!drugs.length" class="drug-meta">暂无药品明细，请查阅原就诊记录。</text>
      </view>
      <view class="total-row">
        <text>药费合计</text>
        <text class="amount">{{ money(prescription.total_amount_cents) }}</text>
      </view>
      <navigator v-if="orderUrl" :url="orderUrl" class="order-link">
        <view class="navigator-inline"><text>查看药费订单</text><image src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
      </navigator>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { money, orderDetailUrl, orderStatusLabel, type OrderItem } from '@/api/gateway-billing'
import type { OnlinePrescription } from '@/api/gateway-prescriptions'
import type { ExamAdvice } from '@/api/gateway-records'
import type { ConsultSummary } from '@/utils/consult-message-cards'

const props = defineProps<{
  ai?: boolean
  summary?: ConsultSummary
  prescription?: OnlinePrescription
  examAdvice?: ExamAdvice
}>()

// Split only explicit section headings. Preserve unrecognized text verbatim.
const sections = computed(() => {
  const parts: { label: string; body: string }[] = []
  for (const line of (props.summary?.advice || '').split('\n')) {
    const title = line.match(/^\s*(?:\*\*)?[一二三四五六七八九十]+、([^：:\n]{1,64})[：:](?:\*\*)?\s*(.*)$/)
      || line.match(/^\s*(?:\*\*)?(目前判断|判断依据|日常护理|居家护理|复诊提示|复诊建议|用药建议|就医指征|注意事项|何时就医|检查建议|提示)[：:](?:\*\*)?\s*(.*)$/)
    if (title) parts.push({ label: title[1].trim(), body: title[2] })
    else if (parts.length) parts[parts.length - 1].body += '\n' + line
    else if (line.trim()) parts.push({ label: props.ai ? '健康建议' : '医嘱', body: line })
  }
  return parts.map(part => ({ ...part, body: part.body.trim() }))
})

const suggestedExams = computed(() => (props.examAdvice?.suggested_exams || []).filter(Boolean))
const drugs = computed(() => props.prescription?.items || [])
const orderUrl = computed(() => props.prescription?.pay_order_no ? orderDetailUrl(props.prescription.pay_order_no) : '')
const paymentLabel = computed(() => {
  const status = props.prescription?.pay_status
  return status ? orderStatusLabel(status) : ''
})

function usage(item: OrderItem) {
  return [item.dosage, item.frequency, item.duration].filter(Boolean).join('，')
}
</script>

<style scoped>
.consult-card {
  box-sizing: border-box;
  width: 100%;
  max-width: 92%;
  margin-top: 8rpx;
  overflow: hidden;
  border: 1rpx solid var(--yn-teal-border);
  border-radius: 12rpx;
  background: var(--yn-paper);
  box-shadow: 0 4rpx 14rpx rgba(32, 38, 33, 0.06);
  overflow-wrap: anywhere;
}
.card-section + .card-section { border-top: 1rpx solid var(--yn-line); }
.exam-section { background: linear-gradient(180deg, #fffaf0 0%, var(--yn-paper) 120rpx); }
.summary-part { border-top: 1rpx solid var(--yn-rail); margin: 8rpx 22rpx; }
.summary-section .judgment { font-weight: 650; }
.summary-section, .prescription-section { background: linear-gradient(180deg, var(--yn-teal-light) 0%, var(--yn-paper) 130rpx); }
.card-heading {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 20rpx 22rpx 14rpx;
}
.heading-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 54rpx;
  height: 54rpx;
  border-radius: 50%;
}
.heading-icon image { width: 30rpx; height: 30rpx; display: block; }
.exam-icon { background: #fff0cf; }
.prescription-icon { background: #d6eadf; }
.heading-copy { flex: 1; min-width: 0; }
.card-title, .card-subtitle, .field-label, .field-value, .drug-meta { display: block; }
.card-title { font-size: 30rpx; font-weight: 750; color: var(--yn-ink); line-height: 1.35; }
.card-subtitle { margin-top: 2rpx; color: var(--yn-muted); font-size: 22rpx; line-height: 1.45; }
.status-tag {
  flex: none;
  padding: 4rpx 10rpx;
  border-radius: 999rpx;
  background: #d6eadf;
  color: var(--yn-teal-text);
  font-size: 21rpx;
  font-weight: 650;
}
.field { padding: 8rpx 22rpx 12rpx; }
.field.summary-part { padding: 16rpx 0; }
.field-label { color: var(--yn-teal-text); font-size: 23rpx; font-weight: 700; line-height: 1.5; }
.field-value { margin-top: 2rpx; color: var(--yn-ink); font-size: 27rpx; line-height: 1.65; white-space: pre-wrap; }
.exam-list { display: flex; flex-wrap: wrap; gap: 10rpx; margin-top: 8rpx; }
.exam-chip {
  padding: 7rpx 14rpx;
  border: 1rpx solid #e8c77c;
  border-radius: 8rpx;
  background: #fff8e8;
  color: #765111;
  font-size: 25rpx;
  line-height: 1.45;
}
.drug-list { padding: 4rpx 22rpx 0; }
.drug-item { padding: 14rpx 0; border-top: 1rpx solid var(--yn-rail); }
.drug-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12rpx; }
.drug-name { font-size: 28rpx; font-weight: 700; color: var(--yn-ink); line-height: 1.45; }
.drug-quantity { flex: none; font-size: 25rpx; color: var(--yn-ink); }
.drug-meta { margin-top: 4rpx; color: var(--yn-muted); font-size: 23rpx; line-height: 1.5; }
.total-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12rpx;
  padding: 16rpx 22rpx 18rpx;
  border-top: 1rpx solid var(--yn-rail);
  color: var(--yn-muted);
  font-size: 25rpx;
}
.amount { color: var(--yn-ink); font-size: 30rpx; font-weight: 750; }
.order-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  padding: 18rpx 22rpx;
  border-top: 1rpx solid var(--yn-teal-border);
  background: var(--yn-teal-light);
  color: var(--yn-teal-text);
  font-size: 26rpx;
  font-weight: 650;
}
.order-link image { width: 22rpx; height: 22rpx; display: block; }
</style>
