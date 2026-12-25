// 病例助手（住院病案）接口约定：所有枚举与展示转换集中在此，页面不直接拼写后端英文枚举。

export const DOC_TYPES = [
  'ADMISSION_RECORD',
  'FIRST_PROGRESS_NOTE',
  'DAILY_PROGRESS_NOTE',
  'DISCHARGE_SUMMARY',
  'NURSING_RECORD',
  'HANDOVER_RECORD',
  'RESCUE_RECORD'
]

export const DOC_TYPE_LABELS = {
  ADMISSION_RECORD: '入院记录',
  FIRST_PROGRESS_NOTE: '首次病程记录',
  DAILY_PROGRESS_NOTE: '日常病程记录',
  DISCHARGE_SUMMARY: '出院小结',
  NURSING_RECORD: '护理记录',
  HANDOVER_RECORD: '交接班记录',
  RESCUE_RECORD: '抢救记录'
}

export const DOCUMENT_STATUS_LABELS = {
  DRAFT: '草稿',
  GENERATED: 'AI 已生成（待审核）',
  QC_BLOCKED: '质控阻断',
  READY_TO_SUBMIT: '可提交',
  SUBMITTED: '已提交',
  SIGNED: '已签署',
  REVISED: '已修订',
  ARCHIVED: '已归档'
}

export const DOCUMENT_STATUS_TONES = {
  DRAFT: 'info',
  GENERATED: 'warning',
  QC_BLOCKED: 'danger',
  READY_TO_SUBMIT: 'success',
  SUBMITTED: 'success',
  SIGNED: 'success',
  REVISED: 'warning',
  ARCHIVED: 'info'
}

// 只有草稿 / AI 待审核文书允许继续使用 AI 生成（后端 generation 存储层仅接受这两种状态）。
export const EDITABLE_DOCUMENT_STATUSES = ['DRAFT', 'GENERATED', 'QC_BLOCKED', 'READY_TO_SUBMIT']
export const SUBMITTABLE_DOCUMENT_STATUSES = ['DRAFT', 'GENERATED', 'READY_TO_SUBMIT']
export const AI_EDITABLE_DOCUMENT_STATUSES = ['DRAFT', 'GENERATED']

export const DOCUMENT_SOURCE_LABELS = {
  MANUAL: '人工',
  AI: 'AI 生成',
  IMPORT: '导入',
  SYSTEM: '系统'
}

export const ENCOUNTER_STATUS_LABELS = {
  PRE_ADMISSION: '已登记未入院',
  ADMITTED: '已入院',
  IN_HOSPITAL: '在院',
  DISCHARGE_PENDING: '出院流程中',
  DISCHARGED: '已出院（待归档）',
  ARCHIVED: '已归档'
}

export const ENCOUNTER_STATUS_TONES = {
  PRE_ADMISSION: 'info',
  ADMITTED: 'warning',
  IN_HOSPITAL: 'success',
  DISCHARGE_PENDING: 'warning',
  DISCHARGED: 'info',
  ARCHIVED: 'success'
}

export const BED_STATUS_LABELS = {
  AVAILABLE: '空闲',
  OCCUPIED: '已占用',
  CLEANING: '清洁中',
  DISABLED: '停用',
  MAINTENANCE: '维修中'
}

export const BED_STATUS_TONES = {
  AVAILABLE: 'success',
  OCCUPIED: 'warning',
  CLEANING: 'info',
  DISABLED: 'info',
  MAINTENANCE: 'danger'
}

export const GENDER_OPTIONS = [
  { value: 'ANY', label: '不限性别' },
  { value: 'MALE', label: '男' },
  { value: 'FEMALE', label: '女' }
]

export const GENDER_LABELS_MAP = GENDER_OPTIONS.reduce((map, item) => {
  map[item.value] = item.label
  return map
}, {})

// 病案资料中患者性别取值与后端 `genderAllowed` 保持一致（MALE / FEMALE / OTHER / UNKNOWN）。
export const PATIENT_GENDER_OPTIONS = [
  { value: 'MALE', label: '男' },
  { value: 'FEMALE', label: '女' },
  { value: 'OTHER', label: '其他' },
  { value: 'UNKNOWN', label: '未知' }
]

export const PATIENT_GENDER_LABELS = PATIENT_GENDER_OPTIONS.reduce((map, item) => {
  map[item.value] = item.label
  return map
}, {})

export const ACTIVE_ENCOUNTER_STATUSES = ['ADMITTED', 'IN_HOSPITAL', 'DISCHARGE_PENDING']
export const CLOSED_ENCOUNTER_STATUSES = ['DISCHARGED', 'ARCHIVED']

export const GENERATION_STATUS_LABELS = {
  PENDING: '排队中',
  PROCESSING: '生成中',
  READY: '已生成候选（待审核）',
  FAILED: '生成失败'
}

