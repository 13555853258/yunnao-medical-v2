import { describe, expect, it } from 'vitest'
import { examTaskDisplayName } from '@/features/exam-journey/task-display'

describe('检查项目展示名称', () => {
  it('演示任务没有目录名称时显示清楚的演示名称', () => {
    expect(examTaskDisplayName({ exam_name: '未配置检查项目', is_demo: true })).toBe('演示检查项目')
  })

  it('保留后端配置的项目名称', () => {
    expect(examTaskDisplayName({ exam_name: 'CT检查', is_demo: true })).toBe('CT检查')
  })
})
