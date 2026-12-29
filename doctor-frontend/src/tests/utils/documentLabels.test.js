import { describe, expect, it } from 'vitest'
import {
  AI_READINESS_REASON_LABELS,
  DOCUMENT_AI_ERROR_LABELS,
  aiReadinessReasonLabel,
  aiReadinessText,
  aiReadinessTone,
  documentAiErrorText,
  documentAiReadinessNotice,
  documentAiRequestErrorText,
  documentSectionLabel,
  generationTaskResultDocumentId,
  generationTaskStatusLabel,
  isAiModelDisabled,
  isAiServiceNotReady,
  qualityAiErrorText,
  qualityAiReadinessNotice
} from '@/utils/documentLabels'

describe('AI 错误码与中文提示辅助', () => {
  it('模型相关错误码有统一中文标签', () => {
    expect(DOCUMENT_AI_ERROR_LABELS).toMatchObject({
      MODEL_DISABLED: 'AI 模型未配置或已停用',
      MODEL_RATE_LIMITED: 'AI 模型请求过于频繁，请稍后重试',
      MODEL_TIMEOUT: 'AI 模型响应超时，请稍后重试',
      MODEL_FAILED: 'AI 模型处理失败，请稍后重试',
      INVALID_MODEL_OUTPUT: 'AI 生成结果未通过格式或引用校验，请重新生成',
      QC_MODEL_FAILED: 'AI 检查处理失败，请稍后重试'
    })
    expect(DOCUMENT_AI_ERROR_LABELS.QC_MODEL_DISABLED).toBe('AI 检查未配置或已停用')
  })

  it('isAiModelDisabled 同时识别错误码、英文消息与对象入参', () => {
    expect(isAiModelDisabled('MODEL_DISABLED')).toBe(true)
    expect(isAiModelDisabled('model_disabled')).toBe(true)
    expect(isAiModelDisabled('MODEL_TIMEOUT')).toBe(false)
    expect(isAiModelDisabled('', 'document model is disabled or not configured')).toBe(true)
    expect(isAiModelDisabled('', 'quality model is disabled')).toBe(true)
    expect(isAiModelDisabled({ error_code: 'MODEL_DISABLED' })).toBe(true)
    expect(isAiModelDisabled({ ai_error_code: '', ai_error_message: 'quality model is disabled' })).toBe(true)
    expect(isAiModelDisabled('MODEL_FAILED', 'document model failed')).toBe(false)
    expect(isAiModelDisabled('', '')).toBe(false)
  })

  it('documentAiErrorText 优先返回中文标签与中文原消息，英文消息转中文', () => {
    expect(documentAiErrorText('MODEL_DISABLED', 'document model is disabled')).toBe('AI 模型未配置或已停用')
    expect(documentAiErrorText('MODEL_RATE_LIMITED')).toBe('AI 模型请求过于频繁，请稍后重试')
    expect(documentAiErrorText('MODEL_TIMEOUT')).toBe('AI 模型响应超时，请稍后重试')
    expect(documentAiErrorText('MODEL_FAILED')).toBe('AI 模型处理失败，请稍后重试')
    expect(documentAiErrorText('INVALID_MODEL_OUTPUT')).toBe('AI 生成结果未通过格式或引用校验，请重新生成')
    // 中文 message 保持原样，兼容既有 E_MODEL_TIMEOUT + “模型响应超时” 展示。
    expect(documentAiErrorText('E_MODEL_TIMEOUT', '模型响应超时')).toBe('模型响应超时')
    expect(documentAiErrorText('', '模型响应超时')).toBe('模型响应超时')
    expect(documentAiErrorText('', 'document model timed out')).toBe('AI 文书生成模型响应超时，请稍后重试')
    expect(documentAiErrorText('', 'document model failed')).toBe('AI 文书生成模型处理失败，请稍后重试')
    expect(documentAiErrorText('', 'something unknown happened')).toBe('AI 处理失败，请稍后重试')
    expect(documentAiErrorText('')).toBe('AI 处理失败，请稍后重试')
  })

  it('qualityAiErrorText 对 AI 检查场景使用检查文案', () => {
    expect(qualityAiErrorText('MODEL_DISABLED')).toBe('AI 检查未配置或已停用')
    expect(qualityAiErrorText('MODEL_DISABLED', 'quality model is disabled')).toBe('AI 检查未配置或已停用')
    expect(qualityAiErrorText('MODEL_FAILED')).toBe('AI 检查处理失败，请稍后重试')
    expect(qualityAiErrorText('QC_MODEL_FAILED')).toBe('AI 检查处理失败，请稍后重试')
    expect(qualityAiErrorText('', 'quality model failed')).toBe('AI 检查处理失败，请稍后重试')
    expect(qualityAiErrorText('', '检查模型超时')).toBe('检查模型超时')
    // 无错误码但英文 message 含 schema / invalid model output / citation 时归入格式校验类提示。
    expect(qualityAiErrorText('', 'quality model output failed schema validation')).toBe('AI 检查结果未通过格式校验，请稍后重试')
    expect(qualityAiErrorText('', 'model output failed citation validation')).toBe('AI 检查结果未通过格式校验，请稍后重试')
    expect(qualityAiErrorText('', 'invalid model output')).toBe('AI 检查结果未通过格式校验，请稍后重试')
    expect(qualityAiErrorText('', 'quality model rate limited the request')).toBe('AI 检查请求过于频繁，请稍后重试')
    expect(qualityAiErrorText('', 'quality model timed out')).toBe('AI 检查响应超时，请稍后重试')
  })

  it('documentAiRequestErrorText 不暴露原始英文并提供中文兜底', () => {
    expect(
      documentAiRequestErrorText({ message: 'document model is disabled', rawMessage: 'document model is disabled' })
    ).toBe('AI 模型未配置或已停用')
    expect(documentAiRequestErrorText({ message: '模型响应超时' })).toBe('模型响应超时')
    expect(documentAiRequestErrorText({ message: '请求失败（something unknown）' })).toBe('请求失败')
    expect(documentAiRequestErrorText({ message: 'something unknown' })).toBe('AI 处理失败，请稍后重试')
    expect(documentAiRequestErrorText({ message: 'forbidden', code: 40301 })).toContain('无权')
    expect(documentAiRequestErrorText(null, '创建失败')).toBe('创建失败')
  })
})

