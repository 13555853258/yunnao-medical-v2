<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view class="hero">
      <text class="title">检查报告</text>
      <text class="sub">{{ USE_UNIFIED_GATEWAY ? '查看检查申请，缴纳检查费并查阅已发布的报告。' : '查看医生开立的检查检验记录、报告状态和检查结果。' }}</text>
    </view>

    <view v-if="USE_UNIFIED_GATEWAY" class="record-types">
      <button size="mini" :class="{ selected: !archive }" @tap="changeTab(false)">{{ encounterId ? '本次检查' : '门诊检查' }}</button>
      <button v-if="!encounterId" size="mini" :class="{ selected: archive }" @tap="changeTab(true)">历史报告</button>
      <navigator v-else url="/pages/reports/list" class="all-link">
        <view class="navigator-inline"><text>全部检查</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
      </navigator>
    </view>
    <template v-if="!archive">
      <view class="list-heading">
        <text>共 {{ orderTotal }} 项检查</text>
        <button size="mini" :disabled="syncing" @tap="loadOrders(false)">刷新</button>
      </view>
      <navigator v-for="row in orders" :key="row.exam_id" :url="examEntryUrl(row)" class="report-card">
        <view class="report-head">
          <view class="report-title">
            <text class="report-name">{{ row.name }}</text>
            <text class="report-meta">{{ row.department }}　{{ row.doctor_name }}</text>
            <text class="report-meta">{{ timestamp(row.created_at_ms) }}　{{ money(row.price_cents) }}</text>
          </view>
          <text class="status" :class="{pending: row.status === 'UNPAID', done: row.published_at_ms}">{{ examStatus[row.status] }}</text>
          <image class="detail-arrow" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
        </view>
        <view v-if="row.summary" class="result-summary"><text>{{ row.summary }}</text></view>
      </navigator>
      <view v-if="error" class="empty" role="alert">{{ error }}</view>
      <view v-else-if="!orders.length" class="empty">{{ syncing ? '正在加载检查申请…' : '暂无门诊检查申请' }}</view>
      <button v-if="orders.length < orderTotal" class="load-more" :disabled="syncing" @tap="loadOrders(true)">加载更多</button>
    </template>
    <template v-else>
    <view class="summary">
      <view>
        <b>{{ total }}</b>
        <text>报告总数</text>
      </view>
      <view>
        <b>{{ completedCount }}</b>
        <text>已完成</text>
      </view>
      <view>
        <b>{{ pendingCount }}</b>
        <text>待检查</text>
      </view>
    </view>

    <view v-for="item in reports" :key="item.id" class="report-card" @tap="goDetail(item)">
      <view class="report-head">
        <view class="report-title">
          <text class="report-name">{{ cleanName(item.itemName) }}</text>
          <view class="report-meta report-meta-row"><text>{{ item.type || '检查检验' }}</text><text>{{ formatTime(item.completeTime || item.createTime) }}</text></view>
        </view>
        <text :class="['status', item.status === '已完成' ? 'done' : 'pending']">{{ item.status || '待检查' }}</text>
        <image class="detail-arrow" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
      </view>

      <view v-if="item.result" class="result-summary">
        <text>{{ resultSummary(item.result) }}</text>
      </view>
    </view>

    <view v-if="!loading && !reports.length" class="empty">
      <text class="empty-title">暂无检查报告</text>
      <text>医生开立检查并由检验科录入结果后，报告会显示在这里。</text>
    </view>

    <button v-if="hasMore" class="load-more" :loading="loading" @tap="loadMore">加载更多</button>
    </template>
    <view class="bottom-space"></view>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { isCurrent, requirePatient, timestamp } from '@/pages/billing/shared'
import { money } from '@/api/gateway-billing'
import { examStatus, examUrl, listExamOrders, type ExamOrder } from '@/api/gateway-exams'
import { billingOrderUrl } from '@/api/patient-visit-guidance'
import { getPatientExaminations, type CareExamination } from '@/api/gateway-care'
import { showError } from '@/utils/request'

const loading = ref(false)
const page = ref(1)
const size = 10
const total = ref(0)
const hasMore = ref(false)
const reports = ref<CareExamination[]>([])

const completedCount = computed(() => reports.value.filter(x => x.status === '已完成').length)
const pendingCount = computed(() => reports.value.filter(x => x.status !== '已完成').length)

function cleanName(value?: string) {
  return (value || '检查报告').replace(/^AI演示·/, '')
}

function formatTime(value?: string) {
  if (!value) return '暂无时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 10)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function resultSummary(result: string) {
  return result.split(/[；;]/).filter(Boolean).slice(0, 1).join('；') || '已有检查结果'
}

function goDetail(item: CareExamination) {
  uni.navigateTo({ url: `/pages/reports/detail?id=${encodeURIComponent(item.id)}` })
}

async function loadData(reset = false) {
  if (loading.value) return
  loading.value = true
  try {
    if (reset) {
      page.value = 1
      reports.value = []
    }
    const res = await getPatientExaminations({ page: page.value, size })
    const list = res.content || []
    reports.value = reset ? list : reports.value.concat(list)
    total.value = res.totalElements || reports.value.length
    hasMore.value = page.value < (res.totalPages || 1)
  } catch (e) {
    showError(e)
  } finally {
    loading.value = false
  }
}

function loadMore() {
  page.value += 1
  loadData()
}

const archive = ref(!USE_UNIFIED_GATEWAY)
const encounterId = ref('')
const orders = ref<ExamOrder[]>([])
const orderTotal = ref(0)
const syncing = ref(false)
const error = ref('')
let owner = ''
let revision = 0

