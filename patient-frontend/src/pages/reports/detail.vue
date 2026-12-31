<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <template v-if="examId">
      <view class="hero">
        <text class="title">{{ order?.name || '门诊检查' }}</text>
        <view class="exam-line"><text class="sub">{{ order && examProgress(order) }}</text>
          <button size="mini" class="refresh" :disabled="busy" @tap="refresh">刷新状态</button>
        </view>
      </view>
      <text v-if="error" class="error" role="alert">{{ error }}</text>
      <template v-if="order">
        <view class="base-card">
          <view><text>开单医生</text><b>{{ order.doctor_name }}</b></view>
          <view><text>科室</text><b>{{ order.department }}</b></view>
          <view><text>检查费</text><b>{{ money(order.price_cents) }}</b></view>
        </view>
        <view class="section">
          <text class="section-title">检查申请</text>
          <text class="value-text">开单时间　{{ timestamp(order.created_at_ms) }}</text>
          <text class="value-text">申请编号　{{ order.exam_id }}</text>
          <text v-if="order.appointment_id" class="value-text">预约编号　{{ order.appointment_id }}</text>
          <text v-else class="value-text">来源　在线问诊</text>
          <text v-if="order.note" class="value-text">医嘱　{{ order.note }}</text>
          <text v-if="order.paid_at_ms" class="value-text">缴费时间　{{ timestamp(order.paid_at_ms) }}</text>
          <text v-if="order.called_at_ms" class="value-text">叫号时间　{{ timestamp(order.called_at_ms) }}</text>
          <text v-if="order.performed_at_ms" class="value-text">采样完成　{{ timestamp(order.performed_at_ms) }}</text>
          <text v-if="order.order_no" class="value-text">账单编号　{{ order.order_no }}</text>
          <text v-if="order.billing_status" class="value-text">账单状态　{{ billingStatusLabel(order.billing_status) }}</text>
          <text v-if="order.receipt_no" class="value-text">{{ isHistoricalReceipt ? '历史缴费凭据' : '缴费凭据' }}　{{ order.receipt_no }}</text>
        </view>
        <view v-if="order.journey_status === 'COMPLETED' && !['PUBLISHED', 'REVIEWED'].includes(order.status)" class="section">
          <text class="section-title">检查行程已完成</text>
          <text class="value-text">检验科已确认本项采样完成，已退出候检队列。此状态不代表检查报告已生成。</text>
          <text v-if="order.journey_completed_at_ms" class="value-text">采样完成时间　{{ timestamp(order.journey_completed_at_ms) }}</text>
          <button class="journey-button" @tap="openJourney">查看其余检查安排</button>
        </view>
        <template v-else-if="order.status === 'UNPAID'">
          <view class="section">
            <text v-if="isHistoricalReceipt" class="value-text">历史缴费凭据仅可查看，不支持再次支付。</text>
            <text v-else-if="isBillingRefunded" class="value-text">检查费已退款，检查申请已撤销。</text>
            <text v-else-if="isBillingCancelled" class="value-text">检查费账单已取消，当前无法继续支付。</text>
            <template v-else-if="canOpenUnifiedBill">
              <navigator class="journey-button billing-link" :url="unifiedBillingUrl">
                <text>{{ billingEntryLabel }}</text>
              </navigator>
              <text class="sub">{{ billingPaymentHint }}</text>
            </template>
            <template v-else>
              <button class="journey-button" :loading="busy" :disabled="busy" @tap="refresh">刷新缴费订单</button>
              <text class="sub">缴费订单正在生成，绑定后可前往统一账单支付。</text>
            </template>
          </view>
        </template>
        <view v-else-if="order.status === 'PUBLISHED' || order.status === 'REVIEWED'" class="section">
          <text class="section-title">检验报告</text>
          <text v-if="order.published_at_ms" class="value-text">发布时间　{{ timestamp(order.published_at_ms) }}</text>
          <text v-if="order.reviewed_at_ms" class="value-text">医生阅毕　{{ timestamp(order.reviewed_at_ms) }}</text>
          <text class="value-text" selectable>{{ order.summary }}</text>
          <text class="report-text" selectable>{{ order.report_text }}</text>
          <button v-if="!order.appointment_id" class="journey-button" @tap="sendToOnlineConsult">复制报告并前往在线问诊</button>
        </view>
        <view v-else-if="order.status === 'PAID'" class="section">
          <text v-if="isBillingRefunded" class="value-text">检查费已退款，检查申请状态正在更新。</text>
          <template v-else-if="canOpenUnifiedBill">
            <navigator class="journey-button billing-link" :url="unifiedBillingUrl">
              <text>{{ billingEntryLabel }}</text>
            </navigator>
            <text class="sub">{{ isBillingRefunding ? '退款处理中，完成后检查申请将撤销。' : '退款后检查申请将撤销；已完成采样的检查请联系工作人员。' }}</text>
          </template>
          <text v-else-if="isBillingCancelled" class="value-text">检查费账单已取消。</text>
          <text v-else class="value-text">{{ isHistoricalReceipt ? '历史缴费记录仅可查看。' : '缴费成功，可进入检查导航查看顺序与候检队列。' }}</text>
        </view>
        <view v-else class="section">
          {{ order.status === 'CANCELLED' ? (isBillingRefunded ? '检查费已退款，检查申请已撤销。' : isBillingRefunding ? '退款处理中，完成后检查申请将撤销。' : '检查申请已撤销，无需缴费。') : order.status === 'PERFORMED' ? '采样已完成，等待检验科发布报告。' : '检验科已受理，报告发布后可在这里查看。' }}
        </view>
        <view v-if="calledExam" class="called-card" role="status">
          <text class="called-title">检验科已叫号</text>
          <text class="value-text">请按现场指引完成检查。</text>
        </view>
        <button v-if="isPaidExam" class="journey-button" @tap="openJourney">{{ calledExam ? '查看检查安排' : '查看检查位置与排队' }}</button>
      </template>
    </template>
    <template v-else>
    <view class="hero">
      <text class="title">{{ cleanName(report?.itemName) }}</text>
      <view class="sub sub-row"><text>{{ report?.type || '检查检验' }}</text><text>{{ formatTime(report?.completeTime || report?.createTime) }}</text></view>
    </view>

    <view class="base-card">
      <view>
        <text>报告编号</text>
        <b>{{ report ? formatCareId(report.id, 'EX') : '—' }}</b>
      </view>
      <view>
        <text>开单医生</text>
        <b>{{ report?.doctorName || '医生' }}</b>
      </view>
      <view>
        <text>报告状态</text>
        <b>{{ report?.status || '待检查' }}</b>
      </view>
    </view>

    <view class="section">
      <view class="section-head">
        <text class="section-title">检查结果明细</text>
        <text class="count-pill">{{ rows.length }} 项</text>
      </view>

      <view v-if="rows.length" class="result-table">
        <view class="result-columns result-header">
          <text>指标</text>
          <text>结果</text>
          <text>参考范围</text>
        </view>
        <view v-for="(row, index) in rows" :key="index" class="result-columns result-row">
          <view class="result-name">
            <text class="indicator-name">{{ row.name }}</text>
            <text v-if="row.code" class="indicator-code">{{ row.code }}</text>
          </view>
          <view class="result-measurement">
            <text :class="['result-value', row.statusClass]" selectable>{{ row.value }}</text>
            <text :class="['result-status', row.statusClass]">{{ row.status }}</text>
          </view>
          <text class="result-reference" selectable>{{ referenceText(row) }}</text>
        </view>
      </view>

      <view v-else class="empty-result">
        <text>暂无检查结果</text>
        <b>检验科录入结果后，这里会显示详细指标。</b>
      </view>
    </view>

    <button v-if="report?.status === '已完成' && report?.result" class="interpret-button" @tap="openInterpretation">{{ USE_UNIFIED_GATEWAY ? '报告解读' : 'AI 报告解读' }}</button>
    </template>
    <view class="bottom-space"></view>
  </scroll-view>
  <ExamCallDialog :calls="examCallReady && calledExam ? [calledExam] : []" />
