import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/caseAssistantGateway', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, gatewayRequest: vi.fn().mockResolvedValue({}) }
})

import { gatewayRequest } from '@/api/caseAssistantGateway'
import {
  ASSISTANT_CHAT_PATH,
  ASSISTANT_CHAT_TIMEOUT_MS,
  ROOT,
  sendAssistantChat
} from '@/api/assistantChat'

describe('住院 AI 助手对话 API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    gatewayRequest.mockResolvedValue({})
  })

  it('POST /medical-record-assistant/assistant/chat 携带正文、历史与自动生成的请求编号', async () => {
    const response = { reply: '好的，我可以帮你汇总住院资料。', proposals: [] }
    gatewayRequest.mockResolvedValueOnce(response)
    const history = [
      { role: 'user', content: '你好' },
      { role: 'assistant', content: '你好，请问需要我做什么？' }
    ]

    const result = await sendAssistantChat({
      encounter_no: 'ENC_1',
      patient_id: 'P10001',
      message: '帮我汇总住院资料',
      history
    })

    expect(result).toBe(response)
    expect(ROOT).toBe('/medical-record-assistant')
    expect(ASSISTANT_CHAT_PATH).toBe('/medical-record-assistant/assistant/chat')
    expect(gatewayRequest).toHaveBeenCalledTimes(1)
    expect(gatewayRequest).toHaveBeenCalledWith('/medical-record-assistant/assistant/chat', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        patient_id: 'P10001',
        message: '帮我汇总住院资料',
        history
      },
      timeoutMs: 60000,
      requestId: expect.any(String)
    })
    expect(ASSISTANT_CHAT_TIMEOUT_MS).toBe(60000)
    const requestId = gatewayRequest.mock.calls[0][1].requestId
    expect(requestId).toMatch(/^[A-Za-z0-9_.:-]{1,128}$/)
  })

  it('清理空字段并透传调用方提供的请求编号', async () => {
    await sendAssistantChat({
      encounter_no: 'ENC_1',
      patient_id: '   ',
      message: '这个患者目前有什么异常检查结果？',
      history: [],
      requestId: 'chat-req-1'
    })

    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/assistant/chat', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        message: '这个患者目前有什么异常检查结果？',
        history: []
      },
      timeoutMs: 60000,
      requestId: 'chat-req-1'
    })
  })

  it('未提供历史或患者编号时不传空字符串字段', async () => {
    await sendAssistantChat({
      encounter_no: 'ENC_1',
      patient_id: '',
      message: '普通问题',
      history: undefined
    })

    const payload = gatewayRequest.mock.calls[0][1].data
    expect(payload).toEqual({ encounter_no: 'ENC_1', message: '普通问题' })
    expect(payload).not.toHaveProperty('patient_id')
    expect(payload).not.toHaveProperty('history')
  })
})
