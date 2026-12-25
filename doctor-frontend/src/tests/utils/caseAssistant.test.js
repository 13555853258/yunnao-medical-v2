import { describe, expect, it } from 'vitest'
import {
  REQUEST_ID_PATTERN,
  decodeBase64ToBytes,
  formatDateTime,
  formatRemaining,
  homepageFieldState,
  joinListInput,
  newRequestId,
  normalizePatientGender,
  needsPatientGenderNormalization,
  prettyJsonText,
  profileFieldRawText,
  profileFieldState,
  profileValueText,
  safeFileName,
  shortHash,
  splitListInput,
  toDate,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'

describe('病例助手字段状态语义', () => {
  it('明确为无时显示“明确无”', () => {
    expect(profileValueText({ allergies: [] }, { allergies: 'KNOWN_NONE' }, 'allergies')).toBe('明确无')
  })

  it('来源未提供不能显示为无过敏', () => {
    const text = profileValueText({ allergies: [] }, { allergies: 'NOT_PROVIDED' }, 'allergies')
    expect(text).toBe('来源未提供')
    expect(text).not.toContain('无过敏')
  })

  it('读取失败不能显示为无', () => {
    expect(profileValueText({ allergies: [] }, { allergies: 'IMPORT_FAILED' }, 'allergies')).toBe('读取失败')
  })

  it('没有字段状态且数组为空时显示“未记录”', () => {
    expect(profileValueText({ allergies: [] }, {}, 'allergies')).toBe('未记录')
  })

  it('有明确值时优先显示值', () => {
    expect(profileValueText({ allergies: ['青霉素'] }, { allergies: 'AVAILABLE' }, 'allergies')).toBe('青霉素')
    expect(profileValueText({ display_name: '张三' }, {}, 'display_name')).toBe('张三')
  })

  it('年龄 0 配合未提供状态显示“来源未提供”，不显示“0 岁”', () => {
    expect(profileValueText({ age: 0 }, { age: 'NOT_PROVIDED' }, 'age')).toBe('来源未提供')
    expect(profileValueText({ age: 42 }, { age: 'AVAILABLE' }, 'age')).toBe('42 岁')
  })

  it('空文本字段按字段状态显示', () => {
    expect(profileValueText({ past_history: '' }, { past_history: 'IMPORT_FAILED' }, 'past_history')).toBe('读取失败')
    expect(profileValueText({ past_history: '' }, { past_history: 'CONFLICT' }, 'past_history')).toBe('与来源存在差异，待确认')
  })

  it('字段状态和首页字段状态有中文标签', () => {
    expect(profileFieldState('AVAILABLE')).toBe('已提供')
    expect(profileFieldState('NOT_PROVIDED')).toBe('来源未提供')
    expect(homepageFieldState('NOT_CONNECTED')).toBe('未接入')
    expect(homepageFieldState('MANUAL_IMPORT')).toBe('人工导入')
  })
})

describe('导入候选原始字段展示', () => {
  it('解析 JSON 编码的数组和字符串', () => {
    expect(profileFieldRawText('["青霉素","头孢"]', 'allergies')).toBe('青霉素、头孢')
    expect(profileFieldRawText('"张三"', 'display_name')).toBe('张三')
    expect(profileFieldRawText('[]', 'allergies')).toBe('')
    expect(profileFieldRawText('""', 'display_name')).toBe('')
  })

  it('年龄 <= 0 视为未提供', () => {
    expect(profileFieldRawText('0', 'age')).toBe('')
    expect(profileFieldRawText('35', 'age')).toBe('35 岁')
  })

  it('非 JSON 文本原样返回', () => {
    expect(profileFieldRawText('既往体健', 'past_history')).toBe('既往体健')
  })
})

describe('格式化与通用工具', () => {
  it('formatRemaining 按秒显示，已完成和超时分开', () => {
    expect(formatRemaining(0, 'COMPLETED')).toBe('已完成')
    expect(formatRemaining(0, 'OVERDUE')).toBe('已超时')
    expect(formatRemaining(90, 'PENDING')).toBe('1 分钟')
    expect(formatRemaining(3660, 'PENDING')).toBe('1 小时 1 分')
    expect(formatRemaining(90000, 'PENDING')).toBe('1 天 1 小时')
    expect(formatRemaining(null, 'PENDING')).toBe('—')
  })

  it('formatDateTime 格式化本地时间并兼容毫秒字符串', () => {
    const ms = new Date(2026, 11, 24, 9, 5).getTime()
    expect(formatDateTime(ms)).toBe('2026-12-24 09:05')
    expect(formatDateTime(String(ms))).toBe('2026-12-24 09:05')
    // 0 与负数时间表示未设置（例如在院患者的出院时间），不能显示成 1970 年。
    expect(formatDateTime(0)).toBe('—')
    expect(formatDateTime('0')).toBe('—')
    expect(formatDateTime(null)).toBe('—')
  })

  it('患者性别使用后端代码展示，UNKNOWN 显示为未指定状态', () => {
    expect(profileValueText({ gender: 'MALE' }, { gender: 'AVAILABLE' }, 'gender')).toBe('男')
    expect(profileValueText({ gender: 'FEMALE' }, { gender: 'AVAILABLE' }, 'gender')).toBe('女')
    expect(profileValueText({ gender: 'UNKNOWN' }, { gender: 'NOT_PROVIDED' }, 'gender')).toBe('来源未提供')
    expect(profileValueText({ gender: 'UNKNOWN' }, {}, 'gender')).toBe('未记录')
  })

  it('兼容中文性别取值并识别需要规范化的历史写法', () => {
    expect(normalizePatientGender('男')).toBe('MALE')
    expect(normalizePatientGender('女')).toBe('FEMALE')
    expect(normalizePatientGender('男性')).toBe('MALE')
    expect(normalizePatientGender('其他')).toBe('OTHER')
    expect(normalizePatientGender('未知')).toBe('UNKNOWN')
    expect(normalizePatientGender('female')).toBe('FEMALE')
    expect(normalizePatientGender('')).toBe('')
    expect(normalizePatientGender('X')).toBe('')
    expect(needsPatientGenderNormalization('男')).toBe(true)
    expect(needsPatientGenderNormalization('女')).toBe(true)
    expect(needsPatientGenderNormalization('MALE')).toBe(false)
    expect(needsPatientGenderNormalization('female')).toBe(false)
    expect(needsPatientGenderNormalization('')).toBe(false)
    expect(profileValueText({ gender: '男' }, { gender: 'AVAILABLE' }, 'gender')).toBe('男')
    expect(profileValueText({ gender: '女' }, { gender: 'AVAILABLE' }, 'gender')).toBe('女')
  })

  it('toDate 处理纯数字字符串', () => {
    expect(toDate('1797984000000')?.getTime()).toBe(1797984000000)
    expect(toDate('not-a-date')).toBeNull()
  })

  it('列表输入拆分与合并', () => {
    expect(splitListInput('青霉素\n头孢，青霉素；阿司匹林')).toEqual(['青霉素', '头孢', '阿司匹林'])
    expect(splitListInput('')).toEqual([])
    expect(joinListInput(['青霉素', '头孢'])).toBe('青霉素\n头孢')
  })

  it('prettyJsonText 美化 JSON，解析失败原样返回', () => {
    expect(prettyJsonText('{"a":1}')).toBe('{\n  "a": 1\n}')
    expect(prettyJsonText('plain text')).toBe('plain text')
  })

  it('shortHash 与 safeFileName', () => {
    expect(shortHash('abcdef1234567890', 6)).toBe('abcdef…')
    expect(shortHash('short', 12)).toBe('short')
    expect(safeFileName('a/b:c?.pdf')).toBe('a_b_c_.pdf')
    expect(safeFileName('')).toBe('export.bin')
  })

  it('newRequestId 符合 X-Request-ID 规则', () => {
    const id = newRequestId()
    expect(id).toMatch(REQUEST_ID_PATTERN)
    expect(newRequestId()).not.toBe(id)
  })

  it('Base64 解码为字节', () => {
    const bytes = decodeBase64ToBytes(btoa('abc'))
    expect(Array.from(bytes)).toEqual([97, 98, 99])
    expect(decodeBase64ToBytes('').length).toBe(0)
  })

  it('后端英文错误映射为中文提示', () => {
    expect(translateCaseAssistantMessage('document version conflict', 40901)).toBe('文书版本已变化，请刷新后重试')
    // 40901 不再无条件覆盖为“版本变化”，床位不可用等业务消息优先命中。
    expect(translateCaseAssistantMessage('bed is unavailable', 40901)).toBe('所选床位已被占用或不可用，请刷新可用床位')
    expect(translateCaseAssistantMessage('only a discharged encounter can be archived', 40001)).toBe('只有已出院的住院周期才能归档')
    expect(translateCaseAssistantMessage('required signed document is missing: ADMISSION_RECORD', 40001)).toBe('缺少必需签署文书：入院记录')
    expect(translateCaseAssistantMessage('care source cannot handle this task kind', 40001)).toContain('不支持该任务类型')
    expect(translateCaseAssistantMessage('current document version has not passed quality control', 40001)).toContain('质控')
    expect(translateCaseAssistantMessage('确定性错误', 40001)).toBe('确定性错误')
    // 未收录的英文消息保留具体原因，不只显示泛化的参数错误。
    expect(translateCaseAssistantMessage('something unknown', 40901)).toBe('数据版本已变化，请刷新后重新确认（something unknown）')
  })
})
