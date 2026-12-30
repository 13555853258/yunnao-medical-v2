// 住院 AI 助手对话式交互：响应规范化、提案参数中文化、最近对话历史与错误提示。
// 纯函数，面向医生展示：不把 action_key、task_kind、capability_id、rule_id 等内部枚举直接呈现给医生。

import { DOC_TYPE_LABELS } from './caseAssistant'
import { assistantActionCopy } from './assistantCapabilities'
import { documentAiRequestErrorText } from './documentLabels'

export const ASSISTANT_CHAT_ACTION_KEYS = [
  'summary',
  'treatment',
  'archive',
  'generate',
  'quality',
  'revise'
]

export const ASSISTANT_CHAT_HISTORY_LIMIT = 8

export const SUMMARY_TASK_KIND = 'DOCTOR_INPATIENT_SUMMARY'
export const WORKFLOW_TASK_KIND = 'DOCTOR_TREATMENT_RECORD_WORKFLOW'

export const WORKFLOW_RULE_LABELS = {
  INPATIENT_PROGRESS_V1: '生成日常病程记录草稿',
  INPATIENT_PROGRESS_ARCHIVE_V1: '生成日常病程记录草稿，并尝试归档',
  DISCHARGE_SUMMARY_V1: '生成出院小结草稿',
  DISCHARGE_SUMMARY_ARCHIVE_V1: '生成出院小结草稿，并尝试归档',
  ARCHIVE_SIGNED_RECORD_V1: '检查并办理归档'
}

const WORKFLOW_MODE_LABELS = {
  GENERATE_ONLY: '生成草稿',
  GENERATE_AND_ARCHIVE: '生成草稿并尝试归档',
  ARCHIVE_ONLY: '检查并办理归档'
}

const CJK_PATTERN = /[\u3400-\u9fff]/

function toText(value) {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

/** 把 params_json（JSON 字符串或对象）宽容解析为普通对象；异常/空值返回 {}。 */
export function parseJsonObject(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return { ...raw }
  if (typeof raw !== 'string') return {}
  const text = raw.trim()
  if (!text) return {}
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function normalizeInputJson(raw) {
  if (typeof raw === 'string') return raw.trim()
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    try {
      return JSON.stringify(raw)
    } catch {
      return ''
    }
  }
  return ''
}

/** 规范化单条提案；缺少有效 action_key 时返回 null（忽略）。 */
export function normalizeProposal(raw, index = 0) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const actionKey = toText(raw.action_key).toLowerCase()
  if (!ASSISTANT_CHAT_ACTION_KEYS.includes(actionKey)) return null
  const copy = assistantActionCopy(actionKey)
  const params = parseJsonObject(raw.params_json ?? raw.params)
  return {
    id: toText(raw.proposal_id) || `${actionKey}-${index + 1}`,
    actionKey,
    taskKind: toText(raw.task_kind),
    displayName: toText(raw.display_name) || copy.title,
    summary: toText(raw.summary) || copy.description,
    goal: toText(raw.goal),
    inputJson: normalizeInputJson(raw.input_json),
    params
  }
}

/**
 * 规范化对话接口响应：容错缺失/异常字段，返回 { reply, proposals }。
 * proposals 中仅保留 6 个已知动作（summary / treatment / archive / generate / quality / revise）。
 */
export function normalizeAssistantChatResponse(raw) {
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const reply = typeof data.reply === 'string' ? data.reply.trim() : ''
  const list = Array.isArray(data.proposals) ? data.proposals : []
  const proposals = []
  list.forEach((item, index) => {
    const proposal = normalizeProposal(item, index)
    if (proposal) proposals.push(proposal)
  })
  return { reply, proposals }
}

function docTypeLabelOf(docType) {
  const raw = toText(docType)
  if (!raw) return ''
  const upper = raw.toUpperCase()
  if (DOC_TYPE_LABELS[upper]) return DOC_TYPE_LABELS[upper]
  if (DOC_TYPE_LABELS[raw]) return DOC_TYPE_LABELS[raw]
  // 中文自定义类型原样展示；未知英文枚举不直接暴露给医生。
  return CJK_PATTERN.test(raw) ? raw : ''
}

