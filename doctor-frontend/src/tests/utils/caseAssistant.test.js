import { describe, expect, it } from 'vitest'
import {
  ACTOR_ROLE_LABELS,
  AGENT_ERROR_CODE_LABELS,
  AGENT_RESULT_STATUS_LABELS,
  AGENT_RISK_LEVEL_LABELS,
  AGENT_TASK_KIND_LABELS,
  AGENT_UNAVAILABLE_REASON_LABELS,
  CONSULT_URGENCY_LABELS,
  DOCUMENT_STATUS_LABELS,
  DOC_TYPE_LABELS,
  OBSERVATION_CODE_LABELS,
  RECIPIENT_ROLE_LABELS,
  REQUEST_ID_PATTERN,
  actorRoleLabel,
  agentErrorCodeLabel,
  agentResultStatusLabel,
  agentRiskLevelLabel,
  agentTaskActionText,
  agentTaskKindLabel,
  agentTaskStateLabel,
  agentUnavailableReasonLabel,
  consultUrgencyLabel,
  decodeBase64ToBytes,
  formatDateTime,
  formatRemaining,
  homepageFieldState,
  joinListInput,
  newRequestId,
  normalizePatientGender,
  needsPatientGenderNormalization,
  notificationDetailRows,
  notificationDisplayTitle,
  notificationSeverityLabel,
  notificationSourceLabel,
  notificationStatusLabel,
  observationCodeLabel,
  prettyJsonText,
  profileFieldRawText,
  profileFieldState,
  profileValueText,
  recipientRoleLabel,
  safeFileName,
  shortHash,
  splitListInput,
  toDate,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'

describe('住院文书与病案首页标签', () => {
  it('病案首页类型与已确认状态有中文标签', () => {
    expect(DOC_TYPE_LABELS.HOMEPAGE).toBe('病案首页')
    expect(DOCUMENT_STATUS_LABELS.CONFIRMED).toBe('已确认')
  })

  it('门诊转住院桥接错误有中文翻译', () => {
    expect(translateCaseAssistantMessage('outpatient encounter must be signed before conversion')).toContain('门诊病历尚未签署')
  })
})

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
    expect(translateCaseAssistantMessage('only a discharged encounter can be archived', 40001)).toBe('只有已出院的住院记录才能归档')
    expect(translateCaseAssistantMessage('required signed document is missing: ADMISSION_RECORD', 40001)).toBe('缺少必需签署文书：入院记录')
    expect(translateCaseAssistantMessage('care source cannot handle this task kind', 40001)).toContain('不支持该任务类型')
    expect(translateCaseAssistantMessage('current document version has not passed quality control', 40001)).toContain('质控')
    expect(translateCaseAssistantMessage('确定性错误', 40001)).toBe('确定性错误')
    // 未收录的英文消息保留具体原因，不只显示泛化的参数错误。
    expect(translateCaseAssistantMessage('something unknown', 40901)).toBe('数据版本已变化，请刷新后重新确认（something unknown）')
  })
})

