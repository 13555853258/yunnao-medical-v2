import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  dischargeEncounter,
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
  normalizePatientGender,
  toEpochMs,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'

export function useEncounterActions({
  route,
  router,
  encounter,
  activeTab,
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
    nursing_level: '',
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

  const dischargeVisible = ref(false)
  const discharging = ref(false)
  const dischargeConflict = ref(false)
  const dischargeError = ref('')
  const dischargeForm = reactive({ effective_discharged_at: null, reason: '' })

  function openEditDialog() {
    if (!encounter.value) return
    if (isClosed.value) {
      ElMessage.warning('已出院或已归档的住院周期不能修改住院信息')
      return
    }
    editForm.responsible_nursing_resource = encounter.value.responsible_nursing_resource || ''
    editForm.nursing_level = encounter.value.nursing_level || ''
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
      ElMessage.warning('住院病案已归档，只读')
      return
    }
    if (editConflict.value) {
      ElMessage.warning('住院信息已被其他操作更新，请关闭本窗口后重新打开并核对最新信息')
      return
    }
    if (!editForm.nursing_level.trim()) {
      editError.value = '请填写护理级别'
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
        nursing_level: editForm.nursing_level.trim(),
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
          '住院周期版本已变化，已刷新最新住院信息。你的输入未保存，请关闭窗口后重新打开并核对。'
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

  async function loadTransferBeds() {
    transferForm.bed_id = ''
    transferBeds.value = []
    if (!transferForm.ward_id) return
    transferBedsLoading.value = true
    try {
      const data = await listBeds({ ward_id: transferForm.ward_id, status: 'AVAILABLE', limit: 100 })
      transferBeds.value = (Array.isArray(data?.beds) ? data.beds : []).filter(bedAllowedForPatient)
    } catch (failure) {
      transferError.value = failure?.message || '加载空闲床位失败'
    } finally {
      transferBedsLoading.value = false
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
      // 无法读取患者性别时不过滤床位，仍由服务端做最终校验
      transferCase.value = null
      transferPatientGender.value = null
    }
  }

  async function openTransferDialog() {
    if (!encounter.value) return
    if (isClosed.value) {
      ElMessage.warning('已出院或已归档的住院周期不能转床')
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
      ElMessage.warning('住院病案已归档，只读')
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
        transferError.value = '住院周期或床位信息已变化，已刷新最新信息；请重新选择目标床位并确认'
        if (failure?.code === 40901) await loadEncounter()
        await loadTransferBeds()
      } else {
        transferError.value = failure?.message || '转床失败'
      }
    } finally {
      transferring.value = false
    }
  }

  function openDischargeDialog() {
    if (!encounter.value) return
    if (isClosed.value) {
      ElMessage.warning('已出院或已归档的住院周期不能重复办理出院')
      return
    }
    dischargeForm.effective_discharged_at = null
    dischargeForm.reason = ''
    dischargeError.value = ''
    dischargeConflict.value = false
    dischargeVisible.value = true
  }

  async function submitDischarge() {
    if (discharging.value || !encounter.value) return
    if (isArchived.value || isClosed.value) {
      const message = '当前住院状态已出院或归档，不能重复办理出院'
      dischargeConflict.value = true
      dischargeError.value = message
      ElMessage.warning(message)
      return
    }
    dischargeError.value = ''
    if (!dischargeForm.reason.trim()) {
      dischargeError.value = '请填写出院原因'
      return
    }
    dischargeConflict.value = false
    discharging.value = true
    try {
      const data = await dischargeEncounter(encounter.value.encounter_no, {
        reason: dischargeForm.reason.trim(),
        effective_discharged_at_ms: toEpochMs(dischargeForm.effective_discharged_at),
        expected_version: encounter.value.version
      })
      encounter.value = data?.encounter || encounter.value
      dischargeConflict.value = false
      ElMessage.success('已办理出院，请继续完成文书签署、病案首页确认与归档')
      dischargeVisible.value = false
      activeTab.value = 'archive'
      router.replace({ query: { ...route.query, tab: 'archive' } })
      loadFacility()
    } catch (failure) {
      if (failure?.code === 40901) {
        // 不关闭弹窗、不清空已填原因；刷新最新住院状态并保留输入，提示核对后再次确认。
        const previousVersion = encounter.value?.version
        dischargeConflict.value = true
        dischargeError.value = '住院周期版本已变化，正在刷新最新住院信息；你的输入已保留，请核对后再次确认办理出院。'
        await loadEncounter()
        if (isClosed.value) {
          dischargeError.value = '该住院周期已出院或归档，无需重复办理出院；已刷新最新状态。'
        } else if (encounter.value && encounter.value.version !== previousVersion) {
          dischargeError.value = `住院信息已更新为 v${encounter.value.version}（${labelOf(ENCOUNTER_STATUS_LABELS, encounter.value.status)}），已刷新最新状态。你的输入已保留，请核对后再次确认办理出院。`
        } else {
          dischargeError.value =
            '住院周期版本已变化，已尝试刷新最新住院信息。你的输入已保留，未提交；请核对最新状态后再次确认办理出院。'
        }
      } else {
        const rawMessage = failure?.rawMessage || failure?.message || ''
        dischargeError.value =
          translateCaseAssistantMessage(rawMessage, failure?.code) || failure?.message || '办理出院失败'
      }
    } finally {
      discharging.value = false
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
    submitTransfer,
    dischargeVisible,
    discharging,
    dischargeConflict,
    dischargeError,
    dischargeForm,
    openDischargeDialog,
    submitDischarge
  }
}
