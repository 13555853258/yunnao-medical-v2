// 住院 AI 助手能力：把后端能力目录与 AI 模型就绪状态翻译成按功能分组的能力卡片与可用性。
// 纯函数，面向医生展示；title / description / tag / hint / reason / notice 不出现 capability_id、
// 风险等级、能力编号、治理、版本号等技术词（原始目录仅在页面折叠的「技术信息」中展示）。

import { agentUnavailableReasonLabel } from './caseAssistant'
import { aiReadinessReasonLabel } from './documentLabels'

const CAPABILITY_SUMMARY = 'doctor.inpatient_clinical.read'
const CAPABILITY_TREATMENT_READ = 'doctor.treatment_context.read'
const CAPABILITY_TREATMENT_GENERATE = 'doctor.treatment_record.generate'
const CAPABILITY_ARCHIVE = 'doctor.inpatient.archive'

const REASON_MISSING = '管理员尚未开放'
const REASON_GENERATION_FALLBACK = 'AI 写稿模型未就绪'
const QUALITY_NOT_READY_NOTICE = 'AI 检查模型未就绪，本次只能做基础规则检查'

const SUMMARY_COPY = {
  title: '汇总住院资料',
  description: '把住院期间的病历、医嘱、检查结果整理成一页，方便你快速了解病情',
  tag: '只查看，不会修改病历'
}

const GENERATE_COPY = {
  title: 'AI 写文书初稿',
  description: '选一种文书类型并填写要点，AI 会写一份带依据的初稿；默认新建一份，不改动已有文书',
  tag: '新建草稿，需你核对'
}

const TREATMENT_COPY = {
  title: '整理诊疗记录',
  description: '读取病案、病历、医嘱和检查结果，帮你写一份诊疗记录草稿，并自动做基础检查',
  tag: '生成草稿并检查，不会自动生效'
}

const QUALITY_COPY = {
  title: 'AI 检查文书',
  description: '先查必填项和格式，再由 AI 查前后矛盾、时间逻辑等问题；发现的问题会列出来，由你决定修改还是忽略',
  tag: '基础规则 + AI 检查'
}

const REVISE_COPY = {
  title: 'AI 修订已签署文书',
  description: '对已签署的文书，AI 会基于原内容生成下一版修订稿；修订稿需要重新检查、提交和签署',
  tag: '仅适用于已签署文书'
}

const ARCHIVE_COPY = {
  title: '检查并办理归档',
  description: '按归档要求检查签署和检查是否齐全，齐全才会归档；缺少什么会明确告诉你并等你处理',
  tag: '需满足归档要求'
}

const ACTION_COPY_BY_KEY = {
  summary: SUMMARY_COPY,
  treatment: TREATMENT_COPY,
  archive: ARCHIVE_COPY,
  generate: GENERATE_COPY,
  quality: QUALITY_COPY,
  revise: REVISE_COPY
}

const FALLBACK_ACTION_COPY = {
  title: 'AI 功能',
  description: '',
  tag: ''
}

/**
 * 取某个能力动作的通俗中文文案（标题 / 说明 / 标签），供对话提案卡片等场景映射展示。
 * 返回副本，避免调用方修改能力分组内置文案；未知动作返回通用兜底文案。
 */
export function assistantActionCopy(actionKey) {
  const copy = ACTION_COPY_BY_KEY[String(actionKey ?? '').trim().toLowerCase()]
  return copy ? { ...copy } : { ...FALLBACK_ACTION_COPY }
}

function buildCapabilityMap(capabilities) {
  const map = {}
  for (const item of Array.isArray(capabilities) ? capabilities : []) {
    if (!item?.capability_id) continue
    const current = map[item.capability_id]
    if (!current || Number(item.capability_version || 0) > Number(current.capability_version || 0)) {
      map[item.capability_id] = item
    }
  }
  return map
}

// 统一兜底：即使上游映射返回带版本号的技术文案，也不在主区域展示「版本 vX」。
function sanitizeReason(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return ''
  return raw.replace(/已被新版本\s*v[\w.-]+\s*取代/gi, '已被新版本取代')
}

function capabilityState(capabilityMap, capabilityId) {
  const capability = capabilityMap[capabilityId]
  if (!capability) {
    return { enabled: false, reason: REASON_MISSING }
  }
  if (capability.enabled !== true) {
    return {
      enabled: false,
      reason: sanitizeReason(agentUnavailableReasonLabel(capability.unavailable_reason)) || REASON_MISSING
    }
  }
  return { enabled: true, reason: '' }
}

