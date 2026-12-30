<template>
  <view class="page">
    <view v-if="loading" class="loading-card">
      <view class="loading-icon"><image class="care-icon" src="/static/icons/care/pill.svg" mode="aspectFit" aria-hidden="true" /></view>
      <text class="loading-title">{{ USE_UNIFIED_GATEWAY ? '正在加载用药说明…' : '正在生成个性化用药说明…' }}</text>
      <text v-if="!USE_UNIFIED_GATEWAY" class="loading-text">正在结合处方、患者资料和诊断信息分析，请稍等。</text>
    </view>

    <view v-else-if="guide" class="guide">
      <view class="sheet-head">
        <view>
          <text class="sheet-title">个性化用药说明单</text>
          <text class="sheet-number">处方编号：{{ formatCareId(guide.prescriptionId, 'RX') }}</text>
        </view>
        <view class="status-wrap">
          <text class="ai-live" :class="{ fallback: !USE_UNIFIED_GATEWAY && !guide.aiGenerated }">{{ USE_UNIFIED_GATEWAY ? (guide.demo ? '样例说明' : '随处方提供') : (guide.source || 'AI实时生成') }}</text>
          <text class="status">{{ guide.prescriptionStatus || '已生成' }}</text>
        </view>
      </view>

      <view class="patient-card">
        <view class="patient-main">
          <view class="patient-avatar"><image class="avatar-symbol" src="/static/teammate/icons/line-icon-020.svg" mode="aspectFit" aria-hidden="true" /></view>
          <view>
            <text class="patient-name">{{ guide.patientName || '患者' }}</text>
            <text class="patient-sub">{{ guide.patientGender || '性别未填' }}，{{ guide.patientAge || '年龄未填' }}岁</text>
          </view>
        </view>
        <view class="meta-line"><text>临床诊断</text><b>{{ guide.diagnosis || '未填写' }}</b></view>
        <view class="meta-line"><text>过敏史</text><b>{{ guide.allergyHistory || '未记录' }}</b></view>
        <view class="meta-line"><text>开方医生</text><b>{{ guide.doctorName || '未填写' }}</b></view>
      </view>

      <view class="section-head">
        <view><text class="section-index">01</text><text class="section-title">处方药品与服法</text></view>
        <text class="count">共 {{ guide.medications.length }} 种</text>
      </view>

      <view v-for="(medicine, index) in guide.medications" :key="`${medicine.name}-${index}`" class="medicine-card">
        <view class="medicine-head">
          <view class="medicine-no">{{ index + 1 }}</view>
          <view class="medicine-info">
            <text class="medicine-name">{{ medicine.name }}</text>
            <text class="medicine-spec">{{ medicine.specification }}　{{ medicine.quantity }}{{ medicine.unit }}</text>
          </view>
        </view>

        <view class="usage-box">
          <text class="usage-label">医生用法</text>
          <text class="usage-value">{{ medicine.usage }}</text>
        </view>

        <view class="advice-row time">
          <view class="advice-icon"><image class="care-icon" src="/static/icons/care/clock.svg" mode="aspectFit" aria-hidden="true" /></view>
          <view><text class="advice-title">服用时间</text><text class="advice-text">{{ medicine.takingTime }}</text></view>
        </view>
        <view class="advice-row food">
          <view class="advice-icon"><image class="care-icon" src="/static/icons/care/food-restriction.svg" mode="aspectFit" aria-hidden="true" /></view>
          <view><text class="advice-title">饮食禁忌</text><text class="advice-text">{{ medicine.dietRestrictions }}</text></view>
        </view>
        <view class="advice-row warning">
          <view class="advice-icon"><image class="care-icon" src="/static/icons/care/alert-triangle.svg" mode="aspectFit" aria-hidden="true" /></view>
          <view><text class="advice-title">常见不良反应</text><text class="advice-text">{{ medicine.adverseReactions }}</text></view>
        </view>
        <view class="advice-row note">
          <view class="advice-icon"><image class="care-icon" src="/static/icons/care/note.svg" mode="aspectFit" aria-hidden="true" /></view>
          <view><text class="advice-title">重要注意事项</text><text class="advice-text">{{ medicine.precautions }}</text></view>
        </view>
        <view class="missed"><b>漏服处理</b><text>{{ medicine.missedDose }}</text></view>
      </view>

      <view class="section-head">
        <view><text class="section-index">02</text><text class="section-title">总体健康提醒</text></view>
      </view>
      <view class="summary-card">
        <view v-for="(advice, index) in guide.generalAdvice" :key="advice" class="summary-item">
          <text>{{ index + 1 }}</text><b>{{ advice }}</b>
        </view>
        <view class="follow-up"><text>复诊提醒</text><b>{{ guide.followUpAdvice }}</b></view>
      </view>

      <view class="ai-note">
        <view class="ai-note-icon"><image class="care-icon" src="/static/icons/care/info-circle.svg" mode="aspectFit" aria-hidden="true" /></view>
        <view><b>{{ USE_UNIFIED_GATEWAY ? '用药说明' : '智能生成说明' }}</b><p>{{ USE_UNIFIED_GATEWAY ? '实际用药请以处方和药师交代为准。' : '内容结合患者资料和处方生成，实际用药请以医生处方及药师交代为准。' }}</p></view>
      </view>

      <view class="bottom-actions">
        <button class="secondary" @tap="backToList">重新选择处方</button>
        <button class="print-button" @tap="openPrint">
          生成打印单
          <text>已打印 {{ guide.printCount || 0 }} 次</text>
        </button>
      </view>
    </view>

    <view v-else class="empty-card">
      <view class="empty-icon"><image class="care-icon" src="/static/icons/care/alert-triangle.svg" mode="aspectFit" aria-hidden="true" /></view>
      <text class="empty-title">没有生成用药指导</text>
      <text class="empty-text">请返回选择一张已发药处方后重试。</text>
      <button class="back-button" @tap="backToList">返回选择处方</button>
    </view>

    <view v-if="printPreview && guide" class="print-mask">
      <view class="print-sheet">
        <view class="print-brand"><text>云脑诊疗</text><b>患者用药指导单</b></view>
        <text class="print-code">处方 {{ formatCareId(guide.prescriptionId, 'RX') }}{{ guide.demo ? '（样例说明）' : '' }}</text>
        <view class="print-patient">{{ guide.patientName }}　{{ guide.patientGender }}　{{ guide.patientAge }}岁</view>
        <view v-for="(medicine, index) in guide.medications" :key="index" class="print-medicine">
          <b>{{ index + 1 }}. {{ medicine.name }}（{{ medicine.specification }}）</b>
          <text>用法：{{ medicine.usage }}</text>
          <text>时间：{{ medicine.takingTime }}</text>
          <text>禁忌：{{ medicine.dietRestrictions }}</text>
          <text>注意：{{ medicine.precautions }}</text>
        </view>
        <text class="print-footer">{{ USE_UNIFIED_GATEWAY ? '实际用药请以医生处方和药师交代为准。' : '本说明由 AI 辅助生成，请以医嘱为准。' }}</text>
        <view class="print-actions">
          <button @tap="printPreview = false">返回查看</button>
          <button class="confirm" :loading="printing" @tap="confirmPrint">确认打印</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { formatCareId, generateMedicationGuide, markMedicationGuidePrinted, parseCareId, type CareId, type CareMedicationGuide } from '@/api/gateway-care'
