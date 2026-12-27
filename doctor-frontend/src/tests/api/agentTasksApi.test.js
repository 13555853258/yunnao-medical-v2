import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/caseAssistantGateway', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, gatewayRequest: vi.fn().mockResolvedValue({}) }
})

import { gatewayRequest } from '@/api/caseAssistantGateway'
import {
  confirmAgentL3,
  controlAgentTask,
  createAgentTask,
  getAgentTask,
  listAgentCapabilities,
  listAgentTasks
} from '@/api/agentTasks'

describe('病历助手智能体任务 API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    gatewayRequest.mockResolvedValue({})
  })

  it('能力目录与任务列表使用 /medical-record-assistant 契约', async () => {
    await listAgentCapabilities()
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/capabilities')

    await listAgentTasks({ state: 'RUNNING', limit: 20, offset: 20 })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/tasks?state=RUNNING&limit=20&offset=20')

    await getAgentTask('TASK_1')
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/tasks/TASK_1')
  })

  it('创建任务携带幂等请求编号并清理空字段', async () => {
    await createAgentTask({
      task_kind: 'DOCTOR_DOCUMENT_DRAFT',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '生成今日病程候选草稿',
      input_json: '{"doc_type":"DAILY_PROGRESS_NOTE","limit":50}',
      requestId: 'agent-req-1'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/tasks', {
      method: 'POST',
      requestId: 'agent-req-1',
      data: {
        task_kind: 'DOCTOR_DOCUMENT_DRAFT',
        patient_id: 'P10001',
        encounter_no: 'ENC_1',
        goal: '生成今日病程候选草稿',
        input_json: '{"doc_type":"DAILY_PROGRESS_NOTE","limit":50}'
      }
    })
  })

  it('停止/人工接管与 L3 确认使用正确路径和正文', async () => {
    await controlAgentTask('TASK_1', { action: 'STOP', reason: '改用手工流程' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/tasks/TASK_1/control', {
      method: 'POST',
      requestId: undefined,
      data: { action: 'STOP', reason: '改用手工流程' }
    })

    await confirmAgentL3('TASK_L3', {
      expected_version: 3,
      plan_hash: 'plan-hash',
      decision: 'CONFIRMED',
      reason: '已核对方案',
      evidence_hash: 'evidence-hash'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/tasks/TASK_L3/l3-confirmation', {
      method: 'POST',
      requestId: undefined,
      data: {
        expected_version: 3,
        plan_hash: 'plan-hash',
        decision: 'CONFIRMED',
        reason: '已核对方案',
        evidence_hash: 'evidence-hash'
      }
    })
  })
})
