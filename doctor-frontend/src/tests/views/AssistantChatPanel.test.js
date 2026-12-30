import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'

vi.mock('@/api/assistantChat', () => ({
  sendAssistantChat: vi.fn()
}))

vi.mock('@/api/agentTasks', () => ({
  createAgentTask: vi.fn(),
  getAgentTask: vi.fn(),
  listAgentCapabilities: vi.fn(),
  listAgentTasks: vi.fn(),
  controlAgentTask: vi.fn(),
  confirmAgentL3: vi.fn()
}))

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as chatApi from '@/api/assistantChat'
import * as agentTasksApi from '@/api/agentTasks'
import * as caseApi from '@/api/caseAssistant'
import AssistantChatPanel from '@/views/case-assistant/components/AssistantChatPanel.vue'

const mountedWrappers = []

function mountPanel(props = {}) {
  const wrapper = mount(AssistantChatPanel, {
    props: { patientId: '', encounterNo: '', ...props },
    global: { plugins: [ElementPlus] }
  })
  mountedWrappers.push(wrapper)
  return wrapper
}

function findButton(root, text) {
  const button = root.findAll('button').find((item) => item.text().trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
}

function findInputByPlaceholder(root, placeholder) {
  const input = root.find(`input[placeholder="${placeholder}"]`)
  if (!input.exists()) throw new Error(`找不到输入框：${placeholder}`)
  return input
}

async function sendText(wrapper, text) {
  await wrapper.find('textarea').setValue(text)
  await findButton(wrapper, '发送').trigger('click')
  await flushPromises()
}

function summaryProposal(overrides = {}) {
  return {
    proposal_id: 'PROP_1',
    action_key: 'summary',
    task_kind: 'DOCTOR_INPATIENT_SUMMARY',
    display_name: '汇总住院资料',
    summary: '只查看本次住院资料并生成摘要，不会修改病历',
    goal: '汇总本次住院的临床资料，供医生快速了解病情',
    input_json: '{"limit":20}',
    params_json: JSON.stringify({
      encounter_no: 'ENC_1',
      patient_id: 'P10001',
      goal: '汇总本次住院的临床资料，供医生快速了解病情'
    }),
    ...overrides
  }
}

const summaryTask = {
  task_id: 'TASK_CHAT_1',
  task_kind: 'DOCTOR_INPATIENT_SUMMARY',
  state: 'CREATED',
  patient_id: 'P10001',
  encounter_no: 'ENC_1',
  goal: '汇总本次住院的临床资料，供医生快速了解病情'
}

const workflowTask = {
  task_id: 'TASK_CHAT_WF',
  task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
  state: 'CREATED',
  patient_id: 'P_FALLBACK',
  encounter_no: 'ENC_FB',
  goal: '整理本次住院的诊疗记录'
}

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
})

beforeEach(() => {
  vi.resetAllMocks()
})

afterEach(() => {
  while (mountedWrappers.length) mountedWrappers.pop().unmount()
  vi.useRealTimers()
})