import { showError } from '@/utils/request'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

const guide = ref<CareMedicationGuide | null>(null)
const loading = ref(false)
const printing = ref(false)
const printPreview = ref(false)

onLoad((query) => {
  const prescriptionId = parseCareId(query?.prescriptionId)
  if (!prescriptionId) {
    uni.showToast({ title: '处方信息不存在', icon: 'none' })
    return
  }
  loadGuide(prescriptionId)
})

async function loadGuide(prescriptionId: CareId) {
  loading.value = true
  uni.showLoading({ title: USE_UNIFIED_GATEWAY ? '加载用药说明…' : 'AI正在生成…' })
  try {
    guide.value = await generateMedicationGuide(prescriptionId)
  } catch (error) {
    showError(error)
  } finally {
    uni.hideLoading()
    loading.value = false
  }
}

function openPrint() {
  printPreview.value = true
}

async function confirmPrint() {
  const current = guide.value
  if (!current || printing.value) return
  printing.value = true
  try {
    current.printCount = await markMedicationGuidePrinted(current)
    printPreview.value = false
    uni.showToast({ title: '打印任务已生成', icon: 'success' })
  } catch (error) {
    showError(error)
  } finally {
    printing.value = false
  }
}

function backToList() {
  uni.navigateBack()
}
</script>

