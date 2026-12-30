import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requestGateway } from '@/utils/request'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import {
  appointmentDetailUrl,
  billingOrderUrl,
  examJourneyUrl,
  examReportUrl,
  getAppointmentQueue,
  getExamOrder,
  getVisitJourney,
  getVisitOutpatientRecord,
  listEncounterExams,
  listOwnAppointments,
  listPendingVisitFollowUps,
  listSessionBillingOrders,
  listVisitFollowUpPlans,
  shouldNotifyExamOrderCall,
  shouldNotifyQueueCall,
  visitRecordUrl,
} from '@/api/patient-visit-guidance'

vi.mock('@/utils/request', () => ({ requestGateway: vi.fn() }))

const gateway = vi.mocked(requestGateway)
const storage = new Map<string, unknown>()

beforeEach(() => {
  gateway.mockReset()
  storage.clear()
  storage.set(PATIENT_TOKEN_KEY, 'call-test-patient')
  vi.mocked(uni.getStorageSync).mockImplementation(key => storage.get(key))
  vi.mocked(uni.setStorageSync).mockImplementation((key, value) => { storage.set(key, value) })
})

describe('患者就诊引导接口', () => {
  it('按本人、就诊和 session 读取真实数据，并只查询已报到挂号的队列', async () => {
    gateway.mockResolvedValueOnce({ appointments: [] })
      .mockResolvedValueOnce({ appointment_id: 'APPT_1', queue_no: 'A001', current_no: null, ahead_count: 2, estimated_minutes: 8, queue_status: 'WAITING', called_at_ms: null, location_id: null, location_name: null })
      .mockResolvedValueOnce({ items: [], total: 0 })
      .mockResolvedValueOnce({ orders: [], total: 0 })
      .mockResolvedValueOnce({ id: 'ENC_1', created_at_ms: 1 })
      .mockResolvedValueOnce({ items: [], total: 0 })
      .mockResolvedValueOnce({ items: [], total: 0 })
      .mockResolvedValueOnce({ status: 'EMPTY' })
      .mockResolvedValueOnce({ status: 'PAID', called_at_ms: null, performed_at_ms: null, appointment_id: 'APPT_1', encounter_id: 'ENC_1' })

    await listOwnAppointments(10, 20)
    await getAppointmentQueue('APPT&1')
    await listEncounterExams('ENC_1', 10, 30)
    await listSessionBillingOrders('ENC_1', 10, 40)
    await getVisitOutpatientRecord('ENC_1')
    await listPendingVisitFollowUps()
    await listVisitFollowUpPlans()
    await getVisitJourney('APPT_1')
    await getExamOrder('EXAM&1')

    expect(gateway).toHaveBeenNthCalledWith(1, { url: '/v1/ai-triage/appointments', data: { limit: 10, offset: 20 } })
    expect(gateway).toHaveBeenNthCalledWith(2, { url: '/v1/ai-triage/appointments/APPT%261/queue' })
    expect(gateway).toHaveBeenNthCalledWith(3, { url: '/v1/ai-triage/exam-orders', data: { limit: 10, offset: 30, encounter_id: 'ENC_1' } })
    expect(gateway).toHaveBeenNthCalledWith(4, { url: '/v1/billing/orders', data: { limit: 10, offset: 40, session_id: 'ENC_1' } })
    expect(gateway).toHaveBeenNthCalledWith(5, { url: '/v1/ai-triage/outpatient-records/ENC_1' })
    expect(gateway).toHaveBeenNthCalledWith(6, { url: '/v1/ai-triage/follow-ups/pending', data: { limit: 30 } })
    expect(gateway).toHaveBeenNthCalledWith(7, { url: '/v1/ai-triage/follow-ups/plans', data: { limit: 20 } })
    expect(gateway).toHaveBeenNthCalledWith(8, { url: '/v1/ai-triage/journey/view', data: { appointment_id: 'APPT_1' } })
    expect(gateway).toHaveBeenNthCalledWith(9, { url: '/v1/ai-triage/exam-orders/EXAM%261' })
  })

  it('生成可导航到诊室的 target 链接并保留现有页面路径', () => {
    expect(examJourneyUrl('DOC_001')).toBe('/pages/exam-journey/index?mode=normal&target=DOC_001')
    expect(examJourneyUrl('DOC&1')).toBe('/pages/exam-journey/index?mode=normal&target=DOC%261')
    expect(examJourneyUrl()).toBe('/pages/exam-journey/index?mode=exam')
    expect(appointmentDetailUrl('APPT&1')).toBe('/pages/registrations/detail?id=APPT%261')
    expect(visitRecordUrl('ENC_1')).toBe('/pages/medical-records/detail?id=ENC_1&type=outpatient')
    expect(examReportUrl('EXAM_1')).toBe('/pages/reports/detail?examId=EXAM_1')
    expect(billingOrderUrl('ORD&1')).toBe('/pages/billing/detail?orderNo=ORD%261')
  })

  it('同一次叫号只提醒一次，重呼时间变化后可以再次提醒', () => {
    const called = {
      appointment_id: 'APPT_REMINDER', queue_no: 'A010', current_no: 'A010', ahead_count: 0,
      estimated_minutes: 0, queue_status: 'CALLED' as const, called_at_ms: 1000,
      location_id: 'DOC_001', location_name: '呼吸内科诊室',
    }
    expect(shouldNotifyQueueCall(called)).toBe(true)
    expect(shouldNotifyQueueCall(called)).toBe(false)
    expect(shouldNotifyQueueCall({ ...called, called_at_ms: 2000 })).toBe(true)
  })

  it('检验叫号复用列表 called_at_ms，并对同一叫号去重', () => {
    const waiting = { status: 'PAID' as const, called_at_ms: null, performed_at_ms: null, appointment_id: 'APPT_1', encounter_id: 'ENC_1' }
    const called = { ...waiting, status: 'ACCEPTED' as const, called_at_ms: 1000 }
    expect(shouldNotifyExamOrderCall('EXAM_1', waiting)).toBe(false)
    expect(shouldNotifyExamOrderCall('EXAM_1', called)).toBe(true)
    expect(shouldNotifyExamOrderCall('EXAM_1', called)).toBe(false)
    expect(shouldNotifyExamOrderCall('EXAM_1', { ...called, called_at_ms: 2000 })).toBe(true)
    expect(shouldNotifyExamOrderCall('EXAM_LIST', { status: 'ACCEPTED', called_at_ms: 3000, performed_at_ms: null })).toBe(true)
  })

  it('切换账号和退出后不会保留上一会话的叫号记录', () => {
    const exam = { status: 'PAID' as const, called_at_ms: 9876, performed_at_ms: null }
    expect(shouldNotifyExamOrderCall('EXAM_SESSION', exam)).toBe(true)
    expect(shouldNotifyExamOrderCall('EXAM_SESSION', exam)).toBe(false)
    storage.set(PATIENT_TOKEN_KEY, 'another-patient')
    expect(shouldNotifyExamOrderCall('EXAM_SESSION', exam)).toBe(true)
    storage.delete(PATIENT_TOKEN_KEY)
    expect(shouldNotifyExamOrderCall('EXAM_SESSION', exam)).toBe(false)
  })
})
