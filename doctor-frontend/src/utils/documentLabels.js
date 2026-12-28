// 医疗文书章节、生成任务状态的中文展示辅助。
// 后端模板章节键为英文 snake_case（见迁移种子模板），页面统一通过 documentSectionLabel 展示中文临床标题，
// 避免直接把英文键暴露给医生。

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
  allergies: '过敏史'
}

export const GENERATION_TASK_STATUS_LABELS = {
  PENDING: '排队中',
  QUEUED: '排队中',
  PROCESSING: '生成中',
  RUNNING: '生成中',
  READY: '已生成',
  FAILED: '生成失败',
  CANCELLED: '已取消'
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