describe('AssistantChatPanel 基础交互', () => {
  it('挂载时不发请求，展示标题、患者上下文、空状态快捷提问、说明与可访问性属性', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    expect(chatApi.sendAssistantChat).not.toHaveBeenCalled()
    expect(wrapper.classes()).toContain('ca-card')
    expect(wrapper.classes()).toContain('assistant-chat-card')
    expect(wrapper.find('h2').text()).toBe('和 AI 助手说说你想做什么')
    expect(wrapper.find('h3').exists()).toBe(false)
    expect(wrapper.text()).toContain('普通问题直接回答；需要调用功能时，会先显示参数并等你允许。')

    const log = wrapper.find('.chat-log')
    expect(log.exists()).toBe(true)
    expect(log.attributes('role')).toBe('log')
    expect(log.attributes('aria-live')).toBe('polite')
    expect(log.attributes('aria-label')).toBe('AI 对话记录')
    expect(log.text()).toContain('直接问病情，或者让 AI 助手帮你整理资料、写文书初稿。')

    const quickPrompts = wrapper.findAll('button.chat-quick-prompt')
    expect(quickPrompts).toHaveLength(4)
    expect(quickPrompts.map((item) => item.text())).toEqual([
      '帮我汇总这个患者的住院资料',
      '这个患者目前有什么异常检查结果？',
      '帮我写一份日常病程记录初稿',
      '帮我检查一下日常病程记录'
    ])

    const patientInput = findInputByPlaceholder(wrapper, '例如 P10001')
    const encounterInput = findInputByPlaceholder(wrapper, '例如 ENC_20261226_0001')
    expect(patientInput.element.value).toBe('')
    expect(encounterInput.element.value).toBe('')
    expect(wrapper.text()).toContain('患者编号（选填）')
    expect(wrapper.text()).toContain('住院号（必填）')
    expect(patientInput.attributes('aria-label')).toBe('患者编号（选填）')
    expect(encounterInput.attributes('aria-label')).toBe('住院号（必填）')

    const textarea = wrapper.find('textarea')
    expect(textarea.attributes('placeholder')).toBe('例如：帮我生成一下这个患者的住院资料')
    expect(textarea.attributes('maxlength')).toBe('1000')
    expect(textarea.attributes('disabled')).toBeUndefined()
    expect(findButton(wrapper, '发送').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.chat-composer').exists()).toBe(true)
    expect(wrapper.text()).toContain('AI 只能读取你有权查看的住院资料，回答仅供核对；调用功能前都会先请你确认。')

    // 初始无对话、无错误、无草稿时“重置对话”禁用；无建议时不显示动态建议区。
    const resetButton = wrapper.find('button.chat-reset-btn')
    expect(resetButton.exists()).toBe(true)
    expect(resetButton.text().trim()).toBe('重置对话')
    expect(resetButton.attributes('disabled')).toBeDefined()
    expect(wrapper.find('.chat-suggestions').exists()).toBe(false)

    // 主区域不出现平台技术词与禁用叙事。
    const text = wrapper.text()
    for (const forbidden of [
      'doctor.',
      'L0',
      'L1',
      '风险等级',
      '风险：',
      '能力编号',
      '治理',
      '版本 v',
      '先了解',
      '第 1 步',
      '第 2 步',
      '第 3 步',
      '第 4 步',
      '由你完成',
      'AI 能帮你做什么',
      '可用能力'
    ]) {
      expect(text).not.toContain(forbidden)
    }
  })

  it('普通问题：发送时展示用户气泡与思考中状态，成功后展示助手回答并清空输入', async () => {
    let resolveChat
    chatApi.sendAssistantChat.mockReturnValue(new Promise((resolve) => { resolveChat = resolve }))
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()

    const textarea = wrapper.find('textarea')
    await textarea.setValue('这个患者目前有什么异常检查结果？')
    const sendButton = findButton(wrapper, '发送')
    expect(sendButton.attributes('disabled')).toBeUndefined()
    await sendButton.trigger('click')

    expect(chatApi.sendAssistantChat).toHaveBeenCalledTimes(1)
    expect(chatApi.sendAssistantChat).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      patient_id: 'P10001',
      message: '这个患者目前有什么异常检查结果？',
      history: []
    })
    const pending = wrapper.find('.chat-pending')
    expect(pending.exists()).toBe(true)
    expect(pending.attributes('role')).toBe('status')
    expect(pending.text()).toBe('AI 正在思考…')
    expect(wrapper.find('textarea').attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('.chat-msg')).toHaveLength(1)
    expect(wrapper.findAll('.chat-msg')[0].text()).toContain('这个患者目前有什么异常检查结果？')

    resolveChat({ reply: '目前没有发现异常检查结果。', proposals: [] })
    await flushPromises()

    expect(wrapper.find('.chat-pending').exists()).toBe(false)
    const messages = wrapper.findAll('.chat-msg')
    expect(messages).toHaveLength(2)
    expect(messages[0].classes()).toContain('chat-msg-user')
    expect(messages[0].text()).toContain('医生')
    expect(messages[0].text()).toContain('这个患者目前有什么异常检查结果？')
    expect(messages[1].classes()).toContain('chat-msg-assistant')
    expect(messages[1].text()).toContain('AI 助手')
    expect(messages[1].text()).toContain('目前没有发现异常检查结果。')
    expect(messages[1].text()).toContain('AI 回复仅供核对')
    expect(wrapper.findAll('.chat-proposal')).toHaveLength(0)
    expect(wrapper.find('textarea').element.value).toBe('')
    expect(wrapper.find('textarea').attributes('disabled')).toBeUndefined()
  })

  it('多轮对话携带最近历史（不含本次消息）；回复和提案都为空时给出兜底回答', async () => {
    const wrapper = mountPanel({ encounterNo: 'ENC_1' })
    await flushPromises()

    chatApi.sendAssistantChat.mockResolvedValueOnce({ reply: '第一轮回答', proposals: [] })
    await sendText(wrapper, '第一句')
    chatApi.sendAssistantChat.mockResolvedValueOnce({ reply: '第二轮回答', proposals: [] })
    await sendText(wrapper, '第二句')

    expect(chatApi.sendAssistantChat).toHaveBeenCalledTimes(2)
    const secondPayload = chatApi.sendAssistantChat.mock.calls[1][0]
    expect(secondPayload.encounter_no).toBe('ENC_1')
    expect(secondPayload.patient_id).toBeUndefined()
    expect(secondPayload.message).toBe('第二句')
    expect(secondPayload.history).toEqual([
      { role: 'user', content: '第一句' },
      { role: 'assistant', content: '第一轮回答' }
    ])

    chatApi.sendAssistantChat.mockResolvedValueOnce({})
    await sendText(wrapper, '第三句')
    const messages = wrapper.findAll('.chat-msg')
    expect(messages).toHaveLength(6)
    expect(messages[5].text()).toContain('AI 助手')
    expect(messages[5].text()).toContain('我没有找到合适的回答，请换个说法再试。')
    expect(chatApi.sendAssistantChat.mock.calls[2][0].history).toEqual([
      { role: 'user', content: '第一句' },
      { role: 'assistant', content: '第一轮回答' },
      { role: 'user', content: '第二句' },
      { role: 'assistant', content: '第二轮回答' }
    ])
  })

  it('快捷提问直接发送；住院号为空时报错且不发请求，填写后错误清除', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    await wrapper.findAll('button.chat-quick-prompt')[0].trigger('click')
    await flushPromises()
    expect(chatApi.sendAssistantChat).not.toHaveBeenCalled()
    const error = wrapper.find('.ca-error[role="alert"]')
    expect(error.exists()).toBe(true)
    expect(error.text()).toContain('请先填写住院号')
    expect(wrapper.findAll('button').some((button) => button.text().trim() === '重试')).toBe(false)
    expect(wrapper.findAll('.chat-msg')).toHaveLength(0)

    await findInputByPlaceholder(wrapper, '例如 ENC_20261226_0001').setValue('ENC_1')
    await flushPromises()
    expect(wrapper.find('.ca-error[role="alert"]').exists()).toBe(false)

    chatApi.sendAssistantChat.mockResolvedValueOnce({ reply: '好的，我来帮你汇总。', proposals: [] })
    const quick = wrapper.findAll('button.chat-quick-prompt').find((item) => item.text() === '帮我汇总这个患者的住院资料')
    expect(quick).toBeTruthy()
    await quick.trigger('click')
    await flushPromises()
    expect(chatApi.sendAssistantChat).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      patient_id: undefined,
      message: '帮我汇总这个患者的住院资料',
      history: []
    })
    expect(wrapper.findAll('.chat-msg')).toHaveLength(2)
    expect(wrapper.findAll('.chat-msg')[1].text()).toContain('好的，我来帮你汇总。')
    expect(wrapper.find('textarea').element.value).toBe('')
  })

  it('Enter 发送，Shift+Enter 换行与其他组合键、输入法组合中不发送', async () => {
    chatApi.sendAssistantChat.mockResolvedValue({ reply: '收到', proposals: [] })
    const wrapper = mountPanel({ encounterNo: 'ENC_1' })
    await flushPromises()

    const textarea = wrapper.find('textarea')
    await textarea.setValue('普通问题')
    await textarea.trigger('keydown', { key: 'Enter', shiftKey: true })
    await flushPromises()
    expect(chatApi.sendAssistantChat).not.toHaveBeenCalled()
    expect(wrapper.find('textarea').element.value).toBe('普通问题')

    await textarea.trigger('keydown', { key: 'Enter', isComposing: true })
    await flushPromises()
    expect(chatApi.sendAssistantChat).not.toHaveBeenCalled()

    await textarea.trigger('keydown', { key: 'Enter', ctrlKey: true })
    await flushPromises()
    expect(chatApi.sendAssistantChat).not.toHaveBeenCalled()

    await textarea.trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(chatApi.sendAssistantChat).not.toHaveBeenCalled()

    await textarea.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(chatApi.sendAssistantChat).toHaveBeenCalledTimes(1)
    expect(chatApi.sendAssistantChat.mock.calls[0][0].message).toBe('普通问题')
    expect(wrapper.findAll('.chat-msg')).toHaveLength(2)
    expect(wrapper.find('textarea').element.value).toBe('')

    await wrapper.find('textarea').setValue('第二问')
    await wrapper.find('textarea').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(chatApi.sendAssistantChat).toHaveBeenCalledTimes(2)
    expect(chatApi.sendAssistantChat.mock.calls[1][0].message).toBe('第二问')
  })

  it('接口失败展示中文友好提示（不暴露英文）、保留用户消息并可重试且不重复用户气泡', async () => {
    chatApi.sendAssistantChat
      .mockRejectedValueOnce(new Error('assistant model is not configured'))
      .mockResolvedValueOnce({ reply: '重试后的回答', proposals: [] })
    const wrapper = mountPanel({ encounterNo: 'ENC_1' })
    await flushPromises()

    await sendText(wrapper, '你好')
    const error = wrapper.find('.ca-error[role="alert"]')
    expect(error.exists()).toBe(true)
    expect(error.text()).toContain('AI 模型未配置或已停用')
    expect(error.text()).not.toContain('assistant model is not configured')
    expect(wrapper.findAll('.chat-msg')).toHaveLength(1)
    expect(wrapper.findAll('.chat-msg')[0].text()).toContain('你好')

    const retry = findButton(wrapper, '重试')
    await retry.trigger('click')
    await flushPromises()
    expect(chatApi.sendAssistantChat).toHaveBeenCalledTimes(2)
    const retryPayload = chatApi.sendAssistantChat.mock.calls[1][0]
    expect(retryPayload.message).toBe('你好')
    expect(retryPayload.history).toEqual([])
    expect(wrapper.find('.ca-error[role="alert"]').exists()).toBe(false)
    const messages = wrapper.findAll('.chat-msg')
    expect(messages).toHaveLength(2)
    expect(messages[0].text()).toContain('医生')
    expect(messages[0].text()).toContain('你好')
    expect(messages[1].text()).toContain('重试后的回答')
  })

  it('网关返回中文附带英文原文时去除括号英文，仅保留中文提示', async () => {
    chatApi.sendAssistantChat.mockRejectedValueOnce({
      message: 'AI 对话暂时不可用（upstream service unavailable）',
      code: 50001
    })
    const wrapper = mountPanel({ encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '你好')
    const error = wrapper.find('.ca-error[role="alert"]')
    expect(error.text()).toContain('AI 对话暂时不可用')
    expect(error.text()).not.toContain('upstream service unavailable')
  })
})