<style scoped>
.page{min-height:100vh;background:var(--yn-canvas);padding:28rpx 28rpx 70rpx;color:var(--yn-teal-ink)}.guide,.loading-card,.empty-card{background:var(--yn-paper);border-radius:30rpx;box-shadow:var(--yn-edge)}.guide{padding:28rpx}.loading-card,.empty-card{padding:56rpx 32rpx;text-align:center}.loading-icon,.empty-icon{width:86rpx;height:86rpx;margin:0 auto 20rpx;border-radius:28rpx;background:var(--yn-teal-light);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center;font-size:30rpx;font-weight:850}.care-icon{width:30rpx;height:30rpx;display:block}.loading-icon .care-icon,.empty-icon .care-icon{width:38rpx;height:38rpx}.loading-title,.loading-text,.empty-title,.empty-text{display:block}.loading-title,.empty-title{font-size:31rpx;font-weight:850}.loading-text,.empty-text{margin-top:12rpx;color:var(--yn-muted);font-size:22rpx;line-height:1.7}.back-button{margin-top:28rpx;background:var(--yn-teal-light);color:var(--yn-teal-ink);border-radius:20rpx;font-size:25rpx}
.sheet-head{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:24rpx;border-bottom:2rpx solid var(--yn-line)}.sheet-eyebrow,.sheet-title,.sheet-number{display:block}.sheet-eyebrow{font-size:18rpx;color:var(--yn-muted);letter-spacing:2rpx}.sheet-title{font-size:34rpx;font-weight:850;margin:8rpx 0}.sheet-number{font-size:21rpx;color:var(--yn-muted)}.status-wrap{display:flex;flex-direction:column;align-items:flex-end;gap:9rpx}.ai-live{padding:8rpx 13rpx;background:var(--yn-teal-light);color:var(--yn-teal-text);border-radius:15rpx;font-size:18rpx;font-weight:700}.ai-live.fallback{background:#fff3df;color:#b7772c}.status{padding:10rpx 16rpx;background:var(--yn-teal-light);color:var(--yn-teal-ink);border-radius:18rpx;font-size:21rpx}
.patient-card{margin-top:22rpx;background:var(--yn-teal-light);border:2rpx solid var(--yn-teal-border);border-radius:24rpx;padding:22rpx}.patient-main{display:flex;align-items:center;margin-bottom:18rpx}.patient-avatar{width:72rpx;height:72rpx;border-radius:22rpx;background:var(--yn-teal);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center;font-size:30rpx;font-weight:800;margin-right:18rpx}.patient-name,.patient-sub{display:block}.patient-name{font-size:29rpx;font-weight:800}.patient-sub{font-size:22rpx;color:var(--yn-muted);margin-top:5rpx}.meta-line{display:flex;justify-content:space-between;gap:20rpx;padding:14rpx 0;border-top:2rpx solid var(--yn-teal-border);font-size:22rpx}.meta-line text{color:var(--yn-muted)}.meta-line b{font-weight:650;text-align:right}
.section-head{display:flex;align-items:center;justify-content:space-between;margin:34rpx 0 18rpx}.section-head>view{display:flex;align-items:center;gap:12rpx}.section-index{font-size:19rpx;color:var(--yn-teal-ink);font-weight:800}.section-title{font-size:29rpx;font-weight:850}.count{font-size:21rpx;color:var(--yn-muted)}.medicine-card{margin-bottom:20rpx;padding:24rpx;background:var(--yn-paper);border:2rpx solid var(--yn-line);border-radius:26rpx;box-shadow:none}.medicine-head{display:flex;align-items:center}.medicine-no{width:54rpx;height:54rpx;border-radius:17rpx;background:var(--yn-teal-strong);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center;font-weight:800;margin-right:16rpx}.medicine-info{flex:1}.medicine-name,.medicine-spec{display:block}.medicine-name{font-size:30rpx;font-weight:850}.medicine-spec{font-size:21rpx;color:var(--yn-muted);margin-top:6rpx}.usage-box{margin:20rpx 0;padding:18rpx;background:var(--yn-neutral);border-radius:18rpx}.usage-label,.usage-value{display:block}.usage-label{font-size:19rpx;color:var(--yn-teal-ink);font-weight:750}.usage-value{font-size:25rpx;font-weight:750;margin-top:7rpx}
.advice-row{display:flex;gap:14rpx;padding:18rpx 0;border-bottom:2rpx solid var(--yn-line)}.advice-icon{flex:none;width:44rpx;height:44rpx;border-radius:14rpx;display:flex;align-items:center;justify-content:center;font-size:20rpx;font-weight:850}.advice-row>view:last-child{flex:1}.time .advice-icon{background:var(--yn-teal-light);color:var(--yn-teal-text)}.food .advice-icon{background:var(--yn-teal-light);color:var(--yn-teal-text)}.warning .advice-icon{background:#ffebe9;color:#d65c55}.note .advice-icon{background:var(--yn-neutral);color:var(--yn-muted)}.advice-title,.advice-text{display:block}.advice-title{font-size:23rpx;font-weight:800}.advice-text{font-size:22rpx;color:var(--yn-muted);line-height:1.65;margin-top:5rpx}.missed{margin-top:18rpx;padding:16rpx;background:var(--yn-hover);border-radius:16rpx}.missed b,.missed text{display:block}.missed b{font-size:21rpx;color:var(--yn-teal-text)}.missed text{font-size:21rpx;color:var(--yn-muted);line-height:1.55;margin-top:5rpx}
.summary-card{padding:22rpx;background:var(--yn-hover);border-radius:24rpx}.summary-item{display:flex;gap:14rpx;align-items:flex-start;padding:12rpx 0}.summary-item text{width:34rpx;height:34rpx;flex:none;border-radius:50%;background:var(--yn-teal-strong);color:var(--yn-teal-ink);text-align:center;line-height:34rpx;font-size:18rpx}.summary-item b{font-size:22rpx;line-height:1.6;font-weight:600}.follow-up{margin-top:12rpx;padding:18rpx;background:var(--yn-paper);border-radius:18rpx}.follow-up text,.follow-up b{display:block}.follow-up text{font-size:20rpx;color:var(--yn-teal-text);font-weight:800}.follow-up b{font-size:22rpx;line-height:1.6;margin-top:6rpx}.ai-note{display:flex;gap:14rpx;margin-top:20rpx;padding:18rpx;background:var(--yn-hover);border-radius:20rpx}.ai-note-icon{width:48rpx;height:48rpx;flex:none;border-radius:15rpx;background:var(--yn-teal-strong);display:flex;align-items:center;justify-content:center}.ai-note b,.ai-note p{display:block;margin:0}.ai-note b{font-size:22rpx}.ai-note p{font-size:20rpx;color:var(--yn-muted);line-height:1.5;margin-top:5rpx}
.bottom-actions{display:flex;gap:16rpx;margin-top:26rpx}.bottom-actions button{height:78rpx;line-height:78rpx;border-radius:22rpx;font-size:24rpx;font-weight:800}.secondary{width:220rpx;background:var(--yn-neutral);color:var(--yn-teal-ink)}.print-button{flex:1;background:var(--yn-accent);color:var(--yn-accent-ink)}.print-button text{margin-left:10rpx;font-size:18rpx;opacity:.78}
.print-mask{position:fixed;inset:0;z-index:99;background:var(--yn-overlay);padding:50rpx 26rpx;overflow-y:auto}.print-sheet{background:var(--yn-paper);border-radius:12rpx;padding:32rpx;color:var(--yn-ink);box-shadow:var(--yn-edge)}.print-brand{text-align:center;border-bottom:3rpx solid var(--yn-teal-mark);padding-bottom:18rpx}.print-brand text,.print-brand b{display:block}.print-brand text{font-size:22rpx;letter-spacing:4rpx}.print-brand b{font-size:34rpx;margin-top:8rpx}.print-code{display:block;text-align:center;font-size:20rpx;color:var(--yn-muted);margin:14rpx}.print-patient{padding:14rpx;border-top:2rpx solid var(--yn-teal-border);border-bottom:2rpx solid var(--yn-teal-border);font-size:22rpx}.print-medicine{padding:18rpx 0;border-bottom:2rpx dashed var(--yn-teal-mark)}.print-medicine b,.print-medicine text{display:block}.print-medicine b{font-size:24rpx}.print-medicine text{font-size:20rpx;line-height:1.55;margin-top:6rpx}.print-footer{display:block;font-size:18rpx;color:var(--yn-muted);text-align:center;margin:22rpx 0}.print-actions{display:flex;gap:16rpx}.print-actions button{flex:1;font-size:23rpx;border-radius:18rpx}.print-actions .confirm{background:var(--yn-accent);color:var(--yn-accent-ink)}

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
