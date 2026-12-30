// 医疗文书章节、生成任务状态的中文展示辅助。
// 后端模板章节键为英文 snake_case（见迁移种子模板），页面统一通过 documentSectionLabel 展示中文临床标题，
// 避免直接把英文键暴露给医生。

import { DOC_TYPE_LABELS, translateCaseAssistantMessage } from './caseAssistant'

export const DOCUMENT_SECTION_LABELS = {
  chief_complaint: '主诉',
  present_illness: '现病史',
  past_history: '既往史',
  personal_history: '个人史',
  family_history: '家族史',
  physical_exam: '体格检查',
  physical_examination: '体格检查',
  preliminary_diagnosis: '初步诊断',
  plan: '诊疗计划',
  condition_summary: '病情摘要',
  condition: '目前病情',
  current_condition: '目前病情',
  assessment: '评估',
  admission_condition: '入院情况',
  diagnosis: '诊断',
  treatment: '治疗',
  discharge_condition: '出院情况',
  discharge_plan: '出院计划',
  discharge_instructions: '出院医嘱',
  observation: '病情观察',
  nursing_measures: '护理措施',
  patient_response: '患者反应',
  pending_items: '待办事项',
  handover_notes: '交班注意事项',
  event_time: '抢救时间',
  findings: '抢救发现',
  interventions: '抢救措施',
  response: '治疗反应',
  participants: '参与抢救人员',
  course: '病程记录',
  summary: '摘要',
  allergies: '过敏史',
  // 非章节类的常见引用字段（AI 助手“内容依据”等场景），避免显示为“其他内容”。
  encounter: '住院信息',
  current_version: '当前版本',
  document: '病历文书',
  document_version: '文书版本',
  archive: '归档病案',
  record: '临床记录',
  order: '医嘱'
}

export const GENERATION_TASK_STATUS_LABELS = {
  PENDING: '排队中',
  QUEUED: '排队中',
  PROCESSING: '生成中',
  RUNNING: '生成中',
  READY: '初稿已生成',
  FAILED: '生成失败',
  CANCELLED: '已取消'
}

/** 文书列表主标题统一使用文书类型中文名（如“日常病程记录”），不把编号或测试标题当主标题。 */
export function documentTypeTitle(doc) {
  const type = String(doc?.doc_type ?? '').trim()
  if (!type) return '病历文书'
  return DOC_TYPE_LABELS[type] || DOC_TYPE_LABELS[type.toUpperCase()] || '病历文书'
}

/** 仅当自定义标题非空且与文书类型中文名不同，才作为副标题展示；相同则不重复显示。 */
export function documentCustomTitle(doc) {
  const raw = String(doc?.title ?? '').trim()
  if (!raw) return ''
  const typeTitle = documentTypeTitle(doc)
  if (raw === typeTitle) return ''
  return raw
}

const CJK_PATTERN = /[\u3400-\u9fff]/

export function documentSectionLabel(section) {
  const raw = String(section ?? '').trim()
  if (!raw) return '病历内容'
  if (CJK_PATTERN.test(raw)) return raw
  return DOCUMENT_SECTION_LABELS[raw.toLowerCase()] || '其他内容'
}

export function generationTaskStatusLabel(status) {
  const key = String(status ?? '').trim().toUpperCase()
  return GENERATION_TASK_STATUS_LABELS[key] || '处理中'
}

// 生成任务结果文书编号：优先使用后端返回的 result_document_id，兼容旧字段 document_id。
export function generationTaskResultDocumentId(task) {
  return task?.result_document_id || task?.document_id || ''
}

export function generationTaskResultVersionId(task) {
  return task?.result_version_id || ''
}

// ---------------------------------------------------------------------------
// AI 文书生成初稿 / AI 文书检查：统一错误码、中文提示与就绪状态说明
// ---------------------------------------------------------------------------

