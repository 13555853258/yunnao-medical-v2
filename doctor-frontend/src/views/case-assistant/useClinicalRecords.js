import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createDoctorRecord,
  listDoctorRecords,
  transitionDoctorRecord
} from '@/api/inpatient'
import { catalog as fetchExamCatalog } from '@/api/outpatient-exams'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import {
  CLOSED_ENCOUNTER_STATUSES,
  GENERAL_CLINICAL_REQUEST_KIND_VALUES,
  INPATIENT_RECORD_TRANSITION_LABELS,
  INPATIENT_RECORD_TYPE_LABELS,
  SAFETY_DOUBLE_CHECK_TYPES,
  formatInpatientRecordData,
  labelOf,
  newRequestId,
  parseJsonObject,
  recordActionOptions,
  splitListInput,
  toEpochMs
} from '@/utils/caseAssistant'

export const CLINICAL_CREATE_TYPES = [
  'ORDER',
  'MEDICATION_ORDER',
  'CLINICAL_REQUEST',
  'INFORMED_CONSENT',
  'PATIENT_CONFIRMATION',
  'FOLLOW_UP',
  'CRITICAL_VALUE',
  'SAFETY_EVENT',
  'ISOLATION',
  'ADVERSE_EVENT',
  'OCCUPATIONAL_EXPOSURE'
]

export const SAFETY_RECORD_TYPES = [
  'CRITICAL_VALUE',
  'SAFETY_EVENT',
  'ISOLATION',
  'ADVERSE_EVENT',
  'OCCUPATIONAL_EXPOSURE',
  'COMPLAINT'
]

export const CLINICAL_RESOURCE_FILTERS = [
  'ORDER',
  'MEDICATION_ORDER',
  'CLINICAL_REQUEST',
  'INFORMED_CONSENT',
  'PATIENT_CONFIRMATION',
  'FOLLOW_UP',
  'DISCHARGE_APPLICATION',
  'TRANSFER',
  'CRITICAL_VALUE',
  'SAFETY_EVENT',
  'ISOLATION',
  'ADVERSE_EVENT',
  'OCCUPATIONAL_EXPOSURE',
  'COMPLAINT',
  'SPECIMEN'
]