function examEntryUrl(row: ExamOrder) {
  const orderNo = row.order_no
  const historical = Boolean(row.receipt_no?.startsWith('SIM_'))
  const billClosed = ['CANCELLED', 'REFUNDED'].includes(row.billing_status || '')
  return row.status === 'UNPAID' && orderNo && !historical && !billClosed
    ? billingOrderUrl(orderNo)
    : examUrl(row.exam_id)
}

async function loadOrders(more: boolean) {
  const token = requirePatient()
  if (!token || token !== owner) {
    orders.value = []
    orderTotal.value = 0
    reports.value = []
    owner = token || ''
    more = false
  }
  if (!token) return
  const rev = ++revision
  syncing.value = true
  error.value = ''
  try {
    const data = await listExamOrders(encounterId.value, more ? orders.value.length : 0)
    if (rev !== revision || !isCurrent(token)) return
    orders.value = more ? [...orders.value, ...data.items] : data.items
    orderTotal.value = data.total
  } catch (e) {
    if (rev === revision) error.value = e instanceof Error ? e.message : '检查申请读取失败，请刷新。'
  } finally {
    if (rev === revision) syncing.value = false
  }
}

function changeTab(next: boolean) {
  archive.value = next
  if (next) void loadData(true)
  else void loadOrders(false)
}
onLoad(query => { if (USE_UNIFIED_GATEWAY) encounterId.value = String(query?.encounterId || '') })
onShow(() => changeTab(archive.value))
</script>

<style scoped>
.record-types, .list-heading { display:flex; align-items:center; gap:16rpx; margin:18rpx 0; font-size:26rpx; color:var(--yn-teal-text); }
.list-heading { justify-content:space-between; color:var(--yn-muted); }
.record-types button, .list-heading button { margin:0; border-radius:6rpx; background:#fff; color:var(--yn-teal-text); border:1rpx solid var(--yn-line); }
.record-types .selected { background:var(--yn-accent); color:#fff; }
.all-link { display: flex; align-items: center; gap: 6rpx; }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }

.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx; background: var(--yn-canvas); color: var(--yn-ink); }
.hero { padding: 0 0 20rpx; border-bottom: 2rpx solid var(--yn-line); background: transparent; color: var(--yn-ink); }
.tag, .title, .sub { display: block; }
.tag { color: var(--yn-muted); font-size: 18rpx; letter-spacing: 2rpx; }
.title { margin: 8rpx 0; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); color: var(--yn-ink); font-size: 35rpx; font-weight: 750; }
.sub { color: var(--yn-muted); font-size: 22rpx; line-height: 1.65; }
.summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; margin: 16rpx 0; padding: 20rpx 0; border: 1rpx solid var(--yn-line); background: var(--yn-paper); }
.summary view { position: relative; text-align: center; }
.summary view + view::before { position: absolute; top: 8rpx; bottom: 8rpx; left: 0; width: 1rpx; background: var(--yn-line); content: ''; }
.summary b, .summary text { display: block; }
.summary b { color: var(--yn-teal-mark); font-size: 34rpx; font-weight: 800; line-height: 1; }
.summary text { margin-top: 9rpx; color: var(--yn-muted); font-size: 20rpx; }
.report-card { margin-top: 14rpx; padding: 22rpx; border: 1rpx solid var(--yn-line); background: var(--yn-paper); }
.report-head { display: flex; align-items: center; gap: 14rpx; }
.report-title { flex: 1; min-width: 0; }
.report-name { display: block; color: #202621; font-size: 36rpx; font-weight: 750; line-height: 1.35; overflow-wrap: anywhere; }
.report-meta { display: block; margin-top: 8rpx; color: #4D5751; font-size: 24rpx; line-height: 1.4; }
.report-meta-row { display: flex; flex-wrap: wrap; gap: 6rpx 14rpx; }
.status { flex: none; padding: 6rpx 11rpx; border-radius: 3rpx; font-size: 22rpx; font-weight: 650; }
.status.done { background: #EAF3ED; color: var(--yn-teal-mark); }
.status.pending { background: #FBF1E1; color: #A96C20; }
.detail-arrow { width: 28rpx; height: 28rpx; flex: none; display: block; }
.result-summary { margin-top: 16rpx; padding-top: 17rpx; border-top: 1rpx solid var(--yn-line); }
.result-summary text { display: block; overflow: hidden; font-size: 24rpx; line-height: 1.5; text-overflow: ellipsis; white-space: nowrap; }
.empty { margin-top: 18rpx; padding: 42rpx 24rpx; border: 1rpx solid var(--yn-line); background: var(--yn-paper); color: var(--yn-muted); text-align: center; }
.empty-title { display: block; margin-bottom: 8rpx; color: var(--yn-ink); font-size: 27rpx; font-weight: 700; }
.empty text:last-child { display: block; font-size: 21rpx; line-height: 1.65; }
.load-more { margin: 20rpx 0 0; border-radius: 4rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-weight: 700; }
.bottom-space { height: 36rpx; }
/* PUMCH visual treatment */
.page { background: #F7F8F7; color: #202621; }
.hero { border-bottom-color: #D5DAD6; background: transparent; }
.tag, .sub { color: #4D5751; }
.title { border-left-color: #477F6B; color: #202621; font-size: 38rpx; }
.summary, .report-card, .empty { border-color: #D5DAD6; background: #fff; box-shadow: none; }
.summary view + view::before { background: #D5DAD6; }
.summary b { color: #477F6B; }
.summary text, .result-summary text, .empty text:last-child { color: #4D5751; }
.status.done { background: #E6F0EA; color: #477F6B; }
.empty-title { color: #202621; }
.report-card, .empty { border-radius: 10rpx; }
.load-more { border-radius: 8rpx; background: #477F6B; color: #fff; }
</style>
