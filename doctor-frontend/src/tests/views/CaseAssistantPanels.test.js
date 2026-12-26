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

describe('质控缺陷操作', () => {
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

  it('确定性缺陷不提供医生裁决，AI 缺陷才提供医生裁决', () => {
    const wrapper = mount(QualityDefectList, {
      props: {
        defects: [
          { ...baseDefect, defect_id: 'DEF_DET', source: 'DETERMINISTIC' },
          { ...baseDefect, defect_id: 'DEF_AI', source: 'AI', status: 'NEEDS_DOCTOR_DECISION' }
        ]
      },
      global: { plugins: [ElementPlus] }
    })

    const buttons = wrapper.findAll('button').map((button) => button.text())
    expect(buttons.filter((label) => label.includes('提交整改证据')).length).toBe(2)
    expect(buttons.filter((label) => label.includes('医生裁决')).length).toBe(1)
    expect(wrapper.text()).toContain('确定性规则缺陷：修正文书后重新质控')
  })

  it('已关闭的缺陷不显示操作按钮', () => {
    const wrapper = mount(QualityDefectList, {
      props: {
        defects: [
          { ...baseDefect, defect_id: 'DEF_DONE', source: 'AI', status: 'RESOLVED' }
        ]
      },
      global: { plugins: [ElementPlus] }
    })
    const buttons = wrapper.findAll('button').map((button) => button.text())
    expect(buttons.filter((label) => label.includes('提交整改证据')).length).toBe(0)
    expect(buttons.filter((label) => label.includes('医生裁决')).length).toBe(0)
    expect(wrapper.text()).toContain('已关闭')
  })
})