export const GENERATION_STATUS_TONES = {
  PENDING: 'warning',
  PROCESSING: 'warning',
  READY: 'success',
  FAILED: 'danger'
}

export const EXPORT_STATUS_TONES = {
  PENDING: 'warning',
  PROCESSING: 'warning',
  READY: 'success',
  FAILED: 'danger'
}

export const CARE_PRIORITY_TONES = {
  LOW: 'info',
  NORMAL: 'warning',
  HIGH: 'danger'
}

export const ICD_PACKAGE_STATUS_LABELS = {
  ACTIVE: '已启用',
  DISABLED: '已停用'
}

export const ADJUDICATION_DECISION_LABELS = {
  CONFIRM: '确认缺陷成立',
  DISMISS: '驳回缺陷（不成立）',
  WAIVE: '豁免',
  RESOLVE: '标记已解决'
}

export const ENCOUNTER_EVENT_TYPE_LABELS = {
  ADMISSION: '办理入院',
  BED_TRANSFER: '转床',
  CASE_ARCHIVED: '病案归档',
  CARE_TASK_DISPATCHED: '护理任务派遣',
  CARE_TASK_COMPLETED: '护理任务完成',
  DISCHARGE: '办理出院',
  DOCUMENT_CREATED: '创建文书',
  DOCUMENT_VERSION_UPDATED: '保存文书新版本',
  DOCUMENT_SUBMITTED: '提交文书',
  DOCUMENT_SIGNED: '签署文书',
  DOCUMENT_REVISED: '修订文书',
  DOCUMENT_AI_GENERATED: 'AI 生成文书',
  QUALITY_CHECKED: '质控完成',
  ENCOUNTER_UPDATE: '更新住院信息'
}

export const CARE_TASK_STATUS_LABELS = {
  DISPATCHED: '已派遣',
  COMPLETED: '已完成'
}

export const CARE_PRIORITY_LABELS = {
  LOW: '低',
  NORMAL: '普通',
  HIGH: '高'
}

export const CARE_SOURCE_TYPE_LABELS = {
  SIM_NURSE: '模拟护士',
  ROBOT: '机器人',
  DEVICE: '设备',
  WARD_DOCTOR: '病区医生'
}

// 任务类别由护理执行来源的 task_categories 自由定义；这里为演示/种子中的英文代码提供中文展示，值仍保持原样。
export const CARE_TASK_KIND_LABELS = {
  VITAL_SIGNS: '生命体征测量',
  NURSING_OBSERVATION: '护理观察',
  HANDOVER: '交接班',
  WARD_ROUND: '病区查房',
  DELIVERY: '物品配送',
  RISK_REASSESS: '风险评估',
  ABNORMAL_OBSERVATION: '异常观察',
  MEDICATION: '用药护理',
  SPECIMEN: '标本采集',
  BASIC_NURSING: '基础护理'
}

export const CASE_FIELD_LABELS = {
  patient_id: '患者 ID',
  display_name: '姓名',
  gender: '性别',
  age: '年龄',
  identity_no: '证件号',
  contact: '联系方式',
  allergies: '过敏史',
  chronic_diseases: '慢性病史',
  past_history: '既往史',
  personal_history: '个人史',
  family_history: '家族史',
  immunizations: '预防接种史',
  history_summary: '病史摘要'
}

export const CASE_FIELD_ORDER = [
  'display_name',
  'gender',
  'age',
  'identity_no',
  'contact',
  'allergies',
  'chronic_diseases',
  'past_history',
  'personal_history',
  'family_history',
  'immunizations',
  'history_summary'
]

export const CASE_ARRAY_FIELDS = ['allergies', 'chronic_diseases', 'immunizations']
export const CASE_LONG_TEXT_FIELDS = ['past_history', 'personal_history', 'family_history', 'history_summary']

export const FIELD_STATE_LABELS = {
  AVAILABLE: '已提供',
  KNOWN_NONE: '明确为无',
  NOT_PROVIDED: '来源未提供',
  IMPORT_FAILED: '读取失败',
  CONFLICT: '与来源存在差异'
}

export const FIELD_STATE_TONES = {
  AVAILABLE: 'success',
  KNOWN_NONE: 'info',
  NOT_PROVIDED: 'info',
  IMPORT_FAILED: 'danger',
  CONFLICT: 'warning'
}

export const IMPORT_STATUS_LABELS = {
  PENDING: '待确认',
  NO_CHANGES: '无变化',
  IMPORT_FAILED: '读取失败',
  ACCEPTED: '已接受',
  DISCARDED: '已放弃'
}

export const IMPORT_STATUS_TONES = {
  PENDING: 'warning',
  NO_CHANGES: 'info',
  IMPORT_FAILED: 'danger',
  ACCEPTED: 'success',
  DISCARDED: 'info'
}