describe('AI 就绪状态说明', () => {
  it('就绪原因映射为中文', () => {
    expect(AI_READINESS_REASON_LABELS).toEqual({
      READY: '已就绪',
      MODEL_ENABLED_FALSE: '未配置或未启用',
      MODEL_CONFIG_INCOMPLETE: '配置不完整'
    })
    expect(aiReadinessReasonLabel('READY')).toBe('已就绪')
    expect(aiReadinessReasonLabel('MODEL_ENABLED_FALSE')).toBe('未配置或未启用')
    expect(aiReadinessReasonLabel('MODEL_CONFIG_INCOMPLETE')).toBe('配置不完整')
    expect(aiReadinessReasonLabel('')).toBe('状态未知')
    expect(aiReadinessReasonLabel('UNKNOWN')).toBe('暂不可用')

    expect(aiReadinessText({ ready: true, reason: 'READY' })).toBe('已就绪')
    expect(aiReadinessText({ ready: false, reason: 'MODEL_ENABLED_FALSE' })).toBe('未配置或未启用')
    expect(aiReadinessText({ ready: false, reason: 'MODEL_CONFIG_INCOMPLETE' })).toBe('配置不完整')
    expect(aiReadinessText(null)).toBe('状态未知')

    // ready 优先于 reason：字段异常时不得把未就绪显示为已就绪，也不得把已就绪显示为未就绪。
    expect(aiReadinessText({ ready: false, reason: 'READY' })).toBe('暂不可用')
    expect(aiReadinessText({ ready: true, reason: 'MODEL_ENABLED_FALSE' })).toBe('已就绪')
    expect(aiReadinessText({ ready: true, reason: 'MODEL_CONFIG_INCOMPLETE' })).toBe('已就绪')
    expect(aiReadinessText({ reason: 'MODEL_ENABLED_FALSE' })).toBe('未配置或未启用')
    expect(aiReadinessText({ reason: 'READY' })).toBe('已就绪')

    expect(aiReadinessTone({ ready: true, reason: 'MODEL_ENABLED_FALSE' })).toBe('success')
    expect(aiReadinessTone({ ready: true, reason: 'READY' })).toBe('success')
    expect(aiReadinessTone({ ready: false, reason: 'READY' })).toBe('warning')
    expect(aiReadinessTone({ ready: false, reason: 'MODEL_ENABLED_FALSE' })).toBe('warning')
    expect(aiReadinessTone({ ready: false, reason: 'MODEL_CONFIG_INCOMPLETE' })).toBe('warning')
    expect(aiReadinessTone({ reason: 'READY' })).toBe('success')
    expect(aiReadinessTone({ reason: 'MODEL_ENABLED_FALSE' })).toBe('warning')
    expect(aiReadinessTone({})).toBe('info')
    expect(aiReadinessTone(null)).toBe('info')
  })

  it('仅在明确 ready === false 时判定未就绪并生成提示', () => {
    expect(isAiServiceNotReady({ ready: false })).toBe(true)
    expect(isAiServiceNotReady({ ready: true })).toBe(false)
    expect(isAiServiceNotReady(undefined)).toBe(false)
    expect(isAiServiceNotReady({})).toBe(false)

    const disabledNotice = documentAiReadinessNotice({ ready: false, reason: 'MODEL_ENABLED_FALSE' })
    expect(disabledNotice).toContain('AI 生成不可用')
    expect(disabledNotice).toContain('模型未配置或未启用')
    expect(disabledNotice).toContain('文书草稿')
    expect(disabledNotice).toContain('配置模型')

    const incompleteNotice = documentAiReadinessNotice({ ready: false, reason: 'MODEL_CONFIG_INCOMPLETE' })
    expect(incompleteNotice).toContain('模型配置不完整')
    expect(documentAiReadinessNotice({ ready: true, reason: 'READY' })).toBe('')
    expect(documentAiReadinessNotice(undefined)).toBe('')

    const qualityNotice = qualityAiReadinessNotice({ ready: false, reason: 'MODEL_ENABLED_FALSE' })
    expect(qualityNotice).toContain('AI 检查不可用')
    expect(qualityNotice).toContain('基础规则检查仍然有效')
    expect(qualityNotice).toContain('管理员')
    expect(qualityAiReadinessNotice({ ready: true })).toBe('')
  })
})

