import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/caseAssistantGateway', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    gatewayRequest: vi.fn().mockResolvedValue({})
  }
})

import { gatewayRequest, buildQuery as realBuildQuery } from '@/api/caseAssistantGateway'
import {
  acceptCaseImport,
  admitPreAdmission,
  cancelPreAdmission,
  createPreAdmission,
  listPreAdmissions,
  reservePreAdmissionBed,
  confirmIcdMapping,
  createCaseImport,
  createDocumentDraft,
  createDocumentGenerationTask,
  createQualityRun,
  createExportTask,
  discardCaseImport,
  getAssistantAiStatus,
  getDoctorMe,
  getExportContent,
  getStatisticsCsv,
  listCases,
  listDocumentQualityRuns,
  listQualityDefects,
  normalizeLegacyCaseGender,
  searchArchives,
  deleteDocumentDraft,
  signDocument,
  submitDocument,
  updateDocumentVersion,
  updateEncounter,
  updateHomepage,
  doctorLogin
} from '@/api/caseAssistant'

describe('caseAssistant API 层路径与参数', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    gatewayRequest.mockResolvedValue({})
  })

  it('登录不携带已有令牌且请求 /auth/doctor/login', async () => {
    await doctorLogin({ username: 'doc_zhang', password: '123456' })
    expect(gatewayRequest).toHaveBeenCalledWith('/auth/doctor/login', {
      method: 'POST',
      auth: false,
      data: { username: 'doc_zhang', password: '123456' }
    })
    expect(realBuildQuery({ limit: 20, offset: 0 })).toBe('?limit=20&offset=0')
  })

  it('本人资料接口使用 /doctor/me', async () => {
    await getDoctorMe()
    expect(gatewayRequest).toHaveBeenCalledWith('/doctor/me')
  })

  it('AI 能力状态接口使用 /medical-record-assistant/ai-status 并返回 data', async () => {
    const status = {
      document_generation: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE' },
      quality_ai: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE' }
    }
    gatewayRequest.mockResolvedValueOnce(status)
    await expect(getAssistantAiStatus()).resolves.toEqual(status)
    expect(gatewayRequest).toHaveBeenCalledWith('/medical-record-assistant/ai-status')

    gatewayRequest.mockResolvedValueOnce(undefined)
    await expect(getAssistantAiStatus()).resolves.toBeNull()
  })

  it('编辑住院信息即使 nursing_level 为空字符串也保留在 PATCH 载荷中防后端清空', async () => {
    await updateEncounter('ENC_1', {
      expected_version: 3,
      responsible_nursing_resource: '',
      nursing_level: '',
      condition_level: '稳定',
      chief_complaint: '发热',
      admission_diagnosis: '肺炎',
      reason: '补充主诉'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/encounters/ENC_1', {
      method: 'PATCH',
      data: {
        expected_version: 3,
        nursing_level: '',
        condition_level: '稳定',
        chief_complaint: '发热',
        admission_diagnosis: '肺炎',
        reason: '补充主诉'
      }
    })
  })

  it('查询病案列表把筛选条件放入查询串', async () => {
    await listCases({ patient_id: 'P10001', limit: 20, offset: 40 })
    expect(gatewayRequest).toHaveBeenCalledWith('/medical-record-assistant/cases?patient_id=P10001&limit=20&offset=40')
  })

  it('创建导入候选只需要 patient_id', async () => {
    await createCaseImport('P10001')
    expect(gatewayRequest).toHaveBeenCalledWith('/medical-record-assistant/case-imports', {
      method: 'POST',
      data: { patient_id: 'P10001' }
    })
  })

  it('接受 / 放弃导入候选的字段与原因', async () => {
    await acceptCaseImport('IMP_1', {
      case_no: 'CASE_1',
      selected_fields: ['allergies', 'chronic_diseases'],
      reason: '患者确认'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/case-imports/IMP_1/accept', {
      method: 'POST',
      data: {
        case_no: 'CASE_1',
        selected_fields: ['allergies', 'chronic_diseases'],
        reason: '患者确认'
      }
    })
    await discardCaseImport('IMP_2', { reason: '来源有误' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/case-imports/IMP_2/discard', {
      method: 'POST',
      data: { reason: '来源有误' }
    })
  })

  it('预入院登记、预留床位与确认入院使用新契约路径', async () => {
    await listPreAdmissions({ patient_id: 'P10001', status: 'WAITING', limit: 20, offset: 0 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/medical-record-assistant/pre-admissions?patient_id=P10001&status=WAITING&limit=20&offset=0'
    )

    await createPreAdmission({
      case_no: 'CASE_1',
      source: 'OUTPATIENT',
      department: '呼吸内科',
      ward_id: 'WARD_1',
      bed_id: 'BED_1',
      admission_reason: '胸闷待查',
      preliminary_diagnosis: '冠心病？',
      expected_admitted_at_ms: 1700000000000,
      priority: 'NORMAL',
      attention: '备血',
      reservation_expires_at_ms: 1700003600000
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/pre-admissions', {
      method: 'POST',
      data: {
        case_no: 'CASE_1',
        source: 'OUTPATIENT',
        department: '呼吸内科',
        ward_id: 'WARD_1',
        bed_id: 'BED_1',
        admission_reason: '胸闷待查',
        preliminary_diagnosis: '冠心病？',
        expected_admitted_at_ms: 1700000000000,
        priority: 'NORMAL',
        attention: '备血',
        reservation_expires_at_ms: 1700003600000
      }
    })

    await createPreAdmission(
      {
        source: 'OUTPATIENT',
        source_encounter_id: 'ENC_VISIT',
        department: '呼吸内科',
        ward_id: 'WARD_1',
        admission_reason: '社区获得性肺炎',
        preliminary_diagnosis: '社区获得性肺炎',
        expected_admitted_at_ms: 0,
        priority: 'NORMAL'
      },
      { requestId: 'req-transfer-1' }
    )
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/pre-admissions', {
      method: 'POST',
      requestId: 'req-transfer-1',
      data: {
        source: 'OUTPATIENT',
        source_encounter_id: 'ENC_VISIT',
        department: '呼吸内科',
        ward_id: 'WARD_1',
        admission_reason: '社区获得性肺炎',
        preliminary_diagnosis: '社区获得性肺炎',
        expected_admitted_at_ms: 0,
        priority: 'NORMAL'
      }
    })

    await reservePreAdmissionBed('PRE_1', {
      bed_id: 'BED_2',
      expires_at_ms: 1700003600000,
      expected_version: 2,
      reason: '有空床'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/medical-record-assistant/pre-admissions/PRE_1/reserve-bed',
      {
        method: 'POST',
        data: { bed_id: 'BED_2', expires_at_ms: 1700003600000, expected_version: 2, reason: '有空床' }
      }
    )

    await admitPreAdmission('PRE_1', {
      attending_doctor_id: 'DOC_001',
      nursing_level: '二级护理',
      condition_level: '稳定',
      chief_complaint: '发热 2 天',
      admission_diagnosis: '发热待查',
      reason: '正式入院',
      expected_version: 3
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/medical-record-assistant/pre-admissions/PRE_1/admit',
      {
        method: 'POST',
        data: {
          attending_doctor_id: 'DOC_001',
          nursing_level: '二级护理',
          condition_level: '稳定',
          chief_complaint: '发热 2 天',
          admission_diagnosis: '发热待查',
          reason: '正式入院',
          expected_version: 3
        }
      }
    )

    await cancelPreAdmission('PRE_2', { expected_version: 1, reason: '患者暂缓' })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/medical-record-assistant/pre-admissions/PRE_2/cancel',
      { method: 'POST', data: { expected_version: 1, reason: '患者暂缓' } }
    )
  })

  it('历史中文性别在入院/转床前规范化为英文枚举并写回病案', async () => {
    gatewayRequest.mockResolvedValueOnce({
      inpatient_case: {
        case_no: 'CASE_1',
        patient_id: 'P10001',
        version: 3,
        profile: { patient_id: 'P10001', gender: 'MALE', display_name: '张明' }
      }
    })
    const result = await normalizeLegacyCaseGender({
      case_no: 'CASE_1',
      patient_id: 'P10001',
      version: 2,
      profile: { patient_id: 'P10001', gender: '男', display_name: '张明' }
    })
    expect(result.changed).toBe(true)
    expect(gatewayRequest).toHaveBeenCalledWith('/medical-record-assistant/cases/CASE_1', {
      method: 'PUT',
      data: {
        expected_version: 2,
        profile: { patient_id: 'P10001', gender: 'MALE', display_name: '张明' },
        changed_fields: ['gender'],
        field_states: { gender: 'AVAILABLE' },
        reason: '规范化患者性别编码以校验床位'
      }
    })
    expect(result.inpatient_case.version).toBe(3)
  })

  it('已是标准英文性别时不触发额外写请求', async () => {
    const current = {
      case_no: 'CASE_1',
      patient_id: 'P10001',
      version: 2,
      profile: { gender: 'FEMALE' }
    }
    const result = await normalizeLegacyCaseGender(current)
    expect(result.changed).toBe(false)
    expect(gatewayRequest).not.toHaveBeenCalled()
  })

  it('文书草稿、版本保存、提交、签署使用正确的方法与路径', async () => {
    await createDocumentDraft({
      encounter_no: 'ENC_1',
      doc_type: 'DAILY_PROGRESS_NOTE',
      title: '今日病程',
      reason: '完成今日查房记录'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/documents', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        doc_type: 'DAILY_PROGRESS_NOTE',
        title: '今日病程',
        reason: '完成今日查房记录'
      }
    })

    await updateDocumentVersion('DOC_1', {
      expected_version: 2,
      sections: { '主诉': '发热', '现病史': '' },
      narrative: '',
      reason: '补充内容'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/documents/DOC_1/versions', {
      method: 'PUT',
      data: {
        expected_version: 2,
        sections: { '主诉': '发热', '现病史': '' },
        reason: '补充内容'
      }
    })

    await submitDocument('DOC_1', { expected_version: 3, reason: '提交审签' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/documents/DOC_1/submit', {
      method: 'POST',
      data: { expected_version: 3, reason: '提交审签' }
    })

    await signDocument('DOC_1', { expected_version: 3, statement: '本人已核对' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/documents/DOC_1/sign', {
      method: 'POST',
      data: { expected_version: 3, statement: '本人已核对' }
    })

    await deleteDocumentDraft('DOC_1', { expected_version: 2, reason: '重复创建的草稿' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/documents/DOC_1/delete-draft', {
      method: 'POST',
      data: { expected_version: 2, reason: '重复创建的草稿' }
    })
  })

  it('AI 生成与质控接口路径', async () => {
    await createDocumentGenerationTask({
      encounter_no: 'ENC_1',
      document_id: 'DOC_1',
      doc_type: 'DAILY_PROGRESS_NOTE',
      clinician_notes: '体温正常'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/document-generation-tasks', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        document_id: 'DOC_1',
        doc_type: 'DAILY_PROGRESS_NOTE',
        clinician_notes: '体温正常'
      }
    })
    await createDocumentGenerationTask({
      encounter_no: 'ENC_1',
      doc_type: 'DAILY_PROGRESS_NOTE',
      clinician_notes: '新建独立文书',
      create_new_document: true
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/document-generation-tasks', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        doc_type: 'DAILY_PROGRESS_NOTE',
        clinician_notes: '新建独立文书',
        create_new_document: true
      }
    })
    await createDocumentGenerationTask({
      encounter_no: 'ENC_1',
      document_id: 'DOC_1',
      doc_type: 'DAILY_PROGRESS_NOTE',
      create_new_document: false
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/document-generation-tasks', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        document_id: 'DOC_1',
        doc_type: 'DAILY_PROGRESS_NOTE'
      }
    })
    await createQualityRun({ encounter_no: 'ENC_1', document_id: 'DOC_1' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/quality-runs', {
      method: 'POST',
      data: { encounter_no: 'ENC_1', document_id: 'DOC_1' }
    })
    await listQualityDefects({ encounter_no: 'ENC_1', status: 'OPEN', limit: 100, offset: 0 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/medical-record-assistant/quality-defects?encounter_no=ENC_1&status=OPEN&limit=100&offset=0'
    )
  })

  it('文书检查记录列表接口使用文档路径并透传分页查询', async () => {
    gatewayRequest.mockResolvedValueOnce({ runs: [{ run_id: 'QRUN_1' }] })
    const data = await listDocumentQualityRuns('DOC 1', { limit: 20, offset: 0 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/medical-record-assistant/documents/DOC%201/quality-runs?limit=20&offset=0'
    )
    expect(data).toEqual({ runs: [{ run_id: 'QRUN_1' }] })

    await listDocumentQualityRuns('DOC_1')
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/medical-record-assistant/documents/DOC_1/quality-runs'
    )
  })

  it('病案首页修订与 ICD 确认', async () => {
    await updateHomepage('ENC_1', {
      expected_version: 1,
      fields: { outcome: '好转' },
      field_states: { outcome: 'MANUAL' },
      changed_fields: ['outcome'],
      reason: '修订转归'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/encounters/ENC_1/homepage', {
      method: 'PUT',
      data: {
        expected_version: 1,
        fields: { outcome: '好转' },
        field_states: { outcome: 'MANUAL' },
        changed_fields: ['outcome'],
        reason: '修订转归'
      }
    })
    await confirmIcdMapping('MAP_1', { code: 'J18.9', catalog_version: 'V1', reason: '编码一致' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/icd-mappings/MAP_1/confirm', {
      method: 'POST',
      data: { code: 'J18.9', catalog_version: 'V1', reason: '编码一致' }
    })
  })

  it('归档检索、导出与统计导出', async () => {
    await searchArchives({ q: '肺炎', doc_type: 'ADMISSION_RECORD', from_ms: 1000, to_ms: 2000, limit: 20, offset: 0 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/medical-record-assistant/archives/search?q=%E8%82%BA%E7%82%8E&doc_type=ADMISSION_RECORD&from_ms=1000&to_ms=2000&limit=20&offset=0'
    )
    await createExportTask({ archive_id: 'ARC_1', export_kind: 'PDF' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/export-tasks', {
      method: 'POST',
      data: { archive_id: 'ARC_1', export_kind: 'PDF' }
    })
    await getExportContent('EXP_1')
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/export-tasks/EXP_1/content')
    await getStatisticsCsv({ from_ms: 1000, to_ms: 2000 })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/medical-record-assistant/statistics.csv?from_ms=1000&to_ms=2000')
  })
})
