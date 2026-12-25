import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { getMedicalRecordByReg, saveMedicalRecord } from '@/api/doctor'
import { getPatientInfoColumns } from './helpers'

export function useConsultationAccess({ regId, router }) {
  const pageLoading = ref(false)
  const detailError = ref('')
  const registration = ref(null)

  const isSampleData = computed(() => Boolean(registration.value?.sampleData))
  const canEdit = computed(() => registration.value?.status === '就诊中' && !isSampleData.value)
  const isReadonly = computed(() => !canEdit.value)
  const readonlyMessage = computed(() => isSampleData.value
    ? '当前记录为只读，无法新开检查或处方。'
    : registration.value?.status === '待就诊'
      ? '请在就诊当天从工作台点击“开始看诊”。'
      : '该挂号已结束，病历为只读，无法新开检查或处方。')
  const hasAllergy = computed(() => {
    const value = registration.value?.patientAllergyHistory?.trim()
    return value && !['无', '无过敏史', '无已知过敏史'].includes(value)
  })

  // 病历
  const recordForm = reactive({
    id: null,
    registrationId: Number(regId),
    chiefComplaint: '',
    presentIllness: '',
    pastHistory: '',
    physicalExamination: '',
    diagnosis: '',
    treatment: ''
  })
  const savingRecord = ref(false)

  const openPatientSummary = () => router.push({ name: 'PatientSummary', params: { regId } })

  // 保存病历
  const saveRecord = async () => {
    if (!recordForm.chiefComplaint.trim() || !recordForm.diagnosis.trim() || !recordForm.treatment.trim()) {
      ElMessage.warning('请先填写主诉、诊断结果和治疗意见')
      return
    }
    savingRecord.value = true
    try {
      await saveMedicalRecord({ ...recordForm })
      ElMessage.success('病历保存成功')
      try {
        const res = await getMedicalRecordByReg(regId)
        if (res.data) recordForm.id = res.data.id
      } catch (e) {}
    } finally {
      savingRecord.value = false
    }
  }

  const patientInfoColumns = ref(4)
  const updatePatientInfoColumns = () => {
    patientInfoColumns.value = getPatientInfoColumns(window.innerWidth)
  }

  return {
    pageLoading,
    detailError,
    registration,
    isSampleData,
    canEdit,
    isReadonly,
    readonlyMessage,
    hasAllergy,
    recordForm,
    savingRecord,
    openPatientSummary,
    saveRecord,
    patientInfoColumns,
    updatePatientInfoColumns
  }
}