export function useClinicalRecords({ encounter }) {
  const store = useCaseAssistantStore()
  const currentEncounter = () => (typeof encounter === 'function' ? encounter() : encounter)

  function isEncounterClosed() {
    return CLOSED_ENCOUNTER_STATUSES.includes(currentEncounter()?.status)
  }

  const records = ref([])
  const loading = ref(false)
  const error = ref('')
  const resourceFilter = ref('')
  const statusFilter = ref('')
  const page = ref(1)
  const limit = ref(20)

  let listSeq = 0
  async function loadRecords() {
    const seq = ++listSeq
    loading.value = true
    error.value = ''
    try {
      const data = await listDoctorRecords({
        encounter_no: currentEncounter()?.encounter_no || '',
        resource_type: resourceFilter.value || undefined,
        status: String(statusFilter.value ?? '').trim() || undefined,
        limit: limit.value,
        offset: (page.value - 1) * limit.value
      })
      if (seq !== listSeq) return
      records.value = Array.isArray(data?.records) ? data.records : []
    } catch (failure) {
      if (seq !== listSeq) return
      records.value = []
      error.value = failure?.message || '加载住院临床记录失败'
    } finally {
      if (seq === listSeq) loading.value = false
    }
  }

  function search() {
    if (page.value === 1) loadRecords()
    else page.value = 1
  }

  function resetFilters() {
    resourceFilter.value = ''
    statusFilter.value = ''
    search()
  }

  watch(page, () => loadRecords())
  watch(limit, () => (page.value === 1 ? loadRecords() : (page.value = 1)))

  // -------------------------------------------------------------------------
  // 新建临床记录
  // -------------------------------------------------------------------------
  const createVisible = ref(false)
  const creating = ref(false)
  const createError = ref('')
  const createType = ref('ORDER')
  // 同一表单内容的一次创建尝试复用同一 business_no / requestId，超时重试不会生成重复记录。
  let createAttempt = null
  const createForm = reactive({
    priority: 'NORMAL',
    effective_at: null,
    // 医嘱
    order_kind: 'LONG_TERM',
    content: '',
    // 药品医嘱
    drug_name: '',
    dose: '',
    route: 'PO',
    frequency: '',
    boxes: 1,
    // 临床申请
    request_kind: 'LAB',
    items: '',
    summary: '',
    indication: '',
    exam_item_id: '',
    exam_name: '',
    // 知情同意
    consent_type: 'SURGERY',
    title: '',
    statement: '',
    risks: '',
    alternatives: '',
    procedure_code: '',
    // 患者确认 / 随访
    plan: '',
    follow_up_at: null,
    // 安全事件 / 危急值 / 隔离 / 不良事件
    incident_category: '',
    incident_severity: 'MODERATE',
    description: '',
    immediate_action: '',
    occurred_at: null,
    discovered_at: null,
    notes: ''
  })

  function openCreate(type = 'ORDER') {
    createType.value = type
    createError.value = ''
    createAttempt = null
    Object.assign(createForm, {
      priority: 'NORMAL',
      effective_at: null,
      order_kind: 'LONG_TERM',
      content: '',
      drug_name: '',
      dose: '',
      route: 'PO',
      frequency: '',
      boxes: 1,
      request_kind: 'LAB',
      items: '',
      summary: '',
      indication: '',
      exam_item_id: '',
      exam_name: '',
      consent_type: 'SURGERY',
      title: '',
      statement: '',
      risks: '',
      alternatives: '',
      procedure_code: '',
      plan: '',
      follow_up_at: null,
      incident_category: '',
      incident_severity: 'MODERATE',
      description: '',
      immediate_action: '',
      occurred_at: new Date(),
      discovered_at: new Date(),
      notes: ''
    })
    createVisible.value = true
    loadExamCatalogIfNeeded()
  }

  // 住院检查申请目录：与门诊/检查调度共用 exam-catalog，目录不可用时仍可手工填写并提交。
  const examCatalog = ref([])
  const examCatalogLoading = ref(false)
  const examCatalogError = ref('')
  let examCatalogLoaded = false
  let examCatalogSeq = 0

  async function loadExamCatalog() {
    const seq = ++examCatalogSeq
    examCatalogLoading.value = true
    examCatalogError.value = ''
    try {
      const data = await fetchExamCatalog()
      if (seq !== examCatalogSeq) return
      const items = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : []
      examCatalog.value = items.filter((item) => item && item.code && item.name)
      examCatalogLoaded = true
    } catch (failure) {
      if (seq !== examCatalogSeq) return
      examCatalogError.value =
        failure?.message || '检查项目目录暂不可用，可手工填写项目名称后继续申请'
    } finally {
      if (seq === examCatalogSeq) examCatalogLoading.value = false
    }
  }

  function loadExamCatalogIfNeeded() {
    if (!examCatalogLoaded && !examCatalogLoading.value) loadExamCatalog()
  }

  function onExamItemChange(code) {
    const item = examCatalog.value.find((entry) => entry.code === code)
    createForm.exam_name = item?.name || ''
  }

  watch(
    () => [createVisible.value, createType.value, createForm.request_kind],
    () => {
      if (
        createVisible.value &&
        createType.value === 'CLINICAL_REQUEST' &&
        createForm.request_kind === 'IMAGING'
      ) {
        loadExamCatalogIfNeeded()
      }
    }
  )

  function businessNo(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`.toUpperCase()
  }

  function buildCreatePayload() {
    const type = createType.value
    const notes = createForm.notes.trim()
    if (type === 'ORDER') {
      if (!createForm.content.trim()) return { error: '请填写医嘱内容' }
      return {
        prefix: 'ORD',
        priority: createForm.priority,
        data: {
          order_kind: createForm.order_kind,
          content: createForm.content.trim(),
          summary: createForm.content.trim(),
          notes
        }
      }
    }
    if (type === 'MEDICATION_ORDER') {
      if (!createForm.drug_name.trim()) return { error: '请填写药品名称' }
      if (!createForm.dose.trim()) return { error: '请填写剂量，例如 0.5 g' }
      if (!createForm.route.trim()) return { error: '请选择给药途径' }
      if (!createForm.frequency.trim()) return { error: '请填写频次，例如 bid' }
      const boxes = Number(createForm.boxes)
      if (!Number.isInteger(boxes) || boxes < 1 || boxes > 1000) {
        return { error: '盒数必须为 1–1000 的整数' }
      }
      return {
        prefix: 'MED',
        priority: createForm.priority,
        data: {
          drug_name: createForm.drug_name.trim(),
          dose: createForm.dose.trim(),
          route: createForm.route.trim(),
          frequency: createForm.frequency.trim(),
          boxes,
          notes
        }
      }
    }
    if (type === 'CLINICAL_REQUEST') {
      if (!GENERAL_CLINICAL_REQUEST_KIND_VALUES.includes(createForm.request_kind)) {
        return { error: '通用临床记录仅支持检验（LAB）或影像检查（IMAGING）申请；手术、输血等请使用专科面板' }
      }
      if (!createForm.summary.trim()) return { error: '请填写申请内容摘要' }
      const items = splitListInput(createForm.items)
      const isImaging = createForm.request_kind === 'IMAGING'
      const examItemId = isImaging ? String(createForm.exam_item_id || '').trim() : ''
      const catalogItem = examItemId
        ? examCatalog.value.find((item) => item.code === examItemId)
        : null
      const examName = String(
        catalogItem?.name ||
          createForm.exam_name ||
          items.join('、') ||
          createForm.summary.trim()
      )
        .trim()
        .slice(0, 120)
      return {
        prefix: 'REQ',
        priority: createForm.priority,
        data: {
          request_kind: createForm.request_kind,
          items,
          summary: createForm.summary.trim(),
          indication: createForm.indication.trim(),
          notes,
          ...(examItemId ? { exam_item_id: examItemId } : {}),
          ...(examName ? { exam_name: examName } : {})
        }
      }
    }
    if (type === 'INFORMED_CONSENT') {
      if (!createForm.title.trim()) return { error: '请填写知情同意标题' }
      if (!createForm.statement.trim()) return { error: '请填写告知内容' }
      if (!createForm.risks.trim()) return { error: '请填写风险说明' }
      if (!createForm.alternatives.trim()) return { error: '请填写替代方案' }
      if (createForm.consent_type !== 'TREATMENT_REFUSAL' && !createForm.procedure_code.trim()) {
        return { error: '非拒绝治疗类知情同意必须填写操作/手术编码' }
      }
      return {
        prefix: 'CONSENT',
        priority: createForm.priority,
        data: {
          consent_type: createForm.consent_type,
          title: createForm.title.trim(),
          statement: createForm.statement.trim(),
          risks: createForm.risks.trim(),
          alternatives: createForm.alternatives.trim(),
          procedure_code: createForm.procedure_code.trim(),
          notes
        }
      }
    }
    if (type === 'PATIENT_CONFIRMATION') {
      if (!createForm.title.trim()) return { error: '请填写确认项标题' }
      if (!createForm.statement.trim()) return { error: '请填写需患者确认的内容' }
      return {
        prefix: 'PCONF',
        priority: createForm.priority,
        data: {
          title: createForm.title.trim(),
          statement: createForm.statement.trim(),
          content: createForm.statement.trim(),
          notes
        }
      }
    }
    if (type === 'FOLLOW_UP') {
      if (!createForm.title.trim()) return { error: '请填写随访标题' }
      if (!createForm.plan.trim()) return { error: '请填写随访计划' }
      return {
        prefix: 'FU',
        priority: createForm.priority,
        data: {
          title: createForm.title.trim(),
          plan: createForm.plan.trim(),
          follow_up_at_ms: toEpochMs(createForm.follow_up_at) || 0,
          notes
        }
      }
    }
    if (type === 'CRITICAL_VALUE' || type === 'SAFETY_EVENT' || type === 'ISOLATION') {
      if (!createForm.title.trim()) return { error: '请填写标题' }
      if (!createForm.summary.trim()) return { error: '请填写内容说明' }
      const prefixMap = { CRITICAL_VALUE: 'CRIT', SAFETY_EVENT: 'SAFE', ISOLATION: 'ISO' }
      return {
        prefix: prefixMap[type],
        priority: createForm.priority,
        data: {
          title: createForm.title.trim(),
          summary: createForm.summary.trim(),
          description: createForm.summary.trim(),
          notes
        }
      }
    }
    if (type === 'ADVERSE_EVENT' || type === 'OCCUPATIONAL_EXPOSURE') {
      if (!createForm.incident_category.trim()) return { error: '请填写事件类别' }
      if (!createForm.incident_severity) return { error: '请选择严重程度' }
      if (!createForm.description.trim()) return { error: '请填写事件描述' }
      if (!createForm.immediate_action.trim()) return { error: '请填写立即处理措施' }
      const occurredAt = toEpochMs(createForm.occurred_at)
      const discoveredAt = toEpochMs(createForm.discovered_at)
      if (!occurredAt || occurredAt <= 0) return { error: '请填写事件发生时间' }
      if (!discoveredAt || discoveredAt <= 0) return { error: '请填写发现时间' }
      if (discoveredAt < occurredAt) return { error: '发现时间不能早于发生时间' }
      return {
        prefix: type === 'ADVERSE_EVENT' ? 'AE' : 'OCC',
        priority: createForm.priority,
        data: {
          category: createForm.incident_category.trim(),
          severity: createForm.incident_severity,
          description: createForm.description.trim(),
          immediate_action: createForm.immediate_action.trim(),
          occurred_at_ms: occurredAt,
          discovered_at_ms: discoveredAt,
          notes
        }
      }
    }
    return { error: '不支持的记录类型' }
  }

  function createAttemptFingerprint({ encounterNo, priority, effectiveAtMs, dataJson, prefix }) {
    return JSON.stringify([createType.value, prefix, encounterNo, priority, effectiveAtMs, dataJson])
  }

  async function submitCreate() {
    if (creating.value) return null
    createError.value = ''
    if (isEncounterClosed()) {
      createError.value = '住院记录已关闭，不能新建临床记录'
      return null
    }
    const built = buildCreatePayload()
    if (built.error) {
      createError.value = built.error
      return null
    }
    const encounterNo = currentEncounter()?.encounter_no || ''
    const priority = built.priority || 'NORMAL'
    const effectiveAtMs = toEpochMs(createForm.effective_at) || 0
    const dataJson = JSON.stringify(built.data)
    const fingerprint = createAttemptFingerprint({
      encounterNo,
      priority,
      effectiveAtMs,
      dataJson,
      prefix: built.prefix
    })
    if (!createAttempt || createAttempt.fingerprint !== fingerprint) {
      createAttempt = {
        fingerprint,
        businessNo: businessNo(built.prefix),
        requestId: newRequestId()
      }
    }
    creating.value = true
    try {
      const data = await createDoctorRecord({
        resource_type: createType.value,
        business_no: createAttempt.businessNo,
        encounter_no: encounterNo,
        priority,
        effective_at_ms: effectiveAtMs,
        data_json: dataJson,
        requestId: createAttempt.requestId
      })
      createAttempt = null
      createVisible.value = false
      ElMessage.success(`已创建${labelOf(INPATIENT_RECORD_TYPE_LABELS, createType.value)}`)
      await loadRecords()
      return data?.record || null
    } catch (failure) {
      createError.value = failure?.message || '创建临床记录失败'
      return null
    } finally {
      creating.value = false
    }
  }

  // -------------------------------------------------------------------------
  // 状态转换
  // -------------------------------------------------------------------------
  const transitionVisible = ref(false)
  const transitioning = ref(false)
  const transitionError = ref('')
  const transitionTarget = ref(null)
  const transitionForm = reactive({
    action: '',
    reason: '',
    data_json: '',
    disposition: '',
    wasted_volume_ml: null,
    secondary_actor_id: '',
    effective_at: null
  })

  function actionNeedsSecondary(record, action) {
    if (!record || !action) return false
    if (record.resource_type === 'DISCHARGE_APPLICATION' && action === 'CONFIRM') return true
    if (action === 'CLOSE' && SAFETY_DOUBLE_CHECK_TYPES.includes(record.resource_type)) return true
    const data = parseJsonObject(record.data_json, {})
    const kind = String(data.request_kind || '').toUpperCase()
    if (action === 'DISCARD') return true
    if (action === 'START' && ['SURGERY', 'TRANSFUSION'].includes(kind)) return true
    return false
  }

  function actionDataTemplate(record, action) {
    if (action === 'SECOND_REVIEW') {
      return JSON.stringify({
        reviewer_id: store.doctorId || '',
        reviewed_at_ms: Date.now(),
        review_result: ''
      }, null, 2)
    }
    return ''
  }

  function onTransitionActionChange() {
    if (!transitionTarget.value) return
    transitionForm.disposition = ''
    transitionForm.wasted_volume_ml = null
    transitionForm.data_json = actionDataTemplate(transitionTarget.value, transitionForm.action)
  }

  function openTransition(record) {
    if (isEncounterClosed()) {
      ElMessage.warning('住院记录已关闭，临床记录只读，不能执行操作')
      return
    }
    const actions = recordActionOptions(record)
    if (actions.length === 0) {
      ElMessage.info('该记录当前状态没有可执行的操作')
      return
    }
    transitionTarget.value = record
    transitionForm.action = actions[0]
    transitionForm.reason = ''
    transitionForm.disposition = ''
    transitionForm.wasted_volume_ml = null
    transitionForm.secondary_actor_id = ''
    transitionForm.effective_at = null
    transitionForm.data_json = actionDataTemplate(record, actions[0])
    transitionError.value = ''
    transitionVisible.value = true
  }

  async function submitTransition() {
    if (transitioning.value || !transitionTarget.value) return null
    transitionError.value = ''
    if (isEncounterClosed()) {
      transitionError.value = '住院记录已关闭，临床记录只读，不能执行操作'
      return null
    }
    if (!transitionForm.action) {
      transitionError.value = '请选择要执行的操作'
      return null
    }
    if (!transitionForm.reason.trim()) {
      transitionError.value = '请填写操作原因'
      return null
    }
    const secondary = transitionForm.secondary_actor_id.trim()
    if (actionNeedsSecondary(transitionTarget.value, transitionForm.action) && !secondary) {
      transitionError.value = `${labelOf(INPATIENT_RECORD_TRANSITION_LABELS, transitionForm.action)}必须填写第二执行者医生工号`
      return null
    }
    let dataJson = transitionForm.data_json.trim()
    let parsedData = null
    if (dataJson) {
      try {
        const parsed = JSON.parse(dataJson)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('not object')
        }
        parsedData = parsed
        dataJson = JSON.stringify(parsed)
      } catch {
        transitionError.value = '补充说明数据必须是合法的 JSON 对象'
        return null
      }
    }
    const resourceType = transitionTarget.value.resource_type
    const isDiscard = transitionForm.action === 'DISCARD'
    const needsDisposition =
      isDiscard || (transitionForm.action === 'CLOSE' && SAFETY_RECORD_TYPES.includes(resourceType))
    if (needsDisposition) {
      const disposition =
        transitionForm.disposition.trim() || String(parsedData?.disposition || '').trim()
      if (!disposition) {
        transitionError.value = isDiscard
          ? '废弃/退回血液制品时，请在“处置说明”中填写处置结果'
          : '关闭该记录时，请在“处置说明”中填写处置结果'
        return null
      }
      const merged = { ...(parsedData || {}), disposition }
      if (isDiscard) {
        const volume = Number(transitionForm.wasted_volume_ml)
        if (!Number.isFinite(volume) || volume <= 0) {
          transitionError.value = '废弃/退回血液制品时，请填写退回或废弃血量（大于 0）'
          return null
        }
        merged.returned_or_wasted_volume_ml = volume
      }
      parsedData = merged
      dataJson = JSON.stringify(merged)
    }
    transitioning.value = true
    try {
      const data = await transitionDoctorRecord(transitionTarget.value.record_id, {
        action: transitionForm.action,
        expected_version: transitionTarget.value.version,
        reason: transitionForm.reason.trim(),
        data_json: dataJson || undefined,
        secondary_actor_id: secondary || undefined,
        effective_at_ms: toEpochMs(transitionForm.effective_at) || 0
      })
      transitionVisible.value = false
      ElMessage.success(`已执行：${labelOf(INPATIENT_RECORD_TRANSITION_LABELS, transitionForm.action)}`)
      await loadRecords()
      return data?.record || null
    } catch (failure) {
      if (failure?.code === 40901) {
        transitionError.value = '记录已被他人更新，已刷新最新列表；你的输入已保留，请关闭后重新打开该记录再确认。'
        await loadRecords()
      } else {
        transitionError.value = failure?.message || '执行操作失败'
      }
      return null
    } finally {
      transitioning.value = false
    }
  }

  function summary(record) {
    return formatInpatientRecordData(record) || '—'
  }

  return {
    records,
    loading,
    error,
    resourceFilter,
    statusFilter,
    page,
    limit,
    loadRecords,
    search,
    resetFilters,
    createVisible,
    creating,
    createError,
    createType,
    createForm,
    examCatalog,
    examCatalogLoading,
    examCatalogError,
    loadExamCatalog,
    onExamItemChange,
    openCreate,
    submitCreate,
    transitionVisible,
    transitioning,
    transitionError,
    transitionTarget,
    transitionForm,
    openTransition,
    onTransitionActionChange,
    actionNeedsSecondary,
    submitTransition,
    summary
  }
}