export const DEADLINE_STATUS_LABELS = {
  PENDING: '进行中',
  OVERDUE: '已超时',
  COMPLETED: '已完成'
}

export const DEADLINE_STATUS_TONES = {
  PENDING: 'warning',
  OVERDUE: 'danger',
  COMPLETED: 'success'
}

export const QUALITY_DETERMINISTIC_LABELS = {
  PASS: '确定性规则通过',
  FAIL: '确定性规则未通过'
}

export const AI_STATUS_LABELS = {
  NOT_REQUESTED: '未请求 AI 质控',
  PENDING: 'AI 质控排队中',
  PROCESSING: 'AI 质控处理中',
  READY: 'AI 质控已完成',
  FAILED: 'AI 质控失败（不得视为通过）'
}

export const AI_STATUS_TONES = {
  NOT_REQUESTED: 'info',
  PENDING: 'warning',
  PROCESSING: 'warning',
  READY: 'success',
  FAILED: 'danger'
}

export const DEFECT_SOURCE_LABELS = {
  DETERMINISTIC: '确定性规则',
  AI: 'AI 质控'
}

export const DEFECT_SEVERITY_LABELS = {
  BLOCKER: '阻断',
  WARNING: '警告',
  INFO: '提示'
}

export const DEFECT_SEVERITY_TONES = {
  BLOCKER: 'danger',
  WARNING: 'warning',
  INFO: 'info'
}

export const DEFECT_STATUS_LABELS = {
  OPEN: '待处理',
  NEEDS_DOCTOR_DECISION: '待医生裁决',
  REMEDIATION_SUBMITTED: '已提交整改证据',
  RESOLVED: '已解决',
  DISMISSED: '已驳回',
  WAIVED: '已豁免'
}

export const DEFECT_STATUS_TONES = {
  OPEN: 'danger',
  NEEDS_DOCTOR_DECISION: 'warning',
  REMEDIATION_SUBMITTED: 'warning',
  RESOLVED: 'success',
  DISMISSED: 'info',
  WAIVED: 'info'
}

export const DEFECT_TERMINAL_STATUSES = ['RESOLVED', 'DISMISSED', 'WAIVED']

export const ADJUDICATION_DECISIONS = [
  { value: 'CONFIRM', label: '确认缺陷成立' },
  { value: 'DISMISS', label: '驳回缺陷（不成立）' },
  { value: 'WAIVE', label: '豁免（必须填写到期时间）' },
  { value: 'RESOLVE', label: '标记已解决' }
]

export const HOMEPAGE_STATUS_LABELS = {
  DRAFT: '草稿',
  CONFIRMED: '已确认',
  STALE: '已过期（需刷新）'
}

export const HOMEPAGE_STATUS_TONES = {
  DRAFT: 'warning',
  CONFIRMED: 'success',
  STALE: 'danger'
}

export const HOMEPAGE_FIELD_LABELS = {
  patient_id: '患者 ID',
  display_name: '姓名',
  gender: '性别',
  admission_diagnosis: '入院诊断',
  department: '科室',
  ward_id: '病区',
  attending_doctor_id: '主治医生',
  admitted_at_ms: '入院时间',
  discharged_at_ms: '出院时间',
  outcome: '转归',
  surgery: '手术',
  procedures: '操作',
  prescriptions: '处方',
  expenses: '费用'
}

export const HOMEPAGE_EDITABLE_FIELDS = [
  'display_name',
  'gender',
  'admission_diagnosis',
  'department',
  'ward_id',
  'attending_doctor_id',
  'admitted_at_ms',
  'discharged_at_ms',
  'outcome',
  'surgery',
  'procedures',
  'prescriptions',
  'expenses'
]

// 未接入的外部数据：只能人工导入（MANUAL_IMPORT）或保持缺失（MISSING）
export const HOMEPAGE_EXTERNAL_FIELDS = ['surgery', 'procedures', 'prescriptions', 'expenses']

export const HOMEPAGE_FIELD_STATE_LABELS = {
  AVAILABLE: '已提供',
  AUTO_FILLED: '自动填充',
  MANUAL: '人工录入',
  MANUAL_IMPORT: '人工导入',
  MISSING: '缺失',
  CONFLICT: '冲突',
  NOT_CONNECTED: '未接入'
}

export const HOMEPAGE_FIELD_STATE_TONES = {
  AVAILABLE: 'success',
  AUTO_FILLED: 'success',
  MANUAL: 'success',
  MANUAL_IMPORT: 'warning',
  MISSING: 'info',
  CONFLICT: 'warning',
  NOT_CONNECTED: 'info'
}

export const ICD_ROLE_LABELS = {
  PRIMARY: '主要诊断',
  OTHER: '其他诊断'
}

