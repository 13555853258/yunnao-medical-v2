// 住院工作台外围组件的补充展示标签（避免改动既有 utils/caseAssistant.js）。
import { INPATIENT_RECORD_TYPE_LABELS } from '@/utils/caseAssistant'

export const NURSING_TASK_SOURCE_LABELS = {
  MANUAL: '手工创建',
  DOCTOR: '医生创建',
  ORDER: '医嘱派生',
  CLINICAL_REQUEST: '临床申请派生',
  CARE_PLAN: '护理计划',
  SIM_NURSE: '模拟护士站',
  SYSTEM: '系统生成'
}

export function nursingTaskSourceLabel(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return '手工创建'
  const upper = raw.toUpperCase()
  return (
    NURSING_TASK_SOURCE_LABELS[upper] ||
    INPATIENT_RECORD_TYPE_LABELS[upper] ||
    '其他来源'
  )
}

// 通用临床记录状态筛选项（按医生常用处理阶段排序；选项值为后端状态码，展示为中文标签）。
export const CLINICAL_RECORD_STATUS_FILTERS = [
  'DRAFT',
  'SUBMITTED',
  'PENDING_CONFIRMATION',
  'PENDING',
  'REQUESTED',
  'ACCEPTED',
  'IN_PROGRESS',
  'EXECUTING',
  'REPORTED',
  'REVIEWED',
  'CONFIRMED',
  'APPROVED',
  'COMPLETED',
  'CLOSED',
  'RETURNED',
  'REJECTED',
  'STOPPED',
  'CANCELLED',
  'OPEN',
  'ACKNOWLEDGED',
  'ESCALATED',
  'RESOLVED',
  'PUBLISHED',
  'PLANNED',
  'EXPIRED'
]

// 病案首页编辑弹窗中需要更明确标注为编号/工号的字段。
export const HOMEPAGE_EDIT_FIELD_LABELS = {
  ward_id: '病区编号',
  attending_doctor_id: '主治医生工号'
}
