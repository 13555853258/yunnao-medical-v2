import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  admitEncounter,
  listBeds,
  listEncounters,
  listWards,
  normalizeLegacyCaseGender
} from '@/api/caseAssistant'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  ACTIVE_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  labelOf,
  normalizePatientGender,
  toEpochMs,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'

export function useCaseAdmission({
  props,
  router,
  caseData,
  encounters,
  loadCase,
  loadEncounters,
  loadFacilityLookup
}) {
  const store = useCaseAssistantStore()

  const admitVisible = ref(false)
  const admitting = ref(false)
  const admitError = ref('')
  const admitWardsLoading = ref(false)
  const admitBedsLoading = ref(false)
  const admitWards = ref([])
  const admitBeds = ref([])
  const admitActiveEncounter = ref(null)
  const admitForm = reactive({
    ward_id: '',
    bed_id: '',
    attending_doctor_id: '',
    responsible_nursing_resource: '',
    nursing_level: '二级护理',
    condition_level: '稳定',
    chief_complaint: '',
    admission_diagnosis: '',
    effective_admitted_at: null,
    reason: '首次入院'
  })

  function findActiveEncounter(list) {
    return (
      (Array.isArray(list) ? list : []).find((item) => ACTIVE_ENCOUNTER_STATUSES.includes(item?.status)) ||
      null
    )
  }

  const activeEncounter = computed(() => findActiveEncounter(encounters.value))

  function admitPatientGender() {
    const gender = normalizePatientGender(caseData.value?.profile?.gender)
    return ['MALE', 'FEMALE'].includes(gender) ? gender : ''
  }

  function bedAllowedForPatient(bed) {
    const allowed = String(bed.allowed_gender || 'ANY').toUpperCase()
    if (allowed === 'ANY' || !allowed) return true
    const gender = admitPatientGender()
    return Boolean(gender) && allowed === gender
  }

  async function refreshCaseForConflict() {
    await loadCase()
  }

  let admitWardsSeq = 0
  async function loadAdmitWards() {
    const seq = ++admitWardsSeq
    admitWardsLoading.value = true
    try {
      const data = await listWards({ limit: 100 })
      if (seq !== admitWardsSeq) return
      admitWards.value = (Array.isArray(data?.wards) ? data.wards : []).filter(
        (ward) => ward.enabled !== false
      )
    } catch (failure) {
      if (seq !== admitWardsSeq) return
      admitError.value = failure?.message || '加载病区失败'
      admitWards.value = []
    } finally {
      if (seq === admitWardsSeq) admitWardsLoading.value = false
    }
  }

  let admitBedsSeq = 0
  async function loadAdmitBeds() {
    const seq = ++admitBedsSeq
    admitForm.bed_id = ''
    admitBeds.value = []
    if (!admitForm.ward_id) return
    admitBedsLoading.value = true
    try {
      const data = await listBeds({ ward_id: admitForm.ward_id, status: 'AVAILABLE', limit: 100 })
      if (seq !== admitBedsSeq) return
      admitBeds.value = (Array.isArray(data?.beds) ? data.beds : []).filter(bedAllowedForPatient)
    } catch (failure) {
      if (seq !== admitBedsSeq) return
      admitError.value = failure?.message || '加载空闲床位失败'
    } finally {
      if (seq === admitBedsSeq) admitBedsLoading.value = false
    }
  }

  async function refreshActiveEncounterForAdmit() {
    const fallback = findActiveEncounter(encounters.value)
    if (!props.caseNo || typeof listEncounters !== 'function') {
      admitActiveEncounter.value = fallback
      return fallback
    }
    try {
      const data = await listEncounters({ case_no: props.caseNo, limit: 100, offset: 0 })
      const list = Array.isArray(data?.encounters) ? data.encounters : []
      const active = findActiveEncounter(list)
      admitActiveEncounter.value = active
      return active
    } catch {
      admitActiveEncounter.value = fallback
      return fallback
    }
  }

  function activeEncounterBlockMessage(active) {
    return `该病案已存在在院/有效住院周期（${active.encounter_no}，${labelOf(ENCOUNTER_STATUS_LABELS, active.status)}），不能重复办理入院；请先办理出院或进入该住院周期工作台处理`
  }

  async function openAdmit() {
    if (!caseData.value) return
    admitError.value = ''
    admitActiveEncounter.value = findActiveEncounter(encounters.value)
    admitForm.ward_id = ''
    admitForm.bed_id = ''
    admitForm.attending_doctor_id = store.doctorId || ''
    admitForm.responsible_nursing_resource = ''
    admitForm.nursing_level = '二级护理'
    admitForm.condition_level = '稳定'
    admitForm.chief_complaint = ''
    admitForm.admission_diagnosis = ''
    admitForm.effective_admitted_at = null
    admitForm.reason = '首次入院'
    admitBeds.value = []
    admitVisible.value = true
    await Promise.all([loadAdmitWards(), refreshActiveEncounterForAdmit()])
    if (admitActiveEncounter.value) {
      admitError.value = activeEncounterBlockMessage(admitActiveEncounter.value)
    }
  }

  async function refreshAdmitFacility() {
    admitError.value = ''
    const previousWard = admitForm.ward_id
    const previousBed = admitForm.bed_id
    await loadAdmitWards()
    if (previousWard && admitWards.value.some((ward) => ward.ward_id === previousWard)) {
      admitForm.ward_id = previousWard
      await loadAdmitBeds()
      if (previousBed && admitBeds.value.some((bed) => bed.bed_id === previousBed)) {
        admitForm.bed_id = previousBed
      }
    } else {
      admitForm.ward_id = ''
      admitForm.bed_id = ''
      admitBeds.value = []
    }
  }

  async function submitAdmit() {
    if (admitting.value) return
    admitError.value = ''
    admitting.value = true
    try {
      // 先核对最新住院周期，存在在院/有效周期时直接阻止，避免只依赖后端含糊的 40901。
      const active = await refreshActiveEncounterForAdmit()
      if (active) {
        admitError.value = activeEncounterBlockMessage(active)
        return
      }
      if (!admitForm.ward_id) {
        admitError.value = '请选择病区'
        return
      }
      if (!admitForm.bed_id) {
        admitError.value = '请选择空闲床位'
        return
      }
      if (!admitForm.attending_doctor_id.trim()) {
        admitError.value = '请填写主治医生 ID'
        return
      }
      if (!admitForm.nursing_level.trim()) {
        admitError.value = '请选择护理级别'
        return
      }
      if (!admitForm.condition_level.trim()) {
        admitError.value = '请选择病情等级'
        return
      }
      if (!admitForm.chief_complaint.trim()) {
        admitError.value = '请填写主诉'
        return
      }
      if (!admitForm.admission_diagnosis.trim()) {
        admitError.value = '请填写入院诊断'
        return
      }
      if (!admitForm.reason.trim()) {
        admitError.value = '请填写入院原因'
        return
      }

      // 病案若保存了历史中文性别（男/女），后端按原值做床位性别校验会拒绝；先规范化为英文枚举。
      try {
        const synced = await normalizeLegacyCaseGender(caseData.value)
        if (synced.changed) caseData.value = synced.inpatient_case
      } catch (failure) {
        if (failure?.code === 40901) {
          admitError.value = '病案资料已被其他医生更新，已刷新最新资料；请重新确认后办理入院'
          await loadCase()
        } else {
          admitError.value = failure?.message || '同步患者性别资料失败，请稍后重试'
        }
        return
      }
      const data = await admitEncounter({
        case_no: caseData.value.case_no,
        ward_id: admitForm.ward_id,
        bed_id: admitForm.bed_id,
        attending_doctor_id: admitForm.attending_doctor_id.trim(),
        responsible_nursing_resource: admitForm.responsible_nursing_resource.trim() || undefined,
        nursing_level: admitForm.nursing_level.trim(),
        condition_level: admitForm.condition_level.trim(),
        chief_complaint: admitForm.chief_complaint.trim(),
        admission_diagnosis: admitForm.admission_diagnosis.trim(),
        effective_admitted_at_ms: toEpochMs(admitForm.effective_admitted_at),
        reason: admitForm.reason.trim()
      })
      const encounterNo = data?.encounter?.encounter_no
      if (!encounterNo) throw new Error('服务端未返回住院号')
      ElMessage.success('入院办理成功')
      admitVisible.value = false
      router.push({ name: 'CaseAssistantEncounter', params: { encounterNo } })
    } catch (failure) {
      const rawMessage = failure?.rawMessage || failure?.message || ''
      const translated = translateCaseAssistantMessage(rawMessage, failure?.code)
      const failureMessage = translated || failure?.message || '办理入院失败'
      admitError.value = failureMessage
      if (failure?.code === 40901 || failure?.code === 40902) {
        // 刷新住院周期、床位与病区名称，避免停留在旧状态反复提交同一冲突请求。
        await Promise.all([loadEncounters(), loadAdmitBeds(), loadFacilityLookup()])
        const active = await refreshActiveEncounterForAdmit()
        if (active) {
          admitError.value = `${activeEncounterBlockMessage(active)}（已刷新住院周期与床位）`
        } else {
          admitError.value = failureMessage
        }
      }
    } finally {
      admitting.value = false
    }
  }

  return {
    activeEncounter,
    admitVisible,
    admitting,
    admitError,
    admitWardsLoading,
    admitBedsLoading,
    admitWards,
    admitBeds,
    admitActiveEncounter,
    admitForm,
    openAdmit,
    loadAdmitBeds,
    refreshAdmitFacility,
    submitAdmit,
    refreshCaseForConflict
  }
}