export const ICD_STATUS_LABELS = {
  SUGGESTED: '待医生确认',
  CONFIRMED: '已确认',
  UNMAPPED: '未匹配（不生成编码）'
}

export const ICD_STATUS_TONES = {
  SUGGESTED: 'warning',
  CONFIRMED: 'success',
  UNMAPPED: 'info'
}

export const ICD_SOURCE_LABELS = {
  DETERMINISTIC: '确定性匹配',
  AI: 'AI 建议',
  DOCTOR: '医生确认'
}

export const ARCHIVE_STATUS_LABELS = {
  READY: '有效',
  SUPERSEDED: '已被新快照取代'
}

export const EXPORT_KIND_LABELS = {
  PDF: 'PDF',
  PRINT: '打印',
  STANDARD_PACKAGE: '标准数据包',
  EXPORT_MANIFEST: '导出清单'
}

export const EXPORT_STATUS_LABELS = {
  PENDING: '排队中',
  PROCESSING: '生成中',
  READY: '已完成',
  FAILED: '失败'
}

export const NURSING_LEVEL_OPTIONS = ['特级护理', '一级护理', '二级护理', '三级护理']
export const CONDITION_LEVEL_OPTIONS = ['病危', '病重', '稳定', '一般']

export const REQUEST_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/

export function labelOf(map, value, fallback = '—') {
  if (value === undefined || value === null || value === '') return fallback
  return map[value] || String(value)
}

export function newRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const random = Math.random().toString(36).slice(2, 12)
  return `fe-${Date.now()}-${random}`
}

// 兼容患者端健康档案与历史病案中可能保存的中文性别，统一映射为后端床位校验使用的英文枚举。
export function normalizePatientGender(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const upper = raw.toUpperCase()
  if (upper === 'MALE' || raw === '男' || raw === '男性') return 'MALE'
  if (upper === 'FEMALE' || raw === '女' || raw === '女性') return 'FEMALE'
  if (upper === 'OTHER' || raw === '其他') return 'OTHER'
  if (upper === 'UNKNOWN' || raw === '未知' || raw === '未指定') return 'UNKNOWN'
  return ''
}

export function needsPatientGenderNormalization(value) {
  const raw = String(value ?? '').trim()
  const normalized = normalizePatientGender(raw)
  return Boolean(normalized) && raw.toUpperCase() !== normalized
}

/**
 * 病案字段展示：空值必须结合 field_states 解释，不能把“来源未提供/读取失败”显示为“无”。
 */
export function genderDisplayText(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const normalized = normalizePatientGender(raw)
  if (normalized === 'UNKNOWN') return ''
  if (normalized && PATIENT_GENDER_LABELS[normalized]) return PATIENT_GENDER_LABELS[normalized]
  return raw
}

export function profileValueText(profile, fieldStates, field) {
  const value = profile?.[field]
  const state = fieldStates?.[field]
  // 年龄 0 在病案中表示未提供，不能显示成“0 岁”；性别 UNKNOWN 表示未指定。
  const ageMissing = field === 'age' && value !== undefined && value !== null && Number(value) <= 0
  if (field === 'gender') {
    const genderText = genderDisplayText(value)
    if (genderText) return genderText
  } else if (Array.isArray(value)) {
    const items = value.filter((item) => item !== undefined && item !== null && String(item).trim() !== '')
    if (items.length > 0) return items.join('、')
  } else if (
    !ageMissing &&
    value !== undefined &&
    value !== null &&
    String(value).trim() !== ''
  ) {
    return field === 'age' ? `${value} 岁` : String(value)
  }
  if (state === 'KNOWN_NONE') return '明确无'
  if (state === 'NOT_PROVIDED') return '来源未提供'
  if (state === 'IMPORT_FAILED') return '读取失败'
  if (state === 'CONFLICT') return '与来源存在差异，待确认'
  if (field === 'patient_id') return '—'
  return '未记录'
}

/**
 * 解析接口中 JSON 字符串编码的字段值（导入候选 diff_fields / current_values 等）。
 * 解析失败或为空时返回空字符串，由调用方结合字段状态兜底。
 */
export function profileFieldRawText(raw, field) {
  if (raw === undefined || raw === null || raw === '') return ''
  let value = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw)
    } catch {
      value = raw
    }
  }
  if (Array.isArray(value)) {
    const items = value
      .filter((item) => item !== undefined && item !== null && String(item).trim() !== '')
      .map((item) => String(item))
    return items.length > 0 ? items.join('、') : ''
  }
  if (value === null || value === undefined || value === '') return ''
  if (field === 'age' && Number(value) <= 0) return ''
  if (field === 'age') return `${value} 岁`
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return ''
    }
  }
  return String(value)
}

export function profileFieldState(state) {
  if (!state) return ''
  return labelOf(FIELD_STATE_LABELS, state)
}

