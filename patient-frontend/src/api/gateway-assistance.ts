import { requestGateway } from '@/utils/request'

export interface AssistanceRequest {
  id: string
  question: string
  conversation_summary: string | null
  status: 'SUBMITTED' | 'IN_PROGRESS' | 'ANSWERED'
  created_at_ms: number
  updated_at_ms: number
  demo: boolean
}

const root = '/v1/ai-triage/assistance'

export function listAssistanceRequests() {
  return requestGateway<{ items: AssistanceRequest[] }>({ url: root })
}

export function createAssistanceRequest(question: string, conversationSummary?: string) {
  return requestGateway<AssistanceRequest>({
    url: root,
    method: 'POST',
    data: { question: question.trim(), ...(conversationSummary?.trim() ? { conversation_summary: conversationSummary.trim() } : {}) },
  })
}