</template>

<script setup lang="ts">
import ExamCallDialog from '@/components/ExamCallDialog.vue'
import { markViewed } from '@/utils/timeline-notices'
import { computed, ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { money } from '@/api/gateway-billing'
import { examProgress, canNavigateExam, examJourneyUrl, examDetail, type ExamOrder } from '@/api/gateway-exams'
import { billingOrderUrl } from '@/api/patient-visit-guidance'
import { timestamp, isCurrent, requirePatient } from '@/pages/billing/shared'
import { formatCareId, getExaminationDetail, parseCareId, type CareExamination } from '@/api/gateway-care'
import { showError } from '@/utils/request'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

interface ResultRow {
  name: string
  code: string
  value: string
  reference: string
  status: string
  statusClass: string
}

function openInterpretation() {
  const current = report.value
  if (current) {
    uni.navigateTo({ url: `/pages/ai/report-detail?examinationId=${encodeURIComponent(current.id)}&reportName=${encodeURIComponent(cleanName(current.itemName))}` })
  }
}

const report = ref<CareExamination | null>(null)

const rows = computed(() => parseResult(report.value?.result || ''))

function cleanName(value?: string) {
  return (value || '检查报告').replace(/^AI演示·/, '')
}

function formatTime(value?: string) {
  if (!value) return '暂无时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 10)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function parseResult(result: string): ResultRow[] {
  if (!result) return []
  return result
    .split(/[；;\n]/)
    .map(x => x.trim())
    .map(x => x.replace(/[。.]$/, '').trim())
    .filter(Boolean)
    .map(parseLine)
}

function parseLine(line: string): ResultRow {
  const [leftRaw, rightRaw = ''] = line.split(/[:：]/)
  const codeMatch = leftRaw.match(/(.+?)\((.+?)\)/)
  const name = (codeMatch ? codeMatch[1] : leftRaw).trim()
  const code = (codeMatch ? codeMatch[2] : '').trim()
  const segments = rightRaw.split(/[，,]/).map(x => x.trim()).filter(Boolean)
  const value = cleanSegment(segments[0] || rightRaw.trim() || '未填写')
  const referenceSeg = segments.find(x => /参考范围|参考值/.test(x))
  const reference = referenceSeg?.replace(/参考范围|参考值/, '').trim() || ''
  const explicitStatus = segments.find(x => /危急|偏高|偏低|升高|降低|正常|阳性|阴性/.test(x))?.replace(/^状态[:：]?/, '').trim()
  const status = explicitStatus || inferStatus(value)
  return { name, code, value, reference, status: normalizeStatus(status), statusClass: statusClass(status) }
}

function cleanSegment(value: string) {
  return value.replace(/[。.]$/, '').trim()
}

function inferStatus(value: string) {
  if (/\+\+|\+\+\+|阳性/.test(value)) return '阳性'
  if (/阴性/.test(value)) return '正常'
  return '正常'
}

function normalizeStatus(status: string) {
  return status.replace('升高', '偏高').replace('降低', '偏低')
}

function statusClass(status: string) {
  if (status.includes('危急') || status.includes('偏高') || status.includes('升高') || status.includes('阳性')) return 'high'
  if (status.includes('偏低') || status.includes('降低')) return 'low'
  return 'normal'
}

function referenceText(row: ResultRow) {
  if (row.reference) return row.reference
  return /\+|阳性|阴性/.test(row.value) ? '阴性' : '见报告'
}

const examId = ref('')
const order = ref<ExamOrder>()
const busy = ref(false)
const error = ref('')
const isPaidExam = computed(() => Boolean(order.value && canNavigateExam(order.value)))
const isHistoricalReceipt = computed(() => Boolean(order.value?.receipt_no?.startsWith('SIM_')))
const isBillingRefunded = computed(() => order.value?.billing_status === 'REFUNDED')
const isBillingRefunding = computed(() => order.value?.billing_status === 'REFUNDING')
const isBillingCancelled = computed(() => order.value?.billing_status === 'CANCELLED')
const examCallReady = ref(false)
const calledExam = computed(() => {
  const current = order.value
  if (!current || current.status !== 'PAID' || current.called_at_ms == null || current.performed_at_ms != null
    || isHistoricalReceipt.value || isBillingRefunded.value || isBillingRefunding.value || isBillingCancelled.value) return undefined
  return { examId: current.exam_id, calledAt: current.called_at_ms, name: current.name || '检查项目' }
})
const canOpenUnifiedBill = computed(() => Boolean(order.value?.order_no)
  && !isHistoricalReceipt.value
  && !isBillingRefunded.value
  && !isBillingCancelled.value)
const unifiedBillingUrl = computed(() => order.value?.order_no ? billingOrderUrl(order.value.order_no) : '')
const billingEntryLabel = computed(() => {
  switch (order.value?.billing_status) {
    case 'PAYING': return '查看支付进度'
    case 'REFUNDING': return '查看退款进度'
    case 'PAID':
    case 'DISPENSE_PENDING':
    case 'PICKED_UP': return '查看统一账单'
    case 'UNPAID':
    case 'FAILED': return order.value?.status === 'PAID' ? '查看统一账单' : '前往统一账单缴费'
    default: return '前往统一账单缴费'
  }
})
const billingPaymentHint = computed(() => {
  switch (order.value?.billing_status) {
    case 'PAYING': return '检查费正在支付处理中，可在账单详情查看进度。'
    case 'PAID':
    case 'DISPENSE_PENDING':
    case 'PICKED_UP': return '检查费已支付，可在检验科受理前申请退款。'
    case 'REFUNDING': return '退款处理中，可在账单详情查看进度。'
    default: return '检查费通过门诊统一账单结算，可在账单详情中支付或取消。'
  }
})
let owner: string | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let visible = false

const billingStatuses: Record<string, string> = {
  UNPAID: '待缴费',
  CANCELLED: '已取消',
  PAYING: '支付处理中',
  DISPENSE_PENDING: '已支付',
  PAID: '已支付',
  PICKED_UP: '已支付',
  REFUNDING: '退款处理中',
  REFUNDED: '已退款',
  FAILED: '支付失败',
}

function billingStatusLabel(status?: string | null) {
  return status ? billingStatuses[status] || status : ''
}

function openJourney() {
  uni.navigateTo({ url: examJourneyUrl + '&appointmentId=' + encodeURIComponent(order.value?.appointment_id || '') })
}
function sendToOnlineConsult() {
  const current = order.value
  if (!current) return
  const parts = [
    `${current.name || '检查项目'}报告`,
    current.summary ? `摘要：${current.summary}` : '',
    current.report_text ? `详情：${current.report_text}` : '',
  ].filter(Boolean)
  uni.setClipboardData({
    data: parts.join('\n'),
    success: () => {
      uni.showToast({ title: '已复制报告内容', icon: 'success' })
      uni.navigateTo({ url: '/pages/consult/index' })
    },
    fail: () => {
      uni.navigateTo({ url: '/pages/consult/index' })
    },
  })
}

async function request() {
  if (!examId.value || busy.value) return
  const token = requirePatient()
  if (owner !== token) {
    order.value = undefined
    owner = token
    examCallReady.value = false
  }
  if (!token) return
  busy.value = true
  error.value = ''
  try {
    const next = await examDetail(examId.value)
    if (next.exam_id !== examId.value) throw Error('检查编号不符，请重新打开。')
    if (isCurrent(token)) {
      order.value = next
      examCallReady.value = visible
      if (next.status === 'PUBLISHED' || next.status === 'REVIEWED') markViewed('exam:' + next.exam_id)
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '检查详情加载失败，请刷新。'
  } finally {
    if (!isCurrent(token)) order.value = undefined
    busy.value = false
    if (visible) schedulePoll()
  }
}
const refresh = () => request()

function pollDelay() {
  const current = order.value
  if (!current || isHistoricalReceipt.value) return 0
  if (current.status === 'UNPAID' && !current.order_no) return 3000
  if (current.billing_status === 'PAYING' || current.billing_status === 'REFUNDING') return 3000
  if (['PAID', 'ACCEPTED', 'PERFORMED', 'PUBLISHED'].includes(current.status)) return 10000
  return 0
}

function schedulePoll() {
  clearTimeout(timer)
  timer = undefined
  const delay = pollDelay()
  if (!delay || !visible) return
  timer = setTimeout(() => {
    timer = undefined
    if (visible) void refresh()
  }, delay)
}

onLoad(async (query) => {
  if (USE_UNIFIED_GATEWAY && query?.examId) {
    examId.value = String(query.examId)
    return
  }
  const id = parseCareId(query?.id)
  if (!id) return uni.showToast({ title: '报告不存在', icon: 'none' })
  try {
    report.value = await getExaminationDetail(id)
  } catch (e) {
    showError(e)
  }
})
function stop() {
  visible = false
  examCallReady.value = false
  clearTimeout(timer)
  timer = undefined
}
onShow(() => {
  stop()
  if (!examId.value) return
  visible = true
  void refresh()
})
onHide(stop)
onUnload(stop)
</script>

<style scoped>
.exam-line { display:flex; justify-content:space-between; align-items:center; }
.refresh { margin:0; color:var(--yn-teal-text); background:white; border:1rpx solid var(--yn-line); border-radius:6rpx; }
.value-text, .report-text, .error { display:block; margin-top:14rpx; overflow-wrap:anywhere; white-space:pre-wrap; font-size:26rpx; line-height:1.6; }
.error { color:#ad3221; }
.report-text { border-top:1rpx solid var(--yn-line); padding-top:18rpx; }

.interpret-button { margin-top: 20rpx; border-radius: 4rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-size: 25rpx; font-weight: 700; }
.called-card { margin-top: 16rpx; padding: 20rpx; border: 1rpx solid #d6b36a; border-radius: 8rpx; background: #fff8e7; }
.called-title { display: block; color: #8a5a12; font-size: 28rpx; font-weight: 700; }
.journey-button { margin-top: 16rpx; border-radius: 8rpx; background: #477F6B; color: #fff; font-size: 25rpx; font-weight: 700; }
.billing-link { display: block; padding: 20rpx 24rpx; text-align: center; }
.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx; background: var(--yn-canvas); color: var(--yn-ink); }
.hero { padding: 0 0 20rpx; border-bottom: 2rpx solid var(--yn-line); background: transparent; color: var(--yn-ink); }
.tag, .title, .sub { display: block; }
.tag { color: var(--yn-muted); font-size: 18rpx; letter-spacing: 2rpx; }
.title { margin: 8rpx 0; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); color: var(--yn-ink); font-size: 34rpx; font-weight: 750; }
.sub { color: var(--yn-muted); font-size: 22rpx; line-height: 1.6; }
.sub-row { display: flex; flex-wrap: wrap; gap: 6rpx 14rpx; }
.base-card, .section { margin-top: 16rpx; padding: 22rpx; border: 1rpx solid var(--yn-line); background: var(--yn-paper); }
.base-card { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; }
.base-card view { position: relative; text-align: center; }
.base-card view + view::before { position: absolute; top: 8rpx; bottom: 8rpx; left: 0; width: 1rpx; background: var(--yn-line); content: ''; }
.base-card text, .base-card b { display: block; }
.base-card text { color: var(--yn-muted); font-size: 19rpx; }
.base-card b { margin-top: 7rpx; color: var(--yn-ink); font-size: 21rpx; font-weight: 650; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 18rpx; }
.section-title { display: block; padding-left: 11rpx; border-left: 6rpx solid var(--yn-teal-mark); color: var(--yn-ink); font-size: 28rpx; font-weight: 750; }
.count-pill { flex-shrink: 0; padding: 5rpx 13rpx; border-radius: 999rpx; background: #E6F0EA; color: #396753; font-size: 21rpx; font-weight: 650; }
.result-table { margin-top: 20rpx; border: 1rpx solid #DFE6E1; border-radius: 10rpx; overflow: hidden; }
.result-columns { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1.3fr); gap: 16rpx; padding: 0 17rpx; }
.result-header { align-items: center; min-height: 56rpx; background: #F0F5F2; color: #4D6257; font-size: 22rpx; font-weight: 650; }
.result-header text { display: block; }
.result-header text + text { text-align: right; }
.result-row { align-items: center; min-height: 112rpx; padding-top: 14rpx; padding-bottom: 14rpx; box-sizing: border-box; border-top: 1rpx solid #E2E7E3; }
.result-name, .result-measurement { min-width: 0; }
.indicator-name, .indicator-code { display: block; }
.indicator-name { color: #202621; font-size: 26rpx; font-weight: 650; line-height: 1.4; overflow-wrap: anywhere; }
.indicator-code { margin-top: 4rpx; color: #67756D; font-size: 21rpx; line-height: 1.4; overflow-wrap: anywhere; }
.result-measurement { display: flex; flex-direction: column; align-items: flex-end; gap: 7rpx; text-align: right; }
.result-value, .result-reference { display: block; max-width: 100%; line-height: 1.45; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.result-value { color: #202621; font-size: 27rpx; font-weight: 750; }
.result-reference { color: #536158; font-size: 23rpx; text-align: right; }
.result-status { align-self: flex-end; max-width: 100%; padding: 3rpx 12rpx; border-radius: 999rpx; background: #E8F2EC; color: #35634F; font-size: 20rpx; font-weight: 650; line-height: 1.4; overflow-wrap: anywhere; }
.result-value.high { color: #AE3832; }
.result-status.high { background: #FCECE9; color: #AE3832; }
.result-value.low { color: #2D5E83; }
.result-status.low { background: #EAF2F8; color: #2D5E83; }
.empty-result { margin-top: 18rpx; padding: 30rpx 20rpx; border: 1rpx solid var(--yn-line); background: var(--yn-paper); text-align: center; }
.empty-result text, .empty-result b { display: block; }
.empty-result text { color: var(--yn-ink); font-size: 26rpx; font-weight: 700; }
.empty-result b { margin-top: 8rpx; color: var(--yn-muted); font-size: 21rpx; font-weight: 400; }
.bottom-space { height: 36rpx; }
/* PUMCH visual treatment */
.page { background: #F7F8F7; color: #202621; }
.hero { border-bottom-color: #D5DAD6; }
.tag, .sub, .base-card text { color: #4D5751; }
.title, .section-title { border-left-color: #477F6B; color: #202621; }
.title { font-size: 38rpx; }
.base-card, .section, .empty-result { border-color: #D5DAD6; border-radius: 10rpx; background: #fff; box-shadow: none; }
.base-card view + view::before { background: #D5DAD6; }
.base-card b { color: #202621; }
.empty-result text { color: #202621; }
.empty-result b { color: #4D5751; }
.interpret-button { border-radius: 8rpx; background: #477F6B; }
</style>