describe('文书章节与非章节引用字段中文映射', () => {
  it('常见非章节引用字段显示为可读中文而不是“其他内容”', () => {
    expect(documentSectionLabel('encounter')).toBe('住院信息')
    expect(documentSectionLabel('current_version')).toBe('当前版本')
    expect(documentSectionLabel('document')).toBe('病历文书')
    expect(documentSectionLabel('document_version')).toBe('文书版本')
    expect(documentSectionLabel('archive')).toBe('归档病案')
    expect(documentSectionLabel('record')).toBe('临床记录')
    expect(documentSectionLabel('order')).toBe('医嘱')
    expect(documentSectionLabel('CURRENT_VERSION')).toBe('当前版本')
    // 既有映射不被覆盖。
    expect(documentSectionLabel('chief_complaint')).toBe('主诉')
    expect(documentSectionLabel('observation')).toBe('病情观察')
  })
})

describe('既有文书标签辅助保持兼容', () => {
  it('任务状态与结果文书编号映射保持不变', () => {
    expect(generationTaskStatusLabel('READY')).toBe('初稿已生成')
    expect(generationTaskStatusLabel('UNKNOWN')).toBe('处理中')
    expect(generationTaskResultDocumentId({ result_document_id: 'DOC_1', document_id: 'DOC_OLD' })).toBe('DOC_1')
    expect(generationTaskResultDocumentId({ document_id: 'DOC_OLD' })).toBe('DOC_OLD')
  })
})
