<template>
  <view class="portal-panel">
    <view v-if="activeEncounter" class="hero-card">
      <view class="hero-head">
        <text class="hero-title">当前住院</text>
        <text class="status-badge">{{ encounterStatus(activeEncounter.status) }}</text>
        <text v-if="activeEncounter.demo" class="demo-badge">演示数据</text>
      </view>
      <text class="hero-no">{{ activeEncounter.encounter_no }}</text>
      <view class="kv-grid">
        <view class="kv"><text class="k">科室 / 病区</text><text class="v">{{ activeEncounter.department || '—' }} / {{ activeEncounter.ward_id || '—' }}</text></view>
        <view class="kv"><text class="k">床位</text><text class="v">{{ activeEncounter.bed_id || '—' }}</text></view>
        <view class="kv"><text class="k">主管医生</text><text class="v">{{ activeEncounter.attending_doctor_id || '—' }}</text></view>
        <view class="kv"><text class="k">护理级别 / 病情</text><text class="v">{{ activeEncounter.nursing_level || '—' }} / {{ activeEncounter.condition_level || '—' }}</text></view>
        <view class="kv"><text class="k">入院时间</text><text class="v">{{ inpatientDateTime(activeEncounter.admitted_at_ms) }}</text></view>
        <view class="kv"><text class="k">主诉</text><text class="v">{{ activeEncounter.chief_complaint || '—' }}</text></view>
        <view class="kv wide"><text class="k">入院诊断</text><text class="v">{{ activeEncounter.admission_diagnosis || '—' }}</text></view>
      </view>
    </view>
    <view v-else class="empty-card">
      <text class="empty-title">当前无在院记录</text>
      <text class="muted">{{ preAdmissions.length ? '您有预入院登记，请留意床位预留与入院通知。' : '如需住院，请由医生登记预入院并安排床位。' }}</text>
    </view>

    <view v-if="preAdmissions.length" class="panel">
      <text class="section-title">预入院登记</text>
      <view v-for="item in preAdmissions" :key="item.pre_admission_no" class="item-card">
        <view class="item-head">
          <text class="item-title">{{ item.pre_admission_no }}</text>
          <text class="status-badge">{{ preStatus(item.status) }}</text>
          <text v-if="item.demo" class="demo-badge">演示数据</text>
        </view>
        <text class="muted">{{ item.department || '—' }} · {{ item.admission_reason || '未填写入院原因' }}</text>
        <text v-if="item.reserved_bed_id" class="muted">已预留床位 {{ item.reserved_bed_id }}，预留至 {{ inpatientDateTime(item.reservation_expires_at_ms) }}</text>
        <text v-else-if="item.status === 'WAITING'" class="muted">正在等待病区床位分配</text>
      </view>
    </view>

    <view v-if="encounters.length" class="panel">
      <text class="section-title">住院记录</text>
      <view v-for="item in encounters" :key="item.encounter_no" class="item-card">
        <view class="item-head">
          <text class="item-title">{{ item.encounter_no }}</text>
          <text class="status-badge">{{ encounterStatus(item.status) }}</text>
          <text v-if="item.demo" class="demo-badge">演示数据</text>
        </view>
        <text class="muted">{{ item.department || '—' }} · {{ item.admission_diagnosis || '诊断未记录' }}</text>
        <text class="muted">入院 {{ inpatientDateTime(item.admitted_at_ms) }}<template v-if="item.discharged_at_ms"> · 出院 {{ inpatientDateTime(item.discharged_at_ms) }}</template></text>
      </view>
    </view>

    <view v-if="nursingLevels.length" class="panel">
      <text class="section-title">护理等级变化</text>
      <view v-for="item in nursingLevels" :key="item.level_order_id" class="row-line">
        <view class="row-main">
          <text>{{ nursingLevel(item.nursing_level) }}</text>
          <text class="muted">{{ item.basis || '—' }}</text>
        </view>
        <text class="muted">{{ inpatientDateTime(item.effective_from_ms) }}</text>
      </view>
    </view>

    <view v-if="observations.length" class="panel">
      <text class="section-title">最近生命体征与观察</text>
      <view v-for="item in observations" :key="item.observation_id" class="row-line">
        <view class="row-main">
          <text>{{ observationCategory(item.category) }} · {{ item.code || '—' }}</text>
          <text class="muted">{{ item.has_numeric_value ? `${item.numeric_value} ${item.unit || ''}` : '无数值结果' }}<template v-if="item.abnormal"> · 异常</template> · {{ riskLevel(item.risk_level) }}</text>
        </view>
        <text class="muted">{{ inpatientDateTime(item.measured_at_ms) }}</text>
      </view>
    </view>

    <view v-if="results.length" class="panel">
      <text class="section-title">临床结果</text>
      <view v-for="item in results" :key="`${item.result_id}-${item.report_version}`" class="item-card">
        <view class="item-head">
          <text class="item-title">{{ resultKind(item.result_kind) }}结果{{ item.result_no ? ' · ' + item.result_no : '' }}</text>
          <text v-if="item.critical" class="critical-badge">危急值</text>
          <text class="status-badge">{{ resultStatus(item.status) }}</text>
        </view>
        <text class="summary-text">{{ item.summary || '结果摘要未提供' }}</text>
        <text class="muted">发布 {{ inpatientDateTime(item.published_at_ms) }} · 来源 {{ item.source_system || '院内系统' }}</text>
      </view>
    </view>

    <view v-if="portal.records?.length" class="panel">
      <text class="section-title">住院流程记录</text>
      <view v-for="item in visibleRecords" :key="item.record_id" class="row-line">
        <view class="row-main">
          <text>{{ recordType(item.resource_type) }} · {{ recordStatus(item.status) }}</text>
          <text class="muted">{{ summaryOf(item) }}</text>
        </view>
        <text class="muted">{{ inpatientDateTime(item.updated_at_ms || item.created_at_ms) }}</text>
      </view>
    </view>

    <view class="panel">
      <view class="panel-head">
        <text class="section-title">住院费用</text>
        <text v-if="billingLoading" class="muted">正在查询费用…</text>
      </view>
      <text v-if="billingError" class="error" role="alert">{{ billingError }}</text>
      <template v-else-if="billing">
        <text v-if="billingTruncated" class="warning" role="alert">费用记录超过 5000 条，当前汇总仅包含最近 5000 条，请以医院结算为准</text>
        <view class="billing-summary">
          <view class="billing-cell"><text class="k">有效费用合计</text><text class="amount">{{ inpatientMoney(activeChargeTotal) }}</text></view>
          <view class="billing-cell"><text class="k">已支付</text><text class="amount">{{ inpatientMoney(settledPaid) }}</text></view>
          <view class="billing-cell"><text class="k">待支付</text><text class="amount">{{ inpatientMoney(netDueTotal) }}</text></view>
        </view>
        <view v-for="item in activeCharges.slice(0, 8)" :key="item.charge_id" class="row-line">
          <view class="row-main">
            <text>{{ item.item_code || '费用项目' }} × {{ item.quantity || 1 }}</text>
            <text class="muted">{{ item.category || '住院费用' }} · {{ chargeStatus(item.status) }}</text>
          </view>
          <text>{{ inpatientMoney(item.amount_cents) }}</text>
        </view>
        <view v-if="latestSettlement" class="row-line">
          <view class="row-main">
            <text>结算单 · {{ settlementStatus(latestSettlement.status) }}</text>
            <text class="muted">总额 {{ inpatientMoney(latestSettlement.total_charge_cents) }} · 已付 {{ inpatientMoney(latestSettlement.paid_cents) }}</text>
          </view>
          <text>待付 {{ inpatientMoney(latestSettlement.net_due_cents) }}</text>
        </view>
        <text class="muted">住院费用与结算由医院工作人员处理；本页仅展示当前住院周期费用与最新结算快照，具体支付与退款进度以医院结算结果为准。</text>
      </template>
      <text v-else-if="!billingLoading" class="muted">暂无住院费用信息。</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { InpatientPortal, InpatientSettlement, PatientInpatientBilling } from '@/api/gateway-inpatient'