describe('医生通知展示转换', () => {
  it('接收人角色、严重程度与状态都有中文标签且不回显原始英文枚举', () => {
    expect(RECIPIENT_ROLE_LABELS).toMatchObject({
      DOCTOR: '医生',
      NURSE: '护士',
      STAFF: '院内工作人员',
      ADMIN: '管理员',
      SYSTEM: '系统',
      PHARMACIST: '药师',
      TECHNICIAN: '医技人员'
    })
    expect(recipientRoleLabel('DOCTOR')).toBe('医生')
    expect(recipientRoleLabel('nurse')).toBe('护士')
    expect(recipientRoleLabel('UNKNOWN_ROLE')).toBe('接收人')
    expect(recipientRoleLabel('')).toBe('接收人')
    expect(recipientRoleLabel(null)).toBe('接收人')

    expect(notificationSeverityLabel('CRITICAL')).toBe('紧急')
    expect(notificationSeverityLabel('HIGH')).toBe('高')
    expect(notificationSeverityLabel('WARNING')).toBe('警示')
    expect(notificationSeverityLabel('INFO')).toBe('提示')
    expect(notificationSeverityLabel('SOMETHING_NEW')).toBe('提示')
    expect(notificationStatusLabel('OPEN')).toBe('待确认')
    expect(notificationStatusLabel('ACKNOWLEDGED')).toBe('已确认')
    expect(notificationStatusLabel('CLOSED')).toBe('已关闭')
    expect(notificationStatusLabel('SOMETHING_NEW')).toBe('状态未知')
  })

  it('观察指标代码映射为中文名称，未知代码兜底为其他观察指标', () => {
    expect(OBSERVATION_CODE_LABELS.TEMPERATURE_C).toBe('体温')
    expect(observationCodeLabel('TEMPERATURE_C')).toBe('体温')
    expect(observationCodeLabel('HEART_RATE')).toBe('心率')
    expect(observationCodeLabel('PULSE')).toBe('脉搏')
    expect(observationCodeLabel('RESPIRATORY_RATE')).toBe('呼吸频率')
    expect(observationCodeLabel('SPO2')).toBe('血氧饱和度')
    expect(observationCodeLabel('SBP')).toBe('收缩压')
    expect(observationCodeLabel('DBP')).toBe('舒张压')
    expect(observationCodeLabel('URINE_OUTPUT')).toBe('尿量')
    expect(observationCodeLabel('WEIGHT')).toBe('体重')
    // 由 OBSERVATION_CODE_SUGGESTIONS 派生的其他指标也去掉单位后缀。
    expect(observationCodeLabel('PAIN_SCORE')).toBe('疼痛评分')
    expect(observationCodeLabel('GLUCOSE_MMOL_L')).toBe('血糖')
    expect(observationCodeLabel('DRAIN_OUTPUT')).toBe('引流量')
    expect(observationCodeLabel('CUSTOM_UNKNOWN_CODE')).toBe('其他观察指标')
    expect(observationCodeLabel('')).toBe('其他观察指标')
    expect(observationCodeLabel(undefined)).toBe('其他观察指标')
    expect(observationCodeLabel('pain_score')).toBe('疼痛评分')
  })

  it('会诊紧急程度使用中文标签', () => {
    expect(CONSULT_URGENCY_LABELS).toEqual({
      NORMAL: '普通',
      URGENT: '紧急',
      EMERGENT: '急危'
    })
    expect(consultUrgencyLabel('NORMAL')).toBe('普通')
    expect(consultUrgencyLabel('URGENT')).toBe('紧急')
    expect(consultUrgencyLabel('EMERGENT')).toBe('急危')
    expect(consultUrgencyLabel('urgent')).toBe('紧急')
    expect(consultUrgencyLabel('WHATEVER')).toBe('未说明')
    expect(consultUrgencyLabel('')).toBe('未说明')
  })

  it('通知标题按来源类型转换为医生可读的中文标题', () => {
    expect(notificationDisplayTitle({
      source_type: 'OBSERVATION',
      title: '异常观察结果: TEMPERATURE_C'
    })).toBe('异常观察结果：体温')
    expect(notificationDisplayTitle({
      source_type: 'OBSERVATION',
      title: '异常观察结果：UNKNOWN_CODE'
    })).toBe('异常观察结果：其他观察指标')
    expect(notificationDisplayTitle({
      source_type: 'OBSERVATION',
      title: 'ABNORMAL_OBSERVATION_ALERT'
    })).toBe('异常观察结果')
    expect(notificationDisplayTitle({ source_type: 'OBSERVATION', title: '' })).toBe('异常观察结果')
    expect(notificationDisplayTitle({ source_type: 'OBSERVATION', title: '异常观察结果' })).toBe('异常观察结果')

    expect(notificationDisplayTitle({
      source_type: 'CRITICAL_VALUE',
      title: '危急结果待确认: 肌钙蛋白危急值'
    })).toBe('危急结果待确认：肌钙蛋白危急值')
    expect(notificationDisplayTitle({
      source_type: 'CRITICAL_VALUE',
      title: '危急值：血钾 6.8 mmol/L'
    })).toBe('危急值：血钾 6.8 mmol/L')
    expect(notificationDisplayTitle({ source_type: 'CRITICAL_VALUE', title: 'CRITICAL_VALUE_ALERT' })).toBe('危急值待确认')
    expect(notificationDisplayTitle({ source_type: 'CRITICAL_VALUE', title: '' })).toBe('危急值待确认')

    expect(notificationDisplayTitle({ source_type: 'CONSULTATION', title: 'CONSULT_TIMEOUT' })).toBe('会诊响应超时，请立即处理')
    expect(notificationDisplayTitle({ source_type: 'CONSULTATION', title: '' })).toBe('会诊响应超时，请立即处理')
    expect(notificationDisplayTitle({
      source_type: 'CONSULTATION',
      title: '会诊响应超时，请立即处理'
    })).toBe('会诊响应超时，请立即处理')

    expect(notificationDisplayTitle({ source_type: 'ADVERSE_EVENT', title: 'TRANSFUSION_REACTION' })).toBe('疑似输血反应待处理')
    expect(notificationDisplayTitle({ source_type: 'ADVERSE_EVENT', title: '' })).toBe('疑似输血反应待处理')
    expect(notificationDisplayTitle({ source_type: 'ADVERSE_EVENT', title: '疑似输血反应待处理' })).toBe('疑似输血反应待处理')

    expect(notificationDisplayTitle({ source_type: 'UNKNOWN', title: 'SYSTEM_ALERT' })).toBe('系统通知')
    expect(notificationDisplayTitle({ source_type: 'UNKNOWN', title: '系统维护提醒' })).toBe('系统维护提醒')
    expect(notificationDisplayTitle(null)).toBe('系统通知')
  })

  it('通知详情行按来源类型输出结构化中文信息，并忽略内部编号与未知字段', () => {
    expect(notificationDetailRows({
      source_type: 'OBSERVATION',
      data_json: JSON.stringify({
        category: 'VITAL_SIGNS',
        code: 'TEMPERATURE_C',
        unit: '℃',
        risk_level: 'HIGH'
      })
    })).toEqual([
      { label: '观察分类', value: '生命体征' },
      { label: '观察指标', value: '体温' },
      { label: '风险等级', value: '高风险' },
      { label: '单位', value: '℃' }
    ])

    // data_json 直接为对象时同样可用；缺失字段使用中文兜底。
    expect(notificationDetailRows({
      source_type: 'OBSERVATION',
      data_json: { code: 'CUSTOM_CODE', risk_level: 'UNKNOWN' }
    })).toEqual([
      { label: '观察分类', value: '其他' },
      { label: '观察指标', value: '其他观察指标' },
      { label: '风险等级', value: '未分级' }
    ])

    const dueMs = new Date(2026, 11, 24, 9, 5).getTime()
    expect(notificationDetailRows({
      source_type: 'CONSULTATION',
      data_json: JSON.stringify({
        target_department: '心血管内科',
        urgency: 'URGENT',
        expected_due_at_ms: dueMs
      })
    })).toEqual([
      { label: '目标科室', value: '心血管内科' },
      { label: '紧急程度', value: '紧急' },
      { label: '应完成时间', value: '2026-12-24 09:05' }
    ])
    expect(notificationDetailRows({
      source_type: 'CONSULTATION',
      data_json: JSON.stringify({
        target_department: '呼吸内科',
        urgency: 'UNKNOWN_KIND',
        expected_due_at_ms: 0
      })
    })).toEqual([
      { label: '目标科室', value: '呼吸内科' },
      { label: '紧急程度', value: '未说明' }
    ])

    expect(notificationDetailRows({
      source_type: 'CRITICAL_VALUE',
      data_json: JSON.stringify({
        result_id: 'RES_1',
        critical_record_id: 'CRIT_1',
        summary: '血钾 6.8 mmol/L'
      })
    })).toEqual([{ label: '结果摘要', value: '血钾 6.8 mmol/L' }])
    expect(notificationDetailRows({
      source_type: 'ADVERSE_EVENT',
      data_json: JSON.stringify({
        request_record_id: 'REQ_1',
        description: '寒战、发热'
      })
    })).toEqual([{ label: '反应描述', value: '寒战、发热' }])
  })

  it('通知详情行对空对象、非法 JSON、未知来源与缺失字段安全返回空数组', () => {
    for (const sourceType of ['OBSERVATION', 'CONSULTATION', 'CRITICAL_VALUE', 'ADVERSE_EVENT']) {
      expect(notificationDetailRows({ source_type: sourceType, data_json: '{}' })).toEqual([])
      expect(notificationDetailRows({ source_type: sourceType, data_json: '{bad json' })).toEqual([])
      expect(notificationDetailRows({ source_type: sourceType, data_json: '' })).toEqual([])
      expect(notificationDetailRows({ source_type: sourceType })).toEqual([])
    }
    expect(notificationDetailRows({
      source_type: 'CRITICAL_VALUE',
      data_json: JSON.stringify({ result_id: 'RES_1', critical_record_id: 'CRIT_1' })
    })).toEqual([])
    expect(notificationDetailRows({
      source_type: 'ADVERSE_EVENT',
      data_json: JSON.stringify({ request_record_id: 'REQ_1' })
    })).toEqual([])
    expect(notificationDetailRows({
      source_type: 'UNKNOWN',
      data_json: JSON.stringify({ summary: '不会展示' })
    })).toEqual([])
    expect(notificationDetailRows(null)).toEqual([])
  })

  it('通知来源标签兼容行对象与类型字符串，未知类型兜底为系统通知', () => {
    expect(notificationSourceLabel({ source_type: 'OBSERVATION' })).toBe('病情观察')
    expect(notificationSourceLabel({ source_type: 'CONSULTATION' })).toBe('会诊')
    expect(notificationSourceLabel({ source_type: 'CRITICAL_VALUE' })).toBe('危急值')
    expect(notificationSourceLabel({ source_type: 'ADVERSE_EVENT' })).toBe('不良事件')
    expect(notificationSourceLabel('OBSERVATION')).toBe('病情观察')
    expect(notificationSourceLabel('UNKNOWN_SOURCE')).toBe('系统通知')
    expect(notificationSourceLabel({ source_type: '' })).toBe('系统通知')
    expect(notificationSourceLabel(null)).toBe('系统通知')
  })
})

