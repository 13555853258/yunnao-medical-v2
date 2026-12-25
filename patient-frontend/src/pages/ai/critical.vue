<template>
  <view class="page">
    <view class="hero">
      <text class="title">{{ USE_UNIFIED_GATEWAY ? '危急值提醒' : 'AI危急值智能预警' }}</text>
      <text class="sub">{{ USE_UNIFIED_GATEWAY ? '查看检验预警记录和处理状态。' : '查看检验结果中的危急值提醒和处理进展。' }}</text>
    </view>

    <view class="overview">
      <view><text class="num">{{ warnings.length }}</text><text>预警记录</text></view>
      <view><text class="num danger">{{ pendingCount }}</text><text>待完成处置</text></view>
      <view><text class="num safe">{{ processedCount }}</text><text>已完成处理</text></view>
    </view>

    <view v-if="loading" class="state">正在加载危急值记录...</view>
    <view v-for="item in warnings" :key="item.id" class="warning-item">
      <view class="item-head">
        <view class="alarm"><image class="care-icon" src="/static/icons/care/alert-triangle.svg" mode="aspectFit" aria-hidden="true" /></view>
        <view class="head-main">
          <text class="warning-title">{{ criticalTitle(item.criticalItems) }}</text>
          <text class="warning-time">{{ formatTime(item.createTime) }}{{ item.demo ? '（样例提醒）' : '' }}</text>
        </view>
        <text class="status" :class="item.status">{{ statusText(item.status) }}</text>
      </view>
      <view class="info-row"><text>报告编号</text><text>{{ formatCareId(item.examinationId, 'EX') }}</text></view>
      <view class="critical-detail">{{ item.criticalItems || '检验结果达到危急值范围，请尽快联系医生。' }}</view>
      <view class="info-row"><text>开单医生</text><text>{{ doctorDisplayName(item.doctorName) }}</text></view>
      <view class="info-row"><text>检验科处置</text><text class="urgent">{{ item.labRemark || (USE_UNIFIED_GATEWAY ? '暂无处置信息' : '已标记加急复核') }}</text></view>
      <view v-if="item.doctorRemark" class="doctor-note">
        <text>医生处理意见</text><text>{{ item.doctorRemark }}</text>
      </view>
      <button class="report-btn" @tap="goReport(item.examinationId)">查看对应检验报告</button>
    </view>

    <view v-if="!loading && !warnings.length" class="empty">
      <view class="empty-icon"><image class="care-icon" src="/static/icons/care/shield-check.svg" mode="aspectFit" aria-hidden="true" /></view>
      <text class="empty-title">{{ USE_UNIFIED_GATEWAY ? '暂无危急值记录' : '暂未发现危急值' }}</text>
      <text v-if="!USE_UNIFIED_GATEWAY" class="empty-text">系统会持续监控您的检验结果，出现高风险指标时将在这里提醒。</text>
    </view>

    <view class="tips">
      <text>紧急提醒</text>
      <text>若出现胸痛、呼吸困难、意识不清、大量出血等情况，请立即拨打急救电话或前往急诊。</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app'
import { formatCareId, getPatientCriticalWarnings, type CareCriticalValue, type CareId } from '@/api/gateway-care'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

const warnings = ref<CareCriticalValue[]>([])
const loading = ref(false)
const pendingCount = computed(() => warnings.value.filter(x => x.status !== 'processed').length)
const processedCount = computed(() => warnings.value.filter(x => x.status === 'processed').length)

onLoad(loadData)
onPullDownRefresh(async () => { await loadData(); uni.stopPullDownRefresh() })

async function loadData() {
  loading.value = true
  try {
    const page = await getPatientCriticalWarnings({ page: 1, size: 30 })
    warnings.value = page.content || []
  } catch (error) {
    showError(error)
  } finally {
    loading.value = false
  }
}
function statusText(status?: string) {
  return ({ pending: '待医生确认', confirmed: '医生已确认', processed: '已处理' } as Record<string, string>)[status || ''] || '预警中'
}
function criticalTitle(value?: string) {
  const text = value?.trim()
  return text ? text.split(/[，,；;]/)[0] : '发现危急指标'
}
function doctorDisplayName(value?: string) {
  const name = value?.trim().replace(/医生$/, '')
  return name ? `${name}医生` : '开单医生信息待同步'
}
function formatTime(value?: string) {
  return value ? value.replace('T', ' ').slice(0, 16) : '--'
}
function goReport(id: CareId) {
  if (typeof id === 'number' && id <= 0) return
  uni.navigateTo({ url: `/pages/reports/detail?id=${encodeURIComponent(id)}` })
}
</script>

