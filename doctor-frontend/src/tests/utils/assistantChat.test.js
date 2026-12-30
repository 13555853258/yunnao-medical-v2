import { describe, expect, it } from 'vitest'
import {
  assistantChatErrorText,
  buildChatHistory,
  describeProposalParams,
  normalizeAssistantChatResponse,
  normalizeProposal,
  normalizeSuggestions,
  summarizeAgentTaskResult
} from '@/utils/assistantChat'
import { assistantActionCopy } from '@/utils/assistantCapabilities'

describe('assistantChat 响应规范化', () => {
  it('解析契约响应：保留回答与提案，解析字符串/对象 params_json 并规范化字段', () => {
    const result = normalizeAssistantChatResponse({
      reply: ' 好的，我可以调用「汇总住院资料」帮你整理这个患者的住院资料，请先确认下面的参数后再继续。 ',
      context_version: 3,
      model: 'deepseek-flash',
      prompt_version: 'p1',
      suggestions: [' 直接开始汇总 ', '先看看异常检查结果', '直接开始汇总'],
      proposals: [
        {
          proposal_id: 'PROP_1',
          action_key: 'summary',
          task_kind: 'DOCTOR_INPATIENT_SUMMARY',
          display_name: '汇总住院资料',
          summary: '只查看本次住院资料并生成摘要，不会修改病历',
          goal: '汇总本次住院的临床资料，供医生快速了解病情',
          input_json: '{"limit":20}',
          params_json: '{"encounter_no":"ENC_1","patient_id":"P10001","goal":"汇总本次住院的临床资料，供医生快速了解病情"}'
        },
        {
          proposal_id: 'PROP_2',
          action_key: 'generate',
          task_kind: '',
          display_name: 'AI 写文书初稿',
          summary: '新建一份日常病程记录草稿',
          goal: '',
          input_json: '',
          params_json: {
            encounter_no: 'ENC_1',
            patient_id: 'P10001',
            doc_type: 'DAILY_PROGRESS_NOTE',
            create_new_document: true
          }
        }
      ]
    })

    expect(result.reply).toBe('好的，我可以调用「汇总住院资料」帮你整理这个患者的住院资料，请先确认下面的参数后再继续。')
    expect(result.suggestions).toEqual(['直接开始汇总', '先看看异常检查结果'])
    expect(result.proposals).toHaveLength(2)
    expect(result.proposals[0]).toEqual({
      id: 'PROP_1',
      actionKey: 'summary',
      taskKind: 'DOCTOR_INPATIENT_SUMMARY',
      displayName: '汇总住院资料',
      summary: '只查看本次住院资料并生成摘要，不会修改病历',
      goal: '汇总本次住院的临床资料，供医生快速了解病情',
      inputJson: '{"limit":20}',
      params: {
        encounter_no: 'ENC_1',
        patient_id: 'P10001',
        goal: '汇总本次住院的临床资料，供医生快速了解病情'
      }
    })
    expect(result.proposals[1].actionKey).toBe('generate')
    expect(result.proposals[1].taskKind).toBe('')
    expect(result.proposals[1].inputJson).toBe('')
    expect(result.proposals[1].params).toEqual({
      encounter_no: 'ENC_1',
      patient_id: 'P10001',
      doc_type: 'DAILY_PROGRESS_NOTE',
      create_new_document: true
    })
  })

  it('异常响应、损坏 params_json 与未知 action_key 容错处理，缺失文案回退到通俗能力文案', () => {
    expect(normalizeAssistantChatResponse(null)).toEqual({ reply: '', proposals: [], suggestions: [] })
    expect(normalizeAssistantChatResponse('bad')).toEqual({ reply: '', proposals: [], suggestions: [] })
    expect(normalizeAssistantChatResponse({ reply: 123, proposals: 'bad', suggestions: 'bad' })).toEqual({
      reply: '',
      proposals: [],
      suggestions: []
    })

    const result = normalizeAssistantChatResponse({
      reply: '   ',
      proposals: [
        null,
        'bad',
        [],
        { action_key: 'unknown_action' },
        { action_key: '' },
        { action_key: 'summary', params_json: 'not-json', input_json: { limit: 20 }, proposal_id: '' }
      ]
    })
    expect(result.reply).toBe('')
    expect(result.suggestions).toEqual([])
    expect(result.proposals).toHaveLength(1)
    const proposal = result.proposals[0]
    expect(proposal.id).toBe('summary-6')
    expect(proposal.actionKey).toBe('summary')
    expect(proposal.displayName).toBe('汇总住院资料')
    expect(proposal.summary).toBe('把住院期间的病历、医嘱、检查结果整理成一页，方便你快速了解病情')
    expect(proposal.params).toEqual({})
    expect(proposal.inputJson).toBe('{"limit":20}')
    expect(proposal.taskKind).toBe('')
    expect(proposal.goal).toBe('')
  })

  it('兼容 action_key 大小写/空白、非对象 params_json 以及对象 input_json', () => {
    expect(normalizeProposal({ action_key: ' SUMMARY ', params_json: '[1,2]' }, 0)).toMatchObject({
      id: 'summary-1',
      actionKey: 'summary',
      params: {}
    })
    expect(normalizeProposal({ action_key: 'quality', params_json: '"text"' }, 1).params).toEqual({})
    expect(normalizeProposal({ action_key: 'unknown' })).toBeNull()
    expect(normalizeProposal(null)).toBeNull()
    const generate = normalizeProposal({ action_key: 'generate', input_json: { doc_type: 'X' } })
    expect(generate.inputJson).toBe('{"doc_type":"X"}')
  })

  it('normalizeSuggestions 过滤非字符串/空值、去重、trim 并最多保留 4 条', () => {
    expect(
      normalizeSuggestions([
        '  看看异常检查结果  ',
        '',
        '   ',
        null,
        123,
        { text: '对象' },
        '看看异常检查结果',
        '生成日常病程记录初稿',
        '检查日常病程记录',
        '汇总住院资料',
        '第五条应被截断'
      ])
    ).toEqual(['看看异常检查结果', '生成日常病程记录初稿', '检查日常病程记录', '汇总住院资料'])
    expect(normalizeSuggestions('不是数组')).toEqual([])
    expect(normalizeSuggestions({ length: 2 })).toEqual([])
    expect(normalizeSuggestions(null)).toEqual([])
    expect(normalizeSuggestions(undefined)).toEqual([])
    expect(normalizeSuggestions([])).toEqual([])
    expect(normalizeSuggestions(['  ', 1, false])).toEqual([])
  })
})

