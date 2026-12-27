import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/caseAssistantGateway', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, gatewayRequest: vi.fn().mockResolvedValue({}) }
})

import { gatewayRequest } from '@/api/caseAssistantGateway'
import {
  acknowledgeDoctorNotification,
  appendDoctorRescueEntry,
  appendDoctorTransfusionProcess,
  appendDoctorMdtOpinion,
  applyDoctorOrderSet,
  closeDoctorMdt,
  completeDoctorRescue,
  confirmDoctorMedicationReconciliation,
  confirmDoctorVerbalOrder,
  createDoctorConsultation,
  createDoctorMedicationReconciliation,
  createDoctorMdt,
  createDoctorOrderSetTemplate,
  createDoctorRescue,
  createDoctorSurgery,
  createDoctorTransfusion,
  createDoctorVerbalOrder,
  listDoctorNotifications,
  transitionDoctorConsultation,
  transitionDoctorSurgery,
  transitionDoctorTransfusion
} from '@/api/inpatient'

describe('住院专科流程 API 契约', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    gatewayRequest.mockResolvedValue({})
  })

  it('会诊与 MDT 使用专用接口和正确字段', async () => {
    await createDoctorConsultation({
      encounter_no: 'ENC_1',
      target_department: '心内科',
      target_doctor_id: 'DOC_2',
      purpose: '协助评估胸痛',
      urgency: 'URGENT',
      patient_summary: '胸痛 2 小时',
      key_results_json: '{"troponin":"negative"}',
      expected_due_at_ms: 1800000000000
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/consultations', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        target_department: '心内科',
        target_doctor_id: 'DOC_2',
        purpose: '协助评估胸痛',
        urgency: 'URGENT',
        patient_summary: '胸痛 2 小时',
        key_results_json: '{"troponin":"negative"}',
        expected_due_at_ms: 1800000000000
      }
    })

    await transitionDoctorConsultation('IREC_1', {
      action: 'REPORT',
      reason: '完成会诊',
      expected_version: 2,
      opinion: '建议完善冠脉 CTA'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/consultations/IREC_1/transitions', {
      method: 'POST',
      data: {
        action: 'REPORT',
        reason: '完成会诊',
        expected_version: 2,
        opinion: '建议完善冠脉 CTA'
      }
    })

    await createDoctorMdt({
      encounter_no: 'ENC_1',
      team_name: '肿瘤 MDT',
      member_ids: ['DOC_1', 'DOC_2'],
      purpose: '制定治疗方案',
      patient_summary: '确诊肺癌',
      planned_at_ms: 1800000000000
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/mdts', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        team_name: '肿瘤 MDT',
        member_ids: ['DOC_1', 'DOC_2'],
        purpose: '制定治疗方案',
        patient_summary: '确诊肺癌',
        planned_at_ms: 1800000000000
      }
    })

    await appendDoctorMdtOpinion('IREC_MDT', {
      opinion: '建议手术',
      recommendation: '完善术前评估',
      expected_version: 1
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/mdts/IREC_MDT/opinions', {
      method: 'POST',
      data: { opinion: '建议手术', recommendation: '完善术前评估', expected_version: 1 }
    })

    await closeDoctorMdt('IREC_MDT', {
      common_opinion: '先手术再辅助治疗',
      followup_items: ['完善术前评估'],
      reason: '达成一致',
      expected_version: 3
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/mdts/IREC_MDT/close', {
      method: 'POST',
      data: {
        common_opinion: '先手术再辅助治疗',
        followup_items: ['完善术前评估'],
        reason: '达成一致',
        expected_version: 3
      }
    })
  })

  it('手术与输血携带排期、过程及双人字段', async () => {
    await createDoctorSurgery({
      encounter_no: 'ENC_1',
      procedure_name: '腹腔镜阑尾切除术',
      site: '右下腹',
      side: 'RIGHT',
      lead_surgeon_id: 'DOC_1',
      assistant_ids: ['DOC_2'],
      anesthesia_method: '全麻',
      urgency: 'URGENT',
      planned_at_ms: 1800000000000,
      preparation_json: '{"fasting":true}',
      reason: '急性阑尾炎'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/surgeries', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        procedure_name: '腹腔镜阑尾切除术',
        site: '右下腹',
        side: 'RIGHT',
        lead_surgeon_id: 'DOC_1',
        assistant_ids: ['DOC_2'],
        anesthesia_method: '全麻',
        urgency: 'URGENT',
        planned_at_ms: 1800000000000,
        preparation_json: '{"fasting":true}',
        reason: '急性阑尾炎'
      }
    })

    await transitionDoctorSurgery('IREC_SURG', {
      action: 'START',
      planned_at_ms: 1800000000000,
      reason: '开始手术',
      data_json: '{"slot":"OR-1"}',
      expected_version: 4,
      secondary_actor_id: 'DOC_9'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/surgeries/IREC_SURG/transitions', {
      method: 'POST',
      data: {
        action: 'START',
        planned_at_ms: 1800000000000,
        reason: '开始手术',
        data_json: '{"slot":"OR-1"}',
        expected_version: 4,
        secondary_actor_id: 'DOC_9'
      }
    })

    await createDoctorTransfusion({
      encounter_no: 'ENC_1',
      blood_type: 'A+',
      product_type: 'RBC',
      quantity: 2,
      crossmatch_required: true,
      urgency: 'URGENT',
      indication: '失血性贫血',
      expected_due_at_ms: 1800000000000
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/transfusions', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        blood_type: 'A+',
        product_type: 'RBC',
        quantity: 2,
        crossmatch_required: true,
        urgency: 'URGENT',
        indication: '失血性贫血',
        expected_due_at_ms: 1800000000000
      }
    })

    await transitionDoctorTransfusion('IREC_TRANS', {
      action: 'ISSUE',
      blood_bag_no: 'BB-001',
      quantity: 2,
      reason: '发血',
      data_json: '{"product_expiry":"2027-01-01"}',
      expected_version: 2,
      secondary_actor_id: 'DOC_9'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/transfusions/IREC_TRANS/transitions', {
      method: 'POST',
      data: {
        action: 'ISSUE',
        blood_bag_no: 'BB-001',
        quantity: 2,
        reason: '发血',
        data_json: '{"product_expiry":"2027-01-01"}',
        expected_version: 2,
        secondary_actor_id: 'DOC_9'
      }
    })

    await appendDoctorTransfusionProcess('IREC_TRANS', {
      observed_at_ms: 1800000000000,
      infusion_rate_ml_min: 60,
      vital_signs_json: '{"hr":80}',
      remaining_volume_ml: 200,
      content: '滴速 60 ml/min，无不适',
      expected_version: 4
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/transfusions/IREC_TRANS/process', {
      method: 'POST',
      data: {
        observed_at_ms: 1800000000000,
        infusion_rate_ml_min: 60,
        vital_signs_json: '{"hr":80}',
        remaining_volume_ml: 200,
        content: '滴速 60 ml/min，无不适',
        expected_version: 4
      }
    })
  })

  it('抢救、口头医嘱、用药重整、医嘱套餐与通知路径', async () => {
    await createDoctorRescue({
      encounter_no: 'ENC_1',
      reason: '心跳骤停',
      team_ids: ['DOC_1', 'DOC_2'],
      started_at_ms: 1800000000000,
      initial_json: '{"rhythm":"VF"}'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/rescues', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        reason: '心跳骤停',
        team_ids: ['DOC_1', 'DOC_2'],
        started_at_ms: 1800000000000,
        initial_json: '{"rhythm":"VF"}'
      }
    })

    await appendDoctorRescueEntry('IREC_R', {
      occurred_at_ms: 1800000000000,
      participant_ids: ['DOC_1'],
      content_json: '{"action":"除颤"}',
      expected_version: 1
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/rescues/IREC_R/entries', {
      method: 'POST',
      data: {
        occurred_at_ms: 1800000000000,
        participant_ids: ['DOC_1'],
        content_json: '{"action":"除颤"}',
        expected_version: 1
      }
    })

    await completeDoctorRescue('IREC_R', {
      ended_at_ms: 1800000060000,
      outcome: 'ROSC',
      summary: '恢复自主循环',
      reviewer_ids: ['DOC_2'],
      expected_version: 3
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/rescues/IREC_R/complete', {
      method: 'POST',
      data: {
        ended_at_ms: 1800000060000,
        outcome: 'ROSC',
        summary: '恢复自主循环',
        reviewer_ids: ['DOC_2'],
        expected_version: 3
      }
    })

    await createDoctorVerbalOrder({
      encounter_no: 'ENC_1',
      ordered_doctor_id: 'DOC_1',
      urgency: 'EMERGENT',
      reason: '抢救时口头下达',
      confirmation_due_at_ms: 1800000000000,
      data_json: '{"drug_name":"肾上腺素"}'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/verbal-orders', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        ordered_doctor_id: 'DOC_1',
        urgency: 'EMERGENT',
        reason: '抢救时口头下达',
        confirmation_due_at_ms: 1800000000000,
        data_json: '{"drug_name":"肾上腺素"}'
      }
    })

    await confirmDoctorVerbalOrder('IREC_V', { expected_version: 1, reason: '补录确认' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/verbal-orders/IREC_V/confirm', {
      method: 'POST',
      data: { expected_version: 1, reason: '补录确认' }
    })

    await createDoctorMedicationReconciliation({
      encounter_no: 'ENC_1',
      items_json: '[{"drug_name":"阿司匹林","source":"院外","decision":"CONTINUE","continue":true}]',
      reason: '入院用药重整'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/medication-reconciliations', {
      method: 'POST',
      data: {
        encounter_no: 'ENC_1',
        items_json: '[{"drug_name":"阿司匹林","source":"院外","decision":"CONTINUE","continue":true}]',
        reason: '入院用药重整'
      }
    })

    await confirmDoctorMedicationReconciliation('IREC_M', { expected_version: 1, reason: '已核对' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/medication-reconciliations/IREC_M/confirm', {
      method: 'POST',
      data: { expected_version: 1, reason: '已核对' }
    })

    await createDoctorOrderSetTemplate({
      name: '社区获得性肺炎套餐',
      items_json: '[{"resource_type":"ORDER","order_data":{"content":"监测体温"}}]'
    })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/order-set-templates', {
      method: 'POST',
      data: {
        name: '社区获得性肺炎套餐',
        items_json: '[{"resource_type":"ORDER","order_data":{"content":"监测体温"}}]'
      }
    })

    await applyDoctorOrderSet({ encounter_no: 'ENC_1', template_record_id: 'IREC_TPL' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/order-sets/apply', {
      method: 'POST',
      data: { encounter_no: 'ENC_1', template_record_id: 'IREC_TPL' }
    })

    await listDoctorNotifications({ ward_id: 'WARD_1', status: 'OPEN', limit: 20, offset: 0 })
    expect(gatewayRequest).toHaveBeenLastCalledWith(
      '/inpatient/doctor/notifications?ward_id=WARD_1&status=OPEN&limit=20&offset=0'
    )

    await acknowledgeDoctorNotification('NOTICE_1', { expected_version: 1, reason: '已知悉' })
    expect(gatewayRequest).toHaveBeenLastCalledWith('/inpatient/doctor/notifications/NOTICE_1/acknowledge', {
      method: 'POST',
      data: { expected_version: 1, reason: '已知悉' }
    })
  })
})
