import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  aiCheckPrescription,
  cancelPrescription,
  createPrescription,
  getMedicineList,
  getPrescriptionsByRegistration
} from '@/api/doctor'
import {
  getSamplePrescriptions,
  isLocalSampleDataEnabled,
  sampleMedicineCatalog
} from '@/data/doctorSampleData'
import {
  buildPrescriptionHtml,
  formatTime,
  isAiReviewPassed
} from './helpers'

export function useConsultationPrescription({ regId, registration, isSampleData, canEdit }) {
  // 处方
  const medicineKeyword = ref('')
  const medicineList = ref([])
  const medicineCatalogFailed = ref(false)
  const medicineCatalogLoading = ref(false)
  let medicineCatalogRequest = 0
  const prescriptionDrugs = ref([])
  const savingPrescription = ref(false)
  const existingPrescriptions = ref([])
  const drugCatalogDialogVisible = ref(false)
  const selectedDrugItems = ref([])

  // AI 相关状态
  const aiReviewDialogVisible = ref(false)
  const aiReviewResult = ref(null)
  const aiReviewing = ref(false)
  const manualReviewConfirmed = ref(false)
  let reviewedPrescription = null

  const totalAmount = computed(() => {
    return prescriptionDrugs.value.reduce((sum, d) => sum + d.price * d.quantity, 0).toFixed(2)
  })
  const canSubmitReviewedPrescription = computed(() =>
    canEdit.value && aiReviewDialogVisible.value && !aiReviewing.value && !savingPrescription.value &&
    !!aiReviewResult.value && (isAiReviewPassed(aiReviewResult.value) || manualReviewConfirmed.value)
  )

  // 加载该挂号下的已开处方
  const loadExistingPrescriptions = async () => {
    if (isLocalSampleDataEnabled && isSampleData.value) {
      existingPrescriptions.value = getSamplePrescriptions(regId)
      return
    }
    try {
      const res = await getPrescriptionsByRegistration(regId, { quiet: true })
      const records = (res.data || []).filter(item => item.status !== '已撤销')
      existingPrescriptions.value = records.length || !isSampleData.value
        ? records
        : getSamplePrescriptions(regId)
    } catch (e) {
      existingPrescriptions.value = isLocalSampleDataEnabled && isSampleData.value ? getSamplePrescriptions(regId) : []
    }
  }

  // 搜索药品
  const searchMedicine = async () => {
    const requestId = ++medicineCatalogRequest
    medicineCatalogFailed.value = false
    medicineCatalogLoading.value = true
    try {
      const res = await getMedicineList({ keyword: medicineKeyword.value, page: 1, size: 50 }, { quiet: true })
      if (requestId === medicineCatalogRequest) {
        const items = res.data?.content || []
        const fallback = sampleMedicineCatalog.filter(item => !medicineKeyword.value || item.name.includes(medicineKeyword.value.trim()))
        medicineList.value = items.length || !isSampleData.value ? items : fallback
      }
    } catch {
      if (requestId === medicineCatalogRequest) {
        if (isSampleData.value) medicineList.value = sampleMedicineCatalog.filter(item => !medicineKeyword.value || item.name.includes(medicineKeyword.value.trim()))
        else medicineCatalogFailed.value = true
      }
    } finally {
      if (requestId === medicineCatalogRequest) medicineCatalogLoading.value = false
    }
  }

  // 添加药品
  const addDrug = (medicine) => {
    if (!medicine.stock || medicine.stock <= 0) {
      ElMessage.warning(`${medicine.name}当前无库存`)
      return
    }
    const exists = prescriptionDrugs.value.find(d => d.medicineId === medicine.id)
    if (exists) {
      if (exists.quantity >= exists.stock) {
        ElMessage.warning(`${medicine.name}最多可开 ${exists.stock}${medicine.unit}`)
        return
      }
      exists.quantity++
      return
    }
    prescriptionDrugs.value.push({
      medicineId: medicine.id,
      medicineName: medicine.name,
      specification: medicine.specification,
      quantity: 1,
      unit: medicine.unit,
      dosage: '',
      price: medicine.price,
      stock: medicine.stock
    })
  }
  const openDrugCatalog = () => {
    medicineKeyword.value = ''
    selectedDrugItems.value = []
    drugCatalogDialogVisible.value = true
    void searchMedicine()
  }
  const confirmDrugCatalog = () => {
    selectedDrugItems.value.forEach(item => addDrug(item))
    drugCatalogDialogVisible.value = false
  }

  const removeDrug = (index) => {
    prescriptionDrugs.value.splice(index, 1)
  }

  const submitPrescriptionWithAiReview = async () => {
    if (!canEdit.value || aiReviewDialogVisible.value || aiReviewing.value || savingPrescription.value) return
    if (!prescriptionDrugs.value.length || prescriptionDrugs.value.some(drug => !drug.dosage.trim())) {
      ElMessage.warning('请添加药品并填写所有用法用量')
      return
    }
    if (prescriptionDrugs.value.some(drug => !Number.isInteger(drug.quantity) || drug.quantity < 1 || drug.quantity > drug.stock)) {
      ElMessage.warning('请填写有效的药品数量，且不能超过当前库存')
      return
    }

    const drugs = prescriptionDrugs.value.map(({ price, stock, ...drug }) => ({
      ...drug, dosage: drug.dosage.trim()
    }))
    reviewedPrescription = {
      registrationId: Number(regId),
      drugs: JSON.stringify(drugs),
      totalAmount: Number(totalAmount.value)
    }
    manualReviewConfirmed.value = false
    aiReviewResult.value = null
    aiReviewing.value = true
    aiReviewDialogVisible.value = true
    try {
      const res = await aiCheckPrescription({
        patientId: registration.value.patientId,
        patientAge: registration.value.patientAge,
        patientGender: registration.value.patientGender,
        drugs: drugs.map(({ medicineId, ...drug }) => drug)
      })
      if (!res.data?.reviewResult) throw new Error('AI 审核未返回有效结果')
      aiReviewResult.value = res.data
    } catch {
      aiReviewResult.value = {
        reviewResult: 'manual',
        suggestions: 'AI 审核暂不可用，请核对处方和患者情况后进行人工复核。'
      }
    } finally {
      aiReviewing.value = false
    }
  }

  const confirmPrescriptionAfterReview = async () => {
    if (!canSubmitReviewedPrescription.value || !reviewedPrescription) return
    savingPrescription.value = true
    try {
      await createPrescription(reviewedPrescription)
      ElMessage.success('处方开具成功')
      aiReviewDialogVisible.value = false
      reviewedPrescription = null
      prescriptionDrugs.value = []
      await loadExistingPrescriptions()
    } catch {
      // 请求层已提示错误，保留本次审核结果和处方供医生检查。
    } finally {
      savingPrescription.value = false
    }
  }

  const handleCancelPrescription = async rx => {
    await ElMessageBox.confirm('确认撤销该处方吗？撤销后药品库存将自动返还。', '撤销处方', { type: 'warning' })
    await cancelPrescription(rx.id)
    ElMessage.success('处方已撤销，库存已返还')
    await loadExistingPrescriptions()
    if (canEdit.value) await searchMedicine()
  }

  const printPrescription = rx => {
    const html = buildPrescriptionHtml(rx, registration.value, formatTime(rx.createTime))
    const win = window.open('', '_blank', 'width=860,height=720')
    if (!win) return ElMessage.warning('浏览器阻止了打印窗口，请允许弹窗后重试')
    win.document.write(html)
    win.document.close(); win.focus(); setTimeout(() => win.print(), 250)
  }

  return {
    medicineKeyword,
    medicineList,
    medicineCatalogFailed,
    medicineCatalogLoading,
    prescriptionDrugs,
    savingPrescription,
    existingPrescriptions,
    drugCatalogDialogVisible,
    selectedDrugItems,
    aiReviewDialogVisible,
    aiReviewResult,
    aiReviewing,
    manualReviewConfirmed,
    totalAmount,
    canSubmitReviewedPrescription,
    loadExistingPrescriptions,
    searchMedicine,
    openDrugCatalog,
    confirmDrugCatalog,
    removeDrug,
    submitPrescriptionWithAiReview,
    confirmPrescriptionAfterReview,
    handleCancelPrescription,
    printPrescription
  }
}