describe('assistantChat 提案参数中文化', () => {
  it('summary：展示患者编号、住院号、读取范围与你的要求，不重复不暴露内部字段', () => {
    const rows = describeProposalParams({
      actionKey: 'summary',
      goal: '汇总本次住院的临床资料，供医生快速了解病情',
      inputJson: '{"limit":20}',
      params: {
        encounter_no: 'ENC_1',
        patient_id: 'P10001',
        goal: '汇总本次住院的临床资料，供医生快速了解病情',
        capability_id: 'doctor.inpatient_clinical.read',
        task_kind: 'DOCTOR_INPATIENT_SUMMARY',
        risk_level: 'L0'
      }
    })
    expect(rows).toEqual([
      { label: '患者编号', value: 'P10001' },
      { label: '住院号', value: 'ENC_1' },
      { label: '读取范围', value: '最多读取 20 条记录' },
      { label: '你的要求', value: '汇总本次住院的临床资料，供医生快速了解病情' }
    ])
    const text = JSON.stringify(rows)
    for (const forbidden of [
      'capability_id',
      'doctor.',
      'task_kind',
      'DOCTOR_INPATIENT_SUMMARY',
      'risk_level',
      'L0',
      '{"limit"',
      'action_key'
    ]) {
      expect(text).not.toContain(forbidden)
    }
  })

  it('treatment / archive：rule_id 与 mode 映射为通俗中文事项', () => {
    expect(
      describeProposalParams({
        actionKey: 'treatment',
        goal: '整理本次住院的诊疗记录',
        inputJson: '{"rule_id":"INPATIENT_PROGRESS_V1","mode":"GENERATE_ONLY"}',
        params: {
          encounter_no: 'ENC_1',
          patient_id: 'P10001',
          rule_id: 'INPATIENT_PROGRESS_V1',
          mode: 'GENERATE_ONLY'
        }
      })
    ).toEqual([
      { label: '患者编号', value: 'P10001' },
      { label: '住院号', value: 'ENC_1' },
      { label: '要做的事', value: '生成日常病程记录草稿' },
      { label: '你的要求', value: '整理本次住院的诊疗记录' }
    ])

    const archiveRows = describeProposalParams({
      actionKey: 'archive',
      params: { encounter_no: 'ENC_1', rule_id: 'ARCHIVE_SIGNED_RECORD_V1', mode: 'ARCHIVE_ONLY' }
    })
    expect(archiveRows).toEqual([
      { label: '住院号', value: 'ENC_1' },
      { label: '要做的事', value: '检查并办理归档' }
    ])
    expect(JSON.stringify(archiveRows)).not.toContain('ARCHIVE_SIGNED_RECORD_V1')
    expect(JSON.stringify(archiveRows)).not.toContain('ARCHIVE_ONLY')

    const progressArchive = describeProposalParams({
      actionKey: 'treatment',
      params: { encounter_no: 'ENC_1', rule_id: 'INPATIENT_PROGRESS_ARCHIVE_V1' }
    })
    expect(progressArchive.find((row) => row.label === '要做的事').value).toContain('并尝试归档')
    const discharge = describeProposalParams({
      actionKey: 'treatment',
      params: { encounter_no: 'ENC_1', rule_id: 'DISCHARGE_SUMMARY_V1' }
    })
    expect(discharge.find((row) => row.label === '要做的事').value).toBe('生成出院小结草稿')

    // 未知规则不暴露英文枚举，仅按可识别的 mode 转为中文兜底。
    const unknownRule = describeProposalParams({
      actionKey: 'treatment',
      params: { encounter_no: 'ENC_1', rule_id: 'FUTURE_RULE_V9', mode: 'ARCHIVE_ONLY' }
    })
    expect(unknownRule.find((row) => row.label === '要做的事').value).toBe('检查并办理归档')
    expect(JSON.stringify(unknownRule)).not.toContain('FUTURE_RULE_V9')

    // rule 缺失时按文书类型中文名展示。
    const fallbackDocType = describeProposalParams({
      actionKey: 'treatment',
      params: { encounter_no: 'ENC_1', doc_type: 'DISCHARGE_SUMMARY' }
    })
    expect(fallbackDocType.find((row) => row.label === '文书类型').value).toBe('出院小结')
  })

  it('generate：文书类型中文化、展示新建独立文书方式与补充要求，不展示内部枚举与 document_id', () => {
    const rows = describeProposalParams({
      actionKey: 'generate',
      params: {
        encounter_no: 'ENC_1',
        patient_id: 'P10001',
        doc_type: 'DAILY_PROGRESS_NOTE',
        create_new_document: true,
        clinician_notes: '补充今日体温变化与处理要点',
        document_id: 'DOC_SHOULD_NOT_SHOW'
      }
    })
    expect(rows).toEqual([
      { label: '患者编号', value: 'P10001' },
      { label: '住院号', value: 'ENC_1' },
      { label: '文书类型', value: '日常病程记录' },
      { label: '办理方式', value: '新建一份独立文书，不改动已有文书' },
      { label: '补充要求', value: '补充今日体温变化与处理要点' }
    ])
    const text = JSON.stringify(rows)
    expect(text).not.toContain('DAILY_PROGRESS_NOTE')
    expect(text).not.toContain('DOC_SHOULD_NOT_SHOW')
    expect(text).not.toContain('create_new_document')
  })

  it('quality / revise：展示文书类型与《标题》，不显示文书编号', () => {
    const qualityRows = describeProposalParams({
      actionKey: 'quality',
      params: {
        encounter_no: 'ENC_1',
        patient_id: 'P10001',
        document_id: 'DOC_9',
        doc_type: 'DAILY_PROGRESS_NOTE',
        title: '今日查房'
      }
    })
    expect(qualityRows).toEqual([
      { label: '患者编号', value: 'P10001' },
      { label: '住院号', value: 'ENC_1' },
      { label: '文书类型', value: '日常病程记录' },
      { label: '针对文书', value: '《今日查房》' }
    ])
    expect(JSON.stringify(qualityRows)).not.toContain('DOC_9')
    expect(JSON.stringify(qualityRows)).not.toContain('DAILY_PROGRESS_NOTE')

    const reviseRows = describeProposalParams({
      actionKey: 'revise',
      goal: '请根据最新查房情况修订文书',
      params: {
        encounter_no: 'ENC_1',
        patient_id: 'P10001',
        document_id: 'DOC_10',
        doc_type: 'DISCHARGE_SUMMARY',
        clinician_notes: '补充出院医嘱'
      }
    })
    expect(reviseRows).toEqual([
      { label: '患者编号', value: 'P10001' },
      { label: '住院号', value: 'ENC_1' },
      { label: '文书类型', value: '出院小结' },
      { label: '你的要求', value: '请根据最新查房情况修订文书' },
      { label: '补充要求', value: '补充出院医嘱' }
    ])
    expect(JSON.stringify(reviseRows)).not.toContain('DOC_10')

    const noTitleNoType = describeProposalParams({
      actionKey: 'quality',
      params: { encounter_no: 'ENC_1', document_id: 'DOC_11' }
    })
    expect(noTitleNoType).toEqual([
      { label: '住院号', value: 'ENC_1' },
      { label: '针对文书', value: '所选文书' }
    ])

    const unknownDocType = describeProposalParams({
      actionKey: 'generate',
      params: { encounter_no: 'ENC_1', doc_type: 'FUTURE_DOC_TYPE' }
    })
    expect(unknownDocType).toEqual([{ label: '住院号', value: 'ENC_1' }])
  })

  it('过滤空值、兼容 fallback 上下文，并忽略内部字段与重复信息', () => {
    expect(
      describeProposalParams({ actionKey: 'summary', params: {} }, { encounterNo: 'ENC_FALLBACK', patientId: 'P_FALLBACK' })
    ).toEqual([
      { label: '患者编号', value: 'P_FALLBACK' },
      { label: '住院号', value: 'ENC_FALLBACK' }
    ])
    expect(
      describeProposalParams({
        actionKey: 'summary',
        params: { encounter_no: '  ', patient_id: '', goal: '   ', input_json: {} }
      })
    ).toEqual([])
    const rows = describeProposalParams({
      actionKey: 'generate',
      goal: '你的要求只出现一次',
      params: {
        encounter_no: 'ENC_1',
        goal: '你的要求只出现一次',
        clinician_notes: '   ',
        capability_id: 'doctor.document.generate',
        risk_level: 'L1'
      }
    })
    expect(rows.filter((row) => row.label === '你的要求')).toHaveLength(1)
    expect(JSON.stringify(rows)).not.toContain('doctor.')
    expect(JSON.stringify(rows)).not.toContain('L1')
  })
})

