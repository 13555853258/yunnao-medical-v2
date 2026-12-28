import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/caseAssistantGateway', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, gatewayRequest: vi.fn().mockResolvedValue({}) }
})

import { gatewayRequest } from '@/api/caseAssistantGateway'
import {
  acceptAttendingDoctorChange,
  assignDoctorNursingTask,
  calculateDoctorEarlyWarningScore,
  changeAttendingDoctor,
  createDoctorCarePlan,
  createDoctorNursingTask,
  createDoctorRecord,
  getDoctorFluidBalance,
  listDoctorCarePlans,
  listDoctorClinicalResults,
  listDoctorNursingTasks,
  listDoctorObservations,
  listDoctorRecords,
  recordDoctorEducation,
  recordDoctorObservation,
  setInpatientNursingLevel,
  terminateInpatientStay,
  transitionDoctorRecord
} from '@/api/inpatient'

describe('住院医生端 API 契约路径', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    gatewayRequest.mockResolvedValue({})
  })

  it('临床记录列表、创建与状态转换走 /v1/inpatient/doctor/records', async () => {
    await listDoctorRecords({
      encounter_no: 'ENC_1',
      resource_type: 'DISCHARGE_APPLICATION',
      status: 'REQUESTED',
      limit: 20,
      offset: 0
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/inpatient/doctor/records?encounter_no=ENC_1&resource_type=DISCHARGE_APPLICATION&status=REQUESTED&limit=20&offset=0'
    )

    await createDoctorRecord({
      resource_type: 'ORDER',
      business_no: 'ORD_1',
      encounter_no: 'ENC_1',
      priority: 'NORMAL',
      data_json: '{"content":"低盐饮食"}'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/records', {
      method: 'POST',
      data: {
        resource_type: 'ORDER',
        business_no: 'ORD_1',
        encounter_no: 'ENC_1',
        priority: 'NORMAL',
        data_json: '{"content":"低盐饮食"}'
      }
    })

    await createDoctorRecord({
      resource_type: 'ORDER',
      business_no: 'ORD_2',
      encounter_no: 'ENC_1',
      priority: 'NORMAL',
      data_json: '{"content":"低盐饮食"}',
      requestId: 'req-clinical-retry-0001'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/records', {
      method: 'POST',
      data: {
        resource_type: 'ORDER',
        business_no: 'ORD_2',
        encounter_no: 'ENC_1',
        priority: 'NORMAL',
        data_json: '{"content":"低盐饮食"}'
      },
      requestId: 'req-clinical-retry-0001'
    })

    await transitionDoctorRecord('IREC_1', {
      action: 'CONFIRM',
      expected_version: 2,
      reason: '双人确认',
      secondary_actor_id: 'DOC_002',
      data_json: '{"device_disposition_confirmed":true}'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/records/IREC_1/transitions', {
      method: 'POST',
      data: {
        action: 'CONFIRM',
        expected_version: 2,
        reason: '双人确认',
        secondary_actor_id: 'DOC_002',
        data_json: '{"device_disposition_confirmed":true}'
      }
    })
  })

  it('护理任务使用真实医生护理任务接口，不再走旧 care-tasks', async () => {
    await listDoctorNursingTasks({ encounter_no: 'ENC_1', status: 'PENDING', limit: 20, offset: 0 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/inpatient/doctor/nursing-tasks?encounter_no=ENC_1&status=PENDING&limit=20&offset=0'
    )

    await createDoctorNursingTask({
      encounter_no: 'ENC_1',
      nurse_station_id: 'NS_1',
      task_type: 'VITAL_SIGNS',
      title: '测体温',
      priority: 'NORMAL',
      planned_at_ms: 1000,
      due_at_ms: 2000
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/nursing-tasks', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        nurse_station_id: 'NS_1',
        task_type: 'VITAL_SIGNS',
        title: '测体温',
        priority: 'NORMAL',
        planned_at_ms: 1000,
        due_at_ms: 2000
      }
    })

    await assignDoctorNursingTask('NTASK_1', {
      assigned_staff_id: 'CARE_1',
      expected_version: 1,
      reason: '改派'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/nursing-tasks/NTASK_1/assign', {
      method: 'POST',
      data: { assigned_staff_id: 'CARE_1', expected_version: 1, reason: '改派' }
    })
  })

  it('观察、出入量、早期预警与临床结果使用正确路径和参数', async () => {
    await listDoctorObservations({ encounter_no: 'ENC_1', category: 'VITAL_SIGNS', limit: 20, offset: 20 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/inpatient/doctor/observations?encounter_no=ENC_1&category=VITAL_SIGNS&limit=20&offset=20'
    )

    await recordDoctorObservation({
      encounter_no: 'ENC_1',
      category: 'VITAL_SIGNS',
      code: 'TEMPERATURE_C',
      numeric_value: 38.6,
      has_numeric_value: true,
      unit: '℃',
      measured_at_ms: 1700000000000,
      abnormal: false,
      risk_level: 'NONE',
      data_json: '{"note":"发热"}'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/observations', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        category: 'VITAL_SIGNS',
        code: 'TEMPERATURE_C',
        numeric_value: 38.6,
        has_numeric_value: true,
        unit: '℃',
        measured_at_ms: 1700000000000,
        abnormal: false,
        risk_level: 'NONE',
        data_json: '{"note":"发热"}'
      }
    })

    await getDoctorFluidBalance({ encounter_no: 'ENC_1', from_ms: 1000, to_ms: 2000 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/inpatient/doctor/observations/fluid-balance?encounter_no=ENC_1&from_ms=1000&to_ms=2000'
    )

    await calculateDoctorEarlyWarningScore({ encounter_no: 'ENC_1', at_ms: 3000 })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/observations/early-warning-score', {
      method: 'POST',
      data: { encounter_no: 'ENC_1', at_ms: 3000 }
    })

    await listDoctorClinicalResults({
      encounter_no: 'ENC_1',
      include_superseded: true,
      limit: 20,
      offset: 0
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/inpatient/doctor/clinical-results?encounter_no=ENC_1&include_superseded=true&limit=20&offset=0'
    )
  })

  it('护理等级、主管医生交接、终末离院、护理计划与宣教路径', async () => {
    await setInpatientNursingLevel('ENC_1', {
      nursing_level: 'LEVEL_1',
      basis: '术后观察',
      expected_version: 2,
      reason: '调整'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/encounters/ENC_1/nursing-level', {
      method: 'POST',
      data: { nursing_level: 'LEVEL_1', basis: '术后观察', expected_version: 2, reason: '调整' }
    })

    await changeAttendingDoctor('ENC_1', {
      to_doctor_id: 'DOC_002',
      pending_items_json: '{}',
      reason: '轮转',
      expected_version: 2
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/encounters/ENC_1/attending-doctor-change', {
      method: 'POST',
      data: { to_doctor_id: 'DOC_002', pending_items_json: '{}', reason: '轮转', expected_version: 2 }
    })

    await acceptAttendingDoctorChange('ATCHG_1', { expected_version: 1 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/inpatient/doctor/attending-doctor-changes/ATCHG_1/accept',
      { method: 'POST', data: { expected_version: 1 } }
    )

    await terminateInpatientStay('ENC_1', {
      termination_type: 'TRANSFER',
      occurred_at_ms: 1000,
      reason: '转院',
      summary_json: '{"summary":"转院"}',
      notification_evidence_json: '{"patient_or_family_notified":true}',
      receiver_confirmation: '市一医院'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/encounters/ENC_1/terminate', {
      method: 'POST',
      data: {
        termination_type: 'TRANSFER',
        occurred_at_ms: 1000,
        reason: '转院',
        summary_json: '{"summary":"转院"}',
        notification_evidence_json: '{"patient_or_family_notified":true}',
        receiver_confirmation: '市一医院'
      }
    })

    await listDoctorCarePlans({ encounter_no: 'ENC_1', include_ended: true, limit: 100, offset: 0 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/inpatient/doctor/care-plans?encounter_no=ENC_1&include_ended=true&limit=100&offset=0'
    )

    await createDoctorCarePlan({
      encounter_no: 'ENC_1',
      nursing_diagnosis: '清理呼吸道无效',
      goals_json: '["保持气道通畅"]',
      interventions_json: '["翻身拍背"]'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/care-plans', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        nursing_diagnosis: '清理呼吸道无效',
        goals_json: '["保持气道通畅"]',
        interventions_json: '["翻身拍背"]'
      }
    })

    await recordDoctorEducation({
      encounter_no: 'ENC_1',
      topic: '低盐饮食',
      content_json: '{"content":"每日盐少于5g"}',
      delivered_at_ms: 1000,
      understanding_level: 'UNDERSTOOD',
      patient_response_json: '{"response":"已理解"}',
      next_review_at_ms: 0
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/education', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        topic: '低盐饮食',
        content_json: '{"content":"每日盐少于5g"}',
        delivered_at_ms: 1000,
        understanding_level: 'UNDERSTOOD',
        patient_response_json: '{"response":"已理解"}',
        next_review_at_ms: 0
      }
    })
  })
})
