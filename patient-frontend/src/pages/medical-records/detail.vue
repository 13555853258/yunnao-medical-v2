<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view v-if="loading" class="state">正在加载病历…</view>
    <view v-else-if="errorMessage" class="state">
      <text>{{ errorMessage }}</text>
      <button v-if="recordId" class="retry-button" @tap="load">重新加载</button>
    </view>

    <template v-else-if="record || consultation">
      <view class="heading">
        <text class="title">{{ consultation ? consultation.diagnosis || '问诊记录' : record?.diagnosis || '门诊病历' }}</text>
        <text class="status" :class="{ demo: visit?.demo }">{{ consultation ? gatewayRecordStateLabel(consultation.final_state) : visit ? outpatientStatus(visit) : '已归档' }}</text>
      </view>

      <view class="record-info">
        <view class="info-row">
          <text class="info-label">{{ consultation ? '问诊编号' : '病历编号' }}</text>
          <text>{{ consultation ? consultation.session_id : USE_UNIFIED_GATEWAY ? recordId : `MR${String(recordId).padStart(6, '0')}` }}</text>
        </view>
        <view v-if="appointmentId" class="info-row">
          <text class="info-label">预约编号</text>
          <text>{{ appointmentId }}</text>
        </view>
        <view class="info-row">
          <text class="info-label">接诊医生</text>
          <text>{{ consultation?.doctor_name || record?.doctorName || (consultation?.consult_mode === 'AI' ? 'AI 问诊' : '未记录') }}</text>
        </view>
        <view v-if="record" class="info-row">
          <text class="info-label">{{ appointmentId ? '签署时间' : '记录日期' }}</text>
          <text>{{ record.createTime?.slice(0, appointmentId ? 16 : 10).replace('T', ' ') || '未记录' }}</text>
        </view>
      </view>

      <view v-if="sections.length || !messages.length" class="sections">
        <view v-for="section in sections" :key="section.title" class="section">
          <text class="section-title">{{ section.title }}</text>
          <text class="section-body">{{ section.content }}</text>
        </view>
        <view v-if="!sections.length" class="section section-empty">暂无病历正文</view>
      </view>
      <RecordPrescription v-if="visit?.prescription && !visit.demo" :prescription="visit.prescription" :encounter-id="visit.id" />
      <RecordPrescription v-else-if="consultation?.prescription" :prescription="consultation.prescription" />
      <view v-if="messages.length" class="sections">
        <view class="section">
          <text class="section-title">问诊对话</text>
          <view v-for="message in messages" :key="`${message.turn_no}-${message.role}`" class="consultation-message">
            <text class="message-role">{{ messageRoles[message.role] }}</text>
            <text v-if="message.content" class="section-body">{{ message.content }}</text>
            <text v-if="message.media_ids?.length" class="message-attachments">图片附件 {{ message.media_ids.length }} 张</text>
          </view>
        </view>
      </view>
      <view class="bottom-space"></view>
    </template>
  </scroll-view>
</template>

<script setup lang="ts">
import RecordPrescription from '@/components/RecordPrescription.vue'
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { gatewayRecordStateLabel, getGatewayRecordDetail } from '@/api/gateway-records'
import type { GatewayRecordDetail } from '@/api/gateway-records'
import { getOutpatientRecord, outpatientStatus, type OutpatientRecord } from '@/api/gateway-visit-records'
import { getMedicalRecordDetail } from '@/api/patient'
import type { MedicalRecord } from '@/types/api'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

const recordId = ref<number | string>()
const record = ref<Partial<MedicalRecord>>()
const outpatient = ref(false)
const visit = ref<OutpatientRecord>()
const appointmentId = computed(() => !visit.value?.demo && visit.value?.appointment_id)
const consultation = ref<GatewayRecordDetail>()
const loading = ref(false)
const errorMessage = ref('')

