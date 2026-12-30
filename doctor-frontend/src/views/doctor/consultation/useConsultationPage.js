import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  completeConsultation,
  getMedicalRecordByReg,
  getRegistrationDetail
} from '@/api/doctor'
import {
  getSampleExaminations,
  getSampleMedicalRecord,
  getSamplePrescriptions,
  getSampleRegistration,
  isLocalSampleDataEnabled,
  normalizeRegistration
} from '@/data/doctorSampleData'
import {
  examStatusType,
  formatReviewIssue,
  formatTime,
  isAiReviewPassed,
  parseDrugs,
  statusTagType
} from './helpers'
import { useConsultationAccess } from './useConsultationAccess'
import { useConsultationAiRecord } from './useConsultationAiRecord'
import { useConsultationExams } from './useConsultationExams'
import { useConsultationPrescription } from './useConsultationPrescription'

export function useConsultationPage() {
  const route = useRoute()
  const router = useRouter()
  const regId = route.params.regId
  const requestedTab = ['record', 'exam', 'prescription'].includes(route.query.tab) ? route.query.tab : 'record'

  const access = useConsultationAccess({ regId, router })
  const {
    pageLoading,
    detailError,
    registration,
    isSampleData,
    recordForm,
    updatePatientInfoColumns
  } = access

  const exams = useConsultationExams({ regId, isSampleData })
  const { loadExistingExams, loadExamItems } = exams

  const prescriptions = useConsultationPrescription({
    regId,
    registration,
    isSampleData,
    canEdit: access.canEdit
  })
  const { loadExistingPrescriptions, searchMedicine } = prescriptions

  const aiRecord = useConsultationAiRecord({ registration, recordForm })
  const completing = ref(false)

  // 先确认挂号可以查看，开单目录由各自区域独立加载。
  const loadPage = async () => {
    pageLoading.value = true
    detailError.value = ''
    try {
      let response
      try {
        response = await getRegistrationDetail(regId, { quiet: true })
      } catch (error) {
        const sampleRegistration = isLocalSampleDataEnabled ? getSampleRegistration(regId) : null
        if (!sampleRegistration) throw error
        registration.value = sampleRegistration
      }
      if (!registration.value && response?.data) registration.value = normalizeRegistration(response.data)
      if (!registration.value && isLocalSampleDataEnabled) registration.value = getSampleRegistration(regId)
      if (!registration.value) {
        detailError.value = '挂号记录不存在'
        return
      }
      // 本地演示数据也需要把检查和药品目录加载出来，页面才能完整展示开单内容。
      // 演示数据仍保持只读，目录按钮不会向后端提交虚构单据。
      if (isSampleData.value || registration.value.status === '就诊中') {
        void loadExamItems()
        void searchMedicine()
      }
      if (isLocalSampleDataEnabled && isSampleData.value) {
        Object.assign(recordForm, getSampleMedicalRecord(regId) || {})
        await Promise.all([loadExistingExams(), loadExistingPrescriptions()])
        return
      }
      const [recordRes] = await Promise.allSettled([
        getMedicalRecordByReg(regId, { quiet: true }),
        loadExistingExams(),
        loadExistingPrescriptions()
      ])
      if (recordRes.status === 'fulfilled' && recordRes.value.data) {
        Object.assign(recordForm, recordRes.value.data)
      } else if (isSampleData.value) {
        Object.assign(recordForm, getSampleMedicalRecord(regId) || {})
      }
    } catch (error) {
      const sampleRegistration = isLocalSampleDataEnabled ? getSampleRegistration(regId) : null
      if (sampleRegistration) {
        registration.value = sampleRegistration
        Object.assign(recordForm, getSampleMedicalRecord(regId) || {})
        exams.existingExams.value = getSampleExaminations(regId)
        prescriptions.existingPrescriptions.value = getSamplePrescriptions(regId)
        detailError.value = ''
      } else {
        const message = error.message || ''
        detailError.value = /无权|不存在/.test(message) ? message : '挂号详情加载失败，请重试。'
      }
    } finally {
      pageLoading.value = false
    }
  }

  const completeConsult = async () => {
    if (!recordForm.id || !recordForm.chiefComplaint.trim() || !recordForm.diagnosis.trim() || !recordForm.treatment.trim()) {
      document.getElementById('record')?.focus()
      ElMessage.warning('请先保存完整病历，再完成看诊')
      return
    }
    await ElMessageBox.confirm('确认完成本次看诊？结束后无法修改病历或新开单据，待处理单据仍可撤销。', '提示', { type: 'warning' })
    completing.value = true
    try {
      await completeConsultation(regId)
      ElMessage.success('看诊已完成')
      registration.value = { ...registration.value, status: '已就诊' }
    } finally {
      completing.value = false
    }
  }

  onMounted(async () => {
    updatePatientInfoColumns()
    window.addEventListener('resize', updatePatientInfoColumns)
    await loadPage()
    if (route.query.tab) {
      await nextTick()
      document.getElementById(requestedTab)?.focus()
    }
  })
  onUnmounted(() => window.removeEventListener('resize', updatePatientInfoColumns))

  return {
    regId,
    requestedTab,
    ...access,
    ...exams,
    ...prescriptions,
    ...aiRecord,
    completing,
    loadPage,
    completeConsult,
    statusTagType,
    formatTime,
    examStatusType,
    isAiReviewPassed,
    formatReviewIssue,
    parseDrugs
  }
}
