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
  RESCUE_RECORD: '抢救记录',
  HOMEPAGE: '病案首页'
}

export const DOCUMENT_STATUS_LABELS = {
  DRAFT: '草稿',
  GENERATED: 'AI 已生成（待审核）',
  QC_BLOCKED: '质控阻断',
  READY_TO_SUBMIT: '可提交',
  SUBMITTED: '已提交',
  SIGNED: '已签署',
  CONFIRMED: '已确认',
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
  CONFIRMED: 'success',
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
  DISCHARGED: '已出院（待归档）',
  ARCHIVED: '已归档',
  DECEASED: '已死亡',
  TRANSFERRED: '已转院',
  LEFT_AGAINST_ADVICE: '自动离院 / 违背医嘱离院'
}

export const ENCOUNTER_STATUS_TONES = {
  PRE_ADMISSION: 'info',
  ADMITTED: 'warning',
  IN_HOSPITAL: 'success',
  DISCHARGED: 'info',
  ARCHIVED: 'success',
  DECEASED: 'danger',
  TRANSFERRED: 'info',
  LEFT_AGAINST_ADVICE: 'warning'
}

export const BED_STATUS_LABELS = {
  AVAILABLE: '空闲',
  RESERVED: '已预留',
  OCCUPIED: '已占用',
  CLEANING: '清洁中',
  DISABLED: '停用',
  MAINTENANCE: '维修中'
}