function requirementState(capabilityMap, capabilityIds) {
  for (const capabilityId of capabilityIds) {
    const state = capabilityState(capabilityMap, capabilityId)
    if (!state.enabled) return state
  }
  return { enabled: true, reason: '' }
}

function documentGenerationState(aiStatus) {
  const status = aiStatus?.document_generation
  if (!status || typeof status !== 'object' || status.ready !== false) {
    return { enabled: true, reason: '' }
  }
  const rawReason = String(status.reason ?? '').trim()
  if (!rawReason) return { enabled: false, reason: REASON_GENERATION_FALLBACK }
  const label = aiReadinessReasonLabel(rawReason)
  if (!label || label === '已就绪' || label === '状态未知') {
    return { enabled: false, reason: REASON_GENERATION_FALLBACK }
  }
  return { enabled: false, reason: sanitizeReason(label) || REASON_GENERATION_FALLBACK }
}

function qualityState(aiStatus) {
  const status = aiStatus?.quality_ai
  const notice = status && typeof status === 'object' && status.ready === false
    ? QUALITY_NOT_READY_NOTICE
    : ''
  return { enabled: true, reason: '', notice }
}

function buildAction(key, copy, state) {
  const enabled = state.enabled === true
  return {
    key,
    title: copy.title,
    description: copy.description,
    tag: copy.tag,
    enabled,
    reason: enabled ? '' : (state.reason || REASON_MISSING),
    notice: enabled ? String(state.notice || '') : ''
  }
}

/**
 * 解析住院 AI 助手的能力分组（固定顺序，按功能划分）：
 * 了解病情（汇总住院资料、整理诊疗记录）→ 病历文书（AI 写文书初稿、AI 检查文书、AI 修订已签署文书）→ 归档（检查并办理归档）。
 *
 * 可用性规则：
 * - summary 需要 doctor.inpatient_clinical.read；
 * - treatment 需要 doctor.treatment_context.read + doctor.treatment_record.generate；
 * - archive 需要 doctor.treatment_context.read + doctor.inpatient.archive；
 * - generate / revise 在 ai-status 明确 document_generation.ready === false 时不可用（接口失败/字段缺失保持可用）；
 * - quality 始终可用；quality_ai.ready === false 时给出「只能做基础规则检查」提示。
 */
export function resolveAssistantCapabilityGroups({ capabilities = [], aiStatus = null } = {}) {
  const capabilityMap = buildCapabilityMap(capabilities)
  const summaryState = requirementState(capabilityMap, [CAPABILITY_SUMMARY])
  const treatmentState = requirementState(capabilityMap, [
    CAPABILITY_TREATMENT_READ,
    CAPABILITY_TREATMENT_GENERATE
  ])
  const archiveState = requirementState(capabilityMap, [
    CAPABILITY_TREATMENT_READ,
    CAPABILITY_ARCHIVE
  ])
  const generationState = documentGenerationState(aiStatus)
  const qualityStateValue = qualityState(aiStatus)

  return [
    {
      key: 'insight',
      title: '了解病情',
      hint: '先看清住院情况；只看资料或生成草稿，不会自动改动病历',
      actions: [
        buildAction('summary', SUMMARY_COPY, summaryState),
        buildAction('treatment', TREATMENT_COPY, treatmentState)
      ]
    },
    {
      key: 'documents',
      title: '病历文书',
      hint: '按需要写草稿、查问题或修改已签文书；签署和提交始终由你本人完成',
      actions: [
        buildAction('generate', GENERATE_COPY, generationState),
        buildAction('quality', QUALITY_COPY, qualityStateValue),
        buildAction('revise', REVISE_COPY, generationState)
      ]
    },
    {
      key: 'archive',
      title: '归档',
      hint: '归档前检查是否齐全，满足条件才会办理',
      actions: [buildAction('archive', ARCHIVE_COPY, archiveState)]
    }
  ]
}

export function findAssistantCapabilityAction(groups, actionKey) {
  for (const group of Array.isArray(groups) ? groups : []) {
    for (const action of group?.actions || []) {
      if (action.key === actionKey) return action
    }
  }
  return null
}
