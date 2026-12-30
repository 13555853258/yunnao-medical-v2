<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view class="header">
      <view>
        <text class="eyebrow">INPATIENT CARE</text>
        <text class="title">住院服务</text>
        <text class="sub">查看本人住院状态、待确认事项、费用与归档病案。</text>
      </view>
      <button v-if="signedIn" class="refresh" :disabled="busy" @tap="refresh">{{ busy ? '加载中…' : '刷新' }}</button>
    </view>

    <view v-if="!signedIn" class="state-card">
      <text class="state-title">请先登录患者账号</text>
      <text v-if="sessionNotice" class="error" role="alert">{{ sessionNotice }}</text>
      <text class="muted">登录后可查看本人住院门户、待确认事项与归档病案。</text>
      <navigator class="login-link" url="/pages/auth/index">前往登录</navigator>
    </view>

    <template v-else>
      <view class="tabs" role="tablist">
        <button
          class="tab"
          :class="{ selected: activeTab === 'portal' }"
          @tap="switchTab('portal')"
        >住院门户</button>
        <button
          class="tab"
          :class="{ selected: activeTab === 'archives' }"
          @tap="switchTab('archives')"
        >归档病案</button>
      </view>

      <view v-if="activeTab === 'portal'">
        <view v-if="loading && !portal" class="state-card">正在加载住院门户…</view>
        <view v-else-if="error && !portal" class="state-card">
          <text class="error" role="alert">{{ error }}</text>
          <button class="retry" :disabled="loading" @tap="refresh">重新加载</button>
        </view>
        <template v-else-if="portal">
          <text v-if="error" class="error banner" role="alert">{{ error }}</text>
          <InpatientPortalPanel
            :portal="portal"
            :billing="billing"
            :billing-loading="billingLoading"
            :billing-error="billingError"
            :billing-truncated="billingTruncated"
          />
          <InpatientResponseList
            :records="portal.records || []"
            @updated="handleActivityUpdated"
            @unauthorized="handleUnauthorized"
          />
          <InpatientRequestForm
            :encounters="portal.encounters || []"
            :pre-admissions="portal.pre_admissions || []"
            @submitted="handleActivityUpdated"
            @unauthorized="handleUnauthorized"
          />
          <text class="generated">数据生成时间：{{ inpatientDateTime(portal.generated_at_ms) }}（以医院服务端记录为准）</text>
        </template>
      </view>

      <InpatientArchivePanel
        v-else
        ref="archiveRef"
        :key="archiveKey"
        :token="authToken"
        :active="signedIn && activeTab === 'archives'"
        @unauthorized="handleUnauthorized"
      />
    </template>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import {
  getInpatientPortal,
  getPatientInpatientBilling,
  patientInpatientErrorMessage,
  type InpatientBillingOrder,
  type InpatientCharge,
  type InpatientChargeAdjustment,
  type InpatientPortal,
  type InpatientSettlement,
  type PatientInpatientBilling,
} from '@/api/gateway-inpatient'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { currentInpatientEncounterNo, inpatientDateTime } from '@/utils/inpatient-display'
import { isUnauthorizedError, readPatientToken } from '@/utils/inpatient-session'
import InpatientPortalPanel from './components/InpatientPortalPanel.vue'
import InpatientResponseList from './components/InpatientResponseList.vue'
import InpatientRequestForm from './components/InpatientRequestForm.vue'
import InpatientArchivePanel from './components/InpatientArchivePanel.vue'

const activeTab = ref<'portal' | 'archives'>('portal')
const signedIn = ref(false)
const portal = ref<InpatientPortal | null>(null)
const billing = ref<PatientInpatientBilling | null>(null)
const loading = ref(false)
const billingLoading = ref(false)
const error = ref('')
const billingError = ref('')
const billingTruncated = ref(false)
const sessionNotice = ref('')
const authToken = ref('')
const archiveKey = ref(0)
const archiveRef = ref<InstanceType<typeof InpatientArchivePanel> | null>(null)

const BILLING_PAGE_LIMIT = 100
const BILLING_MAX_PAGES = 50

let owner = ''
let portalSeq = 0
let billingSeq = 0

const busy = computed(() => loading.value || billingLoading.value)

function readToken() {
  return readPatientToken()
}