export const DOCUMENT_AI_ERROR_LABELS = {
  MODEL_DISABLED: 'AI 模型未配置或已停用',
  QC_MODEL_DISABLED: 'AI 检查未配置或已停用',
  MODEL_RATE_LIMITED: 'AI 模型请求过于频繁，请稍后重试',
  MODEL_TIMEOUT: 'AI 模型响应超时，请稍后重试',
  MODEL_FAILED: 'AI 模型处理失败，请稍后重试',
  INVALID_MODEL_OUTPUT: 'AI 生成结果未通过格式或引用校验，请重新生成',
  QC_MODEL_FAILED: 'AI 检查处理失败，请稍后重试',
  QC_MODEL_TIMEOUT: 'AI 检查响应超时，请稍后重试',
  QC_MODEL_RATE_LIMITED: 'AI 检查请求过于频繁，请稍后重试',
  QC_INVALID_MODEL_OUTPUT: 'AI 检查结果未通过格式校验，请稍后重试',
  SELF_QC_FORBIDDEN: 'AI 检查必须与初稿生成分开进行，请重新发起检查'
}

export const AI_READINESS_REASON_LABELS = {
  READY: '已就绪',
  MODEL_ENABLED_FALSE: '未配置或未启用',
  MODEL_CONFIG_INCOMPLETE: '配置不完整'
}

function resolveAiErrorInput(code, message) {
  if (code && typeof code === 'object') {
    return {
      code: code.error_code ?? code.ai_error_code ?? code.code ?? '',
      message: code.error_message ?? code.ai_error_message ?? code.message ?? ''
    }
  }
  return { code, message }
}

/**
 * 判断错误是否由 AI 模型未启用/未配置导致（兼容错误码与后端英文消息）。
 * 入参可以是 (code, message)，也可以直接传入任务对象或质控运行对象。
 */
export function isAiModelDisabled(code, message = '') {
  const { code: rawCode, message: rawMessage } = resolveAiErrorInput(code, message)
  const normalizedCode = String(rawCode ?? '').trim().toUpperCase()
  if (normalizedCode === 'MODEL_DISABLED' || normalizedCode === 'QC_MODEL_DISABLED') return true
  const lower = String(rawMessage ?? '').trim().toLowerCase()
  if (!lower) return false
  return (
    lower.includes('model is disabled') ||
    lower.includes('model disabled') ||
    lower.includes('model is not configured') ||
    lower.includes('model not configured')
  )
}

/**
 * AI 生成/质控错误码转中文提示：
 * - 已知错误码使用中文标签；
 * - 中文 message 保留原样（保持后端或历史展示文案）；
 * - 英文 message 通过统一映射转为中文，不直接暴露英文原文。
 */
export function documentAiErrorText(code, message = '') {
  const { code: rawCode, message: rawMessage } = resolveAiErrorInput(code, message)
  const normalizedCode = String(rawCode ?? '').trim().toUpperCase()
  const text = String(rawMessage ?? '').trim()
  const isQuality = normalizedCode.startsWith('QC_')

  if (isAiModelDisabled(normalizedCode, text)) {
    return isQuality ? DOCUMENT_AI_ERROR_LABELS.QC_MODEL_DISABLED : DOCUMENT_AI_ERROR_LABELS.MODEL_DISABLED
  }
  if (normalizedCode && DOCUMENT_AI_ERROR_LABELS[normalizedCode]) {
    return DOCUMENT_AI_ERROR_LABELS[normalizedCode]
  }
  if (text) {
    if (CJK_PATTERN.test(text)) return text
    const translated = translateCaseAssistantMessage(text, 0)
    if (translated && !translated.includes(text)) return translated
    const lower = text.toLowerCase()
    if (lower.includes('timed out') || lower.includes('timeout')) {
      return isQuality ? DOCUMENT_AI_ERROR_LABELS.QC_MODEL_TIMEOUT : DOCUMENT_AI_ERROR_LABELS.MODEL_TIMEOUT
    }
    if (lower.includes('rate limit')) {
      return isQuality ? DOCUMENT_AI_ERROR_LABELS.QC_MODEL_RATE_LIMITED : DOCUMENT_AI_ERROR_LABELS.MODEL_RATE_LIMITED
    }
    if (lower.includes('schema') || lower.includes('citation') || lower.includes('invalid model output')) {
      return isQuality ? DOCUMENT_AI_ERROR_LABELS.QC_INVALID_MODEL_OUTPUT : DOCUMENT_AI_ERROR_LABELS.INVALID_MODEL_OUTPUT
    }
    if (lower.includes('failed')) {
      return isQuality ? DOCUMENT_AI_ERROR_LABELS.QC_MODEL_FAILED : DOCUMENT_AI_ERROR_LABELS.MODEL_FAILED
    }
  }
  if (isQuality) return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_FAILED
  if (normalizedCode) return DOCUMENT_AI_ERROR_LABELS.MODEL_FAILED
  return 'AI 处理失败，请稍后重试'
}

