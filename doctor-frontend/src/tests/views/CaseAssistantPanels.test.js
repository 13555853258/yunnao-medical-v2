import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import CaseProfilePanel from '@/views/case-assistant/components/CaseProfilePanel.vue'
import QualityDefectList from '@/views/case-assistant/components/QualityDefectList.vue'

describe('病案资料展示', () => {
  it('空值结合字段状态展示，不把未知显示成无过敏', () => {
    const wrapper = mount(CaseProfilePanel, {
      props: {
        caseData: {
          case_no: 'CASE_1',
          patient_id: 'P10001',
          profile: {
            display_name: '张三',
            allergies: [],
            chronic_diseases: [],
            age: 0,
            past_history: ''
          },
          field_states: {
            allergies: 'NOT_PROVIDED',
            chronic_diseases: 'KNOWN_NONE',
            age: 'IMPORT_FAILED',
            past_history: 'NOT_PROVIDED'
          }
        }
      },
      global: { plugins: [ElementPlus] }
    })

    const text = wrapper.text()
    expect(text).toContain('张三')
    expect(text).toContain('来源未提供')
    expect(text).toContain('明确无')
    expect(text).toContain('读取失败')
    expect(text).not.toContain('0 岁')
    expect(text).not.toContain('无过敏')
  })
})

describe('文书检查问题操作', () => {
  const baseDefect = {
    defect_id: 'DEF_1',
    rule_code: 'R1',
    rule_version: 1,
    severity: 'BLOCKER',
    blocking: true,
    category: 'COMPLETENESS',
    location: 'missing',
    message: '缺少必填内容',
    suggestion: '补充主诉',
    status: 'OPEN',
    created_at_ms: 1700000000000
  }

  function mountDefects(defects) {
    return mount(QualityDefectList, {
      props: { defects },
      global: { plugins: [ElementPlus] }
    })
  }

  function buttonTexts(wrapper) {
    return wrapper.findAll('button').map((button) => button.text().trim())
  }

  it('确定性缺陷不显示任何处理按钮，并提示必须修改文书后重新检查', () => {
    const wrapper = mountDefects([
      { ...baseDefect, defect_id: 'DEF_DET', source: 'DETERMINISTIC' },
      { ...baseDefect, defect_id: 'DEF_DET_OPT', source: 'DETERMINISTIC', blocking: false, severity: 'WARNING' }
    ])

    const texts = buttonTexts(wrapper)
    expect(texts.some((text) => text.includes('提交修改说明'))).toBe(false)
    expect(texts.some((text) => text.includes('医生确认'))).toBe(false)
    expect(texts.some((text) => text.includes('忽略'))).toBe(false)
    expect(texts.some((text) => text.includes('确认解决'))).toBe(false)
    expect(wrapper.text()).toContain('需修改文书（阻断提交）')
    expect(wrapper.text()).toContain('基础规则问题：请修改上方文书正文并保存新版本，系统会重新检查并自动关闭；提交说明或确认不能跳过此步骤。')
    expect(wrapper.text()).toContain('建议修改（不影响提交）')
    expect(wrapper.text()).toContain('基础规则提示（可选修改）')
  })

  it('AI 非阻断建议也显示忽略误报与确认解决两个按钮，并标为不影响提交', () => {
    const wrapper = mountDefects([
      {
        ...baseDefect,
        defect_id: 'DEF_AI_WARN',
        source: 'AI',
        blocking: false,
        severity: 'WARNING',
        status: 'NEEDS_DOCTOR_DECISION'
      }
    ])

    const texts = buttonTexts(wrapper).filter((text) => text && text !== '?')
    expect(texts).toEqual(['AI 误报，忽略此条', '已修改，确认解决'])
    expect(wrapper.text()).toContain('AI 建议（不影响提交）')
    expect(wrapper.text()).not.toContain('AI 建议（仅供参考，不影响提交）')
    expect(wrapper.text()).not.toContain('必须先改（阻断提交）')
    expect(wrapper.text()).not.toContain('待医生确认')
    const actionsText = wrapper.find('.ca-inline-actions').text()
    expect(actionsText).toContain('AI 误报，忽略此条')
    expect(actionsText).toContain('已修改，确认解决')
  })

  it('已提交说明的非阻断 AI 缺陷仍显示两个处理按钮并提示待确认解决', () => {
    const wrapper = mountDefects([
      {
        ...baseDefect,
        defect_id: 'DEF_AI_WARN_SUBMITTED',
        source: 'AI',
        blocking: false,
        severity: 'WARNING',
        status: 'REMEDIATION_SUBMITTED'
      }
    ])

    const texts = buttonTexts(wrapper).filter((text) => text && text !== '?')
    expect(texts).toEqual(['AI 误报，忽略此条', '已修改，确认解决'])
    expect(wrapper.text()).toContain('已提交说明，待确认解决')
    expect(wrapper.text()).not.toContain('已提交说明，待确认解决（阻断提交）')
    expect(wrapper.text()).not.toContain('AI 建议（不影响提交）')
    expect(wrapper.text()).not.toContain('必须先改（阻断提交）')
  })

  it('AI 阻断缺陷只显示忽略误报与确认解决两个按钮', () => {
    const wrapper = mountDefects([
      {
        ...baseDefect,
        defect_id: 'DEF_AI_BLOCK',
        source: 'AI',
        blocking: true,
        status: 'OPEN'
      }
    ])

    const texts = buttonTexts(wrapper).filter((text) => text && text !== '?')
    expect(texts).toEqual(['AI 误报，忽略此条', '已修改，确认解决'])
    expect(wrapper.text()).toContain('需你判断（阻断提交）')
    expect(wrapper.text()).toContain('必须先改（阻断提交）')
    expect(wrapper.text()).not.toContain('提交修改说明')
    expect(wrapper.text()).not.toContain('医生确认')
  })

  it('已提交说明的历史 AI 阻断问题仍可使用两个处理按钮', () => {
    const wrapper = mountDefects([
      {
        ...baseDefect,
        defect_id: 'DEF_AI_SUBMITTED',
        source: 'AI',
        blocking: true,
        status: 'REMEDIATION_SUBMITTED'
      }
    ])

    const texts = buttonTexts(wrapper).filter((text) => text && text !== '?')
    expect(texts).toEqual(['AI 误报，忽略此条', '已修改，确认解决'])
    expect(wrapper.text()).toContain('已提交说明，待确认解决（阻断提交）')
  })

  it('已关闭的问题不显示处理按钮', () => {
    const wrapper = mountDefects([
      { ...baseDefect, defect_id: 'DEF_DONE', source: 'AI', status: 'RESOLVED' },
      { ...baseDefect, defect_id: 'DEF_IGNORED', source: 'AI', status: 'DISMISSED' },
      { ...baseDefect, defect_id: 'DEF_WAIVED', source: 'AI', status: 'WAIVED' }
    ])
    const texts = buttonTexts(wrapper).filter((text) => text && text !== '?')
    expect(texts).toHaveLength(0)
    expect(wrapper.findAll('.defect-item')).toHaveLength(3)
    expect(wrapper.text()).toContain('已关闭')
  })
})