/**
 * 将病案字段值规范化为可比较的稳定表示。
 * 导入候选 current_values 是后端 encodeProfileField 生成的 JSON 编码字符串，
 * 最新病案 profile 则是原始值；这里按字段类型统一解析，避免数组/年龄/性别/文本因编码差异误判。
 */
export function normalizeCaseFieldForCompare(value, field) {
  let parsed = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      parsed = value
    }
  }
  if (CASE_ARRAY_FIELDS.includes(field)) {
    let items = []
    if (Array.isArray(parsed)) items = parsed
    else if (typeof parsed === 'string') items = splitListInput(parsed)
    else if (parsed !== null && parsed !== undefined) items = [parsed]
    return items
      .filter((item) => item !== undefined && item !== null && String(item).trim() !== '')
      .map((item) => String(item).trim())
  }
  if (field === 'age') {
    const numeric = Number(parsed)
    return Number.isFinite(numeric) && numeric > 0 ? numeric : 0
  }
  if (field === 'gender') {
    const raw = String(parsed ?? '').trim()
    return normalizePatientGender(raw) || raw.toUpperCase()
  }
  if (parsed === null || parsed === undefined) return ''
  if (typeof parsed === 'object') {
    try {
      return JSON.stringify(parsed)
    } catch {
      return ''
    }
  }
  return String(parsed)
}

/**
 * 校验导入候选生成时的字段快照（current_values[field]）是否仍与最新病案资料一致。
 * 缺少快照时返回 false（无法证明未被人工修改，按不安全处理）。
 */
export function isImportFieldSnapshotCurrent(snapshotValues, field, profile) {
  if (
    !snapshotValues ||
    typeof snapshotValues !== 'object' ||
    !Object.prototype.hasOwnProperty.call(snapshotValues, field)
  ) {
    return false
  }
  const snapshot = normalizeCaseFieldForCompare(snapshotValues[field], field)
  const latest = normalizeCaseFieldForCompare(profile?.[field], field)
  return JSON.stringify(snapshot) === JSON.stringify(latest)
}

/**
 * 返回导入候选中快照已落后于最新病案的字段列表。
 */
export function findStaleImportFields(snapshotValues, fields, profile) {
  return (Array.isArray(fields) ? fields : []).filter(
    (field) => !isImportFieldSnapshotCurrent(snapshotValues, field, profile)
  )
}

export function homepageFieldState(state) {
  if (!state) return '未标注'
  return labelOf(HOMEPAGE_FIELD_STATE_LABELS, state)
}

export function splitListInput(text) {
  if (Array.isArray(text)) return text.map((item) => String(item).trim()).filter(Boolean)
  return String(text || '')
    .split(/[\n,，、;；]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item, index, list) => list.indexOf(item) === index)
}

export function joinListInput(list) {
  if (!Array.isArray(list)) return list ? String(list) : ''
  return list.filter((item) => item !== undefined && item !== null && String(item).trim() !== '').join('\n')
}

export function toDate(value) {
  if (value === undefined || value === null || value === '') return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'number') return Number.isFinite(value) ? new Date(value) : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const ms = Number(value.trim())
    return Number.isFinite(ms) ? new Date(ms) : null
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function toEpochMs(value) {
  const date = toDate(value)
  return date ? date.getTime() : undefined
}

function pad2(value) {
  return String(value).padStart(2, '0')
}

function isZeroTimestamp(ms) {
  if (ms === undefined || ms === null || ms === '') return true
  const numeric = Number(ms)
  return Number.isFinite(numeric) && numeric <= 0
}

