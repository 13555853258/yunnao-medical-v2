import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  admitPreAdmission,
  cancelPreAdmission,
  createPreAdmission,
  getCase,
  listPreAdmissions,
  normalizeLegacyCaseGender,
  reservePreAdmissionBed
} from '@/api/caseAssistant'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  PRE_ADMISSION_STATUS_LABELS,
  formatDateTime,
  labelOf,
  toEpochMs
} from '@/utils/caseAssistant'

export function usePreAdmission({ initialCaseNo = '', initialPatientId = '', onAdmitted } = {}) {
  const store = useCaseAssistantStore()

  const preAdmissions = ref([])
  const loading = ref(false)
  const error = ref('')
  const statusFilter = ref('')
  const wardFilter = ref('')
  const patientFilter = ref(initialPatientId || '')
  const page = ref(1)
  const limit = ref(20)

  let listSeq = 0
  async function loadPreAdmissions() {
    const seq = ++listSeq
    loading.value = true
    error.value = ''
    try {
      const data = await listPreAdmissions({
        patient_id: patientFilter.value.trim() || undefined,
        ward_id: wardFilter.value || undefined,
        status: statusFilter.value || undefined,
        limit: limit.value,
        offset: (page.value - 1) * limit.value
      })
      if (seq !== listSeq) return
      preAdmissions.value = Array.isArray(data?.pre_admissions) ? data.pre_admissions : []
    } catch (failure) {
      if (seq !== listSeq) return
      preAdmissions.value = []
      error.value = failure?.message || '加载预入院列表失败'
    } finally {
      if (seq === listSeq) loading.value = false
    }
  }

  function search() {
    if (page.value === 1) loadPreAdmissions()
    else page.value = 1
  }

  function resetFilters() {
    statusFilter.value = ''
    wardFilter.value = ''
    patientFilter.value = ''
    search()
  }

  watch(page, () => loadPreAdmissions())
  watch(limit, () => {
    if (page.value === 1) loadPreAdmissions()
    else page.value = 1
  })

  async function normalizeCaseGender(caseNo, reason) {
    const data = await getCase(caseNo)
    const current = data?.inpatient_case
    if (!current) return null
    const synced = await normalizeLegacyCaseGender(current, reason)
    return synced.inpatient_case
  }

  // -------------------------------------------------------------------------
  // 创建预入院
  // -------------------------------------------------------------------------
  const createVisible = ref(false)
  const creating = ref(false)
  const createError = ref('')
  const createForm = reactive({
    case_no: '',
    source: 'OUTPATIENT',
    ward_id: '',
    department: '',
    priority: 'NORMAL',
    bed_id: '',
    admission_reason: '首次入院',
    preliminary_diagnosis: '',
    expected_admitted_at: null,
    attention: '',
    reservation_expires_at: null
  })

  function openCreate() {
    createForm.case_no = initialCaseNo || ''
    createForm.source = 'OUTPATIENT'
    createForm.ward_id = ''
    createForm.department = ''
    createForm.priority = 'NORMAL'
    createForm.bed_id = ''
    createForm.admission_reason = '首次入院'
    createForm.preliminary_diagnosis = ''
    createForm.expected_admitted_at = null
    createForm.attention = ''
    createForm.reservation_expires_at = null
    createError.value = ''
    createVisible.value = true
  }

  function onWardChange(wardId, wards) {
    createForm.ward_id = wardId
    createForm.bed_id = ''
    const ward = (wards || []).find((item) => item.ward_id === wardId)
    if (ward?.department) createForm.department = ward.department
  }

  async function submitCreate() {
    if (creating.value) return null
    createError.value = ''
    const caseNo = createForm.case_no.trim()
    const admissionReason = createForm.admission_reason.trim()
    if (!caseNo) {
      createError.value = '请填写病案号'
      return null
    }
    if (!createForm.ward_id) {
      createError.value = '请选择目标病区'
      return null
    }
    if (!createForm.department.trim()) {
      createError.value = '请填写科室'
      return null
    }
    if (!admissionReason) {
      createError.value = '请填写入院原因'
      return null
    }
    if (createForm.bed_id && createForm.reservation_expires_at) {
      const expires = toEpochMs(createForm.reservation_expires_at)
      if (!expires || expires <= Date.now()) {
        createError.value = '预留过期时间必须晚于当前时间'
        return null
      }
    }
    creating.value = true
    try {
      if (createForm.bed_id) {
        try {
          await normalizeCaseGender(caseNo, '规范化患者性别编码以校验床位')
        } catch (failure) {
          if (failure?.code !== 40401) throw failure
        }
      }
      const data = await createPreAdmission({
        case_no: caseNo,
        source: createForm.source,
        department: createForm.department.trim(),
        ward_id: createForm.ward_id,
        bed_id: createForm.bed_id || undefined,
        admission_reason: admissionReason,
        preliminary_diagnosis: createForm.preliminary_diagnosis.trim() || undefined,
        expected_admitted_at_ms: toEpochMs(createForm.expected_admitted_at) || 0,
        priority: createForm.priority,
        attention: createForm.attention.trim() || undefined,
        reservation_expires_at_ms:
          createForm.bed_id && createForm.reservation_expires_at
            ? toEpochMs(createForm.reservation_expires_at)
            : undefined
      })
      const item = data?.pre_admission
      createVisible.value = false
      await loadPreAdmissions()
      ElMessage.success(
        item?.status === 'RESERVED'
          ? '预入院已创建并预留床位，请继续确认入院'
          : '预入院已登记并进入床位等待队列'
      )
      return item
    } catch (failure) {
      createError.value = failure?.message || '创建预入院失败'
      if (failure?.code === 40901 || failure?.code === 40902) {
        await loadPreAdmissions()
        createError.value = `${createError.value}；已刷新预入院列表，请核对是否已存在该患者的有效预入院`
      }
      return null
    } finally {
      creating.value = false
    }
  }

  // -------------------------------------------------------------------------
  // 预留床位 / 确认入院 / 取消
  // -------------------------------------------------------------------------
  const reserveVisible = ref(false)
  const reserving = ref(false)
  const reserveError = ref('')
  const reserveTarget = ref(null)
  const reserveForm = reactive({ bed_id: '', expires_at: null, reason: '预留床位' })

  function openReserve(row) {
    reserveTarget.value = row
    reserveForm.bed_id = ''
    reserveForm.expires_at = null
    reserveForm.reason = '预留床位'
    reserveError.value = ''
    reserveVisible.value = true
  }

  async function submitReserve() {
    if (reserving.value || !reserveTarget.value) return null
    reserveError.value = ''
    if (!reserveForm.bed_id) {
      reserveError.value = '请选择要预留的空闲床位'
      return null
    }
    if (!reserveForm.reason.trim()) {
      reserveError.value = '请填写预留原因'
      return null
    }
    reserving.value = true
    try {
      try {
        await normalizeCaseGender(reserveTarget.value.case_no, '规范化患者性别编码以校验床位')
      } catch (failure) {
        if (failure?.code !== 40401) throw failure
      }
      const expiresAt = toEpochMs(reserveForm.expires_at)
      const data = await reservePreAdmissionBed(reserveTarget.value.pre_admission_no, {
        bed_id: reserveForm.bed_id,
        expires_at_ms: expiresAt || undefined,
        expected_version: reserveTarget.value.version,
        reason: reserveForm.reason.trim()
      })
      reserveVisible.value = false
      await loadPreAdmissions()
      ElMessage.success('床位已预留')
      return data?.pre_admission || null
    } catch (failure) {
      reserveError.value = failure?.message || '预留床位失败'
      if (failure?.code === 40901) await loadPreAdmissions()
      return null
    } finally {
      reserving.value = false
    }
  }

  const admitVisible = ref(false)
  const admitting = ref(false)
  const admitError = ref('')
  const admitTarget = ref(null)
  const admitForm = reactive({
    attending_doctor_id: '',
    responsible_nursing_resource: '',
    nursing_level: '二级护理',
    condition_level: '稳定',
    chief_complaint: '',
    admission_diagnosis: '',
    effective_admitted_at: null,
    reason: '正式入院'
  })

  function openAdmit(row) {
    admitTarget.value = row
    admitForm.attending_doctor_id = store.doctorId || ''
    admitForm.responsible_nursing_resource = ''
    admitForm.nursing_level = '二级护理'
    admitForm.condition_level = '稳定'
    admitForm.chief_complaint = row.preliminary_diagnosis || ''
    admitForm.admission_diagnosis = row.preliminary_diagnosis || ''
    admitForm.effective_admitted_at = null
    admitForm.reason = '正式入院'
    admitError.value = ''
    admitVisible.value = true
  }

  function validateAdmit() {
    if (!admitTarget.value || admitTarget.value.status !== 'RESERVED') {
      return '仅已预留床位的预入院可以确认入院'
    }
    if (!admitForm.attending_doctor_id.trim()) return '请填写主治医生 ID'
    if (!admitForm.nursing_level.trim()) return '请选择护理级别'
    if (!admitForm.condition_level.trim()) return '请选择病情等级'
    if (!admitForm.chief_complaint.trim()) return '请填写主诉'
    if (!admitForm.admission_diagnosis.trim()) return '请填写入院诊断'
    if (!admitForm.reason.trim()) return '请填写确认入院原因'
    return ''
  }

  async function submitAdmit() {
    if (admitting.value || !admitTarget.value) return null
    admitError.value = validateAdmit()
    if (admitError.value) return null
    admitting.value = true
    try {
      try {
        await normalizeCaseGender(admitTarget.value.case_no, '规范化患者性别编码以校验床位')
      } catch (failure) {
        if (failure?.code !== 40401) throw failure
      }
      const data = await admitPreAdmission(admitTarget.value.pre_admission_no, {
        attending_doctor_id: admitForm.attending_doctor_id.trim(),
        responsible_nursing_resource: admitForm.responsible_nursing_resource.trim() || undefined,
        nursing_level: admitForm.nursing_level.trim(),
        condition_level: admitForm.condition_level.trim(),
        chief_complaint: admitForm.chief_complaint.trim(),
        admission_diagnosis: admitForm.admission_diagnosis.trim(),
        effective_admitted_at_ms: toEpochMs(admitForm.effective_admitted_at) || 0,
        reason: admitForm.reason.trim(),
        expected_version: admitTarget.value.version
      })
      const encounter = data?.encounter
      if (!encounter?.encounter_no) throw new Error('服务端未返回住院号')
      admitVisible.value = false
      ElMessage.success('正式入院办理成功')
      await loadPreAdmissions()
      if (typeof onAdmitted === 'function') onAdmitted(encounter)
      return encounter
    } catch (failure) {
      admitError.value = failure?.message || '确认入院失败'
      if (failure?.code === 40901) await loadPreAdmissions()
      return null
    } finally {
      admitting.value = false
    }
  }

  const cancelVisible = ref(false)
  const cancelling = ref(false)
  const cancelError = ref('')
  const cancelTarget = ref(null)
  const cancelForm = reactive({ reason: '' })

  function openCancel(row) {
    cancelTarget.value = row
    cancelForm.reason = ''
    cancelError.value = ''
    cancelVisible.value = true
  }

  async function submitCancel() {
    if (cancelling.value || !cancelTarget.value) return null
    cancelError.value = ''
    if (!cancelForm.reason.trim()) {
      cancelError.value = '请填写取消原因'
      return null
    }
    cancelling.value = true
    try {
      const data = await cancelPreAdmission(cancelTarget.value.pre_admission_no, {
        expected_version: cancelTarget.value.version,
        reason: cancelForm.reason.trim()
      })
      cancelVisible.value = false
      await loadPreAdmissions()
      ElMessage.success('预入院已取消，预留床位已释放')
      return data?.pre_admission || null
    } catch (failure) {
      cancelError.value = failure?.message || '取消预入院失败'
      if (failure?.code === 40901) await loadPreAdmissions()
      return null
    } finally {
      cancelling.value = false
    }
  }

  function statusLabel(row) {
    return labelOf(PRE_ADMISSION_STATUS_LABELS, row?.status)
  }

  function timeLabel(ms) {
    return ms ? formatDateTime(ms) : '—'
  }

  return {
    preAdmissions,
    loading,
    error,
    statusFilter,
    wardFilter,
    patientFilter,
    page,
    limit,
    loadPreAdmissions,
    search,
    resetFilters,
    createVisible,
    creating,
    createError,
    createForm,
    openCreate,
    onWardChange,
    submitCreate,
    reserveVisible,
    reserving,
    reserveError,
    reserveTarget,
    reserveForm,
    openReserve,
    submitReserve,
    admitVisible,
    admitting,
    admitError,
    admitTarget,
    admitForm,
    openAdmit,
    submitAdmit,
    cancelVisible,
    cancelling,
    cancelError,
    cancelTarget,
    cancelForm,
    openCancel,
    submitCancel,
    statusLabel,
    timeLabel
  }
}