describe('assistantChat 对话历史与错误提示', () => {
  it('buildChatHistory 只保留有效消息并截取最近 8 条', () => {
    const entries = [
      { type: 'proposal', proposal: { id: 'p1' } },
      { type: 'message', role: 'user', content: '第1条' },
      { type: 'message', role: 'assistant', content: '第2条' },
      { type: 'message', role: 'user', content: '   ' },
      { type: 'message', role: 'system', content: '系统消息' },
      { type: 'message', role: 'assistant', content: '' },
      { role: 'user', content: '第3条' },
      ...Array.from({ length: 8 }, (_, index) => ({
        type: 'message',
        role: index % 2 === 0 ? 'assistant' : 'user',
        content: `后续${index + 1}`
      }))
    ]

    const history = buildChatHistory(entries)
    expect(history).toHaveLength(8)
    expect(history[0]).toEqual({ role: 'assistant', content: '后续1' })
    expect(history[1]).toEqual({ role: 'user', content: '后续2' })
    expect(history[7]).toEqual({ role: 'user', content: '后续8' })
    for (const item of history) {
      expect(Object.keys(item).sort()).toEqual(['content', 'role'])
      expect(item.role === 'user' || item.role === 'assistant').toBe(true)
    }
    expect(buildChatHistory(entries, 2)).toEqual([
      { role: 'assistant', content: '后续7' },
      { role: 'user', content: '后续8' }
    ])
    expect(buildChatHistory(null)).toEqual([])
    expect(buildChatHistory([{ role: 'user', content: '  保留   ' }])).toEqual([
      { role: 'user', content: '保留' }
    ])
  })

  it('buildChatHistory 截断超长单条历史，避免超过后端 2000 字限制', () => {
    const longReply = '长'.repeat(2100)
    const history = buildChatHistory([
      { role: 'assistant', content: longReply },
      { role: 'user', content: `  ${'短'.repeat(10)}  ` }
    ])
    expect(Array.from(history[0].content)).toHaveLength(2000)
    expect(history[0].content).toBe('长'.repeat(2000))
    expect(history[1]).toEqual({ role: 'user', content: '短'.repeat(10) })

    const emojiReply = '😀'.repeat(2005)
    const emojiHistory = buildChatHistory([{ role: 'assistant', content: emojiReply }])
    expect(Array.from(emojiHistory[0].content)).toHaveLength(2000)
    expect(emojiHistory[0].content).toBe('😀'.repeat(2000))
  })

  it('assistantChatErrorText 返回中文友好提示，不暴露英文原始错误', () => {
    expect(assistantChatErrorText({ message: '请先填写住院号' }, '兜底')).toBe('请先填写住院号')
    expect(
      assistantChatErrorText({ message: 'AI 对话暂时不可用（upstream service unavailable）', code: 50001 }, '兜底')
    ).toBe('AI 对话暂时不可用')
    expect(assistantChatErrorText({ message: 'model is disabled' }, '兜底')).toBe('AI 模型未配置或已停用')
    expect(assistantChatErrorText({ message: 'assistant model is not configured' }, '兜底')).toBe('AI 模型未配置或已停用')
    expect(assistantChatErrorText({ code: 'QC_MODEL_DISABLED', message: 'model disabled' }, '兜底')).toBe(
      'AI 检查未配置或已停用'
    )

    const generic = assistantChatErrorText(new Error('upstream socket closed'), '兜底')
    expect(generic).toMatch(/[\u3400-\u9fff]/)
    expect(generic).not.toContain('upstream socket closed')

    expect(assistantChatErrorText(new Error('model timed out'), '兜底')).toBe('AI 模型响应超时，请稍后重试')
    expect(assistantChatErrorText(null, '兜底')).toBe('兜底')
    expect(assistantChatErrorText({}, '兜底')).toBe('兜底')
    expect(assistantChatErrorText({ code: 'MODEL_DISABLED' }, '兜底')).toBe('兜底')
  })

  it('assistantActionCopy 返回能力通俗文案副本，未知动作使用兜底文案', () => {
    const summary = assistantActionCopy('summary')
    expect(summary).toEqual({
      title: '汇总住院资料',
      description: '把住院期间的病历、医嘱、检查结果整理成一页，方便你快速了解病情',
      tag: '只查看，不会修改病历'
    })
    summary.title = '被修改'
    expect(assistantActionCopy('summary').title).toBe('汇总住院资料')
    expect(assistantActionCopy('quality').title).toBe('AI 检查文书')
    expect(assistantActionCopy('revise').title).toBe('AI 修订已签署文书')
    expect(assistantActionCopy('unknown')).toEqual({ title: 'AI 功能', description: '', tag: '' })
    expect(assistantActionCopy(null).title).toBe('AI 功能')
  })
})