function resetData() {
  portal.value = null
  billing.value = null
  error.value = ''
  billingError.value = ''
  billingTruncated.value = false
  loading.value = false
  billingLoading.value = false
  portalSeq++
  billingSeq++
  archiveKey.value++
}

function handleUnauthorized() {
  const current = readToken()
  if (current && owner && current !== owner) return
  if (current && (!owner || current === owner)) {
    uni.removeStorageSync(PATIENT_TOKEN_KEY)
  }
  owner = ''
  authToken.value = ''
  signedIn.value = false
  sessionNotice.value = '登录已过期，请重新登录后查看住院信息'
  resetData()
}

async function loadPortal() {
  const token = readToken()
  if (!token) {
    signedIn.value = false
    authToken.value = ''
    resetData()
    return
  }
  const seq = ++portalSeq
  loading.value = true
  error.value = ''
  try {
    const data = await getInpatientPortal()
    if (seq !== portalSeq || readToken() !== token) return
    portal.value = data?.portal || null
    if (!portal.value) error.value = '服务端未返回住院门户数据'
  } catch (failure) {
    if (seq !== portalSeq) return
    if (isUnauthorizedError(failure) || !readToken()) {
      handleUnauthorized()
      return
    }
    if (readToken() !== token) return
    error.value = patientInpatientErrorMessage(failure)
  } finally {
    if (seq === portalSeq) loading.value = false
  }
}

function fallbackBillingKey(prefix: string, offset: number, index: number, item: unknown) {
  let serialized: string
  try {
    serialized = JSON.stringify(item ?? null)
  } catch {
    serialized = String(item)
  }
  return `${prefix}:fallback:${offset + index}:${serialized}`
}

async function loadBilling() {
  const token = readToken()
  if (!token) return
  const seq = ++billingSeq
  billingError.value = ''
  billingTruncated.value = false
  const encounterNo = currentInpatientEncounterNo(portal.value)
  if (!encounterNo) {
    billing.value = null
    billingLoading.value = false
    return
  }
  billingLoading.value = true
  const chargeMap = new Map<string, InpatientCharge>()
  const settlementMap = new Map<string, InpatientSettlement>()
  const adjustmentMap = new Map<string, InpatientChargeAdjustment>()
  const orderMap = new Map<string, InpatientBillingOrder>()
  try {
    let offset = 0
    let truncated = true
    for (let pageNo = 0; pageNo < BILLING_MAX_PAGES; pageNo++) {
      const page = await getPatientInpatientBilling({
        encounter_no: encounterNo,
        limit: BILLING_PAGE_LIMIT,
        offset,
      })
      if (seq !== billingSeq || readToken() !== token) return
      const pageCharges = Array.isArray(page?.charges) ? page.charges : []
      const pageSettlements = Array.isArray(page?.settlements) ? page.settlements : []
      const pageAdjustments = Array.isArray(page?.adjustments) ? page.adjustments : []
      const pageOrders = Array.isArray(page?.orders) ? page.orders : []
      pageCharges.forEach((item, index) => {
        const key = item.charge_id
          ? `charge:${item.charge_id}`
          : fallbackBillingKey('charge', offset, index, item)
        if (!chargeMap.has(key)) chargeMap.set(key, item)
      })
      pageSettlements.forEach((item, index) => {
        const key = item.settlement_id
          ? `settlement:${item.settlement_id}:${item.version ?? 0}`
          : fallbackBillingKey('settlement', offset, index, item)
        if (!settlementMap.has(key)) settlementMap.set(key, item)
      })
      pageAdjustments.forEach((item, index) => {
        const key = item.adjustment_id
          ? `adjustment:${item.adjustment_id}`
          : fallbackBillingKey('adjustment', offset, index, item)
        if (!adjustmentMap.has(key)) adjustmentMap.set(key, item)
      })
      pageOrders.forEach((item, index) => {
        const key = item.order_no
          ? `order:${item.order_no}`
          : fallbackBillingKey('order', offset, index, item)
        if (!orderMap.has(key)) orderMap.set(key, item)
      })
      if (pageCharges.length < BILLING_PAGE_LIMIT &&
        pageSettlements.length < BILLING_PAGE_LIMIT &&
        pageAdjustments.length < BILLING_PAGE_LIMIT &&
        pageOrders.length < BILLING_PAGE_LIMIT) {
        truncated = false
        break
      }
      offset += BILLING_PAGE_LIMIT
    }
    if (seq !== billingSeq || readToken() !== token) return
    billing.value = {
      charges: [...chargeMap.values()],
      settlements: [...settlementMap.values()],
      adjustments: [...adjustmentMap.values()],
      orders: [...orderMap.values()],
    }
    billingTruncated.value = truncated
  } catch (failure) {
    if (seq !== billingSeq) return
    if (isUnauthorizedError(failure) || !readToken()) {
      billing.value = null
      billingTruncated.value = false
      handleUnauthorized()
      return
    }
    if (readToken() !== token) return
    billing.value = null
    billingTruncated.value = false
    billingError.value = patientInpatientErrorMessage(failure)
  } finally {
    if (seq === billingSeq) billingLoading.value = false
  }
}

