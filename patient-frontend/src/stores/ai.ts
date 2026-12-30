import { defineStore } from 'pinia'
import { ref } from 'vue'
import { askHealthChat, getHealthChatHistory, rateHealthTurn } from '@/api/gateway-health-chat'
import type { HealthTurn } from '@/api/gateway-health-chat'
import { useAuthStore } from '@/stores/auth'
import { streamSse } from '@/utils/sse'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

export interface AiMessage {
  role: 'user' | 'ai'
  content: string
  related?: string[]
  department?: string
  departmentId?: number
  streaming?: boolean
  turnId?: string
  feedback?: 'GOOD' | 'BAD' | null
}


export const usePatientAiStore = defineStore('patient-ai', () => {
  const auth = useAuthStore()
  const loading = ref(false)
  const streaming = ref(false)
  const sessionId = ref(`patient-${Date.now()}`)
  const healthSessionId = ref<string>()
  let activeToken = ''
  const messages = ref<AiMessage[]>([
    { role: 'ai', content: '你好呀，我是云脑诊疗 AI 健康顾问。你可以咨询健康问题、就医流程和挂号科室。' }
  ])

  async function ask(question: string) {
    const text = question.trim()
    if (!text || loading.value || streaming.value) return
    if (USE_UNIFIED_GATEWAY) {
      await askUnified(text)
      return
    }
    messages.value.push({ role: 'user', content: text })
    const index = messages.value.length
    messages.value.push({ role: 'ai', content: '', streaming: true })
    loading.value = false
    streaming.value = true
    try {
      await streamSse({
        url: auth.isLoggedIn() ? '/api/ai/health-consult/stream' : '/api/ai/chat/stream',
        method: 'POST',
        auth: auth.isLoggedIn(),
        data: auth.isLoggedIn()
          ? { question: text, includeHistory: true }
          : { question: text, sessionId: sessionId.value },
        handlers: {
          onDelta: chunk => { messages.value[index].content += chunk },
          onDone: data => {
            try {
              const meta = JSON.parse(data || '{}')
              messages.value[index].related = meta.relatedQuestions || []
              messages.value[index].department = meta.recommendDepartment
              messages.value[index].departmentId = meta.recommendDepartmentId
            } catch {}
          },
          onError: message => { throw new Error(message || 'AI流式回答失败') }
        }
      })
      if (!messages.value[index].content) messages.value[index].content = '暂时没有得到明确答案，建议到线下医院进一步咨询。'
    } finally {
      messages.value[index].streaming = false
      streaming.value = false
      loading.value = false
    }
  }
  function turnMessages(turn: HealthTurn): AiMessage[] {
    return [
      { role: 'user', content: turn.question },
      { role: 'ai', content: turn.answer, feedback: turn.feedback, turnId: turn.id },
    ]
  }

  async function restoreHistory() {
    if (!USE_UNIFIED_GATEWAY) return
    const token = String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
    if (activeToken !== token) resetConversation()
    activeToken = token
    if (!token || healthSessionId.value || loading.value) return
    loading.value = true
    try {
      const { items } = await getHealthChatHistory()
      if (uni.getStorageSync(PATIENT_TOKEN_KEY) !== token || !items.length) return
      healthSessionId.value = items[0].session_id
      const latest = items.filter(item => item.session_id === healthSessionId.value)
      messages.value = latest.reverse().flatMap(turnMessages)
    } finally {
      loading.value = false
    }
  }

  async function askUnified(question: string) {
    const token = String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
    if (!token) throw new Error('请登录后使用健康顾问')
    if (activeToken !== token) resetConversation()
    activeToken = token
    messages.value.push({ role: 'user', content: question })
    loading.value = true
    try {
      const turn = await askHealthChat(question, healthSessionId.value)
      if (uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) return
      messages.value.push(turnMessages(turn)[1])
      healthSessionId.value = turn.session_id
    } catch (error) {
      if (uni.getStorageSync(PATIENT_TOKEN_KEY) === token) messages.value.pop()
      throw error
    } finally {
      loading.value = false
    }
  }

  async function rate(turnId: string, feedback: 'GOOD' | 'BAD') {
    const turn = await rateHealthTurn(turnId, feedback)
    const message = messages.value.find(item => item.turnId === turn.id)
    if (message) message.feedback = turn.feedback
  }

  function resetConversation() {
    sessionId.value = `patient-${Date.now()}`
    healthSessionId.value = undefined
    messages.value = [{ role: 'ai', content: '新的咨询已经开始，请描述你现在最关心的问题。' }]
  }

  return { messages, loading, streaming, sessionId, ask, resetConversation, restoreHistory, rate }
})