<style scoped>
.page{min-height:100vh;background:var(--yn-canvas);padding:28rpx;color:var(--yn-teal-ink)}.hero{padding:34rpx;border-radius:34rpx;background:linear-gradient(135deg,#8b2732,#ef6b5b);color:#fff;box-shadow:0 16rpx 36rpx rgba(177,59,54,.18)}.tag,.title,.sub{display:block}.tag{font-size:19rpx;letter-spacing:3rpx;opacity:.75}.title{font-size:41rpx;font-weight:850;margin:12rpx 0}.sub{font-size:24rpx;line-height:1.7;opacity:.9}.care-icon{width:30rpx;height:30rpx;display:block}.overview{display:grid;grid-template-columns:repeat(3,1fr);gap:12rpx;margin-top:22rpx}.overview>view{padding:22rpx 8rpx;border-radius:22rpx;background:var(--yn-paper);text-align:center;box-shadow:none}.overview text{display:block;font-size:19rpx;color:var(--yn-muted)}.overview .num{margin-bottom:5rpx;font-size:33rpx;font-weight:850;color:var(--yn-teal-ink)}.overview .danger{color:#e4564c}.overview .safe{color:var(--yn-teal-ink)}.warning-item,.empty,.state,.tips{margin-top:22rpx;border-radius:28rpx;background:var(--yn-paper);box-shadow:none}.warning-item{padding:25rpx;border-left:7rpx solid #ef6559}.item-head{display:flex;align-items:flex-start;gap:15rpx}.alarm{width:52rpx;height:52rpx;flex:none;border-radius:17rpx;background:#ffebe8;color:#e34e43;display:flex;align-items:center;justify-content:center;font-size:28rpx;font-weight:900}.head-main{flex:1;min-width:0}.warning-title,.warning-time{display:block}.warning-title{font-size:25rpx;font-weight:850;line-height:1.55}.warning-time{margin-top:6rpx;color:var(--yn-muted);font-size:19rpx}.status{flex:none;padding:7rpx 12rpx;border-radius:14rpx;background:var(--yn-hover);color:var(--yn-teal-text);font-size:18rpx}.status.confirmed{background:var(--yn-teal-light);color:var(--yn-teal-text)}.status.processed{background:var(--yn-teal-light);color:var(--yn-teal-ink)}.info-row{display:flex;justify-content:space-between;gap:25rpx;padding:18rpx 0;border-bottom:1rpx solid var(--yn-line);font-size:22rpx}.info-row text:first-child{color:var(--yn-muted)}.info-row text:last-child{text-align:right}.urgent{color:#df5448!important}.doctor-note{margin-top:17rpx;padding:18rpx;border-radius:18rpx;background:var(--yn-hover)}.doctor-note text{display:block}.doctor-note text:first-child{font-size:20rpx;font-weight:800;color:var(--yn-muted)}.doctor-note text:last-child{margin-top:7rpx;font-size:22rpx;line-height:1.6}.report-btn{margin-top:18rpx;background:var(--yn-hover);color:var(--yn-teal-ink);border-radius:18rpx;font-size:23rpx;font-weight:800}.empty,.state{padding:45rpx 25rpx;text-align:center;color:var(--yn-muted)}.empty-icon{width:78rpx;height:78rpx;margin:auto;border-radius:26rpx;background:var(--yn-teal-light);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center;font-size:38rpx}.empty-title,.empty-text{display:block}.empty-title{margin-top:14rpx;font-size:29rpx;font-weight:850;color:var(--yn-teal-ink)}.empty-text{margin-top:9rpx;font-size:22rpx;line-height:1.7}.tips{padding:24rpx;background:var(--yn-hover)}.tips text{display:block}.tips text:first-child{font-size:26rpx;font-weight:850;color:var(--yn-teal-text)}.tips text:last-child{margin-top:8rpx;font-size:22rpx;color:var(--yn-teal-text);line-height:1.7}
.empty-icon .care-icon { width: 38rpx; height: 38rpx; }
.critical-detail{margin:18rpx 0 2rpx;padding:18rpx 20rpx;border-radius:18rpx;background:#fff3f0;color:#b7433b;font-size:22rpx;font-weight:700;line-height:1.65}

/* PUMCH mini-program visual alignment */
.page { color: var(--yn-ink); background: var(--yn-canvas); }
.hero, .top-card, .intro {
  color: var(--yn-ink);
  background: #fff !important;
  border: 1rpx solid var(--yn-line);
  border-radius: 12rpx;
  box-shadow: none;
}
.title, .heading, .section-title, .sheet-title, .picker-title, .block-title,
.summary-title, .group-title, .task-title, .plan-name, .medicine-name,
.patient-name, .empty-title, .slot-name, .warning-title {
  color: var(--yn-ink);
}
.eyebrow, .tag, .section-tag, .section-index, .picker-tag, .section-label {
  color: var(--yn-teal-mark);
}
.card, .guide, .result, .result-card, .section, .flow-card, .topic,
.warning-item, .empty, .state, .tips, .loading-card, .empty-card,
.medicine-card, .prescription-picker, .hint-card, .receipt, .options,
.composer, .ai-note, .summary-card, .block, .task-group, .task-card,
.plan-card, .doctor-note, .quick, .recommend {
  border: 1rpx solid var(--yn-line);
  border-radius: 12rpx;
  box-shadow: none;
}
button { border-radius: 6rpx; }
input, textarea {
  border: 1rpx solid #CFD8D2;
  border-radius: 6rpx;
  background: #fff;
  color: var(--yn-ink);
}
.primary, .send, .submit, .print-button, .confirm, .report-btn {
  border: 1rpx solid var(--yn-accent);
  border-radius: 6rpx;
  background: var(--yn-accent) !important;
  color: var(--yn-accent-ink) !important;
}
.secondary, .manual, .back-button, .action, .quick {
  border: 1rpx solid var(--yn-teal-mark);
  border-radius: 6rpx;
  background: #fff !important;
  color: var(--yn-teal-mark) !important;
}
.ai .bubble, .bubble, .related text, .doctor-note, .summary-card, .block,
.hint-card, .form-guide, .usage-box, .missed, .result-actions {
  border: 1rpx solid var(--yn-line);
  border-radius: 10rpx;
  background: #fff;
  color: var(--yn-ink);
}
.user .bubble, .bubble.patient {
  border-color: #A9CDB8;
  background: #EAF3ED;
  color: var(--yn-ink);
}
.slot, .task-card, .plan-card, .prescription-item, .report-item,
.indicator-item, .medicine-card, .topic {
  border: 1rpx solid var(--yn-line);
  border-radius: 8rpx;
  background: #fff;
}
.slot.selected, .options text.active {
  border-color: var(--yn-teal-mark);
  background: var(--yn-teal-mark);
  color: #fff;
}
.slot.selected .slot-name, .slot.selected .remaining {
  color: #fff;
}
.status.confirmed, .status.processed, .rx-status.ready, .report-status.done,
.result-badge, .period-filter.active {
  border-color: var(--yn-teal-mark);
  background: var(--yn-teal-mark);
  color: #fff;
}
.progress i { background: var(--yn-teal-mark); }
.composer {
  border-top: 1rpx solid var(--yn-line);
  border-radius: 10rpx 10rpx 0 0;
  box-shadow: none;
}
.empty-icon, .loading-icon, .report-icon, .rx-icon, .medicine-no,
.group-icon, .plan-icon, .summary-icon, .hint-icon, .advice-icon,
.alarm, .patient-avatar {
  border-radius: 50%;
}
.info-row, .meta-line, .advice-row, .confirm-row, .sheet-head {
  border-color: var(--yn-line);
}

.hero { background: #9F3838 !important; color: #fff !important; border-color: #9F3838; }
.hero .title, .hero .sub, .hero .tag { color: #fff; }

/* PUMCH visual treatment. Keeps page structure and content intact. */
.page {
  --yn-canvas: #FFFFFF;
  --yn-paper: #FFFFFF;
  --yn-ink: #202621;
  --yn-muted: #4D5751;
  --yn-subtle: #4D5751;
  --yn-line: #D5DAD6;
  --yn-rail: #EEF0EE;
  --yn-neutral: #F2F4F2;
  --yn-hover: #F7F8F7;
  --yn-teal-light: #E8F2EC;
  --yn-teal: #477F6B;
  --yn-teal-strong: #E8F2EC;
  --yn-teal-border: #D5DAD6;
  --yn-teal-mark: #477F6B;
  --yn-teal-ink: #202621;
  --yn-teal-text: #477F6B;
  --yn-focus: #477F6B;
  --yn-accent: #477F6B;
  --yn-accent-hover: #3B6F5D;
  --yn-accent-ink: #FFFFFF;
  --yn-radius-card: 8rpx;
  --yn-radius-dialog: 10rpx;
  --yn-edge: inset 0 0 0 1rpx #D5DAD6;
  --yn-floating-shadow: none;
  color: #202621;
  background: #FFFFFF;
}

.hero, .top-card, .intro {
  color: #202621;
  background: #FFFFFF;
  border: 1rpx solid #D5DAD6;
  border-radius: 12rpx;
  box-shadow: none;
}

.title, .heading, .section-title, .sheet-title, .picker-title,
.block-title, .summary-title, .group-title, .task-title, .plan-name,
.medicine-name, .patient-name, .empty-title, .slot-name, .warning-title {
  color: #202621;
}

.sub, .answer, .desc, .section-desc, .task-sub, .task-purpose,
.plan-meta, .plan-tip, .report-time, .picker-tip, .muted, .subheading {
  color: #4D5751;
}

.eyebrow, .tag, .section-tag, .section-index, .picker-tag, .section-label {
  color: #477F6B;
}

.card, .guide, .result, .result-card, .section, .flow-card, .topic,
.empty, .state, .tips, .loading-card, .empty-card, .medicine-card,
.prescription-picker, .hint-card, .receipt, .options, .composer,
.ai-note, .summary-card, .block, .task-group, .task-card, .plan-card,
.doctor-note, .quick, .recommend, .overview > view, .report-picker {
  border-color: #D5DAD6;
  border-radius: 12rpx;
  box-shadow: none;
}

input, textarea {
  border-color: #D5DAD6;
  border-radius: 10rpx;
  background: #FFFFFF;
  color: #202621;
}

button {
  border-radius: 10rpx;
}

.primary, .send, .submit, .print-button, .confirm, .report-btn {
  border-color: #477F6B;
  border-radius: 10rpx;
  background: #477F6B !important;
  color: #FFFFFF !important;
}

.secondary, .manual, .back-button, .action, .quick {
  border-color: #477F6B;
  border-radius: 10rpx;
  background: #FFFFFF !important;
  color: #477F6B !important;
}

.ai .bubble, .bubble, .related text, .doctor-note, .summary-card,
.block, .hint-card, .form-guide, .usage-box, .missed, .result-actions {
  border-color: #D5DAD6;
  border-radius: 10rpx;
  background: #FFFFFF;
  color: #202621;
}

.user .bubble, .bubble.patient {
  border-color: #B8D8C6;
  background: #E8F2EC;
  color: #202621;
}

.slot, .task-card, .plan-card, .prescription-item, .report-item,
.indicator-item, .medicine-card, .topic {
  border-color: #D5DAD6;
  border-radius: 10rpx;
  background: #FFFFFF;
}

.slot.selected, .options text.active, .status.confirmed, .status.processed,
.rx-status.ready, .report-status.done, .result-badge, .period-filter.active {
  border-color: #477F6B;
  background: #477F6B;
  color: #FFFFFF;
}

.slot.selected .slot-name, .slot.selected .remaining {
  color: #FFFFFF;
}

.progress i {
  background: #477F6B;
}

.composer {
  border-color: #D5DAD6;
  border-radius: 10rpx 10rpx 0 0;
  box-shadow: none;
}

.info-row, .meta-line, .advice-row, .confirm-row, .sheet-head {
  border-color: #D5DAD6;
}

/* Preserve urgent and abnormal state colors. */
.result-card.danger {
  border-color: #E8B2AA;
  background: #FFF2F0;
}

.hero {
  border-color: #9F3838;
  background: #9F3838 !important;
  color: #FFFFFF !important;
}
.hero .title, .hero .sub, .hero .tag {
  color: #FFFFFF;
}

</style>