async function loadPortalData() {
  await loadPortal()
  if (!signedIn.value || !portal.value || !readToken()) return
  await loadBilling()
}

function switchTab(tab: 'portal' | 'archives') {
  activeTab.value = tab
}

function refresh() {
  if (busy.value) return
  if (activeTab.value === 'archives') {
    archiveRef.value?.reload()
    return
  }
  void loadPortalData()
}

function handleActivityUpdated() {
  void loadPortalData()
}

onLoad((options?: Record<string, string | undefined>) => {
  if (options?.tab === 'archives') activeTab.value = 'archives'
})

onShow(() => {
  const token = readToken()
  const signedInNow = Boolean(token)
  signedIn.value = signedInNow
  if (!token) {
    sessionNotice.value = ''
    owner = ''
    authToken.value = ''
    resetData()
    return
  }
  sessionNotice.value = ''
  const switched = owner !== token
  if (switched) {
    resetData()
    owner = token
    authToken.value = token
  }
  if (activeTab.value === 'portal') void loadPortalData()
  else if (!switched) archiveRef.value?.reload()
})
</script>

<style scoped>
.page { box-sizing: border-box; height: 100vh; padding: 24rpx 24rpx 48rpx; background: var(--yn-hover); color: var(--yn-ink); }
.header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; padding-bottom: 18rpx; border-bottom: 2rpx solid var(--yn-line); }
.eyebrow { display: block; color: var(--yn-muted); font-size: 19rpx; letter-spacing: 2rpx; }
.title { display: block; margin-top: 6rpx; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); font-size: 38rpx; font-weight: 750; line-height: 1.3; }
.sub { display: block; margin-top: 6rpx; color: var(--yn-muted); font-size: 24rpx; line-height: 1.55; }
.refresh { flex: none; margin: 0; padding: 0 22rpx; height: 62rpx; line-height: 62rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: #fff; color: var(--yn-ink); font-size: 24rpx; }
.tabs { display: flex; gap: 12rpx; margin-top: 18rpx; }
.tab { flex: 1; margin: 0; height: 68rpx; line-height: 68rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: #fff; color: var(--yn-ink); font-size: 26rpx; }
.tab.selected { border-color: var(--yn-accent); background: var(--yn-teal-light); color: var(--yn-teal-mark); font-weight: 700; }
.state-card { margin-top: 22rpx; padding: 36rpx 24rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); color: var(--yn-muted); text-align: center; font-size: 25rpx; line-height: 1.65; }
.state-title { display: block; margin-bottom: 8rpx; color: var(--yn-ink); font-size: 30rpx; font-weight: 750; }
.muted { display: block; color: var(--yn-muted); font-size: 24rpx; line-height: 1.6; }
.login-link { display: inline-block; margin-top: 18rpx; padding: 0 28rpx; height: 68rpx; line-height: 68rpx; border-radius: 6rpx; background: var(--yn-accent); color: #fff; font-size: 26rpx; text-decoration: none; }
.error { display: block; color: #9b3a2c; font-size: 25rpx; line-height: 1.6; overflow-wrap: anywhere; }
.error.banner { margin-top: 16rpx; padding: 16rpx 18rpx; border: 1rpx solid #e6b8b0; border-radius: 8rpx; background: #fdeceb; }
.retry { margin-top: 18rpx; padding: 0 28rpx; height: 66rpx; line-height: 66rpx; border: 0; border-radius: 6rpx; background: var(--yn-accent); color: #fff; font-size: 25rpx; }
.generated { display: block; margin-top: 22rpx; color: var(--yn-muted); font-size: 22rpx; line-height: 1.6; text-align: center; }
</style>
