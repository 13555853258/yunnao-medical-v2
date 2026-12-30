<template>
  <view class="page">
    <view v-if="loading" class="loading-card">
      <view class="loading-icon"><image class="care-icon" src="/static/icons/care/flask.svg" mode="aspectFit" aria-hidden="true" /></view>
      <text class="loading-title">{{ USE_UNIFIED_GATEWAY ? '正在加载报告解读…' : '正在解读报告…' }}</text>
      <text v-if="!USE_UNIFIED_GATEWAY" class="loading-text">AI 正在分析指标异常、临床意义和复查建议。</text>
    </view>

    <view v-else-if="report" class="result">
      <view class="sheet-head">
        <view>
          <text class="title">{{ displayReportName }}报告解读</text>
          <text class="number">检查编号：{{ reportIdLabel }}</text>
        </view>
        <text class="status">{{ report.demo ? '样例解读' : USE_UNIFIED_GATEWAY ? '已提供解读' : 'AI已解读' }}</text>
      </view>

      <view class="summary-card danger">
        <view class="summary-icon"><image class="care-icon" src="/static/icons/care/alert-triangle.svg" mode="aspectFit" aria-hidden="true" /></view>
        <view class="summary-content">
          <text class="summary-title">异常指标</text>
          <view v-if="abnormalIndicators.length" class="indicator-list">
            <view v-for="(item, index) in abnormalIndicators" :key="`${item.name}-${index}`" class="indicator-item">
              <view class="indicator-head">
                <text class="indicator-name">{{ item.name }}</text>
                <text class="indicator-status" :class="statusClass(item.status)">{{ displayStatus(item.status) }}</text>
              </view>
              <view class="indicator-data">
                <text class="indicator-value">{{ item.value }} {{ item.unit }}</text>
                <text class="indicator-reference">参考范围：{{ item.reference }}</text>
              </view>
            </view>
          </view>
          <text v-else class="summary-text">{{ abnormalFallback }}</text>
        </view>
      </view>

      <view class="block">
        <text class="block-title">通俗解读</text>
        <text class="block-text">{{ report.interpretationPatient || '暂无解读说明' }}</text>
      </view>

      <view class="block advice">
        <text class="block-title">就医建议</text>
        <text class="block-text">{{ report.suggestions || '请咨询开单医生' }}</text>
      </view>

      <view class="block mint">
        <text class="block-title">复查提醒</text>
        <text class="block-text">{{ report.reviewReminder || '暂无复查提醒' }}</text>
      </view>

      <view class="ai-note">
        <view class="ai-note-icon"><image class="care-icon" src="/static/icons/care/info-circle.svg" mode="aspectFit" aria-hidden="true" /></view>
        <view>
          <b>辅助说明</b>
          <p>{{ USE_UNIFIED_GATEWAY ? '请由医生结合就诊情况确认检验结果。' : 'AI 解读用于帮助理解报告，不能替代医生诊断。若症状明显或指标异常，请及时复诊。' }}</p>
        </view>
      </view>

      <button class="primary" @tap="goBack">返回选择报告</button>
    </view>

    <view v-else class="empty-card">
      <view class="empty-icon"><image class="care-icon" src="/static/icons/care/alert-triangle.svg" mode="aspectFit" aria-hidden="true" /></view>
      <text class="empty-title">没有找到报告解读</text>
      <text class="empty-text">请返回选择一份已完成的检查/检验报告。</text>
      <button class="primary" @tap="goBack">返回选择报告</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { formatCareId, getPatientInterpretation, parseCareId, type CareId, type CareInterpretation } from '@/api/gateway-care'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

const examinationId = ref<CareId>()
const reportName = ref('检验')
const report = ref<CareInterpretation | null>(null)
const loading = ref(false)
const reportIdLabel = computed(() => {
  const id = report.value?.examinationId ?? examinationId.value
  return id === undefined ? '—' : formatCareId(id, 'EX')
})
interface AbnormalIndicator {
  name: string
  value: string
  unit?: string
  reference?: string
  status?: string
}

