import { describe, expect, it } from 'vitest'
import {
  findAssistantCapabilityAction,
  resolveAssistantCapabilityGroups
} from '@/utils/assistantCapabilities'

function cap(capabilityId, overrides = {}) {
  return {
    capability_id: capabilityId,
    capability_version: 1,
    enabled: true,
    unavailable_reason: '',
    ...overrides
  }
}

const ALL_ENABLED = [
  cap('doctor.inpatient_clinical.read'),
  cap('doctor.treatment_context.read'),
  cap('doctor.treatment_record.generate'),
  cap('doctor.inpatient.archive')
]

const AI_READY = {
  document_generation: { enabled: true, ready: true, reason: 'READY' },
  quality_ai: { enabled: true, ready: true, reason: 'READY' }
}

function flattenActions(groups) {
  return groups.flatMap((group) => group.actions)
}

function actionOf(groups, key) {
  const action = flattenActions(groups).find((item) => item.key === key)
  if (!action) throw new Error(`找不到能力：${key}`)
  return action
}

function allVisibleText(groups) {
  return [
    ...groups.flatMap((group) => [group.step, group.title, group.hint]),
    ...flattenActions(groups).flatMap((action) => [
      action.title,
      action.description,
      action.tag,
      action.reason,
      action.notice
    ])
  ].join('\n')
}