/** AI 质控错误码转中文提示：与文书生成共用错误码，但文案指向 AI 质控模型。 */
export function qualityAiErrorText(code, message = '') {
  if (isAiModelDisabled(code, message)) return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_DISABLED
  const { code: rawCode, message: rawMessage } = resolveAiErrorInput(code, message)
  const normalizedCode = String(rawCode ?? '').trim().toUpperCase()
  const text = String(rawMessage ?? '').trim()
  if (normalizedCode === 'MODEL_FAILED') return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_FAILED
  if (normalizedCode === 'MODEL_TIMEOUT') return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_TIMEOUT
  if (normalizedCode === 'MODEL_RATE_LIMITED') return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_RATE_LIMITED
  if (normalizedCode === 'INVALID_MODEL_OUTPUT') return DOCUMENT_AI_ERROR_LABELS.QC_INVALID_MODEL_OUTPUT
  if (normalizedCode && DOCUMENT_AI_ERROR_LABELS[normalizedCode]) {
    return DOCUMENT_AI_ERROR_LABELS[normalizedCode]
  }
  if (text && CJK_PATTERN.test(text)) return text
  if (text) {
    const lower = text.toLowerCase()
    if (lower.includes('disabled') || lower.includes('not configured')) {
      return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_DISABLED
    }
    if (lower.includes('schema') || lower.includes('invalid model output') || lower.includes('citation')) {
      return DOCUMENT_AI_ERROR_LABELS.QC_INVALID_MODEL_OUTPUT
    }
    if (lower.includes('timed out') || lower.includes('timeout')) {
      return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_TIMEOUT
    }
    if (lower.includes('rate limit')) {
      return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_RATE_LIMITED
    }
    if (lower.includes('failed')) return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_FAILED
  }
  return DOCUMENT_AI_ERROR_LABELS.QC_MODEL_FAILED
}

/**
 * 把接口异常转成不暴露原始英文的中文提示；用于 AI 生成/轮询失败的 toast。
 */
export function documentAiRequestErrorText(failure, fallback = 'AI 处理失败，请稍后重试') {
  if (!failure) return fallback
  const message = String(failure.message ?? '').trim()
  if (message && CJK_PATTERN.test(message)) {
    // 网关对未收录的英文消息会在中文后面拼接“（原始英文）”，提示层去掉英文原文。
    const cleaned = message.replace(/（[^）]*[A-Za-z][^）]*）\s*$/, '').trim()
    return cleaned || message
  }
  const raw = String(failure.rawMessage ?? '').trim() || message
  if (raw) {
    const code = failure.ai_error_code ?? failure.error_code ?? failure.code
    return documentAiErrorText(code, raw)
  }
  return fallback
}

export function aiReadinessReasonLabel(reason) {
  const key = String(reason ?? '').trim().toUpperCase()
  if (!key) return '状态未知'
  return AI_READINESS_REASON_LABELS[key] || '暂不可用'
}

/**
 * 将 /ai-status 的单项能力状态（document_generation / quality_ai）转为中文就绪说明。
 * 优先以 ready 布尔值为准：ready===true 即已就绪；ready===false 时才按 reason 细分原因，
 * 即使 reason 异常为 READY 也不会把未就绪能力显示为已就绪。
 */
export function aiReadinessText(status) {
  if (!status || typeof status !== 'object') return '状态未知'
  const reason = String(status.reason ?? '').trim().toUpperCase()
  if (status.ready === true) return AI_READINESS_REASON_LABELS.READY
  if (status.ready === false) {
    if (reason === 'MODEL_ENABLED_FALSE') return AI_READINESS_REASON_LABELS.MODEL_ENABLED_FALSE
    if (reason === 'MODEL_CONFIG_INCOMPLETE') return AI_READINESS_REASON_LABELS.MODEL_CONFIG_INCOMPLETE
    return '暂不可用'
  }
  if (reason && AI_READINESS_REASON_LABELS[reason]) return AI_READINESS_REASON_LABELS[reason]
  return '状态未知'
}