describe('AssistantChatPanel 上下文与提案确认', () => {
  it('初始从 props 预填并跟随 props 同步；修改住院号或患者编号会重置对话与错误', async () => {
    chatApi.sendAssistantChat.mockResolvedValue({ reply: '回答', proposals: [] })
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()

    const patientInput = findInputByPlaceholder(wrapper, '例如 P10001')
    const encounterInput = findInputByPlaceholder(wrapper, '例如 ENC_20261226_0001')
    expect(patientInput.element.value).toBe('P10001')
    expect(encounterInput.element.value).toBe('ENC_1')

    await sendText(wrapper, '第一问')
    expect(wrapper.findAll('.chat-msg')).toHaveLength(2)

    // props 更新（输入框仍等于上一次 props 预填值）时同步并重置对话。
    await wrapper.setProps({ encounterNo: 'ENC_2' })
    await flushPromises()
    expect(encounterInput.element.value).toBe('ENC_2')
    expect(wrapper.findAll('.chat-msg')).toHaveLength(0)
    expect(wrapper.findAll('button.chat-quick-prompt')).toHaveLength(4)

    // 医生手动修改住院号后，props 再变化不覆盖输入，但仍触发重置。
    await sendText(wrapper, '第二问')
    expect(wrapper.findAll('.chat-msg')).toHaveLength(2)
    await encounterInput.setValue('ENC_CUSTOM')
    await flushPromises()
    expect(wrapper.findAll('.chat-msg')).toHaveLength(0)
    await wrapper.setProps({ encounterNo: 'ENC_3' })
    await flushPromises()
    expect(encounterInput.element.value).toBe('ENC_CUSTOM')

    // 修改患者编号同样清空当前对话与错误。
    await sendText(wrapper, '第三问')
    expect(wrapper.findAll('.chat-msg')).toHaveLength(2)
    await patientInput.setValue('P20002')
    await flushPromises()
    expect(wrapper.findAll('.chat-msg')).toHaveLength(0)
    expect(wrapper.find('.chat-empty').exists()).toBe(true)
  })

  it('展示提案卡片的能力名、说明、参数与状态；拒绝不调用任何执行接口', async () => {
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '好的，我可以调用「汇总住院资料」帮你整理这个患者的住院资料，请先确认下面的参数后再继续。',
      proposals: [summaryProposal()]
    })
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '帮我汇总这个患者的住院资料')

    const card = wrapper.find('.chat-proposal')
    expect(card.exists()).toBe(true)
    expect(card.attributes('role')).toBe('group')
    expect(card.attributes('aria-label')).toContain('待确认操作：汇总住院资料')
    expect(card.classes()).not.toContain('action-card')
    expect(card.text()).toContain('汇总住院资料')
    expect(card.text()).toContain('只查看本次住院资料并生成摘要，不会修改病历')
    expect(card.text()).toContain('待你确认')
    const paramsText = card.find('.prop-params').text()
    expect(paramsText).toContain('患者编号')
    expect(paramsText).toContain('P10001')
    expect(paramsText).toContain('住院号')
    expect(paramsText).toContain('ENC_1')
    expect(paramsText).toContain('你的要求')
    expect(paramsText).toContain('汇总本次住院的临床资料，供医生快速了解病情')
    expect(paramsText).toContain('最多读取 20 条记录')
    for (const forbidden of ['DOCTOR_INPATIENT_SUMMARY', 'PROP_1', 'capability_id', 'risk_level', 'doctor.', 'L0', 'L1', 'summary']) {
      expect(card.text()).not.toContain(forbidden)
    }
    expect(findButton(card, '允许')).toBeTruthy()
    expect(findButton(card, '拒绝')).toBeTruthy()

    await findButton(card, '拒绝').trigger('click')
    await flushPromises()
    expect(agentTasksApi.createAgentTask).not.toHaveBeenCalled()
    expect(caseApi.createDocumentGenerationTask).not.toHaveBeenCalled()
    expect(caseApi.createQualityRun).not.toHaveBeenCalled()
    expect(card.text()).toContain('已拒绝')
    expect(card.text()).toContain('已拒绝，不会执行')
    expect(card.findAll('button').some((button) => button.text().trim() === '允许')).toBe(false)
    expect(card.findAll('button').some((button) => button.text().trim() === '拒绝')).toBe(false)
    expect(chatApi.sendAssistantChat).toHaveBeenCalledTimes(1)
  })

  it('允许任务类提案：调用 createAgentTask 正确 payload，防重复点击，emit 并查看处理详情', async () => {
    let resolveCreate
    agentTasksApi.createAgentTask.mockReturnValue(new Promise((resolve) => { resolveCreate = resolve }))
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '好的，请先确认参数。',
      proposals: [summaryProposal()]
    })
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '帮我汇总这个患者的住院资料')

    const card = wrapper.find('.chat-proposal')
    const allowButton = findButton(card, '允许')
    // 同一时刻连续点击两次：允许操作进行中不重复调用执行接口。
    const firstClick = allowButton.trigger('click')
    const secondClick = allowButton.trigger('click')
    await Promise.all([firstClick, secondClick])
    await flushPromises()
    expect(agentTasksApi.createAgentTask).toHaveBeenCalledTimes(1)
    const payload = agentTasksApi.createAgentTask.mock.calls[0][0]
    expect(payload).toMatchObject({
      task_kind: 'DOCTOR_INPATIENT_SUMMARY',
      patient_id: 'P10001',
      encounter_no: 'ENC_1',
      goal: '汇总本次住院的临床资料，供医生快速了解病情',
      input_json: '{"limit":20}'
    })
    expect(payload.requestId).toBeTruthy()
    expect(payload.requestId).toMatch(/^[A-Za-z0-9_.:-]{1,128}$/)
    expect(card.text()).toContain('执行中')
    expect(card.findAll('button').some((button) => button.text().trim() === '允许')).toBe(false)

    resolveCreate({ task: summaryTask })
    await flushPromises()
    expect(wrapper.emitted('task-created')).toHaveLength(1)
    expect(wrapper.emitted('task-created')[0][0]).toEqual(summaryTask)
    expect(card.text()).toContain('已允许')
    expect(card.text()).toContain('已提交，等待处理')
    const pendingText = card.find('.prop-result-text')
    expect(pendingText.text()).toContain('处理中，完成后会在这里直接显示结果…')
    expect(pendingText.attributes('role')).toBe('status')
    expect(card.findAll('button').some((button) => button.text().trim() === '允许')).toBe(false)
    expect(card.findAll('button').some((button) => button.text().trim() === '查看处理详情')).toBe(true)
    // 刚提交时尚未到 2 秒轮询时机。
    expect(agentTasksApi.getAgentTask).not.toHaveBeenCalled()

    const openTaskButton = findButton(card, '查看处理详情')
    await openTaskButton.trigger('click')
    expect(wrapper.emitted('open-task')).toHaveLength(1)
    expect(wrapper.emitted('open-task')[0][0]).toEqual(summaryTask)
  })

  it('任务类提案按 2 秒轮询 getAgentTask：完成后在卡片内展示结果与内容依据，查看处理详情传递最新任务', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const completedTask = {
        ...summaryTask,
        state: 'COMPLETED',
        result_status: 'CANDIDATE',
        result_json: JSON.stringify({
          summary: '患者住院期间病情平稳，建议继续观察。',
          citations: [{ id: 'EVID_1' }, { id: 'EVID_2' }]
        })
      }
      agentTasksApi.createAgentTask.mockResolvedValueOnce({ task: summaryTask })
      agentTasksApi.getAgentTask
        .mockResolvedValueOnce({ task: { ...summaryTask, state: 'RUNNING' } })
        .mockResolvedValueOnce({ task: completedTask })
      chatApi.sendAssistantChat.mockResolvedValueOnce({
        reply: '请确认。',
        proposals: [summaryProposal()]
      })
      const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
      await flushPromises()
      await sendText(wrapper, '帮我汇总这个患者的住院资料')
      const card = wrapper.find('.chat-proposal')
      await findButton(card, '允许').trigger('click')
      await flushPromises()
      expect(card.text()).toContain('处理中，完成后会在这里直接显示结果…')
      expect(agentTasksApi.getAgentTask).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledWith('TASK_CHAT_1')
      expect(card.text()).toContain('AI 正在处理')
      expect(card.text()).toContain('处理中，完成后会在这里直接显示结果…')
      expect(card.findAll('button').some((button) => button.text().trim() === '查看处理详情')).toBe(true)

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledTimes(2)
      expect(card.text()).toContain('已完成')
      expect(card.text()).toContain('患者住院期间病情平稳，建议继续观察。')
      expect(card.text()).toContain('内容依据 2 条')
      expect(card.text()).not.toContain('处理中，完成后会在这里直接显示结果…')

      // 终态后停止轮询。
      await vi.advanceTimersByTimeAsync(6000)
      await flushPromises()
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledTimes(2)

      await findButton(card, '查看处理详情').trigger('click')
      expect(wrapper.emitted('open-task')).toHaveLength(1)
      expect(wrapper.emitted('open-task')[0][0]).toMatchObject({
        task_id: 'TASK_CHAT_1',
        state: 'COMPLETED',
        result_json: completedTask.result_json
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('诊疗记录整理任务轮询完成后在卡片内展示中文结果（草稿、基础检查、归档受阻），不显示技术词', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const completedWorkflow = {
        ...workflowTask,
        state: 'COMPLETED',
        result_status: 'DRAFT_GENERATED_REQUIRES_HUMAN_REVIEW',
        error_code: 'ARCHIVE_GATE_BLOCKED',
        result_json: JSON.stringify({
          output: JSON.stringify({
            workflow_status: 'HUMAN_ACTION_REQUIRED',
            tool_results: {
              'doctor.treatment_record.generate': {
                document: {
                  document_id: 'DOC_88',
                  doc_type: 'DAILY_PROGRESS_NOTE',
                  title: '今日病程',
                  current_version: 2,
                  status: 'DRAFT'
                },
                quality_run: { run_id: 'QC_88', deterministic_status: 'FAIL', blocker_count: 2, defect_count: 3 }
              },
              'doctor.inpatient.archive': { archive_blocked: true, reason: 'unsigned discharge summary' }
            }
          })
        })
      }
      agentTasksApi.createAgentTask.mockResolvedValueOnce({ task: workflowTask })
      agentTasksApi.getAgentTask.mockResolvedValueOnce({ task: completedWorkflow })
      chatApi.sendAssistantChat.mockResolvedValueOnce({
        reply: '请确认。',
        proposals: [
          {
            proposal_id: 'PROP_WF',
            action_key: 'treatment',
            task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
            display_name: '整理诊疗记录',
            summary: '读取病案、病历和医嘱，写一份诊疗记录草稿',
            goal: '整理本次住院的诊疗记录',
            input_json: '{"rule_id":"INPATIENT_PROGRESS_V1","mode":"GENERATE_ONLY"}',
            params_json: JSON.stringify({ rule_id: 'INPATIENT_PROGRESS_V1', mode: 'GENERATE_ONLY' })
          }
        ]
      })
      const wrapper = mountPanel({ patientId: 'P_FALLBACK', encounterNo: 'ENC_FB' })
      await flushPromises()
      await sendText(wrapper, '帮我整理诊疗记录')
      const card = wrapper.find('.chat-proposal')
      await findButton(card, '允许').trigger('click')
      await flushPromises()
      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()

      const text = card.text()
      expect(text).toContain('已完成')
      expect(text).toContain('已生成《日常病程记录 · 今日病程》草稿（第 2 版）')
      expect(text).toContain('基础检查未通过')
      expect(text).toContain('待改问题 2 项')
      expect(text).toContain('共发现 3 项问题')
      expect(text).toContain('归档要求还没满足，已停下来等你处理')
      expect(text).toContain('查看处理详情')
      for (const forbidden of [
        'doctor.treatment_record.generate',
        'doctor.inpatient.archive',
        'workflow_status',
        'HUMAN_ACTION_REQUIRED',
        'DOC_88',
        'QC_88',
        'unsigned discharge summary',
        'ARCHIVE_GATE_BLOCKED',
        'tool_results'
      ]) {
        expect(text).not.toContain(forbidden)
      }
      await vi.advanceTimersByTimeAsync(4000)
      await flushPromises()
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('任务轮询接口异常时展示中文行内错误与“重试刷新”，重试成功后更新结果', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      agentTasksApi.createAgentTask.mockResolvedValueOnce({ task: summaryTask })
      agentTasksApi.getAgentTask
        .mockRejectedValueOnce(new Error('task service unavailable'))
        .mockResolvedValueOnce({
          task: {
            ...summaryTask,
            state: 'COMPLETED',
            result_json: JSON.stringify({ summary: '重试刷新后的结果' })
          }
        })
      chatApi.sendAssistantChat.mockResolvedValueOnce({
        reply: '请确认。',
        proposals: [summaryProposal()]
      })
      const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
      await flushPromises()
      await sendText(wrapper, '帮我汇总这个患者的住院资料')
      const card = wrapper.find('.chat-proposal')
      await findButton(card, '允许').trigger('click')
      await flushPromises()

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledTimes(1)
      const inlineError = card.find('.prop-task-poll-error[role="alert"]')
      expect(inlineError.exists()).toBe(true)
      expect(inlineError.text()).toMatch(/[\u3400-\u9fff]/)
      expect(inlineError.text()).not.toContain('task service unavailable')
      expect(card.text()).toContain('还在处理中，可点击“查看处理详情”查看进度。')
      expect(card.findAll('button').some((button) => button.text().trim() === '查看处理详情')).toBe(true)

      // 出错后已停止自动轮询。
      await vi.advanceTimersByTimeAsync(4000)
      await flushPromises()
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledTimes(1)

      await findButton(card, '重试刷新').trigger('click')
      await flushPromises()
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledTimes(2)
      expect(card.find('.prop-task-poll-error').exists()).toBe(false)
      expect(card.text()).toContain('已完成')
      expect(card.text()).toContain('重试刷新后的结果')
    } finally {
      vi.useRealTimers()
    }
  })

  it('任务轮询在组件卸载后清理定时器，不再请求进度', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      agentTasksApi.createAgentTask.mockResolvedValueOnce({ task: summaryTask })
      chatApi.sendAssistantChat.mockResolvedValueOnce({
        reply: '请确认。',
        proposals: [summaryProposal()]
      })
      const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
      await flushPromises()
      await sendText(wrapper, '帮我汇总这个患者的住院资料')
      const card = wrapper.find('.chat-proposal')
      await findButton(card, '允许').trigger('click')
      await flushPromises()

      wrapper.unmount()
      mountedWrappers.pop()
      await vi.advanceTimersByTimeAsync(6000)
      await flushPromises()
      expect(agentTasksApi.getAgentTask).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('任务轮询达到 60 次上限后停止并提示可查看处理详情', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      agentTasksApi.createAgentTask.mockResolvedValueOnce({ task: summaryTask })
      agentTasksApi.getAgentTask.mockResolvedValue({ task: { ...summaryTask, state: 'RUNNING' } })
      chatApi.sendAssistantChat.mockResolvedValueOnce({
        reply: '请确认。',
        proposals: [summaryProposal()]
      })
      const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
      await flushPromises()
      await sendText(wrapper, '帮我汇总这个患者的住院资料')
      const card = wrapper.find('.chat-proposal')
      await findButton(card, '允许').trigger('click')
      await flushPromises()

      for (let index = 0; index < 60; index += 1) {
        await vi.advanceTimersByTimeAsync(2000)
        await flushPromises()
      }
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledTimes(60)
      expect(card.text()).toContain('还在处理中，可点击“查看处理详情”查看进度。')
      expect(card.findAll('button').some((button) => button.text().trim() === '查看处理详情')).toBe(true)

      await vi.advanceTimersByTimeAsync(6000)
      await flushPromises()
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledTimes(60)
    } finally {
      vi.useRealTimers()
    }
  })

  it('任务进入等待确认状态后停止轮询并展示对应状态提示', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      agentTasksApi.createAgentTask.mockResolvedValueOnce({ task: summaryTask })
      agentTasksApi.getAgentTask.mockResolvedValueOnce({
        task: { ...summaryTask, state: 'WAITING_HUMAN' }
      })
      chatApi.sendAssistantChat.mockResolvedValueOnce({
        reply: '请确认。',
        proposals: [summaryProposal()]
      })
      const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
      await flushPromises()
      await sendText(wrapper, '帮我汇总这个患者的住院资料')
      const card = wrapper.find('.chat-proposal')
      await findButton(card, '允许').trigger('click')
      await flushPromises()
      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()

      expect(card.text()).toContain('等待医生确认')
      expect(card.text()).toContain('等待你确认')
      expect(card.text()).toContain('查看处理详情')
      expect(card.text()).not.toContain('处理中，完成后会在这里直接显示结果…')

      await vi.advanceTimersByTimeAsync(6000)
      await flushPromises()
      expect(agentTasksApi.getAgentTask).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['WAITING_REVIEW', '等待审核', '任务正在等待审核'],
    ['CANCELLED', '已取消', '任务已取消，不会继续处理。'],
    ['HUMAN_TAKEOVER', '已转为手动处理', '任务已转为手动处理，请直接在住院工作台继续处理。']
  ])('任务提交后直接返回 %s 时展示中文状态与提示且不继续轮询', async (state, label, hint) => {
    agentTasksApi.createAgentTask.mockResolvedValueOnce({
      task: { ...summaryTask, state }
    })
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '请确认。',
      proposals: [summaryProposal()]
    })
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '帮我汇总这个患者的住院资料')
    const card = wrapper.find('.chat-proposal')
    await findButton(card, '允许').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('task-created')).toHaveLength(1)
    expect(card.text()).toContain(label)
    expect(card.text()).toContain(hint)
    expect(card.text()).toContain('查看处理详情')
    expect(agentTasksApi.getAgentTask).not.toHaveBeenCalled()
  })

  it('任务失败时展示中文错误码说明，不显示英文错误码', async () => {
    agentTasksApi.createAgentTask.mockResolvedValueOnce({
      task: { ...summaryTask, state: 'FAILED', error_code: 'MODEL_DISABLED' }
    })
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '请确认。',
      proposals: [summaryProposal()]
    })
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '帮我汇总这个患者的住院资料')
    const card = wrapper.find('.chat-proposal')
    await findButton(card, '允许').trigger('click')
    await flushPromises()

    expect(card.text()).toContain('处理失败：AI 模型未配置或已停用')
    expect(card.text()).not.toContain('MODEL_DISABLED')
    expect(card.text()).toContain('查看处理详情')
    expect(agentTasksApi.getAgentTask).not.toHaveBeenCalled()
  })

  it('任务类提案缺少患者上下文时使用 fallback；诊疗记录规则参数显示中文并提交 workflow 任务', async () => {
    agentTasksApi.createAgentTask.mockResolvedValueOnce({ task: workflowTask })
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '',
      proposals: [
        {
          proposal_id: 'PROP_WF',
          action_key: 'treatment',
          task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
          display_name: '整理诊疗记录',
          summary: '读取病案、病历和医嘱，帮你写一份诊疗记录草稿',
          goal: '整理本次住院的诊疗记录',
          input_json: '{"rule_id":"INPATIENT_PROGRESS_V1","mode":"GENERATE_ONLY"}',
          params_json: JSON.stringify({ rule_id: 'INPATIENT_PROGRESS_V1', mode: 'GENERATE_ONLY' })
        }
      ]
    })
    const wrapper = mountPanel({ patientId: 'P_FALLBACK', encounterNo: 'ENC_FB' })
    await flushPromises()
    await sendText(wrapper, '帮我写一份日常病程记录初稿')

    // 只有提案、没有 reply 时不追加兜底回答。
    expect(wrapper.findAll('.chat-msg')).toHaveLength(1)
    const card = wrapper.find('.chat-proposal')
    expect(card.text()).toContain('整理诊疗记录')
    expect(card.text()).toContain('P_FALLBACK')
    expect(card.text()).toContain('ENC_FB')
    expect(card.text()).toContain('要做的事')
    expect(card.text()).toContain('生成日常病程记录草稿')
    for (const forbidden of ['INPATIENT_PROGRESS_V1', 'GENERATE_ONLY', 'DOCTOR_TREATMENT_RECORD_WORKFLOW']) {
      expect(card.text()).not.toContain(forbidden)
    }

    await findButton(card, '允许').trigger('click')
    await flushPromises()
    expect(agentTasksApi.createAgentTask).toHaveBeenCalledWith(expect.objectContaining({
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      patient_id: 'P_FALLBACK',
      encounter_no: 'ENC_FB',
      goal: '整理本次住院的诊疗记录',
      input_json: '{"rule_id":"INPATIENT_PROGRESS_V1","mode":"GENERATE_ONLY"}'
    }))
    expect(agentTasksApi.createAgentTask.mock.calls[0][0].requestId).toBeTruthy()
    expect(wrapper.emitted('task-created')[0][0]).toEqual(workflowTask)
    expect(card.text()).toContain('查看处理详情')
  })

  it('任务类提交失败时显示中文错误并可重试', async () => {
    agentTasksApi.createAgentTask
      .mockRejectedValueOnce(new Error('assistant model is disabled'))
      .mockResolvedValueOnce({ task: summaryTask })
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '请确认。',
      proposals: [summaryProposal()]
    })
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '帮我汇总这个患者的住院资料')

    const card = wrapper.find('.chat-proposal')
    await findButton(card, '允许').trigger('click')
    await flushPromises()
    expect(agentTasksApi.createAgentTask).toHaveBeenCalledTimes(1)
    expect(card.text()).toContain('失败')
    expect(card.text()).toContain('AI 模型未配置或已停用')
    expect(card.text()).not.toContain('assistant model is disabled')
    expect(wrapper.emitted('task-created')).toBeUndefined()

    await findButton(card, '重试').trigger('click')
    await flushPromises()
    expect(agentTasksApi.createAgentTask).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('task-created')).toHaveLength(1)
    expect(card.text()).toContain('已允许')
  })
})

