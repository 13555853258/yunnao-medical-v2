import { gatewayRequest, cleanPayload } from './caseAssistantGateway'
import { newRequestId } from '@/utils/caseAssistant'

export const ROOT = '/medical-record-assistant'
export const ASSISTANT_CHAT_PATH = `${ROOT}/assistant/chat`
// 对话会调用模型，后端网关超时为 45s，前端需留出余量，避免默认 20s 提前中断。
export const ASSISTANT_CHAT_TIMEOUT_MS = 60000

/**
 * 住院 AI 助手对话：医生发送问题/指令，后端返回回答与待确认的功能提案。
 * 写请求由 gatewayRequest 负责附带 X-Request-ID（未显式传入时自动生成并校验格式）。
 * 返回网关信封中的 data（{ reply, context_version, model, prompt_version, proposals, suggestions, ... }）。
 */
export function sendAssistantChat({ encounter_no, patient_id, message, history, requestId } = {}) {
  return gatewayRequest(ASSISTANT_CHAT_PATH, {
    method: 'POST',
    data: cleanPayload({ encounter_no, patient_id, message, history }),
    requestId: requestId || newRequestId(),
    timeoutMs: ASSISTANT_CHAT_TIMEOUT_MS
  })
}
