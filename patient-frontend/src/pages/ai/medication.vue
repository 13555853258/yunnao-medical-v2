<template>
  <view class="page">
    <view class="hero">
      <text class="title">{{ USE_UNIFIED_GATEWAY ? '用药指导' : 'AI个性化用药指导' }}</text>
      <text class="sub">先选择一张已发药处方，再进入专属说明单查看服用时间、饮食禁忌和风险提醒。</text>
    </view>

    <view class="card prescription-picker">
      <view class="picker-head">
        <view>
          <text class="picker-title">选择我的处方</text>
        </view>
        <text class="picker-count">{{ prescriptions.length }} 张</text>
      </view>
      <text class="picker-tip">点击已发药处方，查看对应用药说明。</text>

      <view v-if="listLoading" class="list-state">正在加载我的处方...</view>
      <view
        v-for="item in prescriptions"
        :key="item.id"
        class="prescription-item"
        :class="{ disabled: item.status !== '已发药' }"
        @tap="openGuide(item)"
      >
        <view class="rx-icon"><image class="care-icon" src="/static/icons/care/clipboard-pill.svg" mode="aspectFit" aria-hidden="true" /></view>
        <view class="rx-main">
          <view class="rx-top">
            <text class="rx-doctor">{{ item.doctorName || '医生处方' }}</text>
            <text class="rx-status" :class="{ ready: item.status === '已发药' }">{{ item.status || '待处理' }}</text>
          </view>
          <text class="rx-drugs">{{ prescriptionMedicineNames(item) }}</text>
          <text class="rx-meta">{{ formatDate(item.createTime) }}　{{ formatCareId(item.id, 'RX') }}{{ item.demo ? '（演示数据）' : '' }}</text>
        </view>
        <text class="rx-arrow">{{ item.status === '已发药' ? '查看说明' : '待发药' }}</text>
      </view>

      <view v-if="!listLoading && !prescriptions.length" class="list-state">
        暂无处方记录，请完成就诊并由医生开具处方后查看。
      </view>
    </view>

    <view class="hint-card">
      <view class="hint-icon"><image class="care-icon" src="/static/icons/care/pill.svg" mode="aspectFit" aria-hidden="true" /></view>
      <view>
        <text class="hint-title">为什么只能选择已发药处方？</text>
        <text class="hint-text">{{ USE_UNIFIED_GATEWAY ? '可查看已发药处方随附的用药说明。' : '用药指导会结合药房最终发出的药品生成，避免医生刚开方但药房还未确认时信息不准确。' }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { formatCareId, getPatientPrescriptions, type CarePrescription } from '@/api/gateway-care'
import type { PrescriptionDrug } from '@/types/api'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

const prescriptions = ref<CarePrescription[]>([])
const listLoading = ref(false)

onLoad(loadPrescriptions)

async function loadPrescriptions() {
  if (!uni.getStorageSync(PATIENT_TOKEN_KEY)) {
    return uni.showToast({ title: '请先登录', icon: 'none' })
  }
  listLoading.value = true
  try {
    const page = await getPatientPrescriptions({ page: 1, size: 20 })
    prescriptions.value = page.content || []
  } catch (error) {
    showError(error)
  } finally {
    listLoading.value = false
  }
}

function openGuide(item: CarePrescription) {
  if (item.status !== '已发药') {
    return uni.showToast({ title: '药房发药后即可生成用药指导', icon: 'none' })
  }
  uni.navigateTo({ url: `/pages/ai/medication-detail?prescriptionId=${encodeURIComponent(item.id)}` })
}

function prescriptionMedicineNames(item: CarePrescription) {
  try {
    const drugs = JSON.parse(item.drugs || '[]') as PrescriptionDrug[]
    return drugs.map(drug => drug.name).filter(Boolean).join('、') || '药品明细待完善'
  } catch {
    return item.drugs || '药品明细待完善'
  }
}

function formatDate(value?: string) {
  if (!value) return '开方日期待完善'
  return value.replace('T', ' ').slice(0, 10)
}
</script>

<style scoped>
.page{min-height:100vh;background:var(--yn-canvas);padding:28rpx 28rpx 70rpx;color:var(--yn-teal-ink)}.care-icon{width:30rpx;height:30rpx;display:block}
.hero{padding:36rpx;border-radius:34rpx;background:var(--yn-teal);color:var(--yn-teal-ink);box-shadow:none}
.tag,.title,.sub{display:block}.tag{font-size:19rpx;letter-spacing:3rpx;opacity:.72}.title{font-size:40rpx;font-weight:800;margin:12rpx 0}.sub{font-size:24rpx;line-height:1.7;opacity:.88}
.card,.hint-card{margin-top:22rpx;background:var(--yn-paper);border-radius:30rpx;box-shadow:var(--yn-edge)}
.prescription-picker{padding:26rpx}.picker-head{display:flex;align-items:center;justify-content:space-between}.picker-head>view{display:flex;flex-direction:column}.picker-tag{font-size:18rpx;letter-spacing:2rpx;color:var(--yn-teal-ink)}.picker-title{font-size:31rpx;font-weight:850;margin-top:6rpx}.picker-count{padding:8rpx 14rpx;border-radius:16rpx;background:var(--yn-neutral);color:var(--yn-teal-ink);font-size:20rpx}.picker-tip{display:block;margin:14rpx 0 20rpx;color:var(--yn-muted);font-size:21rpx;line-height:1.6}
.prescription-item{display:flex;align-items:center;gap:15rpx;margin-top:14rpx;padding:20rpx;border:2rpx solid var(--yn-line);border-radius:22rpx;background:var(--yn-paper)}.prescription-item:active{transform:scale(.99);background:var(--yn-hover)}.prescription-item.disabled{opacity:.62}.rx-icon{width:58rpx;height:58rpx;flex:none;border-radius:18rpx;background:var(--yn-teal-strong);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center;font-size:21rpx;font-weight:850}.rx-main{flex:1;min-width:0}.rx-top{display:flex;align-items:center;justify-content:space-between;gap:12rpx}.rx-doctor{font-size:25rpx;font-weight:800}.rx-status{padding:5rpx 10rpx;border-radius:12rpx;background:var(--yn-neutral);color:var(--yn-muted);font-size:18rpx}.rx-status.ready{background:var(--yn-teal-light);color:var(--yn-teal-ink)}.rx-drugs{display:block;margin-top:8rpx;font-size:22rpx;color:var(--yn-teal-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rx-meta{display:block;margin-top:7rpx;font-size:19rpx;color:var(--yn-muted)}.rx-arrow{flex:none;color:var(--yn-teal-ink);font-size:21rpx;font-weight:750}.prescription-item.disabled .rx-arrow{font-size:18rpx;color:var(--yn-muted)}.list-state{padding:28rpx 12rpx;text-align:center;color:var(--yn-muted);font-size:22rpx;line-height:1.6}
.hint-card{display:flex;gap:18rpx;padding:24rpx;background:var(--yn-teal-light)}.hint-icon{width:58rpx;height:58rpx;flex:none;border-radius:18rpx;background:var(--yn-teal-strong);color:var(--yn-muted);display:flex;align-items:center;justify-content:center;font-size:21rpx;font-weight:850}.hint-title,.hint-text{display:block}.hint-title{font-size:25rpx;font-weight:850}.hint-text{margin-top:8rpx;color:var(--yn-muted);font-size:21rpx;line-height:1.65}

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
