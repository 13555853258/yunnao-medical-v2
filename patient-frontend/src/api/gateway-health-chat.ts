import { requestGateway } from '@/utils/request'

export interface HealthTurn {
  id: string
  session_id: string
  question: string
  answer: string
  feedback: 'GOOD' | 'BAD' | null
}

const chatPath = '/v1/ai-triage/health-chat'

export function getHealthChatHistory() {
  return requestGateway<{ items: HealthTurn[] }>({ url: chatPath })
}

export function askHealthChat(question: string, sessionId?: string) {
  return requestGateway<HealthTurn>({ url: chatPath, method: 'POST', data: { question, session_id: sessionId } })
}

export function rateHealthTurn(id: string, value: 'GOOD' | 'BAD') {
  return requestGateway<HealthTurn>({
    url: `${chatPath}/${encodeURIComponent(id)}/feedback`, method: 'POST', data: { value },
  })
}