const abnormalIndicators = computed<AbnormalIndicator[]>(() => {
  const source = report.value?.abnormalItems
  if (Array.isArray(source)) return source as AbnormalIndicator[]
  if (typeof source !== 'string' || !source.trim()) return []
  try {
    const parsed = JSON.parse(source)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
})

const displayReportName = computed(() => {
  return report.value?.itemName || reportName.value
})

const abnormalFallback = computed(() => {
  const source = report.value?.abnormalItems
  if (!source) return '暂无明显异常指标'
  if (typeof source === 'string' && !source.trim().startsWith('[')) return source
  return '暂无明显异常指标'
})

function displayStatus(status?: string) {
  if (!status) return '异常'
  return status.replace('升高', '偏高').replace('降低', '偏低')
}

function statusClass(status?: string) {
  return status?.includes('低') || status?.includes('降') ? 'low' : 'high'
}

onLoad((query) => {
  const id = parseCareId(query?.examinationId)
  if (!id) {
    uni.showToast({ title: '报告信息不存在', icon: 'none' })
    return
  }
  examinationId.value = id
  if (query?.reportName) {
    reportName.value = decodeURIComponent(String(query.reportName)).replace(/^AI演示[·・\s-]*/, '')
  }
  loadReport(id)
})

async function loadReport(id: CareId) {
  loading.value = true
  uni.showLoading({ title: USE_UNIFIED_GATEWAY ? '加载报告解读…' : 'AI正在解读…' })
  try {
    report.value = await getPatientInterpretation(id)
  } catch (error) {
    showError(error)
    report.value = null
  } finally {
    uni.hideLoading()
    loading.value = false
  }
}

function goBack() {
  uni.navigateBack()
}
</script>

<style scoped>
.page{min-height:100vh;background:var(--yn-canvas);padding:28rpx;color:var(--yn-teal-ink)}.result,.loading-card,.empty-card{background:var(--yn-paper);border-radius:30rpx;box-shadow:var(--yn-edge)}.result{padding:28rpx}.loading-card,.empty-card{padding:58rpx 34rpx;text-align:center}.loading-icon,.empty-icon{width:86rpx;height:86rpx;margin:0 auto 20rpx;border-radius:28rpx;background:var(--yn-teal-light);color:var(--yn-teal-text);display:flex;align-items:center;justify-content:center;font-size:30rpx;font-weight:850}.care-icon{width:30rpx;height:30rpx;display:block}.loading-icon .care-icon,.empty-icon .care-icon{width:38rpx;height:38rpx}.loading-title,.loading-text,.empty-title,.empty-text{display:block}.loading-title,.empty-title{font-size:31rpx;font-weight:850}.loading-text,.empty-text{margin-top:12rpx;color:var(--yn-muted);font-size:22rpx;line-height:1.7}.sheet-head{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:24rpx;border-bottom:2rpx solid var(--yn-line)}.eyebrow,.title,.number{display:block}.eyebrow{font-size:18rpx;color:var(--yn-muted);letter-spacing:2rpx}.title{font-size:36rpx;font-weight:850;margin:8rpx 0}.number{font-size:21rpx;color:var(--yn-muted)}.status{padding:10rpx 16rpx;background:var(--yn-teal-light);color:var(--yn-teal-text);border-radius:18rpx;font-size:21rpx}.summary-card{display:flex;gap:18rpx;margin-top:24rpx;padding:24rpx;border-radius:24rpx;background:var(--yn-hover)}.summary-icon{width:56rpx;height:56rpx;flex:none;border-radius:18rpx;background:var(--yn-teal-strong);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center;font-size:26rpx;font-weight:850}.summary-content{flex:1;min-width:0}.summary-title,.summary-text{display:block}.summary-title{font-size:28rpx;font-weight:850}.summary-text{margin-top:8rpx;font-size:24rpx;line-height:1.7;color:var(--yn-muted)}.indicator-list{margin-top:16rpx}.indicator-item{padding:18rpx;background:var(--yn-paper);border:1rpx solid var(--yn-teal-border);border-radius:18rpx}.indicator-item+.indicator-item{margin-top:12rpx}.indicator-head,.indicator-data{display:flex;justify-content:space-between;align-items:center;gap:12rpx}.indicator-name{font-size:25rpx;font-weight:800;color:var(--yn-teal-ink)}.indicator-status{flex:none;padding:6rpx 13rpx;border-radius:14rpx;font-size:20rpx;font-weight:800;background:#fff0ed;color:#e2584d}.indicator-status.low{background:#eaf4ff;color:#3983ba}.indicator-value{font-size:25rpx;font-weight:800;color:var(--yn-teal-text)}.indicator-reference{font-size:20rpx;color:var(--yn-muted);text-align:right}.indicator-data{margin-top:12rpx}.block{margin-top:20rpx;padding:24rpx;border-radius:24rpx;background:var(--yn-hover)}.block.advice{background:var(--yn-hover)}.block.mint{background:var(--yn-neutral)}.block-title{display:block;font-size:29rpx;font-weight:850;margin-bottom:12rpx}.block-text{display:block;font-size:25rpx;line-height:1.85;color:var(--yn-muted)}.ai-note{display:flex;gap:14rpx;margin-top:22rpx;padding:18rpx;background:var(--yn-hover);border-radius:20rpx}.ai-note-icon{width:48rpx;height:48rpx;flex:none;border-radius:15rpx;background:var(--yn-teal-strong);display:flex;align-items:center;justify-content:center}.ai-note b,.ai-note p{display:block;margin:0}.ai-note b{font-size:22rpx}.ai-note p{font-size:20rpx;color:var(--yn-muted);line-height:1.5;margin-top:5rpx}.primary{margin-top:26rpx;background:var(--yn-teal-light);color:var(--yn-teal-ink);border-radius:22rpx;font-size:26rpx;font-weight:800}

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