describe('assistantCapabilities 能力流程解析', () => {
  it('按流程顺序返回 6 个分组与固定文案，sign 为无行动卡片的人工说明节点', () => {
    const groups = resolveAssistantCapabilityGroups({
      capabilities: ALL_ENABLED,
      aiStatus: AI_READY
    })

    expect(groups.map((group) => group.key)).toEqual([
      'understand', 'draft', 'check', 'sign', 'revise', 'archive'
    ])
    expect(groups.map((group) => group.step)).toEqual([
      '先了解', '第 1 步', '第 2 步', '由你完成', '第 3 步', '第 4 步'
    ])
    expect(groups.map((group) => group.title)).toEqual([
      '先了解患者情况', '写草稿', '查文书', '核对、提交并签署', '改已签文书', '归档'
    ])
    expect(groups.map((group) => group.hint)).toEqual([
      '只看资料，不会改病历',
      '先让 AI 写草稿，内容都需要你核对',
      'AI 写出的初稿要先通过检查才能提交；检查出的问题由你决定怎么处理',
      'AI 不会替你签署；检查通过后由你本人核对、提交和签署',
      '已签署的文书需要修改时，让 AI 生成下一版修订稿，旧签名和旧版本保留',
      '归档要求全部满足才会办理；不满足时会停下来告诉你缺什么'
    ])
    expect(groups.map((group) => group.actions.map((action) => action.key))).toEqual([
      ['summary'],
      ['generate', 'treatment'],
      ['quality'],
      [],
      ['revise'],
      ['archive']
    ])

    const expectedCopy = {
      summary: {
        title: '汇总住院资料',
        description: '把住院期间的病历、医嘱、检查结果整理成一页，方便你快速了解病情',
        tag: '只查看，不会修改病历'
      },
      generate: {
        title: 'AI 写文书初稿',
        description: '选一种文书类型，AI 按模板和住院资料写一份初稿并保存为新版本；每个结论都附上可核对的依据',
        tag: '会生成草稿，需你核对'
      },
      treatment: {
        title: '整理诊疗记录',
        description: '读取病案、病历、医嘱和检查结果，帮你写一份诊疗记录草稿，并自动做基础检查',
        tag: '生成草稿并检查，不会自动生效'
      },
      quality: {
        title: 'AI 检查文书',
        description: '先查必填项和格式，再由 AI 查前后矛盾、时间逻辑等问题；发现的问题会列出来，由你决定修改还是忽略',
        tag: '基础规则 + AI 检查'
      },
      revise: {
        title: 'AI 修订已签署文书',
        description: '对已签署的文书，AI 会基于原内容生成下一版修订稿；修订稿需要重新检查、提交和签署',
        tag: '仅适用于已签署文书'
      },
      archive: {
        title: '检查并办理归档',
        description: '按归档要求检查签署和检查是否齐全，齐全才会归档；缺少什么会明确告诉你并等你处理',
        tag: '需满足归档要求'
      }
    }
    const actions = flattenActions(groups)
    expect(actions).toHaveLength(6)
    for (const action of actions) {
      expect(action).toEqual({
        key: action.key,
        ...expectedCopy[action.key],
        enabled: true,
        reason: '',
        notice: ''
      })
    }

    const text = allVisibleText(groups)
    for (const forbidden of ['doctor.', 'L0', 'L1', '风险等级', '能力编号', '治理', '版本 v']) {
      expect(text).not.toContain(forbidden)
    }
  })

  it('缺少能力目录时仅只读汇总、整理诊疗记录、归档不可用，其余能力保持可用', () => {
    const groups = resolveAssistantCapabilityGroups({ capabilities: [], aiStatus: null })
    expect(actionOf(groups, 'summary')).toMatchObject({ enabled: false, reason: '管理员尚未开放', notice: '' })
    expect(actionOf(groups, 'treatment')).toMatchObject({ enabled: false, reason: '管理员尚未开放' })
    expect(actionOf(groups, 'archive')).toMatchObject({ enabled: false, reason: '管理员尚未开放' })
    for (const key of ['generate', 'quality', 'revise']) {
      expect(actionOf(groups, key)).toMatchObject({ enabled: true, reason: '', notice: '' })
    }
  })

  it('按 capability_id 取最高版本，组合能力需要全部启用', () => {
    const groups = resolveAssistantCapabilityGroups({
      capabilities: [
        cap('doctor.inpatient_clinical.read'),
        cap('doctor.treatment_context.read'),
        cap('doctor.treatment_record.generate', {
          capability_version: 1,
          enabled: false,
          unavailable_reason: 'GOVERNANCE_PENDING'
        }),
        cap('doctor.treatment_record.generate', { capability_version: 2, enabled: true }),
        cap('doctor.inpatient.archive', { capability_version: 1, enabled: true }),
        cap('doctor.inpatient.archive', {
          capability_version: 2,
          enabled: false,
          unavailable_reason: 'CAPABILITY_DISABLED'
        })
      ],
      aiStatus: AI_READY
    })
    expect(actionOf(groups, 'summary')).toMatchObject({ enabled: true, reason: '' })
    expect(actionOf(groups, 'treatment')).toMatchObject({ enabled: true, reason: '' })
    expect(actionOf(groups, 'archive')).toMatchObject({ enabled: false, reason: '功能已停用' })
  })

  it('组合能力中任一缺失或禁用时取第一个不可用原因，不暴露原始原因码与技术版本号', () => {
    const readDisabled = resolveAssistantCapabilityGroups({
      capabilities: [
        cap('doctor.inpatient_clinical.read', { enabled: false, unavailable_reason: 'CAPABILITY_DISABLED' }),
        cap('doctor.treatment_context.read', { enabled: false, unavailable_reason: 'CAPABILITY_DISABLED' }),
        cap('doctor.inpatient.archive')
      ]
    })
    expect(actionOf(readDisabled, 'summary')).toMatchObject({ enabled: false, reason: '功能已停用' })
    expect(actionOf(readDisabled, 'treatment')).toMatchObject({ enabled: false, reason: '功能已停用' })
    expect(actionOf(readDisabled, 'archive')).toMatchObject({ enabled: false, reason: '功能已停用' })

    const missingRead = resolveAssistantCapabilityGroups({
      capabilities: [
        cap('doctor.treatment_record.generate'),
        cap('doctor.inpatient.archive')
      ]
    })
    expect(actionOf(missingRead, 'treatment')).toMatchObject({ enabled: false, reason: '管理员尚未开放' })
    expect(actionOf(missingRead, 'archive')).toMatchObject({ enabled: false, reason: '管理员尚未开放' })

    const missingGenerate = resolveAssistantCapabilityGroups({
      capabilities: [
        cap('doctor.treatment_context.read'),
        cap('doctor.inpatient.archive')
      ]
    })
    expect(actionOf(missingGenerate, 'treatment')).toMatchObject({ enabled: false, reason: '管理员尚未开放' })
    expect(actionOf(missingGenerate, 'archive')).toMatchObject({ enabled: true, reason: '' })

    const expired = resolveAssistantCapabilityGroups({
      capabilities: [
        cap('doctor.inpatient_clinical.read', {
          enabled: false,
          unavailable_reason: 'EFFECTIVE_WINDOW_ENDED'
        })
      ]
    })
    expect(actionOf(expired, 'summary')).toMatchObject({ enabled: false, reason: '已过有效期' })

    const superseded = resolveAssistantCapabilityGroups({
      capabilities: [
        cap('doctor.inpatient_clinical.read', {
          enabled: false,
          unavailable_reason: 'SUPERSEDED_BY_VERSION_3'
        })
      ]
    })
    const reason = actionOf(superseded, 'summary').reason
    expect(reason).toBe('已被新版本取代')
    expect(reason).not.toContain('版本 v')
    expect(reason).not.toContain('CAPABILITY_DISABLED')
    expect(reason).not.toContain('GOVERNANCE_PENDING')
  })

  it('aiStatus 未就绪时按规则禁用写稿/修订或提示检查能力，缺失时静默降级保持可用', () => {
    const generationDisabled = resolveAssistantCapabilityGroups({
      capabilities: ALL_ENABLED,
      aiStatus: {
        document_generation: { ready: false, reason: 'MODEL_ENABLED_FALSE' },
        quality_ai: { ready: true, reason: 'READY' }
      }
    })
    expect(actionOf(generationDisabled, 'generate')).toMatchObject({
      enabled: false,
      reason: '未配置或未启用'
    })
    expect(actionOf(generationDisabled, 'revise')).toMatchObject({
      enabled: false,
      reason: '未配置或未启用'
    })
    expect(actionOf(generationDisabled, 'quality')).toMatchObject({
      enabled: true,
      reason: '',
      notice: ''
    })

    const configIncomplete = resolveAssistantCapabilityGroups({
      capabilities: ALL_ENABLED,
      aiStatus: {
        document_generation: { ready: false, reason: 'MODEL_CONFIG_INCOMPLETE' }
      }
    })
    expect(actionOf(configIncomplete, 'generate')).toMatchObject({
      enabled: false,
      reason: '配置不完整'
    })
    expect(actionOf(configIncomplete, 'revise')).toMatchObject({
      enabled: false,
      reason: '配置不完整'
    })

    const reasonEmpty = resolveAssistantCapabilityGroups({
      capabilities: ALL_ENABLED,
      aiStatus: { document_generation: { ready: false, reason: '' } }
    })
    expect(actionOf(reasonEmpty, 'generate')).toMatchObject({
      enabled: false,
      reason: 'AI 写稿模型未就绪'
    })
    expect(actionOf(reasonEmpty, 'revise')).toMatchObject({
      enabled: false,
      reason: 'AI 写稿模型未就绪'
    })

    const reasonContradictory = resolveAssistantCapabilityGroups({
      capabilities: ALL_ENABLED,
      aiStatus: { document_generation: { ready: false, reason: 'READY' } }
    })
    expect(actionOf(reasonContradictory, 'generate')).toMatchObject({
      enabled: false,
      reason: 'AI 写稿模型未就绪'
    })

    const qualityNotReady = resolveAssistantCapabilityGroups({
      capabilities: ALL_ENABLED,
      aiStatus: {
        document_generation: { ready: true, reason: 'READY' },
        quality_ai: { ready: false, reason: 'MODEL_CONFIG_INCOMPLETE' }
      }
    })
    expect(actionOf(qualityNotReady, 'quality')).toMatchObject({
      enabled: true,
      reason: '',
      notice: 'AI 检查模型未就绪，本次只能做基础规则检查'
    })
    expect(actionOf(qualityNotReady, 'generate')).toMatchObject({ enabled: true, reason: '' })
    expect(actionOf(qualityNotReady, 'revise')).toMatchObject({ enabled: true, reason: '' })

    for (const aiStatus of [
      null,
      undefined,
      {},
      { document_generation: null, quality_ai: null },
      { document_generation: { enabled: true }, quality_ai: {} }
    ]) {
      const degraded = resolveAssistantCapabilityGroups({ capabilities: ALL_ENABLED, aiStatus })
      for (const action of flattenActions(degraded)) {
        expect(action.enabled).toBe(true)
        expect(action.reason).toBe('')
        expect(action.notice).toBe('')
      }
    }
  })

  it('findAssistantCapabilityAction 按 key 查找能力，找不到返回 null', () => {
    const groups = resolveAssistantCapabilityGroups({ capabilities: ALL_ENABLED, aiStatus: AI_READY })
    expect(findAssistantCapabilityAction(groups, 'treatment')?.title).toBe('整理诊疗记录')
    expect(findAssistantCapabilityAction(groups, 'archive')?.title).toBe('检查并办理归档')
    expect(findAssistantCapabilityAction(groups, 'unknown')).toBeNull()
    expect(findAssistantCapabilityAction(null, 'summary')).toBeNull()
  })
})
