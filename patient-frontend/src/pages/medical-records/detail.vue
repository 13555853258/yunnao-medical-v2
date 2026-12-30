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

      <view v-if="linkedPreAdmission" class="admission-notice">
        <view class="admission-main">
          <text class="admission-title">{{ admissionNoticeTitle }}</text>
          <text class="admission-meta">预入院号 {{ linkedPreAdmission.pre_admission_no }} · {{ preAdmissionStatus }}</text>
        </view>
        <navigator class="admission-link" url="/pages/inpatient/index">查看住院服务 ›</navigator>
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

      <navigator v-if="followUpDate" class="resume-link" url="/pages/ai/followup">随访计划　{{ followUpDate }} ›</navigator>
      <navigator v-if="origin" class="origin" :url="recordDetailUrl(origin, 'consult')">查看转诊前的 AI 问诊记录 ›</navigator>
      <navigator v-if="consultation && canResumeConsult(consultation.final_state)" class="resume-link" :url="resumeConsultUrl(consultation.session_id)">继续问诊</navigator>
      <ConsultStructuredCard v-if="summary" :summary="summary" :ai="consultation?.consult_mode === 'AI'" />
      <view v-if="sections.length || (!messages.length && !summary)" class="sections">
        <view v-for="section in sections" :key="section.title" class="section">
          <text class="section-title">{{ section.title }}</text>
          <text class="section-body">{{ section.content }}</text>
        </view>
        <view v-if="!sections.length" class="section section-empty">暂无病历正文</view>
      </view>
      <RecordPrescription v-if="visit?.prescription && !visit.demo" :key="visit.prescription.prescription_id" :prescription="visit.prescription" :encounter-id="visit.id" />
      <RecordPrescription v-else-if="consultation?.prescription" :prescription="consultation.prescription" />
      <PrescriptionHistory v-if="visit?.prescription_history?.length" :history="visit.prescription_history" />
      <view v-if="messages.length" class="sections">
        <view class="section">
          <text class="section-title">问诊对话</text>
          <view v-for="message in messages" :key="`${message.turn_no}-${message.role}`" class="consultation-message">
            <text class="message-role">{{ messageRoles[message.role] }}</text>
            <text v-if="message.content" class="section-body">{{ message.content }}</text>
            <ConsultImages v-if="message.media_ids?.length" :ids="message.media_ids" />
          </view>
        </view>
      </view>
      <view class="bottom-space"></view>
    </template>
  </scroll-view>
</template>