describe('summarizeAgentTaskResult 任务结果中文化', () => {
  it('汇总住院资料：提取摘要文本与内容依据数量，兼容 JSON 字符串与对象', () => {
    expect(
      summarizeAgentTaskResult({
        task_kind: 'DOCTOR_INPATIENT_SUMMARY',
        result_status: 'CANDIDATE',
        result_json: JSON.stringify({
          summary: '患者住院资料摘要',
          citations: [{ id: 'EVID_1' }, { id: 'EVID_2' }, { id: 'EVID_3' }]
        })
      })
    ).toEqual({ text: '患者住院资料摘要', citationsCount: 3 })

    expect(
      summarizeAgentTaskResult({
        task_kind: 'DOCTOR_INPATIENT_SUMMARY',
        result_json: {
          output: JSON.stringify({ summary: '嵌套在 output 里的摘要' }),
          citations: [{}]
        }
      })
    ).toEqual({ text: '嵌套在 output 里的摘要', citationsCount: 1 })

    expect(
      summarizeAgentTaskResult({
        task_kind: 'DOCTOR_INPATIENT_SUMMARY',
        result_json: { output: '患者一般情况良好，继续观察。' }
      })
    ).toEqual({ text: '患者一般情况良好，继续观察。', citationsCount: 0 })

    expect(
      summarizeAgentTaskResult({
        task_kind: 'DOCTOR_INPATIENT_SUMMARY',
        result_json: { summary: '', content: '', message: '助手消息结果', title: '标题不应优先' }
      })
    ).toEqual({ text: '助手消息结果', citationsCount: 0 })

    expect(
      summarizeAgentTaskResult({
        task_kind: 'DOCTOR_INPATIENT_SUMMARY',
        result_json: { output: JSON.stringify({ text: 'output JSON 文本' }) }
      })
    ).toEqual({ text: 'output JSON 文本', citationsCount: 0 })
  })

  it('汇总住院资料结构缺失或异常时返回中文兜底，不抛错', () => {
    expect(summarizeAgentTaskResult(null)).toEqual({
      text: '处理已完成，请查看处理详情核对结果。',
      citationsCount: 0
    })
    expect(
      summarizeAgentTaskResult({ task_kind: 'DOCTOR_INPATIENT_SUMMARY', result_json: 'not-json' })
    ).toEqual({ text: '处理已完成，请查看处理详情核对结果。', citationsCount: 0 })
    expect(
      summarizeAgentTaskResult({
        task_kind: 'DOCTOR_INPATIENT_SUMMARY',
        result_json: { summary: '   ', output: { foo: 'bar' }, citations: 'bad' }
      })
    ).toEqual({ text: '处理已完成，请查看处理详情核对结果。', citationsCount: 0 })
    expect(
      summarizeAgentTaskResult({
        task_kind: 'DOCTOR_INPATIENT_SUMMARY',
        result_json: { output: '{"foo":"bar"}' }
      })
    ).toEqual({ text: '处理已完成，请查看处理详情核对结果。', citationsCount: 0 })
  })

  it('诊疗记录整理：生成文书、基础检查与归档受阻汇总为中文结果，不暴露技术词', () => {
    const task = {
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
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
        }),
        draft: true
      })
    }
    const result = summarizeAgentTaskResult(task)
    expect(result).toEqual({
      text: '已生成《日常病程记录 · 今日病程》草稿（第 2 版），基础检查未通过，待改问题 2 项，共发现 3 项问题，归档要求还没满足，已停下来等你处理',
      citationsCount: 0
    })
    for (const forbidden of [
      'doctor.treatment_record.generate',
      'doctor.inpatient.archive',
      'workflow_status',
      'HUMAN_ACTION_REQUIRED',
      'DOC_88',
      'QC_88',
      'unsigned discharge summary',
      'ARCHIVE_GATE_BLOCKED',
      'deterministic_status',
      'tool_results'
    ]) {
      expect(result.text).not.toContain(forbidden)
    }
  })

  it('诊疗记录整理：基础检查通过并归档成功，或仅归档成功时展示中文结果', () => {
    const completed = {
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      result_status: 'TOOL_WORKFLOW_COMPLETED',
      result_json: JSON.stringify({
        output: JSON.stringify({
          workflow_status: 'COMPLETED',
          tool_results: {
            'doctor.treatment_record.generate': {
              document: {
                document_id: 'DOC_99',
                doc_type: 'DISCHARGE_SUMMARY',
                current_version: 1,
                status: 'GENERATED'
              },
              quality_run: { run_id: 'QC_99', blocker_count: 0 }
            },
            'doctor.inpatient.archive': {
              archive: { archive_id: 'ARC_99', snapshot_version: 1, status: 'ARCHIVED' }
            }
          }
        })
      })
    }
    expect(summarizeAgentTaskResult(completed)).toEqual({
      text: '已生成《出院小结》草稿（第 1 版），基础检查通过，待改问题 0 项，已完成归档',
      citationsCount: 0
    })

    const archiveOnly = {
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      result_json: {
        output: JSON.stringify({
          workflow_status: 'COMPLETED',
          tool_results: {
            'doctor.inpatient.archive': { archive: { archive_id: 'ARC_1', status: 'ARCHIVED' } }
          }
        })
      }
    }
    expect(summarizeAgentTaskResult(archiveOnly)).toEqual({ text: '已完成归档', citationsCount: 0 })

    const archiveBlockedByCode = {
      task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
      error_code: 'ARCHIVE_GATE_BLOCKED',
      result_json: '{}'
    }
    expect(summarizeAgentTaskResult(archiveBlockedByCode).text).toBe('归档要求还没满足，已停下来等你处理')
  })

  it('诊疗记录整理结构缺失时回退结果状态文案或统一兜底', () => {
    expect(
      summarizeAgentTaskResult({
        task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
        result_status: 'TOOL_WORKFLOW_COMPLETED',
        result_json: '{}'
      }).text
    ).toBe('处理完成')
    expect(
      summarizeAgentTaskResult({
        task_kind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW',
        result_status: '',
        result_json: 'not-json'
      }).text
    ).toBe('处理已完成，请查看处理详情核对结果。')
  })
})