function workflowActionLabel(params) {
  const ruleId = toText(params?.rule_id).toUpperCase()
  if (ruleId && WORKFLOW_RULE_LABELS[ruleId]) return WORKFLOW_RULE_LABELS[ruleId]
  const mode = toText(params?.mode).toUpperCase()
  if (mode && WORKFLOW_MODE_LABELS[mode]) return WORKFLOW_MODE_LABELS[mode]
  return ''
}

/**
 * 把提案参数转为面向医生的 [{ label, value }] 列表（过滤空值、不展示内部字段）。
 * 可传入 fallback（{ encounterNo, patientId }）补齐提案里缺失的患者上下文。
 */
export function describeProposalParams(proposal, fallback = {}) {
  const actionKey = toText(proposal?.actionKey ?? proposal?.action_key).toLowerCase()
  const rawParams = proposal?.params ?? proposal?.params_json
  const params = rawParams && typeof rawParams === 'object' && !Array.isArray(rawParams)
    ? rawParams
    : parseJsonObject(rawParams)
  const rows = []
  const seen = new Set()
  const add = (label, value) => {
    const text = toText(value)
    if (!text || seen.has(label)) return
    seen.add(label)
    rows.push({ label, value: text })
  }

  const patientId = toText(params.patient_id) || toText(fallback?.patientId)
  const encounterNo = toText(params.encounter_no) || toText(fallback?.encounterNo)
  add('患者编号', patientId)
  add('住院号', encounterNo)

  const isTaskAction = ['summary', 'treatment', 'archive'].includes(actionKey)
  if (isTaskAction) {
    const workflowLabel = workflowActionLabel(params)
    if (workflowLabel) {
      add('要做的事', workflowLabel)
    } else {
      const docTypeLabel = docTypeLabelOf(params.doc_type)
      if (docTypeLabel) add('文书类型', docTypeLabel)
    }
    if (actionKey === 'summary') {
      const parsedInput = parseJsonObject(proposal?.inputJson ?? proposal?.input_json ?? params.input_json)
      const limit = Number(parsedInput.limit)
      if (Number.isFinite(limit) && limit > 0) add('读取范围', `最多读取 ${limit} 条记录`)
    }
  }

  if (actionKey === 'generate' || actionKey === 'quality' || actionKey === 'revise') {
    const docTypeLabel = docTypeLabelOf(params.doc_type)
    add('文书类型', docTypeLabel)
    const title = toText(params.title)
    if (title) add('针对文书', `《${title}》`)
    else if (!docTypeLabel && toText(params.document_id)) add('针对文书', '所选文书')
    if (actionKey === 'generate' && params.create_new_document === true) {
      add('办理方式', '新建一份独立文书，不改动已有文书')
    }
  }

  // goal 与 input_json 可能重复表达同一要求：统一只展示一次「你的要求」。
  const goal = toText(proposal?.goal) || toText(params.goal)
  if (goal) add('你的要求', goal)
  const notes = toText(params.clinician_notes)
  if (notes) add('补充要求', notes)
  return rows
}

/**
 * 从对话记录中提取最近 limit（默认 8）条有效的医生/助手消息，作为多轮上下文。
 * 兼容条目对象 { type:'message', role, content } 与纯消息 { role, content }；忽略提案条目和空内容。
 */
export function buildChatHistory(entries, limit = ASSISTANT_CHAT_HISTORY_LIMIT) {
  const list = Array.isArray(entries) ? entries : []
  const max = Number.isFinite(Number(limit)) && Number(limit) > 0
    ? Math.floor(Number(limit))
    : ASSISTANT_CHAT_HISTORY_LIMIT
  const result = []
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue
    if (entry.type && entry.type !== 'message') continue
    const role = toText(entry.role).toLowerCase()
    if (role !== 'user' && role !== 'assistant') continue
    const content = toText(entry.content)
    if (!content) continue
    result.push({ role, content })
  }
  return result.slice(-max)
}

/** 对话接口异常转中文友好提示：不暴露原始英文错误，模型未配置/超时等复用统一映射。 */
export function assistantChatErrorText(failure, fallback = 'AI 对话暂时不可用，请稍后重试') {
  if (!failure) return fallback
  const input = typeof failure === 'string' ? { message: failure } : failure
  const message = String(input?.message ?? '').trim()
  const rawMessage = String(input?.rawMessage ?? '').trim()
  if (!message && !rawMessage) return fallback
  const text = documentAiRequestErrorText(
    message ? input : { ...input, message: rawMessage },
    fallback
  )
  return text || fallback
}