const messageRoles: Record<string, string> = { patient: '患者', assistant: '问诊回复', exam_upload: '检查回传' }
const messages = computed(() => (consultation.value?.messages ?? []).filter(message =>
  Object.prototype.hasOwnProperty.call(messageRoles, message.role)
    && (message.content?.trim() || message.media_ids?.length),
))
const sections = computed(() => {
  const examAdvice = consultation.value?.exam_advice
  const entries = consultation.value ? [
    { title: '医嘱', content: consultation.value.advice },
    { title: '初步判断', content: examAdvice?.preliminary_judgment },
    { title: '建议检查', content: examAdvice?.suggested_exams?.join('、') },
    { title: '检查说明', content: examAdvice?.advice },
  ] : [
    { title: '主诉', content: record.value?.chiefComplaint },
    { title: '现病史', content: record.value?.presentIllness },
    { title: '既往史', content: record.value?.pastHistory },
    { title: '体格检查', content: record.value?.physicalExamination },
    { title: appointmentId.value ? '医嘱' : '治疗建议', content: record.value?.treatment },
  ]
  return entries.filter(section => section.content?.trim())
})

async function load() {
  if (loading.value || !recordId.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    if (typeof recordId.value === 'string' && outpatient.value) {
      const item = await getOutpatientRecord(recordId.value)
      visit.value = item
      record.value = {
        diagnosis: item.diagnosis, doctorName: item.doctor_name, chiefComplaint: item.chief_complaint,
        presentIllness: item.present_illness, pastHistory: item.past_history, physicalExamination: item.physical_examination,
        treatment: item.treatment,
        createTime: item.created_at_ms > 0 ? new Date(item.created_at_ms + 8 * 3600000).toISOString() : undefined,
      }
    } else if (typeof recordId.value === 'string') {
      consultation.value = await getGatewayRecordDetail(recordId.value)
    } else {
      record.value = await getMedicalRecordDetail(recordId.value)
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载病历失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

onLoad(query => {
  if (USE_UNIFIED_GATEWAY) {
    outpatient.value = query?.type === 'outpatient'
    if (!query?.id) {
      errorMessage.value = '问诊编号无效，请返回列表重新选择。'
      return
    }
    try {
      recordId.value = decodeURIComponent(query.id)
    } catch {
      errorMessage.value = '问诊编号无效，请返回列表重新选择。'
      return
    }
  } else {
    const id = Number(query?.id)
    if (!Number.isSafeInteger(id) || id <= 0) {
      errorMessage.value = '病历编号无效，请返回列表重新选择。'
      return
    }
    recordId.value = id
  }
  void load()
})
</script>

<style scoped>
.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx 0; background: var(--yn-hover); color: var(--yn-ink); }
.heading { display: flex; align-items: flex-start; gap: 16rpx; padding: 4rpx 0 22rpx; border-bottom: 2rpx solid var(--yn-line); }
.title { display: block; flex: 1; min-width: 0; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); font-size: 36rpx; font-weight: 750; line-height: 1.35; overflow-wrap: anywhere; }
.status { flex: none; padding: 6rpx 11rpx; border-radius: 4rpx; background: var(--yn-teal-light); color: var(--yn-teal-mark); font-size: 22rpx; font-weight: 650; }
.status.demo { color: #825813; background: #FFF4DC; }
.record-info, .sections, .state { margin-top: 18rpx; padding: 0 22rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); }
.info-row { overflow-wrap: anywhere; display: flex; align-items: baseline; justify-content: space-between; gap: 16rpx; padding: 17rpx 0; border-bottom: 1rpx solid var(--yn-line); font-size: 25rpx; text-align: right; }
.info-label { flex: none; color: var(--yn-muted); }
.section { padding: 22rpx 0; border-bottom: 1rpx solid var(--yn-line); }
.info-row:last-child, .section:last-child { border-bottom: 0; }
.section-title { display: block; margin-bottom: 8rpx; color: var(--yn-teal-mark); font-size: 26rpx; font-weight: 750; }
.section-body { display: block; font-size: 28rpx; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.consultation-message { padding: 14rpx 0; }
.consultation-message + .consultation-message { border-top: 1rpx solid var(--yn-line); }
.message-role, .message-attachments { display: block; color: var(--yn-muted); font-size: 23rpx; line-height: 1.5; }
.section-empty, .state { padding-block: 32rpx; color: var(--yn-muted); font-size: 26rpx; text-align: center; }
.retry-button { margin-top: 20rpx; border: 1rpx solid var(--yn-teal-mark); border-radius: 8rpx; background: var(--yn-paper); color: var(--yn-teal-mark); font-size: 26rpx; }
.retry-button::after { border: 0; }
.bottom-space { height: calc(38rpx + env(safe-area-inset-bottom)); }
</style>