export const BED_STATUS_TONES = {
  AVAILABLE: 'success',
  RESERVED: 'warning',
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

export const ACTIVE_ENCOUNTER_STATUSES = ['ADMITTED', 'IN_HOSPITAL']
export const CLOSED_ENCOUNTER_STATUSES = ['DISCHARGED', 'ARCHIVED', 'DECEASED', 'TRANSFERRED', 'LEFT_AGAINST_ADVICE']
// 终末离院状态（不含 DISCHARGED）：病案首页与住院级质控在 DISCHARGED 后仍可整改直至归档。
export const TERMINAL_ENCOUNTER_STATUSES = ['DECEASED', 'TRANSFERRED', 'LEFT_AGAINST_ADVICE']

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


export const INPATIENT_PRIORITY_OPTIONS = ['NORMAL', 'URGENT', 'EMERGENT', 'RESCUE']

export const PRIORITY_LABELS = {
  NORMAL: '普通',
  URGENT: '紧急',
  EMERGENT: '急危',
  RESCUE: '抢救',
  LOW: '低',
  HIGH: '高'
}

export const PRIORITY_TONES = {
  NORMAL: 'info',
  URGENT: 'warning',
  EMERGENT: 'danger',
  RESCUE: 'danger',
  LOW: 'info',
  HIGH: 'danger'
}

export const PRE_ADMISSION_SOURCE_LABELS = {
  OUTPATIENT: '门诊',
  EMERGENCY: '急诊',
  INTERNAL_TRANSFER: '院内转科',
  EXTERNAL_TRANSFER: '外院转入',
  DIRECT: '直接入院'
}

export const PRE_ADMISSION_STATUS_LABELS = {
  PENDING: '待处理',
  WAITING: '等待床位',
  RESERVED: '已预留床位',
  ADMITTED: '已入院',
  CANCELLED: '已取消',
  EXPIRED: '已过期'
}

export const PRE_ADMISSION_STATUS_TONES = {
  PENDING: 'info',
  WAITING: 'warning',
  RESERVED: 'success',
  ADMITTED: 'success',
  CANCELLED: 'info',
  EXPIRED: 'danger'
}

export const WAITLIST_STATUS_LABELS = {
  WAITING: '等待中',
  ALLOCATED: '已分配',
  CANCELLED: '已取消',
  EXPIRED: '已过期'
}

export const CLEANING_STATUS_LABELS = {
  PENDING: '待清洁',
  IN_PROGRESS: '清洁中',
  COMPLETED: '已完成',
  CANCELLED: '已取消'
}

export const CLEANING_STATUS_TONES = {
  PENDING: 'warning',
  IN_PROGRESS: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'info'
}

export const DISCHARGE_APPLICATION_STATUS_LABELS = {
  REQUESTED: '待确认',
  CONFIRMED: '已确认出院',
  CANCELLED: '已取消'
}

export const DISCHARGE_APPLICATION_STATUS_TONES = {
  REQUESTED: 'warning',
  CONFIRMED: 'success',
  CANCELLED: 'info'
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

export const RECIPIENT_ROLE_LABELS = {
  DOCTOR: '医生',
  NURSE: '护士',
  STAFF: '院内工作人员',
  ADMIN: '管理员',
  SYSTEM: '系统',
  PHARMACIST: '药师',
  TECHNICIAN: '医技人员'
}

export function recipientRoleLabel(role) {
  const raw = String(role ?? '').trim().toUpperCase()
  return RECIPIENT_ROLE_LABELS[raw] || '接收人'
}

export const ACTOR_ROLE_LABELS = {
  ...RECIPIENT_ROLE_LABELS,
  AGENT: '智能体',
  PATIENT: '患者'
}

export function actorRoleLabel(role) {
  const raw = String(role ?? '').trim().toUpperCase()
  return ACTOR_ROLE_LABELS[raw] || '操作人'
}

export const AGENT_TASK_KIND_LABELS = {
  DOCTOR_INPATIENT_SUMMARY: '住院临床资料汇总',
  DOCTOR_DOCUMENT_DRAFT: '生成未确认文书草稿',
  DOCTOR_DOCUMENT_DRAFT_SAVE: '保存带来源的未确认草稿',
  DOCTOR_TREATMENT_RECORD_WORKFLOW: '医生诊疗记录工作流',
  PATIENT_INPATIENT_SUMMARY: '患者住院资料汇总',
  NURSING_TASK_DISPATCH: '护理任务派遣',
  ADMIN_WARD_RUNTIME_BRIEF: '病区运行简报',
  AUTHORIZED_CAPABILITY_ACTION: '授权能力操作',
  PATIENT_RECORD_RESPONSE: '患者病案答复',
  PATIENT_SERVICE_REQUEST_SUBMIT: '患者服务请求提交'
}

export function agentTaskKindLabel(kind) {
  const raw = String(kind ?? '').trim()
  if (!raw) return '病历助手任务'
  return AGENT_TASK_KIND_LABELS[raw] || AGENT_TASK_KIND_LABELS[raw.toUpperCase()] || '病历助手任务'
}

// 通用创建弹窗当前仅开放基于住院临床只读能力的任务；治理目录中的其余能力属于业务内能力。
export const AGENT_CREATABLE_CAPABILITY_IDS = ['doctor.inpatient_clinical.read']

export function isAgentCreatableCapability(capabilityId) {
  return AGENT_CREATABLE_CAPABILITY_IDS.includes(String(capabilityId ?? '').trim())
}

export function agentCapabilityCreateLabel(capabilityId) {
  return isAgentCreatableCapability(capabilityId) ? '可创建任务' : '业务内能力/暂不开放独立创建'
}

export const AGENT_RISK_LEVEL_LABELS = {
  L0: '只读（不写入）',
  L1: '低风险',
  L2: '中风险',
  L3: '高风险'
}

export const AGENT_RISK_LEVEL_TONES = {
  L0: 'info',
  L1: 'success',
  L2: 'warning',
  L3: 'danger'
}

export function agentRiskLevelLabel(value) {
  const raw = String(value ?? '').trim().toUpperCase()
  return AGENT_RISK_LEVEL_LABELS[raw] || '风险等级未说明'
}

export function agentRiskLevelTone(value) {
  const raw = String(value ?? '').trim().toUpperCase()
  return AGENT_RISK_LEVEL_TONES[raw] || 'info'
}

export const AGENT_RESULT_STATUS_LABELS = {
  CANDIDATE: '候选结果（待确认）',
  AUTHORITATIVE_SOURCE: '已基于授权资料生成（待医生核对）',
  AUTHORITATIVE_READBACK: '已写入并回读校验',
  AUTHORITATIVE_READ_ONLY: '只读查询完成',
  TOOL_PLAN_EXECUTING: '正在执行工具计划',
  DRAFT_GENERATED_REQUIRES_HUMAN_REVIEW: '已生成草稿（需医生审核）',
  TOOL_WORKFLOW_COMPLETED: '流程已完成'
}

export function agentResultStatusLabel(value) {
  const raw = String(value ?? '').trim().toUpperCase()
  if (!raw) return '—'
  return AGENT_RESULT_STATUS_LABELS[raw] || '其他状态'
}

export const AGENT_UNAVAILABLE_REASON_LABELS = {
  GOVERNANCE_PENDING: '待治理审批',
  GOVERNANCE_APPROVAL_REQUIRED: '需完成治理审批',
  NOT_YET_EFFECTIVE: '尚未生效',
  EFFECTIVE_WINDOW_ENDED: '已过有效期',
  CAPABILITY_DISABLED: '能力已停用',
  DISABLED: '能力已停用',
  R3_GATE_NOT_APPROVED: '尚未通过治理审批',
  R6_L3_GATE_NOT_APPROVED: '尚未通过高风险治理审批'
}

export function agentUnavailableReasonLabel(reason) {
  const raw = String(reason ?? '').trim()
  if (!raw) return ''
  const upper = raw.toUpperCase()
  if (upper.startsWith('SUPERSEDED_BY_VERSION_')) {
    const version = raw.slice('SUPERSEDED_BY_VERSION_'.length).trim()
    return version ? `已被新版本 v${version} 取代` : '已被新版本取代'
  }
  return AGENT_UNAVAILABLE_REASON_LABELS[upper] || '暂不可用'
}

export const AGENT_ERROR_CODE_LABELS = {
  NON_AUTHORITATIVE_RESULT: '结果尚未确认为正式结果',
  TASK_KIND_NOT_AVAILABLE: '当前任务类型不可用',
  L3_REVIEW_APPROVED_AWAITING_HUMAN_CONFIRMATION: '高风险任务已审核，等待医生确认',
  L3_REVIEW_UNAVAILABLE: '高风险审核服务暂不可用',
  L3_REVIEW_REJECTED: '高风险审核未通过',
  L3_HUMAN_REJECTED: '医生已拒绝高风险任务',
  AUTHORIZATION_UNAVAILABLE: '任务授权不可用',
  AUTHORIZATION_NOT_ACTIVE: '任务授权未生效',
  AUTHORIZATION_CHANGED: '任务授权已变更',
  AUTHORIZATION_DRAFT: '任务授权尚未生效',
  AUTHORIZATION_PAUSED: '任务授权已暂停',
  AUTHORIZATION_STOPPED: '任务授权已停止',
  AUTHORIZATION_REVOKED: '任务授权已撤销',
  AUTHORIZATION_FAILED: '任务授权失败',
  AUTHORIZATION_EXPIRED: '任务授权已过期',
  INVALID_PLAN: '任务计划无效',
  SELF_REVIEW_FORBIDDEN: '不能由发起人自行审核',
  RISK_REVIEW_PATH_REQUIRED: '高风险任务需要独立审核',
  NON_READ_CAPABILITY_IN_RUNTIME_BRIEF: '任务包含非只读操作，无法执行',
  CAPABILITY_UNAVAILABLE: '所需能力暂不可用',
  CAPABILITY_FAILED: '能力调用失败',
  GENERATION_FAILED: '内容生成失败',
  UNGROUNDED_CITATION: '生成结果缺少可核实的依据',
  RESULT_ENCODING_FAILED: '结果保存失败',
  GOVERNANCE_STOPPED_OR_CHANGED: '治理配置已变更，任务已停止',
  EMERGENCY_STOPPED_HOSPITAL: '医院已启动紧急停用',
  EMERGENCY_STOPPED_CAPABILITY: '能力已紧急停用',
  EMERGENCY_STOPPED_AUTHORIZATION: '授权已紧急停用',
  EMERGENCY_STOPPED_TASK: '任务已紧急停用',
  AGENT_FACT_RECONCILIATION_DRIFT: '执行结果与正式记录不一致，已停止',
  INVALID_WORKFLOW_PLAN: '诊疗记录流程计划无效',
  INVALID_WORKFLOW_CONFIG: '诊疗记录流程配置无效',
  INVALID_TREATMENT_CONTEXT: '诊疗上下文无效或不可用',
  TREATMENT_CONTEXT_UNAVAILABLE: '诊疗上下文暂不可用，请稍后重试',
  TREATMENT_CONTEXT_FAILED: '诊疗上下文读取失败，请稍后重试',
  TREATMENT_TOOL_UNAVAILABLE: '诊疗流程所需工具暂不可用，请稍后重试',
  TREATMENT_TOOL_FAILED: '诊疗流程工具执行失败',
  TREATMENT_TOOL_NON_AUTHORITATIVE: '工具执行结果尚未确认为正式结果',
  TREATMENT_RECORD_FAILED: '诊疗记录写入失败',
  TREATMENT_RECORD_RETRYABLE: '诊疗记录写入失败，可稍后重试',
  TREATMENT_ARCHIVE_NON_AUTHORITATIVE: '归档结果尚未确认为正式结果',
  DELEGATION_EXPIRED: '任务委托已过期，请重新发起任务',
  DOCUMENT_TEMPLATE_UNAVAILABLE: '文书模板暂不可用',
  TOOL_CALLER_UNAVAILABLE: '工具调用服务暂不可用',
  TOOL_PLANNING_FAILED: '工具计划生成失败',
  MODEL_TOKEN_BUDGET_EXCEEDED: '模型用量超出限额',
  MODEL_COST_BUDGET_EXCEEDED: '模型费用超出限额',
  MODEL_DISABLED: 'AI 模型未配置或已停用',
  MODEL_RATE_LIMITED: 'AI 模型请求过于频繁，请稍后重试',
  MODEL_TIMEOUT: 'AI 模型响应超时，请稍后重试',
  MODEL_FAILED: 'AI 模型处理失败，请稍后重试',
  TOOL_PLAN_REJECTED: '工具计划未通过校验',
  ARCHIVE_GATE_BLOCKED: '归档条件未满足，草稿待医生审核'
}

export function agentErrorCodeLabel(code) {
  const raw = String(code ?? '').trim()
  if (!raw) return ''
  const upper = raw.toUpperCase()
  const suffix = '_AFTER_PRIOR_FACTS'
  const afterPriorFacts = upper.endsWith(suffix)
  const base = afterPriorFacts ? upper.slice(0, -suffix.length) : upper
  const label = AGENT_ERROR_CODE_LABELS[base]
  if (label) return afterPriorFacts ? `${label}（已有正式操作完成）` : label
  if (upper.startsWith('AUTHORIZATION_')) return '任务授权状态异常'
  if (upper.startsWith('EMERGENCY_STOPPED_')) return '任务已紧急停用'
  if (upper.startsWith('DELEGATION_')) return '任务委托状态异常'
  if (upper.startsWith('TREATMENT_')) return '诊疗记录流程处理失败'
  return '处理失败'
}

export const AGENT_ACTION_HUMAN_TAKEOVER = '人工接管'

export const AGENT_CONTROL_ACTION_LABELS = {
  STOP: '停止任务',
  TAKE_OVER: AGENT_ACTION_HUMAN_TAKEOVER,
  HUMAN_TAKEOVER: AGENT_ACTION_HUMAN_TAKEOVER,
  MANUAL_TAKEOVER: AGENT_ACTION_HUMAN_TAKEOVER
}

export function agentTaskActionText(action) {
  const raw = String(action ?? '').trim().toUpperCase()
  if (!raw) return ''
  return AGENT_CONTROL_ACTION_LABELS[raw] || '任务操作'
}

export const AGENT_TASK_STATE_LABELS = {
  CREATED: '已受理（待执行）',
  RUNNING: '执行中',
  WAITING_REVIEW: '等待独立审核',
  WAITING_HUMAN: '等待真人确认',
  COMPLETED: '已完成',
  FAILED: '失败关闭',
  CANCELLED: '已取消',
  HUMAN_TAKEOVER: '已人工接管'
}

export const AGENT_TASK_STATE_TONES = {
  CREATED: 'warning',
  RUNNING: 'warning',
  WAITING_REVIEW: 'warning',
  WAITING_HUMAN: 'warning',
  COMPLETED: 'success',
  FAILED: 'danger',
  CANCELLED: 'info',
  HUMAN_TAKEOVER: 'info'
}

export function agentTaskStateLabel(state) {
  const raw = String(state ?? '').trim().toUpperCase()
  if (!raw) return '状态未知'
  return AGENT_TASK_STATE_LABELS[raw] || '状态未知'
}

export function agentTaskStateTone(state) {
  const raw = String(state ?? '').trim().toUpperCase()
  return AGENT_TASK_STATE_TONES[raw] || 'info'
}

export const AGENT_ACTIVE_STATES = ['CREATED', 'RUNNING']
export const AGENT_TERMINAL_STATES = ['COMPLETED', 'FAILED', 'CANCELLED', 'HUMAN_TAKEOVER']

export const NURSING_LEVEL_CODES = ['SPECIAL', 'LEVEL_1', 'LEVEL_2', 'LEVEL_3', 'SELF_CARE']

export const NURSING_LEVEL_LABELS = {
  SPECIAL: '特级护理',
  LEVEL_1: '一级护理',
  LEVEL_2: '二级护理',
  LEVEL_3: '三级护理',
  SELF_CARE: '自理'
}

export const DOCTOR_NURSING_TASK_TYPE_SUGGESTIONS = [
  'VITAL_SIGNS',
  'OBSERVATION',
  'MEDICATION',
  'SPECIMEN',
  'CARE',
  'RISK_ASSESSMENT',
  'EDUCATION',
  'OTHER'
]

export const DOCTOR_TASK_TYPE_LABELS = {
  VITAL_SIGNS: '生命体征监测',
  OBSERVATION: '病情观察',
  MEDICATION: '用药护理',
  SPECIMEN: '标本采集',
  CARE: '基础/专科护理',
  RISK_ASSESSMENT: '风险评估',
  EDUCATION: '健康教育',
  OTHER: '其他'
}

export const NURSING_TASK_STATUS_LABELS = {
  PENDING: '待执行',
  IN_PROGRESS: '执行中',
  COMPLETED: '已完成',
  SKIPPED: '已跳过',
  REFUSED: '患者拒绝',
  CANCELLED: '已取消'
}

export const NURSING_TASK_STATUS_TONES = {
  PENDING: 'warning',
  IN_PROGRESS: 'warning',
  COMPLETED: 'success',
  SKIPPED: 'info',
  REFUSED: 'danger',
  CANCELLED: 'info'
}

export const INPATIENT_RECORD_TYPE_LABELS = {
  ORDER: '医嘱',
  ORDER_GROUP: '医嘱组',
  ORDER_SET: '医嘱套餐',
  MEDICATION_ORDER: '药品医嘱',
  MEDICATION_ADMINISTRATION: '给药执行',
  MEDICATION_DISPENSE: '药品配发',
  SURGERY_SAFETY_CHECK: '手术安全核查',
  BLOOD_PRODUCT_CHECK: '输血核对',
  CLINICAL_REQUEST: '临床申请',
  OBSERVATION: '病情观察',
  CONSULTATION: '会诊',
  SPECIMEN: '标本',
  CRITICAL_VALUE: '危急值',
  SAFETY_EVENT: '安全事件',
  ISOLATION: '隔离',
  OCCUPATIONAL_EXPOSURE: '职业暴露',
  ADVERSE_EVENT: '不良事件',
  CONSUMABLE_USAGE: '耗材使用',
  IMPLANT_USAGE: '植入物使用',
  PRICE_ITEM: '价格项目',
  CHARGE: '费用',
  SETTLEMENT: '结算',
  PAYMENT: '支付',
  REFUND: '退款',
  DISCHARGE_APPLICATION: '出院申请',
  PATIENT_SERVICE: '患者服务',
  PATIENT_CONFIRMATION: '患者确认项',
  FOLLOW_UP: '随访计划',
  COMPLAINT: '投诉建议',
  RESCUE: '抢救',
  TRANSFER: '转科/转院',
  MDT: '多学科讨论',
  MEDICATION_RECONCILIATION: '用药重整',
  PHARMACIST_REVIEW: '药师审核',
  MEDICATION_RETURN: '退药',
  INFORMED_CONSENT: '知情同意'
}

export const INPATIENT_RECORD_STATUS_LABELS = {
  DRAFT: '草稿',
  SUBMITTED: '已提交',
  PENDING_CONFIRMATION: '待确认',
  RETURNED: '已退回',
  PENDING: '待处理',
  REQUESTED: '已申请',
  ACCEPTED: '已接受',
  REJECTED: '已拒绝',
  ASSIGNED: '已指派',
  SCHEDULED: '已排期',
  PREPARED: '已准备',
  POSTPONED: '已延期',
  IN_PROGRESS: '进行中',
  REPORTED: '已报告',
  REVIEWED: '已复核',
  COMPLETED: '已完成',
  CLOSED: '已关闭',
  CANCELLED: '已取消',
  STOPPED: '已停止',
  EXECUTING: '执行中',
  CONFIRMED: '已确认',
  REFUSED: '已拒绝',
  SKIPPED: '已跳过',
  PRESENTED: '已出示待患者确认',
  PUBLISHED: '已发布',
  OPEN: '待处理',
  ACKNOWLEDGED: '已确认',
  ESCALATED: '已升级',
  RESOLVED: '已解决',
  PLANNED: '已计划',
  EXPIRED: '已过期',
  ISSUED: '已发血',
  CROSSMATCHED: '已配血',
  IN_RECOVERY: '恢复室观察',
  POSTOP_WARD: '术后病房',
  TRANSFUSING: '输注中',
  REACTION_REPORTED: '已上报反应',
  RECORDED: '已记录',
  COLLECTED: '已采集',
  IN_TRANSIT: '运送中',
  RECEIVED: '已接收',
  APPROVED: '已通过',
  EVALUATED: '已评估',
  PAID: '已支付',
  SETTLED: '已结算'
}

export const INPATIENT_RECORD_STATUS_TONES = {
  DRAFT: 'info',
  SUBMITTED: 'warning',
  PENDING_CONFIRMATION: 'warning',
  RETURNED: 'warning',
  PENDING: 'warning',
  REQUESTED: 'warning',
  ACCEPTED: 'info',
  REJECTED: 'danger',
  IN_PROGRESS: 'warning',
  IN_RECOVERY: 'warning',
  POSTOP_WARD: 'warning',
  CROSSMATCHED: 'warning',
  ISSUED: 'warning',
  TRANSFUSING: 'warning',
  REACTION_REPORTED: 'danger',
  REPORTED: 'success',
  COMPLETED: 'success',
  CLOSED: 'success',
  CONFIRMED: 'success',
  PUBLISHED: 'success',
  CANCELLED: 'info',
  STOPPED: 'info',
  REFUSED: 'danger',
  PRESENTED: 'warning',
  OPEN: 'warning',
  RESOLVED: 'success',
  PLANNED: 'info',
  EXPIRED: 'danger'
}

export const INPATIENT_RECORD_TRANSITION_LABELS = {
  SUBMIT: '提交',
  CONFIRM: '确认',
  CANCEL: '取消',
  STOP: '停止',
  START: '开始执行',
  COMPLETE: '完成',
  RETURN: '退回',
  RESUBMIT: '重新提交',
  ACCEPT: '接受',
  REJECT: '拒绝',
  SCHEDULE: '排期',
  ADD_ON: '加台',
  EMERGENCY_INSERT: '紧急加台',
  PREPARE: '准备',
  POSTPONE: '延期',
  REPORT: '报告结果',
  CLOSE: '关闭',
  SECOND_REVIEW: '二次复核',
  TO_RECOVERY: '转入恢复室',
  RETURN_WARD: '返回病房',
  CROSSMATCH: '配血',
  ISSUE: '发血',
  DISCARD: '废弃',
  REACTION: '上报输血反应',
  PRESENT: '出示给患者',
  REFUSE: '拒绝',
  PUBLISH: '发布',
  COLLECT: '采集',
  TRANSPORT: '运送',
  RECEIVE: '接收',
  ACKNOWLEDGE: '确认接收',
  NOTIFY: '通知相关方',
  RESOLVE: '解决',
  ESCALATE: '升级',
  APPROVE: '通过',
  VOID: '作废',
  RECALL: '召回',
  RETIRE: '停用',
  PRE_SETTLE: '预结算',
  SETTLE: '结算',
  REOPEN: '重新打开',
  ASSIGN: '指派',
  CONFIRM_ADJUSTMENT: '确认调整',
  SUCCEED: '成功',
  FAIL: '失败',
  MARK_UNKNOWN: '标记未知',
  CANCEL_DISCHARGE: '取消出院申请'
}

// 医生端可选动作：与后端状态机保持一致，避免前端提交必然失败的转换。
export const INPATIENT_RECORD_ACTIONS = {
  ORDER: {
    SUBMITTED: ['START', 'STOP', 'CANCEL'],
    EXECUTING: ['COMPLETE', 'STOP'],
    RETURNED: ['RESUBMIT']
  },
  MEDICATION_ORDER: {
    SUBMITTED: ['START', 'STOP', 'CANCEL'],
    EXECUTING: ['COMPLETE', 'STOP'],
    RETURNED: ['RESUBMIT']
  },
  ORDER_GROUP: {
    SUBMITTED: ['START', 'STOP', 'CANCEL'],
    EXECUTING: ['COMPLETE', 'STOP'],
    RETURNED: ['RESUBMIT']
  },
  ORDER_SET: {
    SUBMITTED: ['START', 'STOP', 'CANCEL'],
    EXECUTING: ['COMPLETE', 'STOP'],
    RETURNED: ['RESUBMIT']
  },
  // 通用临床申请（LAB / IMAGING 等）动作；会诊、手术、输血由专科面板专用接口推进，不在此映射。
  CLINICAL_REQUEST: {
    REQUESTED: ['ASSIGN', 'ACCEPT', 'REJECT', 'CANCEL', 'SCHEDULE'],
    ACCEPTED: ['START', 'RETURN', 'CANCEL'],
    IN_PROGRESS: ['REPORT', 'RETURN', 'CANCEL'],
    REPORTED: ['RETURN', 'SECOND_REVIEW', 'CLOSE'],
    REVIEWED: ['CLOSE'],
    REJECTED: ['RETURN'],
    RETURNED: ['RETURN'],
    SCHEDULED: ['PREPARE', 'POSTPONE', 'CANCEL'],
    PREPARED: ['START', 'POSTPONE', 'CANCEL'],
    POSTPONED: ['SCHEDULE', 'CANCEL'],
    COMPLETED: ['CLOSE']
  },
  PATIENT_SERVICE: {
    DRAFT: ['PUBLISH'],
    PUBLISHED: ['CLOSE']
  },
  PATIENT_CONFIRMATION: {
    DRAFT: ['PUBLISH'],
    PUBLISHED: ['CLOSE']
  },
  FOLLOW_UP: {
    PLANNED: ['COMPLETE', 'CANCEL']
  },
  INFORMED_CONSENT: {
    DRAFT: ['PRESENT']
  },
  TRANSFER: {
    REQUESTED: ['ACCEPT', 'CANCEL'],
    ACCEPTED: ['COMPLETE']
  }
}

// 危急值、安全事件、隔离、职业暴露、不良事件与投诉建议：医生端可执行的安全处置状态机。
const SAFETY_RECORD_ACTIONS = {
  OPEN: ['ACKNOWLEDGE', 'NOTIFY', 'RESOLVE', 'CLOSE', 'CANCEL'],
  ACKNOWLEDGED: ['RESOLVE', 'CLOSE', 'ESCALATE'],
  ESCALATED: ['RESOLVE', 'CLOSE'],
  RESOLVED: ['CLOSE']
}

for (const type of ['CRITICAL_VALUE', 'SAFETY_EVENT', 'ISOLATION', 'OCCUPATIONAL_EXPOSURE', 'ADVERSE_EVENT', 'COMPLAINT']) {
  INPATIENT_RECORD_ACTIONS[type] = SAFETY_RECORD_ACTIONS
}

// 关闭这些安全记录时服务端要求独立第二执行者与 disposition。
export const SAFETY_DOUBLE_CHECK_TYPES = [
  'CRITICAL_VALUE',
  'ISOLATION',
  'ADVERSE_EVENT',
  'OCCUPATIONAL_EXPOSURE'
]

// 专科流程动作：与 /v1/inpatient/doctor 专用接口允许的动作及通用状态机保持一致。
export const CONSULTATION_ACTIONS = {
  REQUESTED: ['ASSIGN', 'ACCEPT', 'REJECT', 'CANCEL'],
  ACCEPTED: ['START', 'RETURN', 'CANCEL'],
  IN_PROGRESS: ['REPORT', 'RETURN', 'CANCEL'],
  REPORTED: ['CLOSE', 'RETURN'],
  REJECTED: ['RETURN'],
  RETURNED: ['RETURN', 'ASSIGN'],
  REVIEWED: ['CLOSE']
}

export const CONSULTATION_ACTION_LABELS = {
  ASSIGN: '指派会诊医生',
  ACCEPT: '接受会诊',
  REJECT: '拒绝会诊',
  START: '开始会诊',
  REPORT: '提交会诊意见',
  CLOSE: '关闭会诊',
  CANCEL: '取消会诊',
  RETURN: '退回会诊'
}

export const SURGERY_ACTIONS = {
  REQUESTED: ['SCHEDULE', 'ADD_ON', 'EMERGENCY_INSERT', 'CANCEL'],
  SCHEDULED: ['PREPARE', 'POSTPONE', 'CANCEL'],
  PREPARED: ['START', 'POSTPONE', 'CANCEL'],
  POSTPONED: ['SCHEDULE', 'CANCEL'],
  IN_PROGRESS: ['COMPLETE'],
  COMPLETED: ['TO_RECOVERY'],
  IN_RECOVERY: ['RETURN_WARD'],
  POSTOP_WARD: ['CLOSE']
}

export const SURGERY_ACTION_LABELS = {
  SCHEDULE: '安排手术排期',
  ADD_ON: '加台手术',
  EMERGENCY_INSERT: '紧急加台',
  PREPARE: '术前准备',
  POSTPONE: '延期手术',
  START: '开始手术',
  COMPLETE: '完成手术记录',
  TO_RECOVERY: '转入恢复室',
  RETURN_WARD: '术后返回病房',
  CLOSE: '关闭手术流程',
  CANCEL: '取消手术'
}

export const TRANSFUSION_ACTIONS = {
  REQUESTED: ['CROSSMATCH', 'CANCEL'],
  CROSSMATCHED: ['ISSUE', 'RETURN', 'CANCEL'],
  ISSUED: ['START', 'RETURN', 'CANCEL'],
  TRANSFUSING: ['COMPLETE', 'DISCARD', 'REACTION'],
  REACTION_REPORTED: ['COMPLETE'],
  RETURNED: ['RETURN']
}

export const TRANSFUSION_ACTION_LABELS = {
  CROSSMATCH: '配血',
  ISSUE: '发血',
  START: '开始输注',
  RETURN: '退回',
  COMPLETE: '完成输血',
  REACTION: '上报输血反应',
  DISCARD: '废弃 / 退回血袋',
  CANCEL: '取消输血'
}

export const NOTIFICATION_SEVERITY_LABELS = {
  CRITICAL: '紧急',
  HIGH: '高',
  WARNING: '警示',
  INFO: '提示'
}

export const NOTIFICATION_SEVERITY_TONES = {
  CRITICAL: 'danger',
  HIGH: 'danger',
  WARNING: 'warning',
  INFO: 'info'
}

export const NOTIFICATION_STATUS_LABELS = {
  OPEN: '待确认',
  ACKNOWLEDGED: '已确认',
  CLOSED: '已关闭'
}

export const NOTIFICATION_STATUS_TONES = {
  OPEN: 'warning',
  ACKNOWLEDGED: 'success',
  CLOSED: 'info'
}

export function notificationSeverityLabel(severity) {
  const raw = String(severity ?? '').trim().toUpperCase()
  return NOTIFICATION_SEVERITY_LABELS[raw] || '提示'
}

export function notificationSeverityTone(severity) {
  const raw = String(severity ?? '').trim().toUpperCase()
  return NOTIFICATION_SEVERITY_TONES[raw] || 'info'
}

export function notificationStatusLabel(status) {
  const raw = String(status ?? '').trim().toUpperCase()
  return NOTIFICATION_STATUS_LABELS[raw] || '状态未知'
}

export function notificationStatusTone(status) {
  const raw = String(status ?? '').trim().toUpperCase()
  return NOTIFICATION_STATUS_TONES[raw] || 'info'
}

export const ORDER_SET_ITEM_TYPES = [
  { value: 'ORDER', label: '医嘱' },
  { value: 'MEDICATION_ORDER', label: '药品医嘱' }
]

export const OBSERVATION_CATEGORY_LABELS = {
  ASSESSMENT: '护理评估',
  VITAL_SIGNS: '生命体征',
  INTAKE: '入量',
  OUTPUT: '出量',
  SCREEN: '筛查评分',
  OBSERVATION: '病情观察'
}

export const RISK_LEVEL_LABELS = {
  NONE: '无风险',
  LOW: '低风险',
  MODERATE: '中风险',
  HIGH: '高风险',
  CRITICAL: '极高风险'
}

export const RISK_LEVEL_TONES = {
  NONE: 'info',
  LOW: 'info',
  MODERATE: 'warning',
  HIGH: 'danger',
  CRITICAL: 'danger'
}

export const OBSERVATION_CODE_SUGGESTIONS = [
  { value: 'TEMPERATURE_C', label: '体温（℃）', unit: '℃', category: 'VITAL_SIGNS' },
  { value: 'HEART_RATE', label: '心率（次/分）', unit: '次/分', category: 'VITAL_SIGNS' },
  { value: 'RESPIRATORY_RATE', label: '呼吸频率（次/分）', unit: '次/分', category: 'VITAL_SIGNS' },
  { value: 'SBP', label: '收缩压（mmHg）', unit: 'mmHg', category: 'VITAL_SIGNS' },
  { value: 'DBP', label: '舒张压（mmHg）', unit: 'mmHg', category: 'VITAL_SIGNS' },
  { value: 'SPO2', label: '血氧饱和度（%）', unit: '%', category: 'VITAL_SIGNS' },
  { value: 'PAIN_SCORE', label: '疼痛评分', unit: '分', category: 'VITAL_SIGNS' },
  { value: 'GLUCOSE_MMOL_L', label: '血糖（mmol/L）', unit: 'mmol/L', category: 'VITAL_SIGNS' },
  { value: 'INTAKE_VOLUME', label: '入量（ml）', unit: 'ml', category: 'INTAKE' },
  { value: 'ORAL_INTAKE', label: '口服入量（ml）', unit: 'ml', category: 'INTAKE' },
  { value: 'IV_INTAKE', label: '静脉入量（ml）', unit: 'ml', category: 'INTAKE' },
  { value: 'URINE_OUTPUT', label: '尿量（ml）', unit: 'ml', category: 'OUTPUT' },
  { value: 'DRAIN_OUTPUT', label: '引流量（ml）', unit: 'ml', category: 'OUTPUT' },
  { value: 'STOOL_OUTPUT', label: '排便量（ml）', unit: 'ml', category: 'OUTPUT' }
]

// 面向医生展示的观察指标中文名：从建议项派生并去掉单位后缀，单位由单独字段展示。
export const OBSERVATION_CODE_LABELS = {
  ...OBSERVATION_CODE_SUGGESTIONS.reduce((map, item) => {
    const label = String(item.label || '').replace(/（[^）]*）/g, '').trim()
    if (item.value && label) map[item.value] = label
    return map
  }, {}),
  TEMPERATURE_C: '体温',
  HEART_RATE: '心率',
  PULSE: '脉搏',
  RESPIRATORY_RATE: '呼吸频率',
  SPO2: '血氧饱和度',
  SBP: '收缩压',
  DBP: '舒张压',
  URINE_OUTPUT: '尿量',
  URINE_ML: '尿量',
  ORAL_ML: '口服入量',
  INTAKE_ML: '入量',
  DRAIN_ML: '引流量',
  STOOL_ML: '排便量',
  WEIGHT: '体重',
  HEIGHT: '身高',
  BMI: '体重指数',
  BLOOD_GLUCOSE: '血糖',
  GLUCOSE_MMOL_L: '血糖',
  PAIN_SCORE: '疼痛评分',
  CONSCIOUSNESS: '意识状态',
  EARLY_WARNING_SCORE: '早期预警评分'
}

export function observationCodeLabel(code) {
  const raw = String(code ?? '').trim()
  if (!raw) return '其他观察指标'
  return OBSERVATION_CODE_LABELS[raw] || OBSERVATION_CODE_LABELS[raw.toUpperCase()] || '其他观察指标'
}

export const CONSULT_URGENCY_LABELS = {
  NORMAL: '普通',
  URGENT: '紧急',
  EMERGENT: '急危'
}

export function consultUrgencyLabel(urgency) {
  const raw = String(urgency ?? '').trim().toUpperCase()
  return CONSULT_URGENCY_LABELS[raw] || '未说明'
}

const NOTIFICATION_FALLBACK_TITLES = {
  OBSERVATION: '异常观察结果',
  CRITICAL_VALUE: '危急值待确认',
  CONSULTATION: '会诊响应超时，请立即处理',
  ADVERSE_EVENT: '疑似输血反应待处理'
}

function containsCjk(text) {
  return /[\u3400-\u9fff]/.test(String(text || ''))
}

export function notificationDisplayTitle(row) {
  const sourceType = String(row?.source_type ?? '').trim().toUpperCase()
  const rawTitle = String(row?.title ?? '').trim()
  const fallbackTitle = NOTIFICATION_FALLBACK_TITLES[sourceType] || '系统通知'

  if (sourceType === 'OBSERVATION') {
    const match = rawTitle.match(/^异常观察结果\s*[:：]\s*(.+)$/)
    if (match) {
      const suffix = match[1].trim()
      const label = containsCjk(suffix) ? suffix : observationCodeLabel(suffix)
      return `异常观察结果：${label}`
    }
  }
  if (!rawTitle || !containsCjk(rawTitle)) return fallbackTitle
  if (sourceType === 'CRITICAL_VALUE') {
    return rawTitle.replace(/^危急结果待确认\s*[:：]\s*/, '危急结果待确认：')
  }
  return rawTitle
}

function detailTextValue(value) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

export function notificationDetailRows(row) {
  const sourceType = String(row?.source_type ?? '').trim().toUpperCase()
  const data = parseJsonObject(row?.data_json, {})
  if (!data || typeof data !== 'object' || Array.isArray(data)) return []

  if (sourceType === 'OBSERVATION') {
    const category = detailTextValue(data.category)
    const code = detailTextValue(data.code)
    const riskLevel = detailTextValue(data.risk_level)
    const unit = detailTextValue(data.unit)
    if (!category && !code && !riskLevel && !unit) return []
    const rows = [
      {
        label: '观察分类',
        value: OBSERVATION_CATEGORY_LABELS[category.toUpperCase()] || '其他'
      },
      {
        label: '观察指标',
        value: observationCodeLabel(code)
      },
      {
        label: '风险等级',
        value: RISK_LEVEL_LABELS[riskLevel.toUpperCase()] || '未分级'
      }
    ]
    if (unit) rows.push({ label: '单位', value: unit })
    return rows
  }

  if (sourceType === 'CONSULTATION') {
    const targetDepartment = detailTextValue(data.target_department)
    const urgency = detailTextValue(data.urgency)
    const expectedDueMs = Number(data.expected_due_at_ms)
    const hasExpectedDue = Number.isFinite(expectedDueMs) && expectedDueMs > 0
    if (!targetDepartment && !urgency && !hasExpectedDue) return []
    const rows = [
      { label: '目标科室', value: targetDepartment || '—' },
      { label: '紧急程度', value: consultUrgencyLabel(urgency) }
    ]
    if (hasExpectedDue) rows.push({ label: '应完成时间', value: formatDateTime(expectedDueMs) })
    return rows
  }

  if (sourceType === 'CRITICAL_VALUE') {
    const summary = detailTextValue(data.summary)
    if (!summary) return []
    return [{ label: '结果摘要', value: summary }]
  }

  if (sourceType === 'ADVERSE_EVENT') {
    const description = detailTextValue(data.description)
    if (!description) return []
    return [{ label: '反应描述', value: description }]
  }

  return []
}

export function notificationSourceLabel(rowOrType) {
  const rawType = typeof rowOrType === 'string' || typeof rowOrType === 'number'
    ? rowOrType
    : rowOrType?.source_type
  const sourceType = String(rawType ?? '').trim()
  if (!sourceType) return '系统通知'
  return INPATIENT_RECORD_TYPE_LABELS[sourceType] || INPATIENT_RECORD_TYPE_LABELS[sourceType.toUpperCase()] || '系统通知'
}

// 观察指标建议仅按当前分类过滤；没有建议时由医生手动输入代码（allow-create），不跨分类回退。
export function observationCodeOptions(category) {
  return OBSERVATION_CODE_SUGGESTIONS.filter((item) => item.category === category)
}

// 仅在所选分类内匹配建议项，用于同步单位/默认值，不反向修改医生已选分类。
export function observationCodeSpec(category, code) {
  return OBSERVATION_CODE_SUGGESTIONS.find(
    (item) => item.category === category && item.value === String(code ?? '').trim()
  ) || null
}

export const CARE_DEVICE_TYPE_LABELS = {
  CONSTRAINT: '约束具',
  URINARY_CATHETER: '导尿管',
  CVC: '中心静脉导管',
  DRAIN: '引流管',
  NC_TUBE: '鼻导管',
  GASTRIC_TUBE: '胃管',
  OTHER_TUBE: '其他管路'
}

export const CARE_DEVICE_STATUS_LABELS = {
  ACTIVE: '使用中',
  REMOVED: '已移除'
}

export const UNDERSTANDING_LEVEL_LABELS = {
  NOT_ASSESSED: '未评估',
  NOT_UNDERSTOOD: '未理解',
  PARTIAL: '部分理解',
  UNDERSTOOD: '已理解'
}

export const CARE_PLAN_STATUS_LABELS = {
  ACTIVE: '执行中',
  COMPLETED: '已完成',
  CANCELLED: '已取消'
}

export const CLINICAL_REQUEST_KINDS = [
  { value: 'LAB', label: '检验' },
  { value: 'IMAGING', label: '影像检查' },
  { value: 'SURGERY', label: '手术' },
  { value: 'TRANSFUSION', label: '输血' }
]

// 通用临床记录入口仅允许创建/选择 LAB、IMAGING；手术、输血等需由专科面板专用接口创建（携带专科必填字段）。
export const GENERAL_CLINICAL_REQUEST_KIND_VALUES = ['LAB', 'IMAGING']
export const GENERAL_CLINICAL_REQUEST_KINDS = CLINICAL_REQUEST_KINDS.filter((item) =>
  GENERAL_CLINICAL_REQUEST_KIND_VALUES.includes(item.value)
)

export const INFORMED_CONSENT_TYPES = [
  { value: 'EXAM', label: '检查知情同意' },
  { value: 'SURGERY', label: '手术知情同意' },
  { value: 'ANESTHESIA', label: '麻醉知情同意' },
  { value: 'TRANSFUSION', label: '输血知情同意' },
  { value: 'SPECIAL_MEDICATION', label: '特殊用药知情同意' },
  { value: 'HIGH_RISK_PROCEDURE', label: '高风险操作知情同意' },
  { value: 'TREATMENT_REFUSAL', label: '拒绝治疗知情同意' }
]

export const TERMINATION_TYPE_LABELS = {
  DEATH: '死亡',
  TRANSFER: '转院',
  AUTO_DISCHARGE: '自动离院'
}

export const CASE_FIELD_LABELS = {
  patient_id: '患者编号',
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
  patient_id: '患者编号',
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

// 床位性别限制与后端 genderAllowed 保持一致：ANY/空 不限制；MALE/FEMALE 仅允许对应性别患者。
export function bedAllowedForPatient(bed, gender) {
  const rawAllowed = String(bed?.allowed_gender ?? '').trim()
  if (!rawAllowed) return true
  const allowed = rawAllowed.toUpperCase() === 'ANY' ? 'ANY' : normalizePatientGender(rawAllowed)
  if (allowed === 'ANY') return true
  if (!allowed) return false
  const normalizedGender = normalizePatientGender(gender)
  return ['MALE', 'FEMALE'].includes(normalizedGender) && allowed === normalizedGender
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


export function parseJsonObject(text, fallback = {}) {
  if (text && typeof text === 'object' && !Array.isArray(text)) return text
  if (!text || typeof text !== 'string') return fallback
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback
  } catch {
    return fallback
  }
}

export function jsonText(value, fallback = '{}') {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value ?? JSON.parse(fallback))
  } catch {
    return fallback
  }
}

export function formatInpatientRecordData(record) {
  if (!record) return ''
  const data = parseJsonObject(record.data_json, {})
  const summary = data.summary || data.reason || data.title || data.description || data.content || data.drug_name || data.request_kind || data.topic
  return summary ? String(summary) : ''
}

export function recordActionOptions(record) {
  if (!record) return []
  // CLINICAL_REQUEST 仅通用类型（LAB / IMAGING）走通用状态机；会诊/手术/输血由专科面板专用接口处理。
  if (record.resource_type === 'CLINICAL_REQUEST') {
    const kind = String(recordDataOf(record).request_kind || '').toUpperCase()
    if (!GENERAL_CLINICAL_REQUEST_KIND_VALUES.includes(kind)) return []
  }
  const map = INPATIENT_RECORD_ACTIONS[record?.resource_type] || {}
  return map[record?.status] || []
}

// 读取住院记录 data_json，解析失败时返回空对象。
export function recordDataOf(record) {
  return parseJsonObject(record?.data_json, {})
}

// 读取临床申请的子类型（CONSULT / SURGERY / TRANSFUSION 等）。
export function clinicalRequestKind(record) {
  if (!record || record.resource_type !== 'CLINICAL_REQUEST') return ''
  return String(recordDataOf(record).request_kind || '').toUpperCase()
}

export function specialtyActionOptions(actions, record) {
  return (actions && record && actions[record.status]) || []
}

// 从 MDT 记录中取出意见列表并统计独立作者数（用于关闭前提示）。
export function mdtOpinionSummary(record) {
  const data = recordDataOf(record)
  const opinions = Array.isArray(data.opinions) ? data.opinions.filter((item) => item && typeof item === 'object') : []
  const authors = new Set(opinions.map((item) => String(item.author_id || '').trim()).filter(Boolean))
  return { opinions, authorCount: authors.size }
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
  40301: '当前账号无权执行此操作，请联系管理员或切换有权限的账号',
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
  'forbidden': '当前账号无权执行此操作，请联系管理员或切换有权限的账号',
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
  'only list fields support known_none': '只有过敏史、慢病史等列表字段可以标记为“明确为无”',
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

  // 住院记录
  'invalid admission request': '入院登记参数不完整',
  'invalid encounter update': '住院信息更新参数有误',
  'invalid discharge request': '出院请求参数有误',
  'invalid bed transfer': '转床请求参数有误',
  'encounter version conflict': '住院记录版本已变化，请刷新后重新确认',
  'encounter does not allow new documents': '当前住院状态不允许新建文书',
  'encounter is closed': '住院记录已关闭，不能执行该操作',
  'encounter is not active': '住院记录不在院，不能执行该操作',
  'encounter cannot be discharged': '当前住院状态不能办理出院',
  'bed does not belong to an enabled ward': '所选床位不属于启用中的病区',
  'bed is not allowed for this patient': '所选床位不允许该患者性别使用，请更换床位',
  'patient already occupies this bed': '患者已占用该床位',
  'bed or active encounter conflict': '床位已被占用，或该病案已存在在院/有效住院记录，请刷新住院记录与床位后重试',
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
  'document already exists for this encounter and type': '该住院记录已存在相同文书',
  'document does not belong to encounter': '文书不属于该住院记录',
  'document does not match encounter or type': '文书与住院记录或文书类型不匹配',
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
  'document model is disabled or not configured': 'AI 文书生成模型未配置或已停用，请联系管理员配置模型后重试',
  'document model is disabled': 'AI 文书生成模型未配置或已停用，请联系管理员配置模型后重试',
  'document model not configured': 'AI 文书生成模型未配置或已停用，请联系管理员配置模型后重试',
  'document model timed out': 'AI 文书生成模型响应超时，请稍后重试',
  'document model rate limited the request': 'AI 文书生成模型请求过于频繁，请稍后重试',
  'document model failed': 'AI 文书生成模型处理失败，请稍后重试',
  'model output failed schema or citation validation': 'AI 生成结果未通过格式或引用校验，请重新生成',
  'quality model is disabled or not configured': 'AI 质控模型未配置或已停用，请联系管理员配置模型后重试',
  'quality model is disabled': 'AI 质控模型未配置或已停用，请联系管理员配置模型后重试',
  'quality model rate limited the request': 'AI 质控模型请求过于频繁，请稍后重试',
  'quality model timed out': 'AI 质控模型响应超时，请稍后重试',
  'quality model output failed schema validation': 'AI 质控结果未通过格式校验，请稍后重试',
  'quality model failed': 'AI 质控模型处理失败，请稍后重试',
  'ai qc must use a task independent from document generation': 'AI 质控任务必须与文书生成任务相互独立，请重新发起质控',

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
  'only a discharged encounter can be archived': '只有已出院的住院记录才能归档',
  'confirmed homepage is required': '需要先确认病案首页',
  'encounter completeness quality control is required': '需要先完成住院完整性（出院）质控',
  'encounter completeness quality control has not passed': '住院完整性（出院）质控未通过',
  'invalid export request': '导出任务参数有误',
  'export task lease was taken over': '导出任务已被其他任务接管，请刷新后重试',
  'request id already belongs to another export task': '请求标识已被其他导出任务使用',
  'invalid doctor patient grant': '医生-患者授权参数有误',
  'invalid doctor ward assignment': '医生-病区授权参数有误',
  'archive gate failed': '归档门禁未通过，请检查文书、质控、首页确认等条件',

  // 预入院、床位与正式入院/出院（2026-12 新流程）
  'formal admission requires pre-admission registration, active reservation and admission confirmation': '正式入院必须先登记预入院、预留有效床位并确认入院，不能直接办理入院',
  'formal discharge requires a discharge application and all safety, document and settlement gates': '正式出院必须先创建出院申请，并通过临床、文书、质控、首页及费用结算门禁后双人确认',
  'invalid pre-admission request': '预入院登记参数有误',
  'outpatient conversion requires the attending doctor identity': '仅门诊接诊医生本人可以办理转住院',
  'source_encounter_id is required for an outpatient conversion': '缺少门诊就诊编号，无法办理转住院',
  'outpatient encounter must be signed before conversion': '门诊病历尚未签署完成，不能办理转住院',
  'inpatient ward authorization is unavailable': '暂时无法校验病区权限，请稍后重试',
  'inpatient authorization bridge is unavailable': '暂时无法建立患者住院授权，请稍后重试',
  'inpatient case bridge is unavailable': '暂时无法建立住院病案，请稍后重试',
  'inpatient case bridge returned an invalid case': '住院病案创建异常，请稍后重试',
  "case_no does not match the patient's inpatient case": '病案号与该患者的住院病案不一致',
  'invalid pre-admission confirmation': '确认入院参数有误',
  'invalid pre-admission cancellation': '取消预入院参数有误',
  'invalid bed reservation request': '预留床位参数有误',
  'expected admission time is invalid': '预计入院时间不合法',
  'reservation expiry requires a bed': '只有指定床位时才能设置预留过期时间',
  'reservation expiry must be within seven days': '床位预留有效期必须在七天以内',
  'patient already has an active pre-admission': '该患者已存在有效的预入院记录，请先在预入院列表处理',
  'patient already has an active admission': '该患者已存在在院/有效住院记录，不能重复入院',
  'outpatient encounter already has an inpatient registration': '该门诊就诊已登记预入院或已入院，不能重复转住院；请前往住院管理查看',
  'pre-admission cannot reserve a bed': '当前预入院状态不能预留床位',
  'pre-admission has no active bed reservation': '预入院尚未预留有效床位，请先预留床位',
  'pre-admission version conflict': '预入院信息已变化，请刷新后重新确认',
  'pre-admission is not waiting': '当前预入院状态不在等待队列中',
  'bed reservation has expired': '床位预留已过期，请重新选择床位并预留',
  'admission must use the reserved bed': '确认入院必须使用该预入院已预留的床位',
  'reserved bed is no longer available': '预留床位已不可用，请释放后重新选择床位',
  'bed does not belong to the preferred ward': '所选床位不属于预入院的目标病区',
  'cleaning task is not executable': '该床位清洁任务当前不可执行',
  'cleaning task version conflict': '床位清洁任务已被更新，请刷新后重试',
  'bed is not in cleaning status': '床位当前不在待清洁状态',
  'invalid bed cleaning completion': '完成床位清洁参数有误',
  'bed_id or encounter_no is required': '请提供床位编号或住院号以查询占用历史',
  'invalid terminal stay request': '终末离院请求参数有误',
  'death and automatic discharge require an independent second reviewer': '死亡与自动离院必须填写独立的第二复核人',
  'automatic discharge requires risk explanation and patient/family confirmation': '自动离院必须同时确认已告知风险并取得患者/家属确认',
  'transfer requires receiving facility confirmation': '转院必须填写接收机构确认信息',
  'closed encounter cannot change nursing level': '住院记录已关闭，不能切换护理等级',
  'nursing level effective time must advance': '护理等级生效时间必须晚于上一等级',
  'nursing level must use the versioned nursing-level workflow': '护理等级必须使用护理等级切换流程',
  'ward has no effective service standard': '病区尚未发布生效的住院服务标准，请先在管理端发布病区标准后再确认入院',
  'ward standard does not support this nursing level': '当前病区标准不支持该护理等级',
  'invalid nursing level request': '护理等级请求参数有误',
  'unsupported care level': '不支持的护理等级',
  'invalid attending doctor change': '主治医生交接参数有误',
  'attending change version conflict': '主治医生交接版本已变化，请刷新后重新确认',
  'only target doctor can accept pending change': '只有目标医生本人可以确认待处理的主治医生交接',
  'attending doctor changed concurrently': '主治医生已被其他操作变更，请刷新后重新确认',
  'attending change already applied': '主治医生交接已生效，无需重复提交',
  'encounter already has a pending attending change': '当前住院记录已存在待确认的主治医生交接，请勿重复发起',
  'doctor is already attending': '该医生已是当前主治医生',
  'medication safety block': '用药安全拦截：存在用药安全风险，请核对过敏、重复用药或相互作用',
  'order-set items must contain 1-50 json objects': '医嘱套餐条目必须为 1–50 个 JSON 对象',
  'order-set application request payload mismatch': '医嘱套餐展开请求与原请求不一致，请重新发起展开',

  // 住院临床工作流
  'invalid inpatient record': '住院临床记录参数有误',
  'invalid inpatient record transition': '住院临床状态转换参数有误',
  'unsupported inpatient record type': '不支持的住院临床记录类型',
  'encounter_no is required for this record type': '该记录类型必须关联住院记录',
  'invalid workflow transition': '当前状态不能执行该操作，请刷新后重试',
  'record version conflict': '临床记录版本已变化，请刷新后重新确认',
  'record is not a medication order': '该记录不是药品医嘱',
  'record is not a medication reconciliation': '该记录不是用药重整',
  'record is not a surgery request': '该记录不是手术申请',
  'record is not a transfusion request': '该记录不是输血申请',
  'independent secondary actor is required': '该操作必须填写独立的第二执行者',
  'independent checker is required': '该操作必须填写独立的核对人',
  'medication order requires drug_name, dose, route and frequency': '药品医嘱必须填写药品名称、剂量、给药途径和频次',
  'medication dose must contain a positive amount': '药品剂量必须包含大于 0 的数值',
  'unsupported medication route': '不支持的给药途径',
  'medication boxes must be a positive integer': '药品盒数必须为正整数',
  'medication boxes must be between 1 and 1000': '药品盒数应在 1 到 1000 之间',
  'pharmacy drug catalog is unavailable': '药品目录暂不可用，无法开具药品医嘱',
  'drug is not configured in pharmacy catalog': '药品目录中未找到该药品',
  'drug is disabled for prescribing': '该药品已停用，不能开具',
  'pharmacy stock is insufficient': '药房库存不足，无法开具该药品医嘱',
  'medication order requires an active encounter': '只有在院住院记录才能开具药品医嘱',
  'clinical request has no encounter': '临床申请必须关联住院记录',
  'consent data must be a json object': '知情同意数据必须是 JSON 对象',
  'informed consent requires type, title, statement, risks, alternatives and procedure': '知情同意必须填写类型、标题、告知内容、风险、替代方案及操作编码',
  'at least one participating doctor must review': '至少需要一名参与医生复核',
  'invalid early warning score request': '早期预警评分请求参数有误',
  'early warning score time is in the future': '早期预警评分时间不能晚于当前时间',
  'invalid fluid balance request': '出入量查询参数有误',
  'invalid inpatient observation': '观察记录参数有误',
  'invalid observation batch': '批量观察记录参数有误',
  'observation batch is empty': '批量观察记录不能为空',
  'observation batch storage is not configured': '批量观察记录存储未配置',
  'invalid nursing task': '护理任务参数有误',
  'invalid nursing task completion': '护理任务完成参数有误',
  'nursing task version conflict': '护理任务版本已变化，请刷新后重试',
  'nursing task is already closed': '护理任务已关闭，不能重复操作',
  'completed nursing task cannot be reassigned': '已完成的护理任务不能改派',
  'closed nursing task cannot change priority': '已关闭的护理任务不能调整优先级',
  'invalid nursing care plan': '护理计划参数有误',
  'invalid care plan completion': '护理计划完成参数有误',
  'invalid patient education': '健康教育记录参数有误',
  'invalid risk scale request': '风险量表请求参数有误',
  'risk answers must be a non-empty json object': '风险量表答案必须是非空 JSON 对象',
  'risk answers must contain integer scores': '风险量表答案必须包含整数分值',
  'configured risk scale version was not found': '未找到该量表版本对应的已发布规则；如未配置自定义规则，请使用内置版本 DEMO_CASE_V1',
  'braden item score must be 1..4': 'Braden 压疮量表每个条目分值必须在 1–4 之间',
  'pain score must be 0..10': '疼痛评分必须在 0–10 之间',
  'adl score must be 0..100': 'ADL 评分必须在 0–100 之间',
  'consciousness score must be 3..15': '意识状态评分必须在 3–15 之间',
  'scale answers do not meet required_items': '量表答案条目数量不足，请按规则填写全部必填条目',
  'risk item score is outside the configured range': '量表条目分值超出规则允许范围',
  'risk total score is outside the configured range': '量表总分超出规则允许范围',
  'stored scale rule configuration is invalid': '已发布的量表规则配置无效，请联系管理员核对',
  'invalid care device': '护理设备参数有误',
  'invalid device review': '护理设备复核参数有误',
  'invalid device removal': '护理设备移除参数有误',
  'device review due time is invalid': '设备下次复核时间不合法',
  'removed device cannot be reviewed': '已移除的设备不能复核',
  'device version conflict': '护理设备版本已变化，请刷新后重试',
  'invalid clinical result': '临床结果参数有误',
  'result must bind to a clinical request or specimen': '临床结果必须绑定到临床申请或标本',
  'archived encounter cannot accept new results': '住院记录已归档，不能发布新的临床结果',
  'invalid patient response': '患者确认响应参数有误',
  'invalid patient request': '患者请求参数有误',
  'patient request data must be a json object': '患者请求数据必须是 JSON 对象',
  'invalid inpatient record type': '不支持的住院记录类型',
  'inpatient price and financial records are owned by billing': '费用与结算记录由住院计费流程维护，不能通过临床记录接口创建或转换',
  'charge requires a positive amount and traceable source': '费用记录必须关联可追溯来源及正数金额',
  'active inpatient charges are not fully settled': '仍有住院费用未结清，不能确认出院',
  'encounter has unfinished clinical workflows': '仍有未完成的医嘱/临床申请/标本流程，不能确认出院',
  'encounter has unresolved safety events': '仍有未关闭的危急值/安全事件/不良事件，不能确认出院',
  'encounter has blocking quality defects': '仍有未关闭的阻断级质控缺陷，不能确认出院',
  'signed discharge summary is required': '缺少已签署的出院小结，不能确认出院',
  'confirmed case homepage is required': '病案首页尚未确认，不能确认出院',
  'active care devices require an explicit discharge disposition': '存在使用中的约束或管路设备，必须勾选“已确认护理设备离院处置”',
  'unsupported clinical request urgency': '不支持的临床申请紧急程度',
  'invalid consultation request': '会诊申请参数有误',
  'invalid consultation transition': '会诊状态转换参数有误',
  'record is not a consultation': '该记录不是会诊申请',
  'assigned_doctor_id is required': '指派会诊必须填写受邀会诊医生编号',
  'only assigned consultant can accept': '只有被指派的会诊医生可以接受会诊',
  'consultation opinion is required': '提交会诊必须填写会诊意见',
  'invalid mdt request': 'MDT 创建参数有误（至少需要两名成员及未来的计划时间）',
  'invalid mdt opinion': 'MDT 意见参数有误',
  'invalid mdt close request': 'MDT 关闭参数有误',
  'mdt storage is not configured': 'MDT 存储未配置，暂时无法提交意见或关闭',
  'mdt is not in progress': 'MDT 当前不在进行中，不能继续操作',
  'stored mdt data is invalid': 'MDT 已存数据异常，请刷新后重试',
  'stored mdt member list is invalid': 'MDT 成员列表异常，请刷新后重试',
  'only an assigned mdt member may record or close the discussion': '只有 MDT 成员可以提交意见或关闭讨论',
  'at least two independent mdt member opinions are required': '关闭 MDT 前至少需要两名成员分别提交独立意见',
  'mdt close requires at least two member opinions and a common opinion': '关闭 MDT 必须至少有两名成员意见并填写共同意见',
  'mdt version conflict': 'MDT 版本已变化，请刷新后重试',
  'mdt member already submitted an opinion': '该 MDT 成员已提交过意见，不能重复提交',
  'mdt record is not in progress': 'MDT 当前不在进行中，不能继续操作',
  'future planned_at_ms is required': '必须填写未来的计划时间',
  'add-on surgery requires a future slot, theater and authorizing clinician': '加台手术必须填写未来时间、手术间及授权医生',
  'emergency surgery insertion requires a current slot, theater and authorizing clinician': '紧急加台必须填写当前时间、手术间及授权医生',
  'surgery completion requires summary and post-op assessment': '完成手术必须填写手术经过摘要和术后评估',
  'surgery completion requires a complete anesthesia summary': '完成手术必须完整填写麻醉方式、麻醉医生及起止时间',
  'recovery handoff requires an independent receiver and assessment': '转入恢复室必须填写独立的接收人及评估',
  'post-op ward handoff requires an independent receiver and target ward': '术后返回病房必须填写独立的接收人及目标病区',
  'surgery can close only after post-op ward handoff': '手术只有在完成术后病房交接后才能关闭',
  'invalid surgery request': '手术申请参数有误',
  'invalid surgery transition': '手术状态转换参数有误',
  'invalid transfusion request': '输血申请参数有误',
  'invalid transfusion transition': '输血状态转换参数有误',
  'blood bag and expiry are required': '发血必须填写血袋编号及血液有效期',
  'reaction description and immediate action are required': '上报输血反应必须填写反应描述及立即处理措施',
  'discard requires disposition and a positive blood volume': '废弃/退回血袋必须填写处置方式及大于 0 的容量',
  'invalid transfusion process observation': '输血过程观察参数有误',
  'transfusion vital signs must be a non-empty json object': '输血过程必须填写非空的生命体征 JSON 对象',
  'vital signs must be valid json': '生命体征必须是合法 JSON 对象',
  'transfusion process storage is not configured': '输血过程存储未配置',
  'close disposition is required': '关闭记录必须填写处置结果（disposition）',
  'notification/risk evidence is required': '必须填写通知/风险告知证据',
  'invalid rescue request': '抢救启动参数有误',
  'invalid rescue entry': '抢救经过补录参数有误',
  'invalid rescue completion': '抢救结束复核参数有误',
  'rescue is not in progress': '抢救当前不在进行中，不能继续操作',
  'rescue version conflict': '抢救记录版本已变化，请刷新后重试',
  'rescue cannot end before it started': '抢救结束时间不能早于开始时间',
  'rescue content must be valid json': '抢救经过内容必须是合法 JSON 对象',
  'record is not a rescue': '该记录不是抢救记录',
  'invalid verbal order': '口头/代录医嘱参数有误',
  'verbal order is not pending confirmation': '口头/代录医嘱当前不在待确认状态',
  'invalid order-set template': '医嘱套餐模板参数有误',
  'order-set template is not published': '医嘱套餐模板未发布或不可用',
  'invalid order-set template payload': '医嘱套餐模板内容无效',
  'order_data string must be valid json': '医嘱套餐条目的 order_data 必须是合法 JSON',
  'invalid order-set item priority': '医嘱套餐条目优先级不合法',
  'record batch storage is not configured': '住院记录批处理存储未配置',
  'medication reconciliation items must be a non-empty json array': '用药重整必须至少包含一条核对药品',
  'each medication reconciliation item requires drug_name, source and decision': '每条用药重整记录必须填写药品名称、来源和处置决定',
  'each medication reconciliation item requires continue boolean': '每条用药重整记录必须明确是否继续使用',
  'notification version conflict': '通知版本已变化，请刷新后重试',
  'crossmatch_result is required': '配血结果必填',
  'infusion_result is required': '输注结果必填',
  'transfusion is not in progress': '当前输血状态不在输注中',
  'transfusion observations must be in chronological order': '输血过程观察时间必须晚于上一次记录',
  'remaining blood volume cannot increase': '剩余血量不能大于上一次记录',
  'transfusion version conflict': '输血申请版本已变化，请刷新后重试',
  'incomplete surgery safety checklist: identity_confirmed': '手术安全核查未完成：患者身份未确认',
  'incomplete surgery safety checklist: site_confirmed': '手术安全核查未完成：手术部位未确认',
  'incomplete surgery safety checklist: procedure_confirmed': '手术安全核查未完成：手术方式未确认',
  'incomplete surgery safety checklist: anesthesia_confirmed': '手术安全核查未完成：麻醉方式未确认',
  'incomplete blood product check: patient_confirmed': '输血核对未完成：患者身份未确认',
  'incomplete blood product check: crossmatch_confirmed': '输血核对未完成：交叉配血未确认',
  'incomplete blood product check: blood_bag_confirmed': '输血核对未完成：血袋信息未确认',
  'incomplete blood product check: expiry_confirmed': '输血核对未完成：有效期未确认',
  'blood bag number is required': '必须填写血袋编号',
  'surgery safety checklist requires a confirmed informed consent record': '手术安全核查需要已确认的手术知情同意',
  'surgery requires a completed independent safety checklist': '手术开始前必须完成独立双人手术安全核查',
  'transfusion requires a completed independent blood product check': '输血开始前必须完成独立双人输血核对',
  'inpatient price and financial records are owned by billing; use the inpatient billing commands': '住院费用与结算由计费流程维护',
  'safety check must bind to a clinical request': '安全核查必须绑定到临床申请',
  'safety check request binding is invalid': '安全核查绑定的临床申请无效（须为同住院记录的对应临床申请）',
  'safety check type does not match clinical request': '安全核查类型与绑定的临床申请不一致',
  'surgery stage action does not match the clinical request': '该手术阶段操作不适用于当前临床申请类型',
  'transfusion action does not match the clinical request': '该输血操作不适用于当前临床申请类型',
  'transfusion discard requires disposition and volume': '废弃/退回血袋必须填写处置方式及大于 0 的容量',
  'imaging second review requires reviewer, actual review time and result': '影像二次复核必须填写复核医生、实际复核时间与复核结果',
  'medication administration requires completed pharmacy dispense': '给药执行前必须完成药房配发',
  'patient identity verification is required': '给药执行前必须确认患者身份',
  'medication administration must bind to a medication order': '给药执行必须绑定药品医嘱',
  'medication administration order binding is invalid': '给药执行绑定的药品医嘱无效',
  'rescue must use the dedicated start, append and completion commands': '抢救记录必须使用专用的启动、补录与结束复核操作',
  'mdt must use the dedicated team, opinion and close commands': 'MDT 必须使用专用的创建、意见与关闭操作',
  'invalid incident occurrence/discovery time': '事件发生/发现时间不合法',
  'transition data must be a json object': '状态转换补充数据必须是 JSON 对象',
  'related record does not belong to encounter': '关联记录不属于当前住院记录',
  'medication order data must be a json object': '药品医嘱数据必须是 JSON 对象'
}

const BACKEND_MESSAGE_PREFIXES = [
  {
    prefix: 'required signed document is missing:',
    render: (rest) => `缺少必需签署文书：${DOC_TYPE_LABELS[rest.trim()] || rest.trim() || '未知类型'}`
  },
  {
    prefix: 'medication safety block',
    render: (rest) => `用药安全拦截：${rest.replace(/^\s*[:：]\s*/, '').trim() || '存在用药安全风险'}`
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