describe('AssistantChatPanel 文书类提案', () => {
  it('generate：允许后新建独立文书并按 2 秒轮询到 READY，展示版本文案并可打开文书', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      chatApi.sendAssistantChat.mockResolvedValueOnce({
        reply: '好的，我可以调用「AI 写文书初稿」帮你写一份日常病程记录初稿，请先确认参数。',
        proposals: [
          {
            proposal_id: 'PROP_GEN',
            action_key: 'generate',
            task_kind: '',
            display_name: 'AI 写文书初稿',
            summary: '新建一份日常病程记录初稿，不会改动已有文书',
            goal: '',
            input_json: '',
            params_json: JSON.stringify({
              encounter_no: 'ENC_1',
              patient_id: 'P10001',
              doc_type: 'DAILY_PROGRESS_NOTE',
              create_new_document: true,
              clinician_notes: '补充今日体温变化'
            })
          }
        ]
      })
      caseApi.createDocumentGenerationTask.mockResolvedValueOnce({
        task: { task_id: 'GEN_1', status: 'PENDING' }
      })
      caseApi.getDocumentGenerationTask
        .mockResolvedValueOnce({ task: { task_id: 'GEN_1', status: 'PROCESSING' } })
        .mockResolvedValueOnce({
          task: {
            task_id: 'GEN_1',
            status: 'READY',
            result_document_id: 'DOC_9',
            result_version_no: 2
          }
        })

      const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
      await flushPromises()
      await sendText(wrapper, '帮我写一份日常病程记录初稿')

      const card = wrapper.find('.chat-proposal')
      expect(card.text()).toContain('AI 写文书初稿')
      expect(card.find('.prop-params').text()).toContain('文书类型')
      expect(card.find('.prop-params').text()).toContain('日常病程记录')
      expect(card.find('.prop-params').text()).toContain('新建一份独立文书，不改动已有文书')
      expect(card.find('.prop-params').text()).toContain('补充今日体温变化')
      expect(card.text()).not.toContain('create_new_document')
      expect(card.text()).not.toContain('DAILY_PROGRESS_NOTE')

      await findButton(card, '允许').trigger('click')
      await flushPromises()
      expect(caseApi.createDocumentGenerationTask).toHaveBeenCalledTimes(1)
      expect(caseApi.createDocumentGenerationTask).toHaveBeenCalledWith({
        encounter_no: 'ENC_1',
        doc_type: 'DAILY_PROGRESS_NOTE',
        document_id: undefined,
        clinician_notes: '补充今日体温变化',
        create_new_document: true
      })
      expect(card.text()).toContain('排队中')
      expect(card.text()).toContain('执行中')
      expect(caseApi.getDocumentGenerationTask).not.toHaveBeenCalled()
      expect(findButton(card, '刷新状态')).toBeTruthy()
      expect(card.findAll('button').some((button) => button.text().trim() === '打开这份文书')).toBe(false)

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(caseApi.getDocumentGenerationTask).toHaveBeenCalledWith('GEN_1')
      expect(card.text()).toContain('生成中')
      expect(card.findAll('button').some((button) => button.text().trim() === '打开这份文书')).toBe(false)

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(caseApi.getDocumentGenerationTask).toHaveBeenCalledTimes(2)
      expect(card.text()).toContain('初稿已生成')
      expect(card.text()).toContain('已生成（第 2 版），请核对后检查、提交、签署')
      expect(card.text()).toContain('已完成')
      expect(card.findAll('button').some((button) => button.text().trim() === '刷新状态')).toBe(false)

      // 进入终态后不再继续轮询。
      await vi.advanceTimersByTimeAsync(4000)
      await flushPromises()
      expect(caseApi.getDocumentGenerationTask).toHaveBeenCalledTimes(2)

      await findButton(card, '打开这份文书').trigger('click')
      expect(wrapper.emitted('open-document')).toHaveLength(1)
      expect(wrapper.emitted('open-document')[0][0]).toEqual({
        encounterNo: 'ENC_1',
        documentId: 'DOC_9'
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('revise：允许时携带 document_id 且不新建文书，READY 直接展示结果并可打开文书', async () => {
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '好的，请先确认修订参数。',
      proposals: [
        {
          proposal_id: 'PROP_REV',
          action_key: 'revise',
          task_kind: '',
          display_name: 'AI 修订已签署文书',
          summary: '基于已签署内容生成下一版修订稿',
          goal: '',
          input_json: '',
          params_json: JSON.stringify({
            encounter_no: 'ENC_1',
            patient_id: 'P10001',
            document_id: 'DOC_SIGNED_1',
            doc_type: 'DAILY_PROGRESS_NOTE',
            title: '今日查房',
            clinician_notes: '补充最新查房情况'
          })
        }
      ]
    })
    caseApi.createDocumentGenerationTask.mockResolvedValueOnce({
      task: {
        task_id: 'GEN_REV',
        status: 'READY',
        result_document_id: 'DOC_REV_1',
        result_version_no: 3
      }
    })

    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '帮我修订这份已签署的病程记录')

    const card = wrapper.find('.chat-proposal')
    expect(card.text()).toContain('AI 修订已签署文书')
    expect(card.find('.prop-params').text()).toContain('日常病程记录')
    expect(card.find('.prop-params').text()).toContain('《今日查房》')
    expect(card.find('.prop-params').text()).not.toContain('DOC_SIGNED_1')

    await findButton(card, '允许').trigger('click')
    await flushPromises()
    expect(caseApi.createDocumentGenerationTask).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      doc_type: 'DAILY_PROGRESS_NOTE',
      document_id: 'DOC_SIGNED_1',
      clinician_notes: '补充最新查房情况',
      create_new_document: undefined
    })
    expect(caseApi.getDocumentGenerationTask).not.toHaveBeenCalled()
    expect(card.text()).toContain('已生成（第 3 版），请核对后检查、提交、签署')
    expect(card.text()).toContain('已完成')

    await findButton(card, '打开这份文书').trigger('click')
    expect(wrapper.emitted('open-document')[0][0]).toEqual({
      encounterNo: 'ENC_1',
      documentId: 'DOC_REV_1'
    })
  })

  it('generate 任务失败时展示中文原因且不提供打开文书按钮，轮询定时器停止', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      chatApi.sendAssistantChat.mockResolvedValueOnce({
        reply: '好的，请确认。',
        proposals: [
          {
            proposal_id: 'PROP_GEN_FAIL',
            action_key: 'generate',
            task_kind: '',
            display_name: 'AI 写文书初稿',
            summary: '新建一份出院小结草稿',
            goal: '',
            input_json: '',
            params_json: JSON.stringify({
              encounter_no: 'ENC_1',
              patient_id: 'P10001',
              doc_type: 'DISCHARGE_SUMMARY',
              create_new_document: true
            })
          }
        ]
      })
      caseApi.createDocumentGenerationTask.mockResolvedValueOnce({
        task: { task_id: 'GEN_FAIL', status: 'PENDING' }
      })
      caseApi.getDocumentGenerationTask.mockResolvedValueOnce({
        task: {
          task_id: 'GEN_FAIL',
          status: 'FAILED',
          error_code: 'MODEL_DISABLED',
          error_message: 'model is disabled'
        }
      })

      const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
      await flushPromises()
      await sendText(wrapper, '帮我写出院小结初稿')
      const card = wrapper.find('.chat-proposal')
      await findButton(card, '允许').trigger('click')
      await flushPromises()
      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()

      expect(card.text()).toContain('生成失败：AI 模型未配置或已停用')
      expect(card.text()).toContain('失败')
      expect(card.text()).not.toContain('MODEL_DISABLED')
      expect(card.text()).not.toContain('model is disabled')
      expect(card.findAll('button').some((button) => button.text().trim() === '打开这份文书')).toBe(false)
      expect(card.findAll('button').some((button) => button.text().trim() === '刷新状态')).toBe(false)
      expect(card.findAll('button').some((button) => button.text().trim() === '重试')).toBe(false)
      expect(caseApi.getDocumentGenerationTask).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(4000)
      await flushPromises()
      expect(caseApi.getDocumentGenerationTask).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('生成任务提交失败时显示中文错误并可在卡片内重试；卸载时清理轮询定时器', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      chatApi.sendAssistantChat.mockResolvedValue({
        reply: '请确认。',
        proposals: [
          {
            proposal_id: 'PROP_GEN_RETRY',
            action_key: 'generate',
            task_kind: '',
            display_name: 'AI 写文书初稿',
            summary: '新建一份日常病程记录初稿',
            goal: '',
            input_json: '',
            params_json: JSON.stringify({
              encounter_no: 'ENC_1',
              patient_id: 'P10001',
              doc_type: 'DAILY_PROGRESS_NOTE',
              create_new_document: true
            })
          }
        ]
      })
      caseApi.createDocumentGenerationTask
        .mockRejectedValueOnce(new Error('document model is disabled'))
        .mockResolvedValue({ task: { task_id: 'GEN_PENDING', status: 'PENDING' } })
      caseApi.getDocumentGenerationTask.mockResolvedValue({
        task: { task_id: 'GEN_PENDING', status: 'PROCESSING' }
      })

      const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
      await flushPromises()
      await sendText(wrapper, '帮我写日常病程记录')
      const card = wrapper.find('.chat-proposal')
      await findButton(card, '允许').trigger('click')
      await flushPromises()
      expect(card.text()).toContain('AI 模型未配置或已停用')
      expect(card.text()).not.toContain('document model is disabled')
      expect(card.text()).toContain('失败')

      await findButton(card, '重试').trigger('click')
      await flushPromises()
      expect(caseApi.createDocumentGenerationTask).toHaveBeenCalledTimes(2)
      expect(card.text()).toContain('排队中')
      expect(caseApi.getDocumentGenerationTask).not.toHaveBeenCalled()

      // 卸载后应清理 2 秒轮询定时器，不再请求进度。
      wrapper.unmount()
      mountedWrappers.pop()
      await vi.advanceTimersByTimeAsync(6000)
      await flushPromises()
      expect(caseApi.getDocumentGenerationTask).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('quality：允许后按 2 秒轮询到终态，展示基础规则、AI 状态与问题计数并可打开文书', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      chatApi.sendAssistantChat.mockResolvedValueOnce({
        reply: '好的，我可以调用「AI 检查文书」帮你检查这份文书，请先确认。',
        proposals: [
          {
            proposal_id: 'PROP_QC',
            action_key: 'quality',
            task_kind: '',
            display_name: 'AI 检查文书',
            summary: '先查必填项和格式，再由 AI 检查前后矛盾等问题',
            goal: '',
            input_json: '',
            params_json: JSON.stringify({
              encounter_no: 'ENC_1',
              patient_id: 'P10001',
              document_id: 'DOC_9',
              doc_type: 'DAILY_PROGRESS_NOTE',
              title: '今日查房'
            })
          }
        ]
      })
      caseApi.createQualityRun.mockResolvedValueOnce({
        run: {
          run_id: 'RUN_1',
          document_id: 'DOC_9',
          deterministic_status: 'PASS',
          ai_status: 'PENDING',
          blocker_count: 0,
          defect_count: 0
        }
      })
      caseApi.getQualityRun
        .mockResolvedValueOnce({
          run: { run_id: 'RUN_1', deterministic_status: 'PASS', ai_status: 'PROCESSING' }
        })
        .mockResolvedValueOnce({
          run: {
            run_id: 'RUN_1',
            deterministic_status: 'FAIL',
            ai_status: 'READY',
            blocker_count: 2,
            defect_count: 3
          }
        })

      const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
      await flushPromises()
      await sendText(wrapper, '帮我检查一下日常病程记录')
      const card = wrapper.find('.chat-proposal')
      expect(card.text()).toContain('AI 检查文书')
      expect(card.find('.prop-params').text()).toContain('日常病程记录')
      expect(card.find('.prop-params').text()).toContain('《今日查房》')
      expect(card.find('.prop-params').text()).not.toContain('DOC_9')

      await findButton(card, '允许').trigger('click')
      await flushPromises()
      expect(caseApi.createQualityRun).toHaveBeenCalledWith({
        encounter_no: 'ENC_1',
        document_id: 'DOC_9'
      })
      expect(card.text()).toContain('基础规则检查通过')
      expect(card.text()).toContain('AI 检查排队中')
      expect(card.text()).toContain('执行中')
      expect(card.text()).not.toContain('必须先改')
      expect(caseApi.getQualityRun).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(caseApi.getQualityRun).toHaveBeenCalledWith('RUN_1')
      expect(card.text()).toContain('AI 检查中')
      expect(card.text()).toContain('刷新状态')

      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(caseApi.getQualityRun).toHaveBeenCalledTimes(2)
      expect(card.text()).toContain('基础规则检查未通过')
      expect(card.text()).toContain('AI 检查完成')
      expect(card.text()).toContain('必须先改 2 项 · 问题 3 项')
      expect(card.text()).toContain('已完成')
      expect(card.findAll('button').some((button) => button.text().trim() === '刷新状态')).toBe(false)

      await vi.advanceTimersByTimeAsync(4000)
      await flushPromises()
      expect(caseApi.getQualityRun).toHaveBeenCalledTimes(2)

      await findButton(card, '打开这份文书处理问题').trigger('click')
      expect(wrapper.emitted('open-document')).toHaveLength(1)
      expect(wrapper.emitted('open-document')[0][0]).toEqual({
        encounterNo: 'ENC_1',
        documentId: 'DOC_9'
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('quality 的 AI 失败时展示中文未完成原因与基础规则仍有效的说明，不暴露错误码', async () => {
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '请确认检查参数。',
      proposals: [
        {
          proposal_id: 'PROP_QC_FAIL',
          action_key: 'quality',
          task_kind: '',
          display_name: 'AI 检查文书',
          summary: '检查所选文书的问题',
          goal: '',
          input_json: '',
          params_json: JSON.stringify({
            encounter_no: 'ENC_1',
            patient_id: 'P10001',
            document_id: 'DOC_9',
            doc_type: 'DAILY_PROGRESS_NOTE',
            title: '日常病程记录'
          })
        }
      ]
    })
    caseApi.createQualityRun.mockResolvedValueOnce({
      run: {
        run_id: 'RUN_Q2',
        document_id: 'DOC_9',
        deterministic_status: 'PASS',
        ai_status: 'FAILED',
        ai_error_code: 'QC_MODEL_DISABLED',
        ai_error_message: 'model is disabled',
        blocker_count: 0,
        defect_count: 1
      }
    })

    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '帮我检查一下日常病程记录')
    const card = wrapper.find('.chat-proposal')
    await findButton(card, '允许').trigger('click')
    await flushPromises()

    expect(caseApi.getQualityRun).not.toHaveBeenCalled()
    expect(card.text()).toContain('基础规则检查通过')
    expect(card.text()).toContain('AI 检查失败（不能视为检查通过）')
    expect(card.text()).toContain('AI 检查未完成：AI 检查未配置或已停用（不能视为检查通过）')
    expect(card.text()).toContain('基础规则检查结果仍然有效，请由医生人工核对。')
    expect(card.text()).toContain('必须先改 0 项 · 问题 1 项')
    expect(card.text()).toContain('已完成')
    expect(card.text()).not.toContain('QC_MODEL_DISABLED')
    expect(card.text()).not.toContain('model is disabled')
  })

  it('quality 创建失败时显示中文错误并支持重试', async () => {
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '请确认检查参数。',
      proposals: [
        {
          proposal_id: 'PROP_QC_RETRY',
          action_key: 'quality',
          task_kind: '',
          display_name: 'AI 检查文书',
          summary: '检查所选文书的问题',
          goal: '',
          input_json: '',
          params_json: JSON.stringify({
            encounter_no: 'ENC_1',
            patient_id: 'P10001',
            document_id: 'DOC_9',
            doc_type: 'DAILY_PROGRESS_NOTE'
          })
        }
      ]
    })
    caseApi.createQualityRun
      .mockRejectedValueOnce({ code: 'QC_MODEL_DISABLED', message: 'model disabled' })
      .mockResolvedValueOnce({
        run: {
          run_id: 'RUN_OK',
          document_id: 'DOC_9',
          deterministic_status: 'PASS',
          ai_status: 'READY',
          blocker_count: 0,
          defect_count: 0
        }
      })

    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '帮我检查一下日常病程记录')
    const card = wrapper.find('.chat-proposal')
    await findButton(card, '允许').trigger('click')
    await flushPromises()
    expect(caseApi.createQualityRun).toHaveBeenCalledTimes(1)
    expect(card.text()).toContain('AI 检查未配置或已停用')
    expect(card.text()).not.toContain('model disabled')
    expect(card.text()).toContain('失败')

    await findButton(card, '重试').trigger('click')
    await flushPromises()
    expect(caseApi.createQualityRun).toHaveBeenCalledTimes(2)
    expect(card.text()).toContain('已完成')
    expect(card.text()).toContain('必须先改 0 项 · 问题 0 项')
    expect(card.text()).not.toContain('失败')
  })
})

