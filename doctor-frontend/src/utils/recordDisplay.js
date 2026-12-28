// 病历助手病案/住院记录的导航定位、日期区间与展示名称转换。
// 仅做展示层映射，不修改接口数据或后端枚举。
import { INPATIENT_RECORD_TYPE_LABELS, toDate } from './caseAssistant'

export const CA_ASSISTANT_NAV_GROUPS = [
  {
    key: 'records',
    label: '病案与入院',
    items: [
      { key: 'cases', label: '病案列表', to: '/case-assistant/cases' },
      { key: 'admissions', label: '预入院与床位', to: '/case-assistant/admissions' }
    ]
  },
  {
    key: 'archive',
    label: '归档与统计',
    items: [
      { key: 'archives', label: '归档检索', to: '/case-assistant/archives' },
      { key: 'statistics', label: '住院统计', to: '/case-assistant/statistics' }
    ]
  },
  {
    key: 'assist',
    label: '助手与提醒',
    items: [
      { key: 'agent-tasks', label: '智能体任务', to: '/case-assistant/agent-tasks' },
      { key: 'notifications', label: '医生通知', to: '/case-assistant/notifications' }
    ]
  }
]

const ENCOUNTER_ORIGIN_NAV = {
  admissions: 'admissions',
  archives: 'archives',
  notifications: 'notifications',
  'agent-tasks': 'agent-tasks'
}

/**
 * 根据当前路由路径与 query.from 计算病历助手二级导航激活项。
 * 住院工作台/文书的所属导航由来源标记决定，默认归属于病案列表。
 */
export function resolveCaseAssistantActiveNav(path, query = {}) {
  const pathname = String(path || '')
  if (pathname.startsWith('/case-assistant/cases')) return 'cases'
  if (pathname.startsWith('/case-assistant/admissions')) return 'admissions'
  if (pathname.startsWith('/case-assistant/encounters')) {
    const from = typeof query?.from === 'string' ? query.from : ''
    return ENCOUNTER_ORIGIN_NAV[from] || 'cases'
  }
  if (pathname.startsWith('/case-assistant/archives')) return 'archives'
  if (pathname.startsWith('/case-assistant/statistics')) return 'statistics'
  if (pathname.startsWith('/case-assistant/agent-tasks')) return 'agent-tasks'
  if (pathname.startsWith('/case-assistant/notifications')) return 'notifications'
  return ''
}

const ENCOUNTER_BACK_TARGETS = {
  admissions: { label: '← 返回预入院与床位', route: { name: 'CaseAssistantAdmissions' } },
  archives: { label: '← 返回归档检索', route: { name: 'CaseAssistantArchives' } },
  notifications: { label: '← 返回医生通知', route: { name: 'CaseAssistantNotifications' } },
  'agent-tasks': { label: '← 返回智能体任务', route: { name: 'CaseAssistantAgentTasks' } }
}

/**
 * 住院工作台返回入口：优先回到来源页面，默认返回病案详情（无病案号时回到病案列表）。
 */
export function encounterBackTarget(query = {}, caseNo = '') {
  const from = typeof query?.from === 'string' ? query.from : ''
  const preset = ENCOUNTER_BACK_TARGETS[from]
  if (preset) return { label: preset.label, to: { ...preset.route } }
  const normalizedCaseNo = String(caseNo || '').trim()
  if (normalizedCaseNo) {
    return {
      label: '← 返回病案详情',
      to: { name: 'CaseAssistantCaseDetail', params: { caseNo: normalizedCaseNo } }
    }
  }
  return { label: '← 返回病案详情', to: { name: 'CaseAssistantCases' } }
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