<script setup lang="ts">
import { markViewed } from '@/utils/timeline-notices'
import RecordPrescription from '@/components/RecordPrescription.vue'
import PrescriptionHistory from '@/components/PrescriptionHistory.vue'
import ConsultStructuredCard from '@/components/ConsultStructuredCard.vue'
import ConsultImages from '@/components/ConsultImages.vue'
import { computed, ref } from 'vue'
import { getActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { consultOrigin } from '@/utils/consult-links'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { gatewayRecordStateLabel, getGatewayRecordDetail, canResumeConsult, resumeConsultUrl, patientTranscript } from '@/api/gateway-records'
import type { GatewayRecordDetail } from '@/api/gateway-records'
import { getOutpatientRecord, outpatientStatus, recordDetailUrl, type OutpatientRecord } from '@/api/gateway-visit-records'
import { getInpatientPortal, type InpatientPreAdmission } from '@/api/gateway-inpatient'
import { IN_PRE_ADMISSION_STATUS_LABELS } from '@/utils/inpatient-display'
import { getMedicalRecordDetail } from '@/api/patient'
import type { MedicalRecord } from '@/types/api'
import { USE_UNIFIED_GATEWAY, PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'

const owner = USE_UNIFIED_GATEWAY && uni.getStorageSync(PATIENT_TOKEN_KEY)
const recordId = ref<number | string>()
const record = ref<Partial<MedicalRecord>>()
const outpatient = ref(false)
const visit = ref<OutpatientRecord>()
const linkedPreAdmission = ref<InpatientPreAdmission>()
const admissionNoticeTitle = computed(() => {
  const current = linkedPreAdmission.value
  return current && (current.encounter_no || String(current.status || '').toUpperCase() === 'ADMITTED')
    ? '已办理入院' : '已登记住院'
})
const preAdmissionStatus = computed(() => {
  const status = linkedPreAdmission.value?.status || ''
  return IN_PRE_ADMISSION_STATUS_LABELS[status.toUpperCase()] || status || '状态未记录'
})
const followUpDate = computed(() => {
  const due = visit.value?.follow_up_due_at_ms
  return due ? new Date(due + 8 * 3600000).toISOString().slice(0, 10) : ''
})
const appointmentId = computed(() => !visit.value?.demo && visit.value?.appointment_id)
const consultation = ref<GatewayRecordDetail>()
const pinia = getActivePinia()
const origin = computed(() => pinia && consultation.value?.consult_mode === 'HUMAN'
  ? consultOrigin(useAuthStore(pinia).gatewayProfile?.patient_id, consultation.value.session_id)
  : '')
const loading = ref(false)
const errorMessage = ref('')
let admissionRevision = 0

function resetAdmissionNotice() {
  admissionRevision++
  linkedPreAdmission.value = undefined
}

async function loadAdmissionNotice(item: OutpatientRecord) {
  const revision = ++admissionRevision
  linkedPreAdmission.value = undefined
  if (item.demo) return
  const token = USE_UNIFIED_GATEWAY ? uni.getStorageSync(PATIENT_TOKEN_KEY) : ''
  try {
    const result = await getInpatientPortal()
    if (revision !== admissionRevision) return
    if (USE_UNIFIED_GATEWAY && uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) return
    if (visit.value?.id !== item.id) return
    const preAdmissions = Array.isArray(result?.portal?.pre_admissions) ? result.portal.pre_admissions : []
    const encounterId = String(item.id || '').trim()
    const matched = preAdmissions.find(entry => entry &&
      String(entry.source_encounter_id || '').trim() === encounterId &&
      !['CANCELLED', 'EXPIRED'].includes(String(entry.status || '').toUpperCase()))
    if (matched) linkedPreAdmission.value = matched
  } catch {
    // The inpatient portal is optional here; keep the medical record usable when it fails.
  }
}

const messageRoles: Record<string, string> = { patient: '患者', assistant: '问诊回复', exam_upload: '检查回传' }
const summary = computed(() => {
  const detail = consultation.value
  if (detail?.final_state === 'S4_COMPLETED' && !detail.prescription && detail.diagnosis && detail.advice) {
    return { diagnosis: detail.diagnosis, advice: detail.advice }
  }
})
const messages = computed(() => {
  const rows = consultation.value ? patientTranscript(consultation.value) : []
  const last = rows[rows.length - 1]
  if (summary.value && last?.role === 'assistant' &&
      last.content === [summary.value.diagnosis, summary.value.advice].join('\n')) return rows.slice(0, -1)
  return rows
})
const sections = computed(() => {
  const examAdvice = consultation.value?.exam_advice
  const entries = consultation.value ? [
    { title: '医嘱', content: summary.value ? undefined : consultation.value.advice },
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
      if (owner && uni.getStorageSync(PATIENT_TOKEN_KEY) === owner && !item.demo && item.appointment_id) {
        markViewed('visit:' + item.id)
      }
      visit.value = item
      record.value = {
        diagnosis: item.diagnosis, doctorName: item.doctor_name, chiefComplaint: item.chief_complaint,
        presentIllness: item.present_illness, pastHistory: item.past_history, physicalExamination: item.physical_examination,
        treatment: item.treatment,
        createTime: item.created_at_ms > 0 ? new Date(item.created_at_ms + 8 * 3600000).toISOString() : undefined,
      }
      void loadAdmissionNotice(item)
    } else if (typeof recordId.value === 'string') {
      resetAdmissionNotice()
      consultation.value = await getGatewayRecordDetail(recordId.value)
    } else {
      resetAdmissionNotice()
      record.value = await getMedicalRecordDetail(recordId.value)
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载病历失败，请稍后重试'
  } finally {
    if (USE_UNIFIED_GATEWAY && uni.getStorageSync(PATIENT_TOKEN_KEY) !== owner) {
      record.value = consultation.value = visit.value = undefined
      resetAdmissionNotice()
      errorMessage.value = '账号已变化，请重新打开病历。'
    }
    loading.value = false
  }
}

onShow(() => {
  if (USE_UNIFIED_GATEWAY && (visit.value || consultation.value)) void load()
})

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
.origin { margin-top: 16rpx; color: var(--yn-teal-text); font-size: 26rpx; }
.resume-link { display: block; margin-top: 16rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-size: 28rpx; border-radius: 6rpx; text-align: center; line-height: 80rpx; }
.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx 0; background: var(--yn-hover); color: var(--yn-ink); }
.heading { display: flex; align-items: flex-start; gap: 16rpx; padding: 4rpx 0 22rpx; border-bottom: 2rpx solid var(--yn-line); }
.title { display: block; flex: 1; min-width: 0; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); font-size: 36rpx; font-weight: 750; line-height: 1.35; overflow-wrap: anywhere; }
.status { flex: none; padding: 6rpx 11rpx; border-radius: 4rpx; background: var(--yn-teal-light); color: var(--yn-teal-mark); font-size: 22rpx; font-weight: 650; }
.status.demo { color: #825813; background: #FFF4DC; }
.admission-notice { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin-top: 18rpx; padding: 18rpx 22rpx; border: 1rpx solid #b7d8cb; border-radius: 10rpx; background: var(--yn-teal-light); }
.admission-main { flex: 1; min-width: 0; }
.admission-title { display: block; color: var(--yn-teal-mark); font-size: 27rpx; font-weight: 750; }
.admission-meta { display: block; margin-top: 4rpx; color: var(--yn-ink); font-size: 24rpx; line-height: 1.5; overflow-wrap: anywhere; }
.admission-link { flex: none; color: var(--yn-teal-text); font-size: 25rpx; font-weight: 650; }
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
