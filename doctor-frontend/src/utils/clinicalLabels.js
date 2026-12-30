// 临床核心面板的补充展示标签与可读错误信息（避免改动既有 utils/caseAssistant.js）。
import {
  OBSERVATION_CODE_LABELS,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'

export const EWS_COMPONENT_LABELS = {
  TEMPERATURE: '体温',
  TEMPERATURE_C: '体温',
  HEART_RATE: '心率',
  PULSE: '脉搏',
  RESPIRATORY_RATE: '呼吸频率',
  SPO2: '血氧饱和度',
  OXYGEN_SATURATION: '血氧饱和度',
  SBP: '收缩压',
  DBP: '舒张压',
  CONSCIOUSNESS: '意识状态',
  LEVEL_OF_CONSCIOUSNESS: '意识状态',
  SUPPLEMENTAL_OXYGEN: '吸氧',
  OXYGEN: '吸氧'
}

export function ewsComponentLabel(key) {
  const raw = String(key ?? '').trim()
  if (!raw) return '其他评分项'
  const upper = raw.toUpperCase()
  return EWS_COMPONENT_LABELS[upper] || OBSERVATION_CODE_LABELS[upper] || '其他评分项'
}

export const CLINICAL_RESULT_KIND_LABELS = {
  LAB: '检验',
  IMAGING: '影像',
  PATHOLOGY: '病理',
  FUNCTION: '功能检查',
  OTHER: '其他'
}

export const CLINICAL_RESULT_STATUS_LABELS = {
  PUBLISHED: '已发布（当前版本）',
  SUPERSEDED: '已被新版本取代',
  CORRECTED: '已更正',
  WITHDRAWN: '已撤回'
}

export const CLINICAL_RESULT_STATUS_TONES = {
  PUBLISHED: 'success',
  SUPERSEDED: 'info',
  CORRECTED: 'warning',
  WITHDRAWN: 'danger'
}

export function clinicalResultKindLabel(value) {
  return clinicalLabelOr(CLINICAL_RESULT_KIND_LABELS, value, '其他结果')
}

export function clinicalResultStatusLabel(value) {
  return clinicalLabelOr(CLINICAL_RESULT_STATUS_LABELS, value, '其他状态')
}

// 仅展示中文标签；未知枚举回退为可读中文，不把原始英文枚举码暴露到主界面。
export function clinicalLabelOr(map, value, fallback = '其他') {
  if (value === undefined || value === null || value === '') return '—'
  const raw = String(value)
  return map[raw] || map[raw.toUpperCase()] || fallback
}

// 统一将接口错误转为医生可读的中文提示，避免原始英文异常直接出现在界面。
export function clinicalErrorMessage(failure, fallback = '操作失败，请稍后重试') {
  const raw = failure?.rawMessage || failure?.message
  if (!raw) return fallback
  const translated = translateCaseAssistantMessage(String(raw), failure?.code)
  if (!translated || !/[\u3400-\u9fff]/.test(translated)) return fallback
  const cleaned = translated
    .replace(/（[^（）]*[A-Za-z][^（）]*）\s*$/, '')
    .replace(/主管医生/g, '主治医生')
    .trim()
  return cleaned || fallback
}
