import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getCase,
  listBeds,
  listWards,
  normalizeLegacyCaseGender,
  transferEncounterBed,
  updateEncounter
} from '@/api/caseAssistant'
import {
  ENCOUNTER_STATUS_LABELS,
  labelOf,
  normalizePatientGender
} from '@/utils/caseAssistant'

export function useEncounterActions({
  encounter,
  isArchived,
  isClosed,
  loadEncounter,
  loadFacility
}) {
  const saving = ref(false)
  const editVisible = ref(false)
  const editError = ref('')
  const editConflict = ref(false)
  const editForm = reactive({
    responsible_nursing_resource: '',
    condition_level: '',
    chief_complaint: '',
    admission_diagnosis: '',
    reason: ''
  })

  const transferVisible = ref(false)
  const transferring = ref(false)
  const transferError = ref('')
  const transferWards = ref([])
  const transferBeds = ref([])
  const transferWardsLoading = ref(false)
  const transferBedsLoading = ref(false)
  const transferPatientGender = ref(null)
  const transferCase = ref(null)
  const transferForm = reactive({ ward_id: '', bed_id: '', reason: '' })

  function openEditDialog() {
    if (!encounter.value) return
    if (isClosed.value) {
      ElMessage.warning('已出院或已归档的住院记录不能修改')
      return
    }
    editForm.responsible_nursing_resource = encounter.value.responsible_nursing_resource || ''
    editForm.condition_level = encounter.value.condition_level || ''
    editForm.chief_complaint = encounter.value.chief_complaint || ''
    editForm.admission_diagnosis = encounter.value.admission_diagnosis || ''
    editForm.reason = ''
    editError.value = ''
    editConflict.value = false
    editVisible.value = true
  }

  async function submitEdit() {
    if (saving.value || !encounter.value) return
    if (isArchived.value) {
      ElMessage.warning('住院病案已归档，只读，不能修改')
      return
    }
    if (isClosed.value) {
      ElMessage.warning('已出院或已归档的住院记录不能修改')
      return
    }
    if (editConflict.value) {
      ElMessage.warning('住院信息已被其他操作更新，请关闭本窗口后重新打开并核对最新信息')
      return
    }
    if (!editForm.condition_level.trim()) {
      editError.value = '请填写病情等级'
      return
    }
    if (!editForm.chief_complaint.trim()) {
      editError.value = '请填写主诉'
      return
    }
    if (!editForm.admission_diagnosis.trim()) {
      editError.value = '请填写入院诊断'
      return
    }
    if (!editForm.reason.trim()) {
      editError.value = '请填写修改原因'
      return
    }
    saving.value = true
    editError.value = ''
    try {
      const data = await updateEncounter(encounter.value.encounter_no, {
        expected_version: encounter.value.version,
        responsible_nursing_resource: editForm.responsible_nursing_resource.trim() || undefined,
        // 界面只读展示护理级别，但必须回传当前值，避免保存时把空值写入并清空当前护理级别。
        nursing_level: encounter.value.nursing_level || '',
        condition_level: editForm.condition_level.trim(),
        chief_complaint: editForm.chief_complaint.trim(),
        admission_diagnosis: editForm.admission_diagnosis.trim(),
        reason: editForm.reason.trim()
      })
      encounter.value = data?.encounter || encounter.value
      ElMessage.success('住院信息已更新')
      editVisible.value = false
    } catch (failure) {
      if (failure?.code === 40901) {
        editConflict.value = true
        editError.value =
          '住院记录版本已变化，已刷新最新住院信息。你的输入未保存，请关闭窗口后重新打开并核对。'
        await loadEncounter()
      } else {
        editError.value = failure?.message || '保存住院信息失败'
      }
    } finally {
      saving.value = false
    }
  }

  async function loadTransferWards() {
    transferWardsLoading.value = true
    try {
      const data = await listWards({ limit: 100 })
      transferWards.value = (data?.wards || []).filter((ward) => ward.enabled !== false)
    } catch (failure) {
      transferError.value = failure?.message || '加载病区失败'
      transferWards.value = []
    } finally {
      transferWardsLoading.value = false
    }
  }

  function bedAllowedForPatient(bed) {
    if (transferPatientGender.value === null) return true
    const allowed = String(bed.allowed_gender || 'ANY').toUpperCase()
    if (allowed === 'ANY' || !allowed) return true
    const gender = String(transferPatientGender.value || '').toUpperCase()
    return ['MALE', 'FEMALE'].includes(gender) && allowed === gender
  }

  let transferBedsSeq = 0
  async function loadTransferBeds() {
    const seq = ++transferBedsSeq
    const wardId = transferForm.ward_id
    transferForm.bed_id = ''
    transferBeds.value = []
    if (!wardId) {
      transferBedsLoading.value = false
      return
    }
    transferBedsLoading.value = true
    try {
      const data = await listBeds({ ward_id: wardId, status: 'AVAILABLE', limit: 100 })
      if (seq !== transferBedsSeq || transferForm.ward_id !== wardId) return
      transferBeds.value = (Array.isArray(data?.beds) ? data.beds : []).filter(bedAllowedForPatient)
    } catch (failure) {
      if (seq !== transferBedsSeq || transferForm.ward_id !== wardId) return
      transferError.value = failure?.message || '加载空闲床位失败'
    } finally {
      if (seq === transferBedsSeq) transferBedsLoading.value = false
    }
  }

  async function reloadTransfer() {
    transferError.value = ''
    await loadEncounter()
    await loadTransferWards()
    if (
      transferForm.ward_id &&
      transferWards.value.some((ward) => ward.ward_id === transferForm.ward_id)
    ) {
      await loadTransferBeds()
    } else {
      transferForm.ward_id = ''
      transferForm.bed_id = ''
      transferBeds.value = []
    }
  }

  async function refreshTransferPatient() {
    if (!encounter.value?.case_no) {
      transferCase.value = null
      transferPatientGender.value = null
      return
    }
    try {
      const caseData = await getCase(encounter.value.case_no)
      const caseItem = caseData?.inpatient_case || null
      if (!caseItem) {
        transferCase.value = null
        transferPatientGender.value = null
        return
      }
      transferCase.value = caseItem
      const gender = normalizePatientGender(caseItem.profile?.gender)
      transferPatientGender.value = ['MALE', 'FEMALE'].includes(gender) ? gender : ''
    } catch {
      // 无法读取患者性别时不过滤床位，仍由保存时做最终校验
      transferCase.value = null
      transferPatientGender.value = null
    }
  }

  async function openTransferDialog() {
    if (!encounter.value) return
    if (isClosed.value) {
      ElMessage.warning('已出院或已归档的住院记录不能转床')
      return
    }
    transferForm.ward_id = encounter.value.ward_id || ''
    transferForm.bed_id = ''
    transferForm.reason = ''
    transferBeds.value = []
    transferError.value = ''
    transferCase.value = null
    transferPatientGender.value = null
    transferVisible.value = true
    await refreshTransferPatient()
    await loadTransferWards()
    if (transferForm.ward_id) await loadTransferBeds()
  }

  async function submitTransfer() {
    if (transferring.value || !encounter.value) return
    if (isArchived.value) {
      ElMessage.warning('住院病案已归档，只读，不能转床')
      return
    }
    if (isClosed.value) {
      ElMessage.warning('已出院或已归档的住院记录不能转床')
      return
    }
    transferError.value = ''
    if (!transferForm.ward_id) {
      transferError.value = '请选择目标病区'
      return
    }
    if (!transferForm.bed_id) {
      transferError.value = '请选择空闲床位'
      return
    }
    if (!transferForm.reason.trim()) {
      transferError.value = '请填写转床原因'
      return
    }
    transferring.value = true
    let stage = 'sync'
    try {
      let caseItem = transferCase.value
      if (!caseItem && encounter.value.case_no) {
        try {
          const data = await getCase(encounter.value.case_no)
          caseItem = data?.inpatient_case || null
          transferCase.value = caseItem
        } catch (failure) {
          if (failure?.code === 40901) throw failure
          caseItem = null
        }
      }
      const synced = await normalizeLegacyCaseGender(caseItem)
      if (synced.changed) {
        transferCase.value = synced.inpatient_case
        const gender = normalizePatientGender(synced.inpatient_case?.profile?.gender)
        transferPatientGender.value = ['MALE', 'FEMALE'].includes(gender) ? gender : ''
      }
      stage = 'transfer'
      const data = await transferEncounterBed(encounter.value.encounter_no, {
        bed_id: transferForm.bed_id,
        reason: transferForm.reason.trim(),
        expected_version: encounter.value.version
      })
      encounter.value = data?.encounter || encounter.value
      ElMessage.success('转床成功')
      transferVisible.value = false
      loadFacility()
    } catch (failure) {
      if (stage === 'sync') {
        if (failure?.code === 40901) {
          transferError.value = '病案资料已被其他医生更新，已刷新最新资料；请重新确认后转床'
          await loadEncounter()
          await refreshTransferPatient()
          await loadTransferBeds()
        } else {
          transferError.value = failure?.message || '同步患者性别资料失败，请稍后重试'
        }
        return
      }
      if (failure?.code === 40901 || failure?.code === 40902) {
        transferError.value = '住院记录或床位信息已变化，已刷新最新信息；请重新选择目标床位并确认'
        if (failure?.code === 40901) await loadEncounter()
        await loadTransferBeds()
      } else {
        transferError.value = failure?.message || '转床失败'
      }
    } finally {
      transferring.value = false
    }
  }

  return {
    saving,
    editVisible,
    editError,
    editConflict,
    editForm,
    openEditDialog,
    submitEdit,
    transferVisible,
    transferring,
    transferError,
    transferWards,
    transferBeds,
    transferWardsLoading,
    transferBedsLoading,
    transferForm,
    openTransferDialog,
    loadTransferBeds,
    reloadTransfer,
    submitTransfer
  }
}