describe('AssistantChatPanel 重置对话', () => {
  it('重置清空消息、提案、建议、错误与草稿并回到空状态，保留患者编号与住院号输入', async () => {
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '好的，请确认参数。',
      proposals: [summaryProposal()],
      suggestions: ['先确认参数', '再看看异常检查结果']
    })
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()

    const patientInput = findInputByPlaceholder(wrapper, '例如 P10001')
    const encounterInput = findInputByPlaceholder(wrapper, '例如 ENC_20261226_0001')
    const resetButton = wrapper.find('button.chat-reset-btn')
    expect(resetButton.attributes('disabled')).toBeDefined()

    // 仅有草稿时重置按钮可用，点击后清空草稿。
    await wrapper.find('textarea').setValue('还没发送的草稿')
    expect(resetButton.attributes('disabled')).toBeUndefined()
    await resetButton.trigger('click')
    await flushPromises()
    expect(wrapper.find('textarea').element.value).toBe('')
    expect(resetButton.attributes('disabled')).toBeDefined()
    expect(patientInput.element.value).toBe('P10001')
    expect(encounterInput.element.value).toBe('ENC_1')

    // 发送后产生消息、提案与建议；重置清空所有内容并回到初始空状态。
    await sendText(wrapper, '帮我汇总这个患者的住院资料')
    expect(wrapper.findAll('.chat-msg')).toHaveLength(2)
    expect(wrapper.findAll('.chat-proposal')).toHaveLength(1)
    expect(wrapper.findAll('.chat-suggestion-btn')).toHaveLength(2)
    await wrapper.find('textarea').setValue('另外一段草稿')
    expect(resetButton.attributes('disabled')).toBeUndefined()

    await resetButton.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.chat-msg')).toHaveLength(0)
    expect(wrapper.findAll('.chat-proposal')).toHaveLength(0)
    expect(wrapper.find('.chat-suggestions').exists()).toBe(false)
    expect(wrapper.find('.chat-pending').exists()).toBe(false)
    expect(wrapper.find('textarea').element.value).toBe('')
    expect(wrapper.find('.chat-empty').exists()).toBe(true)
    expect(wrapper.findAll('button.chat-quick-prompt')).toHaveLength(4)
    expect(resetButton.attributes('disabled')).toBeDefined()
    // 上下文输入保持不变。
    expect(patientInput.element.value).toBe('P10001')
    expect(encounterInput.element.value).toBe('ENC_1')

    // 失败错误状态下也可重置：清空错误与“重试”，不保留上次失败消息。
    chatApi.sendAssistantChat.mockRejectedValueOnce(new Error('model is disabled'))
    await sendText(wrapper, '这次会失败')
    expect(wrapper.find('.ca-error[role="alert"]').exists()).toBe(true)
    expect(resetButton.attributes('disabled')).toBeUndefined()
    await resetButton.trigger('click')
    await flushPromises()
    expect(wrapper.find('.ca-error[role="alert"]').exists()).toBe(false)
    expect(wrapper.findAll('.chat-msg')).toHaveLength(0)
    expect(wrapper.findAll('button').some((button) => button.text().trim() === '重试')).toBe(false)
    expect(wrapper.find('.chat-empty').exists()).toBe(true)
    expect(patientInput.element.value).toBe('P10001')
    expect(encounterInput.element.value).toBe('ENC_1')
  })

  it('有进行中请求时重置：立即回空状态，迟到的回答/提案/建议不写回，输入保持不变', async () => {
    let resolveChat
    chatApi.sendAssistantChat.mockReturnValue(new Promise((resolve) => { resolveChat = resolve }))
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()

    await wrapper.find('textarea').setValue('第一问')
    await findButton(wrapper, '发送').trigger('click')
    await flushPromises()
    expect(wrapper.find('.chat-pending').exists()).toBe(true)
    expect(wrapper.findAll('.chat-msg')).toHaveLength(1)

    const resetButton = wrapper.find('button.chat-reset-btn')
    expect(resetButton.attributes('disabled')).toBeUndefined()
    await resetButton.trigger('click')
    await flushPromises()
    expect(wrapper.find('.chat-pending').exists()).toBe(false)
    expect(wrapper.findAll('.chat-msg')).toHaveLength(0)
    expect(wrapper.find('.chat-empty').exists()).toBe(true)
    expect(wrapper.find('textarea').attributes('disabled')).toBeUndefined()

    // 迟到响应必须被丢弃。
    resolveChat({
      reply: '迟到的回答',
      proposals: [summaryProposal()],
      suggestions: ['迟到的建议']
    })
    await flushPromises()
    expect(wrapper.findAll('.chat-msg')).toHaveLength(0)
    expect(wrapper.findAll('.chat-proposal')).toHaveLength(0)
    expect(wrapper.find('.chat-suggestions').exists()).toBe(false)
    expect(wrapper.find('.ca-error[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('.chat-empty').exists()).toBe(true)
    expect(findInputByPlaceholder(wrapper, '例如 P10001').element.value).toBe('P10001')
    expect(findInputByPlaceholder(wrapper, '例如 ENC_20261226_0001').element.value).toBe('ENC_1')
    expect(resetButton.attributes('disabled')).toBeDefined()
  })

  it('错误状态下重置按钮可用，点击清除错误并回到空状态', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await wrapper.findAll('button.chat-quick-prompt')[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.ca-error[role="alert"]').text()).toContain('请先填写住院号')
    const resetButton = wrapper.find('button.chat-reset-btn')
    expect(resetButton.attributes('disabled')).toBeUndefined()
    await resetButton.trigger('click')
    await flushPromises()
    expect(wrapper.find('.ca-error[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('.chat-empty').exists()).toBe(true)
    expect(resetButton.attributes('disabled')).toBeDefined()
  })
})

describe('AssistantChatPanel 下一步建议', () => {
  it('展示后端返回的下一步建议（过滤去重最多 4 条），点击建议直接作为用户消息发送并刷新建议', async () => {
    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '目前没有发现异常检查结果。',
      proposals: [],
      suggestions: [
        ' 看看异常检查结果 ',
        '帮我写一份日常病程记录初稿',
        '看看异常检查结果',
        '',
        '   ',
        123,
        '继续观察患者病情变化',
        '帮我检查一下日常病程记录',
        '第五条建议不应显示'
      ]
    })
    const wrapper = mountPanel({ patientId: 'P10001', encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '这个患者目前有什么异常检查结果？')

    const suggestionGroup = wrapper.find('.chat-suggestions')
    expect(suggestionGroup.exists()).toBe(true)
    expect(suggestionGroup.attributes('role')).toBe('group')
    expect(suggestionGroup.attributes('aria-label')).toBe('AI 推荐下一步')
    expect(suggestionGroup.text()).toContain('下一步可以试试：')
    const suggestionButtons = suggestionGroup.findAll('button.chat-suggestion-btn')
    expect(suggestionButtons).toHaveLength(4)
    expect(suggestionButtons.map((item) => item.text())).toEqual([
      '看看异常检查结果',
      '帮我写一份日常病程记录初稿',
      '继续观察患者病情变化',
      '帮我检查一下日常病程记录'
    ])
    for (const button of suggestionButtons) {
      expect(button.classes()).not.toContain('action-card')
    }
    expect(wrapper.findAll('button.action-card')).toHaveLength(0)

    let resolveSecond
    chatApi.sendAssistantChat.mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve }))
    await suggestionButtons[0].trigger('click')
    await flushPromises()
    expect(chatApi.sendAssistantChat).toHaveBeenCalledTimes(2)
    expect(chatApi.sendAssistantChat.mock.calls[1][0]).toEqual({
      encounter_no: 'ENC_1',
      patient_id: 'P10001',
      message: '看看异常检查结果',
      history: [
        { role: 'user', content: '这个患者目前有什么异常检查结果？' },
        { role: 'assistant', content: '目前没有发现异常检查结果。' }
      ]
    })
    // 发送中不展示旧建议并显示思考中；用户消息立即追加。
    expect(wrapper.find('.chat-suggestions').exists()).toBe(false)
    expect(wrapper.find('.chat-pending').exists()).toBe(true)
    const messages = wrapper.findAll('.chat-msg')
    expect(messages).toHaveLength(3)
    expect(messages[2].text()).toContain('看看异常检查结果')

    resolveSecond({
      reply: '好的，我来帮你写日常病程记录初稿。',
      proposals: [],
      suggestions: ['继续写日常病程记录', '帮我检查一下日常病程记录']
    })
    await flushPromises()
    expect(wrapper.find('.chat-pending').exists()).toBe(false)
    expect(wrapper.findAll('.chat-msg')).toHaveLength(4)
    const nextButtons = wrapper.findAll('.chat-suggestion-btn')
    expect(nextButtons.map((item) => item.text())).toEqual(['继续写日常病程记录', '帮我检查一下日常病程记录'])
  })

  it('接口未返回 suggestions 时不显示建议区；发送新消息失败后清空旧建议', async () => {
    chatApi.sendAssistantChat.mockResolvedValueOnce({ reply: '普通回答', proposals: [] })
    const wrapper = mountPanel({ encounterNo: 'ENC_1' })
    await flushPromises()
    await sendText(wrapper, '普通问题')
    expect(wrapper.find('.chat-suggestions').exists()).toBe(false)

    chatApi.sendAssistantChat.mockResolvedValueOnce({
      reply: '带建议的回答',
      proposals: [],
      suggestions: ['可以先看看异常检查结果']
    })
    await sendText(wrapper, '再看看')
    expect(wrapper.findAll('.chat-suggestion-btn').map((item) => item.text())).toEqual(['可以先看看异常检查结果'])

    chatApi.sendAssistantChat.mockRejectedValueOnce({ message: 'AI 对话暂时不可用（upstream unavailable）' })
    await wrapper.findAll('.chat-suggestion-btn')[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.chat-suggestions').exists()).toBe(false)
    expect(wrapper.find('.ca-error[role="alert"]').text()).toContain('AI 对话暂时不可用')
  })
})
