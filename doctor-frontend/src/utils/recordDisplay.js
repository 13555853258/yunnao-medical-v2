// 病历助手病案/住院记录的导航定位、日期区间与展示名称转换。
// 仅做展示层映射，不修改接口数据或后端枚举。
import { INPATIENT_RECORD_TYPE_LABELS, toDate } from './caseAssistant'

export const CA_ASSISTANT_NAV_GROUPS = [
  {
    key: 'inpatient',
    label: '住院',
    items: [{ key: 'inpatient', label: '住院管理', to: '/inpatient' }]
  }
]

/**
 * 住院模块只有一个一级入口，所有住院子页面都归属「住院管理」。
 */
export function resolveCaseAssistantActiveNav(path) {
  const pathname = String(path || '')
  if (pathname.startsWith('/inpatient') || pathname.startsWith('/case-assistant')) return 'inpatient'
  return ''
}

/**
 * 患者页、文书页和旧入口统一返回住院管理列表。
 */
export function encounterBackTarget() {
  return { label: '← 返回住院管理', to: { name: 'InpatientHome' } }
}

function toLocalDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value.trim())
    if (match) {
      const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      return Number.isNaN(date.getTime()) ? null : date
    }
  }
  return toDate(value)
}

/** 本地时区当天 00:00:00.000 的时间戳。 */
export function startOfDayEpochMs(value) {
  const date = toLocalDate(value)
  if (!date) return undefined
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0).getTime()
}

/** 本地时区当天 23:59:59.999 的时间戳，用于日期筛选包含结束当天。 */
export function endOfDayEpochMs(value) {
  const date = toLocalDate(value)
  if (!date) return undefined
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999).getTime()
}

export function casePatientName(caseData) {
  const name = caseData?.profile?.display_name
  if (name === undefined || name === null) return ''
  return String(name).trim()
}

export const ARCHIVE_MATCH_LOCATION_LABELS = {
  title: '标题',
  snippet: '正文摘要',
  content: '病历内容',
  document: '病历内容',
  document_text: '病历内容',
  section: '章节',
  diagnosis: '诊断'
}

export function archiveMatchLocationLabel(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return '—'
  return ARCHIVE_MATCH_LOCATION_LABELS[raw.toLowerCase()] || '病历内容'
}

export const STATISTICS_GROUPING_LABELS = {
  doctor: '医生',
  source_type: '任务来源',
  defect_category: '缺陷类别',
  diagnosis: '诊断',
  encounter: '住院',
  symptom: '症状/主诉',
  coding: '编码'
}

export function statisticsGroupingLabel(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return '其他'
  return STATISTICS_GROUPING_LABELS[raw] || '其他'
}

export const STATISTICS_METRIC_LABELS = {
  documents: '文书数量',
  manual_document_versions: '人工文书版本数',
  ai_document_generations: 'AI 生成文书数',
  care_tasks_dispatched: '派发护理任务数',
  care_tasks_completed: '完成护理任务数',
  quality_defects: '质控缺陷数',
  blocking_defects: '阻断性缺陷数',
  resolved_quality_defects: '已整改缺陷数',
  confirmed_primary_diagnoses: '已确认主要诊断数',
  average_length_of_stay_minutes: '平均住院时长（分钟）',
  chief_complaint_counts: '主诉分布数',
  confirmed_icd_codes: '已确认 ICD 编码数'
}

export function statisticsMetricLabel(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return '其他指标'
  return STATISTICS_METRIC_LABELS[raw] || '其他指标'
}

export const DEFECT_CATEGORY_LABELS = {
  COMPLETENESS: '完整性',
  TIMELINESS: '时效性',
  CONSISTENCY: '一致性',
  SEMANTIC: '语义质控',
  DISCHARGE_COMPLETENESS: '出院完整性',
  HOMEPAGE: '病案首页',
  REQUIRED_DOCUMENTS: '必需文书',
  REQUIRED_FIELDS: '必填字段',
  REQUIRED_SECTIONS: '必填章节',
  DOCUMENT_SIGNED: '文书签署',
  DOCUMENT_DEADLINE: '文书时限',
  HOMEPAGE_CONFIRMED: '病案首页确认',
  DISCHARGE_DATE_ORDER: '出院时间顺序'
}

export function statisticsDimensionLabel(grouping, dimension) {
  const group = String(grouping ?? '').trim()
  const raw = String(dimension ?? '').trim()
  if (!raw) return '—'
  switch (group) {
    case 'doctor':
      return `医生工号 ${raw}`
    case 'source_type':
      return INPATIENT_RECORD_TYPE_LABELS[raw] || INPATIENT_RECORD_TYPE_LABELS[raw.toUpperCase()] || '其他来源'
    case 'defect_category':
      return DEFECT_CATEGORY_LABELS[raw] || DEFECT_CATEGORY_LABELS[raw.toUpperCase()] || raw
    case 'encounter':
      return raw === 'ALL' ? '全部住院' : raw
    case 'symptom':
    case 'diagnosis':
    case 'coding':
      return raw
    default:
      return '—'
  }
}

export function statisticsDatasetLabel(dataset) {
  const raw = String(dataset ?? '').trim()
  if (raw === 'REAL') return '实际数据'
  if (raw === 'DEMO') return '演示数据'
  return '其他'
}