export function formatDateTime(ms) {
  if (isZeroTimestamp(ms)) return '—'
  const date = toDate(ms)
  if (!date) return '—'
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function formatRemaining(seconds, status) {
  if (status === 'COMPLETED') return '已完成'
  if (seconds === undefined || seconds === null || Number.isNaN(Number(seconds))) return '—'
  const total = Number(seconds)
  if (total <= 0) return '已超时'
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (days > 0) return `${days} 天 ${hours} 小时`
  if (hours > 0) return `${hours} 小时 ${minutes} 分`
  return `${Math.max(minutes, 1)} 分钟`
}

export function shortHash(hash, length = 12) {
  if (!hash) return '—'
  const text = String(hash)
  return text.length > length ? `${text.slice(0, length)}…` : text
}

export function prettyJsonText(text) {
  if (text === undefined || text === null || text === '') return ''
  if (typeof text !== 'string') {
    try {
      return JSON.stringify(text, null, 2)
    } catch {
      return String(text)
    }
  }
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

export function decodeBase64ToBytes(content) {
  if (!content) return new Uint8Array(0)
  const binary = atob(content)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export function safeFileName(name, fallback = 'export.bin') {
  const cleaned = String(name || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 180)
  return cleaned || fallback
}

async function sha256Hex(bytes) {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null
  try {
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
  } catch {
    return null
  }
}

/**
 * 把导出接口返回的 Base64 内容下载到本地。
 * 若接口提供 contentHash，会先校验 SHA-256；不一致时不触发下载。
 */
export async function downloadBase64File({ fileName, contentType, content, contentHash }) {
  const bytes = decodeBase64ToBytes(content)
  let hashVerified = null
  if (contentHash) {
    const hex = await sha256Hex(bytes)
    if (hex !== null) hashVerified = hex === String(contentHash).toLowerCase()
  }
  if (hashVerified === false) {
    return { size: bytes.length, hashVerified: false, downloaded: false }
  }

  const blob = new Blob([bytes], { type: contentType || 'application/octet-stream' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = safeFileName(fileName)
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { size: bytes.length, hashVerified, downloaded: true }
}

const GATEWAY_CODE_MESSAGES = {
  40001: '请求参数有误，请检查后重试',
  40101: '登录已过期或当前账号无权执行此操作，请重新登录',
  40401: '未找到对应记录，或当前账号无权访问',
  40901: '数据版本已变化，请刷新后重新确认',
  40902: '目标资源暂时不可用，请刷新后重试',
  42901: '操作过于频繁，请稍后重试',
  50001: '服务内部错误，请稍后重试',
  50301: '服务暂时不可用，请稍后重试',
  50401: '上游服务超时，请稍后重试'
}

// 键统一为小写，覆盖 service/caseassistant 后端当前返回的全部业务提示。
const BACKEND_MESSAGE_MAP = {
  'invalid parameter': '请求参数有误，请检查后重试',
  'not found': '未找到对应记录，或当前账号无权访问',
  'unauthorized': '登录已过期或当前账号无权执行此操作，请重新登录',
  'session busy': '数据版本已变化，请刷新后重试',
  'rate limited': '操作过于频繁，请稍后重试',
  'internal error': '服务内部错误，请稍后重试',
  'cache unavailable': '服务暂时不可用，请稍后重试',
  'upstream timeout': '上游服务超时，请稍后重试',
  'version conflict': '数据版本已变化，请刷新后重试',
  'access store is unavailable': '权限服务暂不可用，请稍后重试',
  'operation already applied': '该操作已生效，无需重复提交',

  // 病案与导入候选
  'invalid create case request': '新建病案参数有误',
  'invalid update case request': '病案更新参数有误',
  'unsupported case field': '不支持的病案字段',
  'case version conflict': '病案版本已变化，请刷新后重新确认',
  'case was created concurrently': '病案已被同时创建，请刷新后重试',
  'changed_fields is required': '请至少修改一个字段',
  'changed field value is required': '变更字段缺少填写值',
  'duplicate changed field': '变更字段重复',
  'invalid field state': '字段状态不合法',
  'available field is empty': '标记为“已提供”的字段不能为空',
  'only list fields support KNOWN_NONE': '只有过敏史、慢病史等列表字段可以标记为“明确为无”',
  'invalid age': '年龄不合法（应为 1-150 岁）',
  'profile is required': '缺少病案资料',
  'history field too long': '病史字段过长（最多 4000 字）',
  'selected_fields is required': '请至少选择一个字段',
  'selected field is unavailable': '所选字段来源不可用，不能接受',
  'duplicate selected field': '所选字段重复',
  'invalid import request': '导入候选请求参数有误',
  'invalid import acceptance': '接受导入候选参数有误',
  'candidate belongs to another case': '导入候选属于其他病案，请重新导入',
  'candidate is not pending': '导入候选当前状态不可操作',
  'candidate has no pending changes': '导入候选没有待确认的差异',
  'candidate already accepted': '导入候选已被接受',
  'selection does not change the case': '所选字段与病案当前内容一致，没有变化',

  // 病区与床位
  'invalid ward request': '病区请求参数有误',
  'ward is disabled': '病区已停用',
  'invalid bed request': '床位请求参数有误',
  'bed position already exists': '该房间和床号已存在',
  'invalid bed status update': '床位状态更新参数有误',
  'bed status cannot be set manually': '床位占用或释放必须通过入院、转床、出院办理',
  'bed is unavailable': '所选床位已被占用或不可用，请刷新可用床位',
  'bed version conflict': '床位信息已变化，请刷新后重试',
  'occupied bed must be released by transfer or discharge': '已占用床位只能通过转床或出院释放',
  'occupied bed must change through admission, transfer or discharge': '已占用床位只能通过入院、转床或出院变更',

  // 住院周期
  'invalid admission request': '入院登记参数不完整',
  'invalid encounter update': '住院信息更新参数有误',
  'invalid discharge request': '出院请求参数有误',
  'invalid bed transfer': '转床请求参数有误',
  'encounter version conflict': '住院周期版本已变化，请刷新后重新确认',
  'encounter does not allow new documents': '当前住院状态不允许新建文书',
  'encounter is closed': '住院周期已关闭，不能执行该操作',
  'encounter is not active': '住院周期不在院，不能执行该操作',
  'encounter cannot be discharged': '当前住院状态不能办理出院',
  'bed does not belong to an enabled ward': '所选床位不属于启用中的病区',
  'bed is not allowed for this patient': '所选床位不允许该患者性别使用，请更换床位',
  'patient already occupies this bed': '患者已占用该床位',
  'bed or active encounter conflict': '床位已被占用，或该病案已存在在院/有效住院周期，请刷新住院周期与床位后重试',
  'archived encounter is read-only': '住院病案已归档，只读，不能修改',

  // 护理执行来源与任务
  'invalid care source request': '护理来源参数有误',
  'invalid care source update': '护理来源更新参数有误',
  'care source is unavailable for this ward': '所选护理来源不属于当前病区或已停用',
  'care source cannot handle this task kind': '所选护理来源不支持该任务类型，请从来源允许的任务类别中选择',
  'task_categories is required': '请至少填写一个护理任务类别',
  'invalid care task': '护理任务参数有误',
  'care task changed concurrently': '护理任务已被其他操作修改，请刷新后重试',
  'care task is not dispatched': '护理任务当前状态不可操作',
  'care task confirmation was not committed': '护理任务确认未提交，请重试',

  // 文书模板、版本与签署
  'invalid document template': '文书模板参数有误',
  'invalid document draft request': '文书草稿参数有误',
  'invalid document title': '文书标题不合法',
  'invalid document update': '文书更新参数有误',
  'invalid document submission': '文书提交参数有误',
  'invalid document signature': '签署声明或参数无效',
  'document sections must be unique and non-empty': '文书章节必须唯一且不能为空',
  'document sections do not match template': '文书章节与当前模板不一致，请刷新模板后重试',
  'missing document section': '文书缺少模板要求的章节',
  'unknown document section': '文书包含模板未定义的章节',
  'document section too long': '单个章节内容过长（最多 10000 字）',
  'document content too long': '文书内容总长度超出限制（最多 50000 字）',
  'document version conflict': '文书版本已变化，请刷新后重试',
  'document is not editable': '当前文书状态不可编辑，请刷新查看最新状态',
  'document cannot be submitted': '当前文书状态不可提交，请刷新查看最新状态',
  'document is empty': '文书内容为空，无法提交',
  'document is not submitted': '文书尚未提交，不能直接签署',
  'document is not submitted for signature': '文书尚未提交，请先提交再签署',
  'document version is missing': '文书版本信息缺失，请刷新后重试',
  'document already exists for this encounter and type': '该住院周期已存在相同文书',
  'document does not belong to encounter': '文书不属于该住院周期',
  'document does not match encounter or type': '文书与住院周期或文书类型不匹配',
  'only a draft or generated document can be edited by ai': '只有草稿或待审核状态的文书可以使用 AI 生成',
  'only the signed current version can be revised': '只有已签署的当前版本才能发起修订',
  'blocking quality defects must be closed before submission': '存在阻断缺陷，需处理并重新质控后再提交',
  'current document version has not passed quality control': '当前文书版本尚未通过质控，请等待或发起质控',
  'deterministic quality control has not passed': '确定性规则质控未通过，请修正缺陷后重新质控',
  'ai-generated content requires completed ai quality control': 'AI 生成内容需要等待 AI 质控完成并确认',
  'signed content hash does not match current document version': '已签署内容哈希与当前文书版本不一致',
  'required document deadline is overdue': '存在已逾期的必需文书时限',
  'archived formal documents are read-only; revise before quality check': '归档的正式文书只读，请先发起修订再质控',

  // AI 文书生成
  'invalid document generation request': 'AI 文书生成参数有误',
  'document generation target changed': 'AI 生成目标已变化，请刷新后重试',
  'generation task is not processing': 'AI 生成任务当前状态不可操作',
  'generation task lease was taken over': 'AI 生成任务已被其他任务接管，请刷新后重试',
  'request id already belongs to another generation task': '请求标识已被其他 AI 生成任务使用',

  // 质控、整改与裁决
  'invalid quality check request': '质控请求参数有误',
  'blocking quality defects remain open': '仍存在未关闭的阻断缺陷',
  'defect is already closed': '缺陷已关闭，不能重复操作',
  'defect is not awaiting doctor decision': '缺陷当前状态不可裁决',
  'deterministic defects require correction and re-check': '确定性规则缺陷不能由医生裁决关闭，请修正文书并重新质控',
  'invalid doctor adjudication': '医生裁决参数不完整',
  'unsupported doctor decision': '不支持的医生裁决决定',
  'invalid remediation': '整改证据或原因不完整',
  'ai defect resolution requires submitted remediation evidence': 'AI 缺陷标记为已解决前必须先提交合格的整改证据',
  'waiver requires a future expiry': '豁免必须填写未来的到期时间',
  'quality task is not processing': 'AI 质控任务当前状态不可操作',
  'quality task lease was taken over': 'AI 质控任务已被其他任务接管，请稍后重试',
  'request id already belongs to another quality run': '请求标识已被其他质控运行使用',

  // 病案首页、ICD 与标准包
  'invalid homepage update': '病案首页修订参数有误',
  'invalid homepage refresh': '病案首页刷新参数有误',
  'invalid homepage confirmation': '病案首页确认参数有误',
  'homepage version conflict': '病案首页版本已变化，请刷新后重新确认',
  'archived homepage is read-only': '住院病案已归档，病案首页只读',
  'homepage field too long': '病案首页字段过长（最多 2000 字）',
  'invalid homepage field state': '病案首页字段状态不合法',
  'duplicate homepage field': '病案首页字段重复',
  'no homepage fields changed': '病案首页没有字段变化',
  'field is not editable': '该病案首页字段不可编辑',
  'unconnected external data requires manual import or missing state': '未接入的手术、操作、处方、费用只能标记为人工导入或缺失',
  'diagnoses must be unique and non-empty': '诊断必须唯一且不能为空',
  'primary diagnosis must be in discharge diagnoses': '主要诊断必须包含在诊断列表中',
  'invalid icd suggestion request': 'ICD 编码建议参数有误',
  'invalid icd confirmation': 'ICD 映射确认参数有误',
  'duplicate icd code': 'ICD 编码重复',
  'code is not in selected icd catalog': '编码不在所选 ICD-10 词表中，不能确认',
  'icd catalog is unavailable': 'ICD-10 词表不可用，请确认标准包已导入',
  'archived icd mapping is read-only': '住院病案已归档，ICD 映射只读',
  'invalid icd catalog item': 'ICD-10 词表条目格式有误',
  'invalid standard package': '标准包参数有误',
  'catalog package requires items': '标准数据包缺少 items 内容',
  'template package requires items': '文书模板包缺少 items 内容',
  'quality rule package requires items': '质控规则包缺少 items 内容',
  'invalid template package item': '文书模板包条目格式有误',
  'invalid quality rule package item': '质控规则包条目格式有误',
  'package content must be a json object': '标准包内容必须是 JSON 对象',
  'invalid package content': '标准包内容格式有误',

  // 归档、检索、导出与权限
  'invalid archive request': '归档请求参数有误',
  'invalid archive search': '归档检索参数有误',
  'only a discharged encounter can be archived': '只有已出院的住院周期才能归档',
  'confirmed homepage is required': '需要先确认病案首页',
  'encounter completeness quality control is required': '需要先完成住院完整性（出院）质控',
  'encounter completeness quality control has not passed': '住院完整性（出院）质控未通过',
  'invalid export request': '导出任务参数有误',
  'export task lease was taken over': '导出任务已被其他任务接管，请刷新后重试',
  'request id already belongs to another export task': '请求标识已被其他导出任务使用',
  'invalid doctor patient grant': '医生-患者授权参数有误',
  'invalid doctor ward assignment': '医生-病区授权参数有误',
  'archive gate failed': '归档门禁未通过，请检查文书、质控、首页确认等条件'
}

const BACKEND_MESSAGE_PREFIXES = [
  {
    prefix: 'required signed document is missing:',
    render: (rest) => `缺少必需签署文书：${DOC_TYPE_LABELS[rest.trim()] || rest.trim() || '未知类型'}`
  }
]

/**
 * 网关错误转换成面向前端用户的中文提示。
 * 优先按后端业务消息翻译；未收录的英文消息保留在中文兜底之后，避免吞掉具体失败原因。
 */
export function translateCaseAssistantMessage(message, code) {
  const text = String(message || '').trim()
  if (text) {
    const lower = text.toLowerCase()
    if (BACKEND_MESSAGE_MAP[lower]) return BACKEND_MESSAGE_MAP[lower]
    for (const item of BACKEND_MESSAGE_PREFIXES) {
      if (lower.startsWith(item.prefix)) {
        return item.render(text.slice(item.prefix.length))
      }
    }
    if (/[\u4e00-\u9fa5]/.test(text)) return text
    const fallback = (code && GATEWAY_CODE_MESSAGES[code]) || '操作失败，请稍后重试'
    return `${fallback}（${text}）`
  }
  if (code && GATEWAY_CODE_MESSAGES[code]) return GATEWAY_CODE_MESSAGES[code]
  return '请求失败，请稍后重试'
}
