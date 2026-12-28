const CHINA_OFFSET_MS = 8 * 60 * 60 * 1000

export function currentInpatientEncounterNo(portal?: {
  active_encounter?: { encounter_no?: string } | null
  encounters?: Array<{ encounter_no?: string; admitted_at_ms?: number }>
} | null) {
  if (!portal) return ''
  const active = portal.active_encounter?.encounter_no
  if (active) return active
  const encounters = [...(portal.encounters || [])]
    .filter(item => item.encounter_no)
    .sort((left, right) => Number(right.admitted_at_ms || 0) - Number(left.admitted_at_ms || 0))
  return encounters[0]?.encounter_no || ''
}

export function inpatientDateTime(ms?: number | null) {
  if (!ms || !Number.isFinite(Number(ms))) return '时间未记录'
  const date = new Date(Number(ms) + CHINA_OFFSET_MS)
  if (!Number.isFinite(date.getTime())) return '时间未记录'
  return date.toISOString().slice(0, 16).replace('T', ' ')
}

export function inpatientMoney(cents?: number | null) {
  const value = Number(cents || 0)
  if (!Number.isFinite(value)) return '¥0.00'
  return `¥${(value / 100).toFixed(2)}`
}

export function parseInpatientJson<T extends Record<string, unknown> = Record<string, unknown>>(
  raw: unknown,
  fallback: T,
): T {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as T
  if (typeof raw !== 'string' || !raw.trim()) return fallback
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback
  } catch {
    return fallback
  }
}

export const IN_ENCOUNTER_STATUS_LABELS: Record<string, string> = {
  PRE_ADMISSION: '已登记未入院',
  ADMITTED: '已入院',
  IN_HOSPITAL: '在院',
  DISCHARGE_PENDING: '出院流程中',
  DISCHARGED: '已出院',
  ARCHIVED: '已归档',
  DECEASED: '已死亡',
  TRANSFERRED: '已转院',
  LEFT_AGAINST_ADVICE: '自动离院',
}

export const IN_PRE_ADMISSION_STATUS_LABELS: Record<string, string> = {
  PENDING: '待处理',
  WAITING: '等待床位',
  RESERVED: '已预留床位',
  ADMITTED: '已入院',
  CANCELLED: '已取消',
  EXPIRED: '已过期',
}

export const IN_RECORD_TYPE_LABELS: Record<string, string> = {
  ORDER: '医嘱',
  MEDICATION_ORDER: '药品医嘱',
  CLINICAL_REQUEST: '临床申请',
  SPECIMEN: '标本',
  CRITICAL_VALUE: '危急值',
  SAFETY_EVENT: '安全事件',
  ADVERSE_EVENT: '不良事件',
  DISCHARGE_APPLICATION: '出院申请',
  PATIENT_SERVICE: '患者服务',
  PATIENT_CONFIRMATION: '患者确认项',
  FOLLOW_UP: '随访计划',
  COMPLAINT: '投诉建议',
  INFORMED_CONSENT: '知情同意',
  CHARGE: '费用',
  SETTLEMENT: '结算',
  PAYMENT: '支付',
  REFUND: '退款',
}

export const IN_RECORD_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  SUBMITTED: '已提交',
  REQUESTED: '已申请',
  ACCEPTED: '已接受',
  IN_PROGRESS: '进行中',
  COMPLETED: '已完成',
  CLOSED: '已关闭',
  CONFIRMED: '已确认',
  REFUSED: '已拒绝',
  PRESENTED: '待确认',
  PUBLISHED: '待确认',
  CANCELLED: '已取消',
  PLANNED: '已计划',
  OPEN: '待处理',
  PENDING: '待处理',
  ACKNOWLEDGED: '已受理',
  ESCALATED: '已升级处理',
  RESOLVED: '已解决',
  RETURNED: '已退回',
  STOPPED: '已停止',
  SUCCEEDED: '已成功',
  FAILED: '失败',
  UNKNOWN: '结果未知',
  PRE_SETTLED: '预结算',
  SETTLED: '已结算',
  INVALIDATED: '已作废',
  REJECTED: '已拒绝',
  SCHEDULED: '已预约',
  PREPARED: '已准备',
  POSTPONED: '已延期',
  REPORTED: '已报告',
  REVIEWED: '已审核',
}

export const IN_OBSERVATION_CATEGORY_LABELS: Record<string, string> = {
  ASSESSMENT: '护理评估',
  VITAL_SIGNS: '生命体征',
  INTAKE: '入量',
  OUTPUT: '出量',
  SCREEN: '筛查评分',
  OBSERVATION: '病情观察',
}

export const IN_RISK_LEVEL_LABELS: Record<string, string> = {
  NONE: '无风险',
  LOW: '低风险',
  MODERATE: '中风险',
  HIGH: '高风险',
  CRITICAL: '极高风险',
}

export const IN_NURSING_LEVEL_LABELS: Record<string, string> = {
  SPECIAL: '特级护理',
  LEVEL_1: '一级护理',
  LEVEL_2: '二级护理',
  LEVEL_3: '三级护理',
  SELF_CARE: '自理',
}

export const IN_RESULT_KIND_LABELS: Record<string, string> = {
  LAB: '检验',
  IMAGING: '影像',
  PATHOLOGY: '病理',
  FUNCTION: '功能检查',
  OTHER: '其他',
}

export const IN_RESULT_STATUS_LABELS: Record<string, string> = {
  PUBLISHED: '已发布',
  SUPERSEDED: '已被新版本取代',
  CORRECTED: '已更正',
  WITHDRAWN: '已撤回',
}

export const IN_SETTLEMENT_STATUS_LABELS: Record<string, string> = {
  PRE_SETTLED: '预结算',
  SETTLED: '已结算',
  INVALIDATED: '已作废',
  ADJUSTMENT_PENDING: '调整待确认',
}

export const IN_CHARGE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: '有效',
  VOIDED: '已作废',
  REVERSED: '已冲销',
}

export const IN_REQUEST_TYPE_LABELS: Record<string, string> = {
  ADMISSION_INFO: '入院资料补充',
  CARE_COMPLAINT: '服务投诉 / 建议',
  SATISFACTION: '满意度反馈',
}

export const IN_ARCHIVE_STATUS_LABELS: Record<string, string> = {
  READY: '可查看',
  SUPERSEDED: '已被更新快照取代',
}

export function recordSummary(record: { resource_type?: string; data_json?: string }) {
  const data = parseInpatientJson<Record<string, unknown>>(record?.data_json, {})
  const summary = data.summary ?? data.title ?? data.reason ?? data.drug_name ?? data.topic ?? data.plan ?? data.content
  if (summary) return String(summary)
  if (record?.resource_type === 'INFORMED_CONSENT') return '知情同意告知内容'
  if (record?.resource_type === 'DISCHARGE_APPLICATION') return '出院申请'
  return IN_RECORD_TYPE_LABELS[record?.resource_type || ''] || '住院记录'
}

export function recordDetail(record: { data_json?: string }) {
  const data = parseInpatientJson<Record<string, unknown>>(record?.data_json, {})
  const parts: string[] = []
  if (data.statement) parts.push(String(data.statement))
  if (data.risks) parts.push(`风险：${String(data.risks)}`)
  if (data.alternatives) parts.push(`替代方案：${String(data.alternatives)}`)
  if (data.plan && String(data.plan) !== String(data.summary || '')) parts.push(`计划：${String(data.plan)}`)
  if (data.content && !parts.length) parts.push(String(data.content))
  return parts.join('；')
}
