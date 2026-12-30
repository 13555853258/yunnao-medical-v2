// 住院 AI 助手对话式交互：响应规范化、提案参数中文化、最近对话历史与错误提示。
// 纯函数，面向医生展示：不把 action_key、task_kind、capability_id、rule_id 等内部枚举直接呈现给医生。

import {
  DOC_TYPE_LABELS,
  agentResultStatusLabel
} from './caseAssistant'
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
// 后端限制单条历史内容最多 2000 个字符（按 Unicode 码点计），超长回复会在下一轮被整单拒绝。
export const ASSISTANT_CHAT_HISTORY_CONTENT_LIMIT = 2000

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

/** 规范化 AI 推荐的下一步建议：仅保留非空字符串，去重并最多 4 条；非数组返回 []。 */
export function normalizeSuggestions(raw) {
  if (!Array.isArray(raw)) return []
  const result = []
  const seen = new Set()
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const text = item.trim()
    if (!text || seen.has(text)) continue
    seen.add(text)
    result.push(text)
    if (result.length >= 4) break
  }
  return result
}

/**
 * 规范化对话接口响应：容错缺失/异常字段，返回 { reply, proposals, suggestions }。
 * proposals 中仅保留 6 个已知动作（summary / treatment / archive / generate / quality / revise）；
 * suggestions 为后端返回的 2-4 条下一步建议（过滤、去重、最多 4 条）。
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
  const suggestions = normalizeSuggestions(data.suggestions)
  return { reply, proposals, suggestions }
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

function truncateHistoryContent(text) {
  const chars = Array.from(text)
  if (chars.length <= ASSISTANT_CHAT_HISTORY_CONTENT_LIMIT) return text
  return chars.slice(0, ASSISTANT_CHAT_HISTORY_CONTENT_LIMIT).join('').trim()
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
    const content = truncateHistoryContent(toText(entry.content))
    if (!content) continue
    result.push({ role, content })
  }
  return result.slice(-max)
}

const TASK_RESULT_FALLBACK_TEXT = '处理已完成，请查看处理详情核对结果。'

function parseResultObject(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  if (!text) return null
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function resultTextFromValue(value, parseJsonString = false) {
  if (typeof value === 'string') {
    const raw = value.trim()
    if (!raw) return ''
    if (parseJsonString && (raw.startsWith('{') || raw.startsWith('[') || raw.startsWith('"'))) {
      try {
        const parsed = JSON.parse(raw)
        if (typeof parsed === 'string') return parsed.trim()
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const key of ['summary', 'text', 'content', 'message', 'output']) {
            const nested = resultTextFromValue(parsed[key], key === 'output')
            if (nested) return nested
          }
          return ''
        }
      } catch {
        // 不是合法 JSON，按纯文本展示
      }
    }
    return raw
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of ['summary', 'text', 'content', 'message', 'title']) {
      const nested = resultTextFromValue(value[key], key === 'output')
      if (nested) return nested
    }
  }
  return ''
}

function toNonNegativeInt(value) {
  if (value === undefined || value === null || value === '') return null
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  return Math.max(0, Math.floor(num))
}

function workflowDocumentTitle(document) {
  const rawTitle = toText(document?.title)
  const docTypeLabel = docTypeLabelOf(document?.doc_type)
  if (docTypeLabel && rawTitle && rawTitle !== docTypeLabel) return `${docTypeLabel} · ${rawTitle}`
  return docTypeLabel || rawTitle || '病历文书'
}

function summarizeWorkflowResult(data, result, citationsCount) {
  const output = parseResultObject(result.output) || {}
  const toolResults = parseJsonObject(output.tool_results)
  const generate = parseJsonObject(toolResults['doctor.treatment_record.generate'])
  const archiveResult = parseJsonObject(toolResults['doctor.inpatient.archive'])
  const document = parseJsonObject(generate.document)
  const qualityRun = parseJsonObject(generate.quality_run)
  const archive = parseJsonObject(archiveResult.archive)
  const workflowStatus = toText(output.workflow_status).toUpperCase()
  const errorCode = toText(data.error_code).toUpperCase()
  const archiveBlocked = Boolean(archiveResult.archive_blocked) ||
    errorCode === 'ARCHIVE_GATE_BLOCKED' ||
    workflowStatus === 'HUMAN_ACTION_REQUIRED'
  const archived = archiveResult.archived === true || Object.keys(archive).length > 0
  const parts = []

  const hasDocument = Object.keys(document).length > 0
  const hasQuality = Object.keys(qualityRun).length > 0
  if (hasDocument || hasQuality) {
    const segments = []
    if (hasDocument) {
      const versionRaw = document.current_version ?? document.version
      const versionText = versionRaw !== undefined && versionRaw !== null && versionRaw !== ''
        ? `（第 ${versionRaw} 版）`
        : ''
      segments.push(`已生成《${workflowDocumentTitle(document)}》草稿${versionText}`)
    }
    if (hasQuality) {
      const deterministic = toText(qualityRun.deterministic_status).toUpperCase()
      const blockerCount = toNonNegativeInt(qualityRun.blocker_count)
      const defectCount = toNonNegativeInt(qualityRun.defect_count)
      let qualityLabel = ''
      if (deterministic === 'PASS') qualityLabel = '基础检查通过'
      else if (deterministic === 'FAIL') qualityLabel = '基础检查未通过'
      else if (typeof qualityRun.passed === 'boolean') {
        qualityLabel = qualityRun.passed ? '基础检查通过' : '基础检查未通过'
      } else if (blockerCount !== null) {
        qualityLabel = blockerCount === 0 ? '基础检查通过' : '基础检查未通过'
      }
      if (qualityLabel) {
        let qualityText = qualityLabel
        if (blockerCount !== null) qualityText += `，待改问题 ${blockerCount} 项`
        if (defectCount !== null) qualityText += `，共发现 ${defectCount} 项问题`
        segments.push(qualityText)
      }
    }
    if (segments.length) parts.push(segments.join('，'))
  }

  if (archived) parts.push('已完成归档')
  else if (archiveBlocked) parts.push('归档要求还没满足，已停下来等你处理')

  if (parts.length) return { text: parts.join('，'), citationsCount }

  const statusLabel = agentResultStatusLabel(data.result_status)
  const fallback = statusLabel && statusLabel !== '—' && statusLabel !== '其他状态'
    ? statusLabel
    : TASK_RESULT_FALLBACK_TEXT
  return { text: fallback, citationsCount }
}

/**
 * 把已完成任务的 result_json 汇总为面向医生的中文结果文本与依据数量。
 * - 诊疗记录整理：解析 result_json.output 中的生成文书、基础检查与归档结果；
 * - 其他任务：从 summary / output / content / message / title 取可读文本（output 为 JSON 字符串时优先取其中摘要）；
 * - 结构缺失或异常时返回安全中文兜底，不暴露原始英文枚举/编号。
 * 返回 { text, citationsCount }。
 */
export function summarizeAgentTaskResult(task) {
  const data = task && typeof task === 'object' ? task : {}
  const result = parseResultObject(data.result_json) || {}
  const citationsCount = Array.isArray(result.citations) ? result.citations.length : 0
  const taskKind = toText(data.task_kind).toUpperCase()

  if (taskKind === WORKFLOW_TASK_KIND) {
    return summarizeWorkflowResult(data, result, citationsCount)
  }

  for (const key of ['summary', 'output', 'content', 'message', 'title']) {
    const value = result[key]
    if (value === undefined || value === null) continue
    const text = resultTextFromValue(value, key === 'output' || typeof value === 'string')
    if (text) return { text, citationsCount }
  }
  return { text: TASK_RESULT_FALLBACK_TEXT, citationsCount }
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
