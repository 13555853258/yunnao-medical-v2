import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  cancelExamination,
  createExamination,
  getExaminationItems,
  getExaminationsByRegistration
} from '@/api/doctor'
import {
  getSampleExaminations,
  isLocalSampleDataEnabled,
  sampleExaminationCatalog
} from '@/data/doctorSampleData'

export function useConsultationExams({ regId, isSampleData }) {
  // 检查
  const examItems = ref([])
  const examCatalogFailed = ref(false)
  const examCatalogLoading = ref(false)
  let examCatalogRequest = 0
  const examTypeFilter = ref('')
  const existingExams = ref([])
  const completedExamCount = computed(() => existingExams.value.filter(item => item.status === '已完成').length)
  const examCatalogDialogVisible = ref(false)
  const examDialogKeyword = ref('')
  const selectedExamItems = ref([])

  const dialogExamItems = computed(() => {
    const keyword = examDialogKeyword.value.trim().toLowerCase()
    return examItems.value.filter(item => !keyword || [item.name, item.type, item.description, item.id].join(' ').toLowerCase().includes(keyword))
  })

  // 加载该挂号下的已开检查
  const loadExistingExams = async () => {
    if (isLocalSampleDataEnabled && isSampleData.value) {
      existingExams.value = getSampleExaminations(regId)
      return
    }
    try {
      const res = await getExaminationsByRegistration(regId, { quiet: true })
      existingExams.value = res.data?.length || !isSampleData.value
        ? res.data || []
        : getSampleExaminations(regId)
    } catch (e) {
      existingExams.value = isLocalSampleDataEnabled && isSampleData.value ? getSampleExaminations(regId) : []
    }
  }

  // 加载检查项目
  const loadExamItems = async () => {
    const requestId = ++examCatalogRequest
    examCatalogFailed.value = false
    examCatalogLoading.value = true
    try {
      const res = await getExaminationItems(examTypeFilter.value || undefined, { quiet: true })
      if (requestId === examCatalogRequest) {
        const items = res.data || []
        examItems.value = items.length || !isSampleData.value
          ? items
          : sampleExaminationCatalog.filter(item => !examTypeFilter.value || item.type === examTypeFilter.value)
      }
    } catch {
      if (requestId === examCatalogRequest) {
        if (isSampleData.value) examItems.value = sampleExaminationCatalog.filter(item => !examTypeFilter.value || item.type === examTypeFilter.value)
        else examCatalogFailed.value = true
      }
    } finally {
      if (requestId === examCatalogRequest) examCatalogLoading.value = false
    }
  }

  // 开立检查
  const createExam = async (item) => {
    await createExamination({ registrationId: Number(regId), itemId: item.id })
    ElMessage.success(`已开立检查：${item.name}`)
    await loadExistingExams()
  }
  const openExamCatalog = () => {
    examTypeFilter.value = ''
    examDialogKeyword.value = ''
    selectedExamItems.value = []
    examCatalogDialogVisible.value = true
    void loadExamItems()
  }
  const confirmExamCatalog = async () => {
    for (const item of selectedExamItems.value) await createExam(item)
    examCatalogDialogVisible.value = false
  }

  const refreshExams = async () => {
    const before = completedExamCount.value
    await loadExistingExams()
    const added = completedExamCount.value - before
    if (added > 0) ElMessage.success(`有 ${added} 项新检查结果，请及时查看`)
    else ElMessage.info('已刷新，暂无新的检查结果')
  }

  const handleCancelExam = async row => {
    await ElMessageBox.confirm(`确认撤销“${row.itemName}”吗？`, '撤销检查', { type: 'warning' })
    await cancelExamination(row.id)
    ElMessage.success('检查项目已撤销')
    await loadExistingExams()
  }

  return {
    examItems,
    examCatalogFailed,
    examCatalogLoading,
    examTypeFilter,
    existingExams,
    completedExamCount,
    examCatalogDialogVisible,
    examDialogKeyword,
    selectedExamItems,
    dialogExamItems,
    loadExistingExams,
    loadExamItems,
    openExamCatalog,
    confirmExamCatalog,
    refreshExams,
    handleCancelExam
  }
}