/** 能力状态标签色调：与 aiReadinessText/isAiServiceNotReady 同样优先以 ready 为准。 */
export function aiReadinessTone(status) {
  if (!status || typeof status !== 'object') return 'info'
  if (status.ready === true) return 'success'
  if (status.ready === false) return 'warning'
  const reason = String(status.reason ?? '').trim().toUpperCase()
  if (reason === 'READY') return 'success'
  if (reason === 'MODEL_ENABLED_FALSE' || reason === 'MODEL_CONFIG_INCOMPLETE') return 'warning'
  return 'info'
}

/** 仅当明确拿到 ready === false 时才视为未就绪；接口失败或字段缺失返回 false（保持原有行为）。 */
export function isAiServiceNotReady(status) {
  return Boolean(status && typeof status === 'object' && status.ready === false)
}

export function documentAiReadinessNotice(status) {
  if (!isAiServiceNotReady(status)) return ''
  const reason = String(status?.reason ?? '').trim().toUpperCase()
  const reasonText = reason === 'MODEL_CONFIG_INCOMPLETE' ? '模型配置不完整' : '模型未配置或未启用'
  return `AI 生成不可用：${reasonText}。仍可新建文书草稿并手工填写、编辑和保存；如需 AI 生成初稿，请联系管理员配置模型后重试。`
}

export function qualityAiReadinessNotice(status) {
  if (!isAiServiceNotReady(status)) return ''
  const reason = String(status?.reason ?? '').trim().toUpperCase()
  const reasonText = reason === 'MODEL_CONFIG_INCOMPLETE' ? '模型配置不完整' : '模型未配置或未启用'
  return `AI 检查不可用：${reasonText}。基础规则检查仍然有效，人工文书可继续编辑；AI 生成的文书需 AI 检查就绪并完成检查后才能提交。请联系管理员配置模型后重试。`
}

// ---------------------------------------------------------------------------
// 删除文书草稿：可删条件与错误文案
// ---------------------------------------------------------------------------

export const DELETABLE_DOCUMENT_DRAFT_STATUSES = ['DRAFT', 'GENERATED', 'QC_BLOCKED', 'READY_TO_SUBMIT']

/**
 * 仅未提交、无已签历史版本的草稿可删；病案首页投影、已归档病案和生成任务进行中不可删。
 */
export function canDeleteDocumentDraft(doc, { encounterStatus = '', generationActive = false } = {}) {
  if (!doc || typeof doc !== 'object' || generationActive) return false
  const status = String(doc.status || '').trim()
  if (!DELETABLE_DOCUMENT_DRAFT_STATUSES.includes(status)) return false
  if (doc.current?.signed) return false
  const docType = String(doc.doc_type || '').trim()
  const documentId = String(doc.document_id || '').trim()
  if (docType === 'HOMEPAGE' || documentId.startsWith('HOME_')) return false
  if (status === 'ARCHIVED' || String(encounterStatus || '').trim() === 'ARCHIVED') return false
  return true
}

/** 后端因“含已签历史版本”拒绝删除时给出明确中文指引，其余失败保留后端消息兜底。 */
export function deleteDocumentDraftErrorText(failure, fallback = '删除文书草稿失败') {
  const message = String(failure?.message ?? '').trim()
  const raw = String(failure?.rawMessage ?? '').trim()
  const combined = `${message} ${raw}`.toLowerCase()
  const signedHistory =
    combined.includes('已签署的历史版本') ||
    combined.includes('已签历史版本') ||
    (combined.includes('历史版本') && combined.includes('签')) ||
    (combined.includes('signed') && (combined.includes('version') || combined.includes('history') || combined.includes('historical'))) ||
    combined.includes('signed_version') ||
    combined.includes('signed-history')
  if (signedHistory) {
    return '该文书包含已签署的历史版本，不能删除；请继续修订并重新提交签署。'
  }
  return message || raw || fallback
}
