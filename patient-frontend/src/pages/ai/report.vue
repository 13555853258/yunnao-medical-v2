<template>
  <view class="page">
    <view class="hero">
      <text class="title">{{ USE_UNIFIED_GATEWAY ? '检验报告解读' : 'AI检验报告自动解读' }}</text>
      <text class="sub">{{ USE_UNIFIED_GATEWAY ? '选择已完成的检查或检验报告，查看已提供的解读。' : '选择一份已完成的检查/检验报告，AI 会标注异常指标、解释含义并给出复查建议。' }}</text>
    </view>

    <view class="card report-picker">
      <view class="picker-head">
        <view>
          <text class="picker-title">选择我的报告</text>
        </view>
        <text class="picker-count">{{ reports.length }} 份</text>
      </view>
      <text class="picker-tip">{{ USE_UNIFIED_GATEWAY ? '点击已完成的报告查看解读。' : '点击“已完成”的报告进入 AI 解读详情；未完成的检查需要检验科录入结果后才能解读。' }}</text>

      <view v-if="loading" class="list-state">正在加载我的检查报告...</view>
      <view
        v-for="item in reports"
        :key="item.id"
        class="report-item"
        :class="{ disabled: item.status !== '已完成' }"
        @tap="openInterpretation(item)"
      >
        <view class="report-icon"><image class="care-icon" :src="item.type === '检验' ? '/static/icons/care/flask.svg' : '/static/icons/care/scan.svg'" mode="aspectFit" aria-hidden="true" /></view>
        <view class="report-main">
          <view class="report-top">
            <text class="report-name">{{ cleanReportName(item.itemName) }}</text>
            <text class="report-status" :class="{ done: item.status === '已完成' }">{{ item.status || '待检查' }}</text>
          </view>
          <view class="report-meta"><text>{{ item.type || '检查检验' }}</text><text>{{ item.doctorName || '开单医生' }}</text></view>
          <view class="report-time"><text>{{ formatTime(item.completeTime || item.createTime) }}</text><text>{{ formatCareId(item.id, 'EX') }}</text></view>
        </view>
        <text class="report-arrow">{{ item.status === '已完成' ? '查看解读' : '待出报告' }}</text>
      </view>

      <view v-if="!loading && !reports.length" class="list-state">
        暂无检查检验记录。医生开立检查、检验科录入结果后，这里会显示您的报告。
      </view>
    </view>

  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { formatCareId, getPatientExaminations, type CareExamination } from '@/api/gateway-care'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

const reports = ref<CareExamination[]>([])
const loading = ref(false)

onLoad(loadReports)

async function loadReports() {
  if (!uni.getStorageSync(PATIENT_TOKEN_KEY)) {
    return uni.showToast({ title: '请先登录', icon: 'none' })
  }
  loading.value = true
  try {
    const page = await getPatientExaminations({ page: 1, size: 30 })
    reports.value = page.content || []
  } catch (error) {
    showError(error)
  } finally {
    loading.value = false
  }
}

function openInterpretation(item: CareExamination) {
  if (item.status !== '已完成') {
    return uni.showToast({ title: '报告完成后才能 AI 解读', icon: 'none' })
  }
  const reportName = encodeURIComponent(cleanReportName(item.itemName))
  uni.navigateTo({ url: `/pages/ai/report-detail?examinationId=${encodeURIComponent(item.id)}&reportName=${reportName}` })
}

function cleanReportName(name?: string) {
  return (name || '检查项目').replace(/^AI演示[·・\s-]*/, '')
}

function formatTime(value?: string) {
  if (!value) return '时间待完善'
  return value.replace('T', ' ').slice(0, 16)
}
</script>

<style scoped>
.page{min-height:100vh;background:var(--yn-canvas);padding:28rpx;color:var(--yn-teal-ink)}.hero{padding:34rpx;border-radius:34rpx;background:var(--yn-teal);color:var(--yn-teal-ink);box-shadow:none}.tag,.title,.sub{display:block}.tag{font-size:20rpx;letter-spacing:3rpx;opacity:.72}.title{font-size:42rpx;font-weight:800;margin:12rpx 0}.sub{font-size:25rpx;line-height:1.7;opacity:.88}.care-icon{width:30rpx;height:30rpx;display:block}.card{margin-top:24rpx;background:var(--yn-paper);border-radius:30rpx;box-shadow:var(--yn-edge)}.report-picker{padding:26rpx}.picker-head{display:flex;align-items:center;justify-content:space-between}.picker-head>view{display:flex;flex-direction:column}.picker-tag{font-size:18rpx;letter-spacing:2rpx;color:var(--yn-teal-text)}.picker-title{font-size:31rpx;font-weight:850;margin-top:6rpx}.picker-count{padding:8rpx 14rpx;border-radius:16rpx;background:var(--yn-teal-light);color:var(--yn-teal-text);font-size:20rpx}.picker-tip{display:block;margin:14rpx 0 20rpx;color:var(--yn-muted);font-size:21rpx;line-height:1.6}.report-item{display:flex;align-items:center;gap:15rpx;margin-top:14rpx;padding:20rpx;border:2rpx solid var(--yn-line);border-radius:22rpx;background:var(--yn-paper)}.report-item:active{transform:scale(.99);background:var(--yn-hover)}.report-item.disabled{opacity:.58}.report-icon{width:58rpx;height:58rpx;flex:none;border-radius:18rpx;background:var(--yn-teal-strong);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center;font-size:24rpx;font-weight:850}.report-main{flex:1;min-width:0}.report-top{display:flex;align-items:center;justify-content:space-between;gap:12rpx}.report-name{font-size:26rpx;font-weight:850;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.report-status{padding:5rpx 10rpx;border-radius:12rpx;background:var(--yn-neutral);color:var(--yn-muted);font-size:18rpx}.report-status.done{background:var(--yn-teal-light);color:var(--yn-teal-ink)}.report-meta,.report-time{display:flex;flex-wrap:wrap;gap:6rpx 14rpx}.report-meta{margin-top:8rpx;font-size:22rpx;color:var(--yn-muted)}.report-time{margin-top:7rpx;font-size:19rpx;color:var(--yn-muted)}.report-arrow{flex:none;color:var(--yn-teal-text);font-size:21rpx;font-weight:750}.report-item.disabled .report-arrow{font-size:18rpx;color:var(--yn-muted)}.list-state{padding:30rpx 12rpx;text-align:center;color:var(--yn-muted);font-size:22rpx;line-height:1.6}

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

</style>