import {
  currentInpatientEncounterNo,
  IN_CHARGE_STATUS_LABELS,
  IN_ENCOUNTER_STATUS_LABELS,
  IN_NURSING_LEVEL_LABELS,
  IN_OBSERVATION_CATEGORY_LABELS,
  IN_PRE_ADMISSION_STATUS_LABELS,
  IN_RECORD_STATUS_LABELS,
  IN_RECORD_TYPE_LABELS,
  IN_RESULT_KIND_LABELS,
  IN_RESULT_STATUS_LABELS,
  IN_RISK_LEVEL_LABELS,
  IN_SETTLEMENT_STATUS_LABELS,
  inpatientDateTime,
  inpatientMoney,
  recordSummary,
} from '@/utils/inpatient-display'

const props = defineProps<{
  portal: InpatientPortal
  billing?: PatientInpatientBilling | null
  billingLoading?: boolean
  billingError?: string
  billingTruncated?: boolean
}>()

const activeEncounter = computed(() => {
  const item = props.portal?.active_encounter
  return item && (item.encounter_no || item.status) ? item : null
})
const encounters = computed(() => props.portal.encounters || [])
const preAdmissions = computed(() => props.portal.pre_admissions || [])
const nursingLevels = computed(() => (props.portal.nursing_levels || []).slice(0, 6))
const observations = computed(() => [...(props.portal.observations || [])]
  .sort((left, right) => Number(right.measured_at_ms || 0) - Number(left.measured_at_ms || 0))
  .slice(0, 8))