describe('智能体任务展示转换', () => {
  it('风险等级、任务类型、状态与操作动作都有中文映射和兜底', () => {
    expect(AGENT_RISK_LEVEL_LABELS).toEqual({
      L0: '只查看，不修改病历',
      L1: '低风险',
      L2: '中风险',
      L3: '高风险'
    })
    expect(agentRiskLevelLabel('L0')).toBe('只查看，不修改病历')
    expect(agentRiskLevelLabel('L1')).toBe('低风险')
    expect(agentRiskLevelLabel('L2')).toBe('中风险')
    expect(agentRiskLevelLabel('L3')).toBe('高风险')
    expect(agentRiskLevelLabel('L9')).toBe('风险等级未说明')
    expect(agentRiskLevelLabel('')).toBe('风险等级未说明')
    expect(agentRiskLevelLabel(null)).toBe('风险等级未说明')

    expect(AGENT_TASK_KIND_LABELS.DOCTOR_INPATIENT_SUMMARY).toBe('汇总住院资料')
    expect(agentTaskKindLabel('DOCTOR_INPATIENT_SUMMARY')).toBe('汇总住院资料')
    expect(agentTaskKindLabel('DOCTOR_DOCUMENT_DRAFT')).toBe('试写文字（不保存）')
    expect(agentTaskKindLabel('DOCTOR_DOCUMENT_DRAFT_SAVE')).toBe('保存带来源的病历初稿')
    expect(agentTaskKindLabel('UNKNOWN_KIND')).toBe('病历助手任务')
    expect(agentTaskKindLabel('')).toBe('病历助手任务')

    expect(agentTaskStateLabel('CREATED')).toBe('已提交，等待处理')
    expect(agentTaskStateLabel('RUNNING')).toBe('AI 正在处理')
    expect(agentTaskStateLabel('WAITING_HUMAN')).toBe('等待医生确认')
    expect(agentTaskStateLabel('COMPLETED')).toBe('已完成')
    expect(agentTaskStateLabel('FAILED')).toBe('处理失败')
    expect(agentTaskStateLabel('HUMAN_TAKEOVER')).toBe('已转为手动处理')
    expect(agentTaskStateLabel('WHATEVER')).toBe('状态未知')
    expect(agentTaskStateLabel('')).toBe('状态未知')

    expect(agentTaskActionText('HUMAN_TAKEOVER')).toBe('转为我手动处理')
    expect(agentTaskActionText('MANUAL_TAKEOVER')).toBe('转为我手动处理')
    expect(agentTaskActionText('TAKE_OVER')).toBe('转为我手动处理')
    expect(agentTaskActionText('STOP')).toBe('停止处理')
    expect(agentTaskActionText('')).toBe('')
    expect(agentTaskActionText('SOMETHING_ELSE')).toBe('任务操作')
  })

  it('结果状态映射为中文，空值显示破折号，未知值不回显英文枚举', () => {
    expect(AGENT_RESULT_STATUS_LABELS).toMatchObject({
      CANDIDATE: '初稿待你确认',
      AUTHORITATIVE_SOURCE: '已根据住院资料生成（待你核对）',
      AUTHORITATIVE_READBACK: '已保存并核对无误',
      AUTHORITATIVE_READ_ONLY: '只查看完成',
      TOOL_PLAN_EXECUTING: '正在读取资料',
      DRAFT_GENERATED_REQUIRES_HUMAN_REVIEW: '初稿已生成（待你核对）',
      TOOL_WORKFLOW_COMPLETED: '处理完成'
    })
    expect(agentResultStatusLabel('CANDIDATE')).toBe('初稿待你确认')
    expect(agentResultStatusLabel('AUTHORITATIVE_SOURCE')).toBe('已根据住院资料生成（待你核对）')
    expect(agentResultStatusLabel('AUTHORITATIVE_SOURCE')).not.toContain('已写入正式记录')
    expect(agentResultStatusLabel('AUTHORITATIVE_READBACK')).toBe('已保存并核对无误')
    expect(agentResultStatusLabel('AUTHORITATIVE_READ_ONLY')).toBe('只查看完成')
    expect(agentResultStatusLabel('TOOL_PLAN_EXECUTING')).toBe('正在读取资料')
    expect(agentResultStatusLabel('DRAFT_GENERATED_REQUIRES_HUMAN_REVIEW')).toBe('初稿已生成（待你核对）')
    expect(agentResultStatusLabel('TOOL_WORKFLOW_COMPLETED')).toBe('处理完成')
    expect(agentResultStatusLabel('UNKNOWN_RESULT_STATUS')).toBe('其他状态')
    expect(agentResultStatusLabel('')).toBe('—')
    expect(agentResultStatusLabel(null)).toBe('—')
  })

  it('能力不可用原因覆盖治理、生效期、停用与版本取代', () => {
    expect(AGENT_UNAVAILABLE_REASON_LABELS).toMatchObject({
      GOVERNANCE_PENDING: '管理员尚未开放',
      GOVERNANCE_APPROVAL_REQUIRED: '管理员尚未开放',
      NOT_YET_EFFECTIVE: '尚未开放',
      EFFECTIVE_WINDOW_ENDED: '已过有效期',
      CAPABILITY_DISABLED: '功能已停用'
    })
    expect(agentUnavailableReasonLabel('GOVERNANCE_PENDING')).toBe('管理员尚未开放')
    expect(agentUnavailableReasonLabel('GOVERNANCE_APPROVAL_REQUIRED')).toBe('管理员尚未开放')
    expect(agentUnavailableReasonLabel('NOT_YET_EFFECTIVE')).toBe('尚未开放')
    expect(agentUnavailableReasonLabel('EFFECTIVE_WINDOW_ENDED')).toBe('已过有效期')
    expect(agentUnavailableReasonLabel('CAPABILITY_DISABLED')).toBe('功能已停用')
    expect(agentUnavailableReasonLabel('SUPERSEDED_BY_VERSION_2')).toBe('已被新版本 v2 取代')
    expect(agentUnavailableReasonLabel('SUPERSEDED_BY_VERSION_12')).toBe('已被新版本 v12 取代')
    expect(agentUnavailableReasonLabel('SOMETHING_UNKNOWN')).toBe('暂不可用')
    expect(agentUnavailableReasonLabel('')).toBe('')
    expect(agentUnavailableReasonLabel(null)).toBe('')
  })

  it('任务错误码映射为中文说明，未知错误码不回显原始代码', () => {
    expect(AGENT_ERROR_CODE_LABELS).toMatchObject({
      NON_AUTHORITATIVE_RESULT: '结果尚未确认为正式记录',
      TASK_KIND_NOT_AVAILABLE: '该功能暂不可用',
      L3_REVIEW_APPROVED_AWAITING_HUMAN_CONFIRMATION: '高风险操作已审核，等待你确认'
    })
    expect(agentErrorCodeLabel('NON_AUTHORITATIVE_RESULT')).toBe('结果尚未确认为正式记录')
    expect(agentErrorCodeLabel('TASK_KIND_NOT_AVAILABLE')).toBe('该功能暂不可用')
    expect(agentErrorCodeLabel('L3_REVIEW_APPROVED_AWAITING_HUMAN_CONFIRMATION')).toBe('高风险操作已审核，等待你确认')
    expect(agentErrorCodeLabel('NON_AUTHORITATIVE_RESULT_AFTER_PRIOR_FACTS')).toBe('结果尚未确认为正式记录（已有正式操作完成）')
    expect(agentErrorCodeLabel('ARCHIVE_GATE_BLOCKED')).toBe('暂不能归档，初稿待你核对')
    expect(agentErrorCodeLabel('EMERGENCY_STOPPED_TASK')).toBe('处理已紧急停止')
    expect(agentErrorCodeLabel('AUTHORIZATION_SOMETHING')).toBe('授权状态异常')
    expect(agentErrorCodeLabel('COMPLETELY_UNKNOWN')).toBe('处理失败')
    expect(agentErrorCodeLabel('')).toBe('')
    expect(agentErrorCodeLabel(null)).toBe('')

    // 后端诊疗记录工作流与委托错误码均有中文说明，未知同前缀错误码走通用兜底。
    expect(agentErrorCodeLabel('TREATMENT_TOOL_UNAVAILABLE')).toBe('诊疗记录工具暂不可用，请稍后重试')
    expect(agentErrorCodeLabel('TREATMENT_RECORD_FAILED')).toBe('诊疗记录写入失败')
    expect(agentErrorCodeLabel('TREATMENT_RECORD_RETRYABLE')).toBe('诊疗记录写入失败，可稍后重试')
    expect(agentErrorCodeLabel('TREATMENT_ARCHIVE_NON_AUTHORITATIVE')).toBe('归档结果尚未确认为正式记录')
    expect(agentErrorCodeLabel('TREATMENT_TOOL_NON_AUTHORITATIVE')).toBe('处理结果尚未确认为正式记录')
    expect(agentErrorCodeLabel('TREATMENT_TOOL_FAILED')).toBe('诊疗记录工具执行失败')
    expect(agentErrorCodeLabel('TREATMENT_CONTEXT_FAILED')).toBe('诊疗资料读取失败，请稍后重试')
    expect(agentErrorCodeLabel('DELEGATION_EXPIRED')).toBe('这次处理的授权已过期，请重新发起')
    expect(agentErrorCodeLabel('DELEGATION_SOMETHING')).toBe('处理授权状态异常')
    expect(agentErrorCodeLabel('TREATMENT_SOMETHING_NEW')).toBe('诊疗记录处理失败')
  })

  it('模型未配置与无权访问错误有中文兜底，不暴露原始英文', () => {
    expect(translateCaseAssistantMessage('forbidden', 40301)).toBe('当前账号无权执行此操作，请联系管理员或切换有权限的账号')
    expect(translateCaseAssistantMessage('', 40301)).toBe('当前账号无权执行此操作，请联系管理员或切换有权限的账号')
    expect(translateCaseAssistantMessage('document model is disabled or not configured')).toContain('AI 文书生成模型未配置或已停用')
    expect(translateCaseAssistantMessage('document model is disabled')).toContain('AI 文书生成模型')
    expect(translateCaseAssistantMessage('quality model is disabled or not configured')).toContain('AI 检查未配置或已停用')
    expect(translateCaseAssistantMessage('quality model is disabled')).toContain('AI 检查未配置或已停用')
    expect(translateCaseAssistantMessage('document model timed out')).toContain('响应超时')
    expect(translateCaseAssistantMessage('document model rate limited the request')).toContain('请求过于频繁')
    expect(translateCaseAssistantMessage('document model failed')).toContain('AI 文书生成模型处理失败')
    expect(translateCaseAssistantMessage('quality model failed')).toContain('AI 检查处理失败')
    expect(translateCaseAssistantMessage('quality model rate limited the request')).toContain('AI 检查请求过于频繁')
    expect(translateCaseAssistantMessage('quality model timed out')).toContain('AI 检查响应超时')
    expect(translateCaseAssistantMessage('quality model output failed schema validation')).toContain('AI 检查结果未通过格式校验')
    expect(translateCaseAssistantMessage('Quality Model Timed Out')).toContain('AI 检查响应超时')
  })

  it('操作人角色映射为中文，未知角色兜底为操作人', () => {
    expect(ACTOR_ROLE_LABELS.DOCTOR).toBe(RECIPIENT_ROLE_LABELS.DOCTOR)
    expect(ACTOR_ROLE_LABELS.AGENT).toBe('AI 助手')
    expect(actorRoleLabel('DOCTOR')).toBe('医生')
    expect(actorRoleLabel('AGENT')).toBe('AI 助手')
    expect(actorRoleLabel('NURSE')).toBe('护士')
    expect(actorRoleLabel('ADMIN')).toBe('管理员')
    expect(actorRoleLabel('ROBOT')).toBe('操作人')
    expect(actorRoleLabel('')).toBe('操作人')
    expect(actorRoleLabel(null)).toBe('操作人')
  })
})