const results = computed(() => [...(props.portal.clinical_results || [])]
  .sort((left, right) => Number(right.published_at_ms || 0) - Number(left.published_at_ms || 0))
  .slice(0, 10))
const visibleRecords = computed(() => [...(props.portal.records || [])]
  .sort((left, right) => Number(right.updated_at_ms || right.created_at_ms || 0) - Number(left.updated_at_ms || left.created_at_ms || 0))
  .slice(0, 12))

const currentEncounterNo = computed(() => currentInpatientEncounterNo(props.portal))

function belongsToCurrentEncounter(item: { encounter_no?: string }) {
  const encounterNo = currentEncounterNo.value
  return !encounterNo || !item.encounter_no || item.encounter_no === encounterNo
}

const currentCharges = computed(() => (props.billing?.charges || [])
  .filter(item => belongsToCurrentEncounter(item)))
const activeCharges = computed(() => currentCharges.value
  .filter(item => item.status === 'ACTIVE'))

const activeChargeTotal = computed(() => {
  const base = activeCharges.value
    .reduce((sum, item) => sum + Number(item.amount_cents || 0), 0)
  const activeChargeIds = new Set(activeCharges.value.map(item => item.charge_id))
  const adjustmentTotal = (props.billing?.adjustments || [])
    .filter(item => belongsToCurrentEncounter(item))
    .filter(item => item.status === 'APPLIED')
    .filter(item => !item.charge_id || activeChargeIds.has(item.charge_id))
    .reduce((sum, item) => sum + Number(item.adjustment_cents || 0), 0)
  return base + adjustmentTotal
})

function settlementOrder(left: InpatientSettlement, right: InpatientSettlement) {
  return Number(right.version || 0) - Number(left.version || 0)
    || Number(right.updated_at_ms || 0) - Number(left.updated_at_ms || 0)
    || Number(right.created_at_ms || 0) - Number(left.created_at_ms || 0)
    || String(right.settlement_id || '').localeCompare(String(left.settlement_id || ''))
}

const latestSettlement = computed(() => {
  const candidates = (props.billing?.settlements || [])
    .filter(item => belongsToCurrentEncounter(item))
    .filter(item => item.status !== 'INVALIDATED')
  if (!candidates.length) return null
  return [...candidates].sort(settlementOrder)[0] || null
})
const settledPaid = computed(() => {
  const settlement = latestSettlement.value
  if (!settlement) return 0
  if (settlement.status === 'SETTLED' || settlement.status === 'PRE_SETTLED' || settlement.status === 'ADJUSTMENT_PENDING') {
    return Math.max(Number(settlement.paid_cents || 0) - Number(settlement.refunded_cents || 0), 0)
  }
  return 0
})
const netDueTotal = computed(() => {
  const settlement = latestSettlement.value
  if (!settlement) return 0
  if (settlement.status === 'PRE_SETTLED' || settlement.status === 'ADJUSTMENT_PENDING') {
    return Math.max(Number(settlement.net_due_cents || 0), 0)
  }
  return 0
})

function encounterStatus(value?: string) { return IN_ENCOUNTER_STATUS_LABELS[value || ''] || value || '状态未知' }
function preStatus(value?: string) { return IN_PRE_ADMISSION_STATUS_LABELS[value || ''] || value || '状态未知' }
function nursingLevel(value?: string) { return IN_NURSING_LEVEL_LABELS[value || ''] || value || '护理级别未记录' }
function observationCategory(value?: string) { return IN_OBSERVATION_CATEGORY_LABELS[value || ''] || value || '观察' }
function riskLevel(value?: string) { return IN_RISK_LEVEL_LABELS[value || ''] || value || '风险未评估' }
function resultKind(value?: string) { return IN_RESULT_KIND_LABELS[value || ''] || value || '临床' }
function resultStatus(value?: string) { return IN_RESULT_STATUS_LABELS[value || ''] || value || '状态未知' }
function recordType(value?: string) { return IN_RECORD_TYPE_LABELS[value || ''] || value || '住院记录' }
function recordStatus(value?: string) { return IN_RECORD_STATUS_LABELS[value || ''] || value || '状态未知' }
function chargeStatus(value?: string) { return IN_CHARGE_STATUS_LABELS[value || ''] || value || '状态未知' }
function settlementStatus(value?: string) { return IN_SETTLEMENT_STATUS_LABELS[value || ''] || value || '状态未知' }
function summaryOf(item: { resource_type?: string; data_json?: string }) { return recordSummary(item) }
</script>

<style scoped>
.portal-panel { display: block; }
.hero-card, .empty-card, .panel { margin-top: 18rpx; padding: 22rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); }
.hero-card { border-left: 8rpx solid var(--yn-teal-mark); background: var(--yn-hover); }
.hero-head, .item-head, .panel-head { display: flex; align-items: center; gap: 12rpx; flex-wrap: wrap; }
.hero-title, .section-title, .empty-title { font-size: 30rpx; font-weight: 750; color: var(--yn-ink); }
.section-title { display: block; margin-bottom: 10rpx; }
.hero-no { display: block; margin: 10rpx 0 12rpx; font-size: 36rpx; font-weight: 750; color: var(--yn-teal-mark); }
.status-badge, .demo-badge, .critical-badge { padding: 4rpx 12rpx; border-radius: 4rpx; font-size: 22rpx; }
.status-badge { background: var(--yn-teal-light); color: var(--yn-teal-mark); }
.demo-badge { background: #FFF4DC; color: #825813; }
.critical-badge { background: #fdeceb; color: #9b3a2c; font-weight: 700; }
.kv-grid { display: flex; flex-wrap: wrap; gap: 10rpx 18rpx; }
.kv { width: calc(50% - 9rpx); }
.kv.wide { width: 100%; }
.k, .v { display: block; font-size: 24rpx; line-height: 1.5; overflow-wrap: anywhere; }
.k { color: var(--yn-muted); }
.v { color: var(--yn-ink); font-weight: 600; }
.muted { display: block; color: var(--yn-muted); font-size: 24rpx; line-height: 1.6; overflow-wrap: anywhere; }
.item-card { margin-top: 12rpx; padding: 14rpx 16rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: var(--yn-hover); }
.item-title { font-size: 27rpx; font-weight: 700; color: var(--yn-ink); }
.summary-text { display: block; margin-top: 6rpx; font-size: 26rpx; line-height: 1.6; color: var(--yn-ink); overflow-wrap: anywhere; }
.row-line { display: flex; justify-content: space-between; gap: 14rpx; padding: 14rpx 0; border-top: 1rpx solid var(--yn-rail); }
.row-line:first-of-type { border-top: 0; }
.row-main { flex: 1; min-width: 0; font-size: 26rpx; color: var(--yn-ink); overflow-wrap: anywhere; }
.billing-summary { display: flex; gap: 10rpx; margin-bottom: 10rpx; }
.billing-cell { flex: 1; padding: 14rpx 10rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: var(--yn-hover); text-align: center; }
.amount { display: block; margin-top: 6rpx; font-size: 30rpx; font-weight: 750; color: var(--yn-teal-mark); }
.error { display: block; color: #9b3a2c; font-size: 24rpx; line-height: 1.55; }
.warning { display: block; margin-bottom: 10rpx; padding: 12rpx 14rpx; border: 1rpx solid #e6b8b0; border-radius: 6rpx; background: #fdeceb; color: #9b3a2c; font-size: 24rpx; line-height: 1.55; }
</style>
