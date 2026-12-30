import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PatientVisitGuidance from '@/components/PatientVisitGuidance.vue'
import { getGatewayBooking, updateGatewayBooking } from '@/api/gateway-triage'
import {
  getAppointmentQueue,
  getExamOrder,
  getVisitJourney,
  getVisitOutpatientRecord,
  listEncounterExams,
  listOwnAppointments,
  listPendingVisitFollowUps,
  listSessionBillingOrders,
  listVisitFollowUpPlans,
} from '@/api/patient-visit-guidance'

vi.mock('@/api/gateway-triage', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/gateway-triage')>(),
  getGatewayBooking: vi.fn(),
  updateGatewayBooking: vi.fn(),
}))

vi.mock('@/utils/patient-api-config', () => ({
  USE_UNIFIED_GATEWAY: true,
  PATIENT_TOKEN_KEY: 'patient-token',
}))

vi.mock('@/api/patient-visit-guidance', async () => {
  const actual = await vi.importActual<typeof import('@/api/patient-visit-guidance')>('@/api/patient-visit-guidance')
  return {
    ...actual,
    listOwnAppointments: vi.fn(),
    getAppointmentQueue: vi.fn(),
    getExamOrder: vi.fn(),
    listEncounterExams: vi.fn(),
    listSessionBillingOrders: vi.fn(),
    getVisitOutpatientRecord: vi.fn(),
    listPendingVisitFollowUps: vi.fn(),
    listVisitFollowUpPlans: vi.fn(),
    getVisitJourney: vi.fn(),
  }
})

const storage = new Map<string, unknown>()
const firstAppointment = {
  appointment_id: 'APPT_1', doctor_name: '林医生', department: '呼吸内科', date: '2026-12-24',
  time_slot: 'AM' as const, status: 'BOOKED' as const, checked_in_at_ms: 1000, encounter_id: 'ENC_1',
}
const secondAppointment = {
  appointment_id: 'APPT_2', doctor_name: '周医生', department: '消化内科', date: '2026-12-24',
  time_slot: 'PM' as const, status: 'BOOKED' as const, checked_in_at_ms: 2000, encounter_id: 'ENC_2',
}
const calledQueue = {
  appointment_id: 'APPT_1', queue_no: 'A012', current_no: 'A010', ahead_count: 2, estimated_minutes: 5,
  queue_status: 'CALLED' as const, called_at_ms: 1700000000000, location_id: 'DOC_001', location_name: '呼吸内科诊室',
}
const secondQueue = {
  appointment_id: 'APPT_2', queue_no: 'B002', current_no: 'B001', ahead_count: 1, estimated_minutes: 3,
  queue_status: 'WAITING' as const, called_at_ms: null, location_id: 'DOC_004', location_name: '消化内科诊室',
}
const exam = {
  exam_id: 'EXAM_1', encounter_id: 'ENC_1', appointment_id: 'APPT_1', name: '血常规', price_cents: 2500,
  created_at_ms: 1, status: 'PAID' as const,
}
const journey = {
  status: 'ACTIVE' as const,
  locations: [{ id: 'DOC_001', name: '呼吸内科诊室' }],
  plan: { exam_sequence: [{ task_id: 'EXAM_1', room_id: 'DOC_001', room_name: '呼吸内科诊室' }] },
  current_task: { task_id: 'EXAM_1', source_system: 'outpatient', is_formal: true, is_demo: false, room_id: 'DOC_001', room_name: '呼吸内科诊室' },
  tasks: [{ task_id: 'EXAM_1', source_system: 'outpatient', is_formal: true, is_demo: false }],
  queue: { location_id: 'DOC_001', location_name: '呼吸内科诊室', my_position: 2 },
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-24T04:00:00Z'))
  storage.clear()
  storage.set('patient-token', 'token-one')
  vi.mocked(uni.getStorageSync).mockImplementation(key => storage.get(key))
  vi.mocked(uni.setStorageSync).mockImplementation((key, value) => { storage.set(key, value) })
  vi.mocked(uni.removeStorageSync).mockImplementation(key => { storage.delete(key) })
  vi.mocked(uni.showToast).mockReset()
  vi.mocked(listOwnAppointments).mockReset()
  vi.mocked(getAppointmentQueue).mockReset()
  vi.mocked(getExamOrder).mockReset()
  vi.mocked(listEncounterExams).mockReset()
  vi.mocked(listSessionBillingOrders).mockReset()
  vi.mocked(getVisitOutpatientRecord).mockReset()
  vi.mocked(listPendingVisitFollowUps).mockReset()
  vi.mocked(listVisitFollowUpPlans).mockReset()
  vi.mocked(getVisitJourney).mockReset()

  vi.mocked(listOwnAppointments).mockImplementation(async () => [
    storage.get('patient-token') === 'token-one' ? firstAppointment : secondAppointment,
  ])
  vi.mocked(getAppointmentQueue).mockImplementation(async id => id === 'APPT_1' ? calledQueue : secondQueue)
  vi.mocked(getExamOrder).mockResolvedValue({ status: 'PAID', called_at_ms: null, performed_at_ms: null, appointment_id: 'APPT_1', encounter_id: 'ENC_1' })
  vi.mocked(listEncounterExams).mockImplementation(async encounterId => encounterId === 'ENC_1' ? [exam] : [])
  vi.mocked(listSessionBillingOrders).mockResolvedValue([])
  vi.mocked(getVisitOutpatientRecord).mockImplementation(async encounterId => {
    if (encounterId === 'ENC_1') return { id: 'ENC_1', appointment_id: 'APPT_1', diagnosis: '上呼吸道感染', created_at_ms: 1 }
    throw new Error('暂无病历')
  })
  vi.mocked(listPendingVisitFollowUps).mockResolvedValue([])
  vi.mocked(listVisitFollowUpPlans).mockResolvedValue([])
  vi.mocked(getVisitJourney).mockResolvedValue(journey)
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('首页本次就诊引导', () => {
  it('filters mixed API results before rendering or sending exam call reminders', async () => {
    vi.mocked(listEncounterExams).mockResolvedValue([{...exam, called_at_ms: 2}, {
      ...exam, exam_id: 'HISTORY_EXAM', encounter_id: 'ENC_HISTORY', appointment_id: 'APPT_HISTORY',
      name: '往日检查', status: 'ACCEPTED', called_at_ms: 1,
    }])
    vi.mocked(listSessionBillingOrders).mockResolvedValue([{
      order_no: 'HISTORY_BILL', session_id: 'ENC_HISTORY', status: 'UNPAID', total_amount_cents: 100, created_at_ms: 1,
    }])
    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    expect(wrapper.text()).toContain('血常规已叫号')
    expect(wrapper.text()).not.toContain('往日检查')
    expect(wrapper.text()).not.toContain('药费待支付')
    expect(wrapper.findComponent({name: 'ExamCallDialog'}).props('calls')).toEqual([expect.objectContaining({examId: 'EXAM_1'})])
    wrapper.unmount()
  })

  it('does not show a historical visit card when no current or upcoming visit exists', async () => {
    vi.mocked(listOwnAppointments).mockResolvedValue([{ ...firstAppointment, date: '2026-12-23', status: 'COMPLETED' }])
    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    expect(wrapper.find('.guide-title').exists()).toBe(false)
    expect(listEncounterExams).not.toHaveBeenCalled()
    expect(getVisitOutpatientRecord).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('only checks in after confirmation and opens navigation for the same appointment', async () => {
    vi.setSystemTime(new Date('2026-12-24T01:00:00Z'))
    vi.mocked(listOwnAppointments).mockResolvedValue([{ ...firstAppointment, checked_in_at_ms: null }])
    const booking = {
      id: 'APPT_1', patientName: '', departmentName: '呼吸内科', doctorName: '林医生',
      registrationDate: '2026-12-24', timeSlot: '上午' as const, status: '待就诊' as const, checkedInAtMs: null,
    }
    vi.mocked(getGatewayBooking).mockResolvedValue(booking)
    vi.mocked(updateGatewayBooking).mockResolvedValue({ ...booking, checkedInAtMs: 1234 })
    const modal = vi.fn()
    const navigate = vi.fn()
    Object.assign(uni, { showModal: modal, navigateTo: navigate })
    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()

    expect(wrapper.get('.guide-status').text()).toBe('待报到')
    expect(wrapper.get('.guide-title').text()).toBe('今日就诊')
    expect(wrapper.get('.guide-time').text()).toBe('2026-12-24 上午')
    const button = wrapper.get('button.guide-detail-link')
    expect(button.text()).toBe('前往报到')
    await button.trigger('tap')
    expect(modal).toHaveBeenCalledWith(expect.objectContaining({ title: '是否导航到诊室？' }))
    modal.mock.calls[0][0].success({ confirm: false })
    await flushPromises()
    expect(updateGatewayBooking).not.toHaveBeenCalled()
    expect(getAppointmentQueue).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    await button.trigger('tap')
    modal.mock.calls[1][0].success({ confirm: true })
    await flushPromises()
    expect(updateGatewayBooking).toHaveBeenCalledExactlyOnceWith('APPT_1', 'check-in', expect.any(String))
    expect(navigate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      url: '/pages/exam-journey/index?mode=normal&target=DOC_001&appointmentId=APPT_1',
    }))
    wrapper.unmount()
  })

  it('优先展示叫号和候诊信息，已叫号时保留前往科室按钮', async () => {
    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('本次就诊')
    expect(wrapper.text()).toContain('已叫号')
    expect(wrapper.text()).toContain('A012')
    expect(wrapper.text()).toContain('A010')
    expect(wrapper.text()).toContain('2 人')
    expect(wrapper.text()).toContain('约 5 分钟')
    expect(wrapper.text()).toContain('呼吸内科诊室')
    expect(wrapper.text()).toContain('1 项检查已生成最优路线')
    expect(wrapper.text()).toContain('开始导航')
    expect(wrapper.findAll('navigator').some(item => item.attributes('url') === '/pages/exam-journey/index?mode=exam&appointmentId=APPT_1')).toBe(true)
    expect(wrapper.get('.queue-action').attributes('url')).toBe('/pages/exam-journey/index?mode=normal&target=DOC_001&appointmentId=APPT_1')
    expect(wrapper.get('.guide-title').text()).toBe('已叫号')
    expect(wrapper.get('.queue-dialog').text()).toContain('可以就诊')
    wrapper.unmount()
  })

  it('多项检查中只有当前项目可以使用当前队列的房间', async () => {
    const anotherExam = { ...exam, exam_id: 'EXAM_2', name: '胸部CT' }
    vi.mocked(listEncounterExams).mockResolvedValue([exam, anotherExam])
    vi.mocked(getVisitJourney).mockResolvedValue({
      ...journey,
      plan: null,
      current_task: { task_id: exam.exam_id, is_formal: true },
      queue: { location_id: 'LAB_001', location_name: '采血室', my_position: 2 },
    })

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    const actions = wrapper.findAll('navigator.guide-action')
    const bloodTest = actions.find(action => action.text().includes('血常规'))
    const chestScan = actions.find(action => action.text().includes('胸部CT'))
    expect(bloodTest?.attributes('url')).toBe('/pages/exam-journey/index?mode=exam&appointmentId=APPT_1')
    expect(bloodTest?.text()).toContain('采血室')
    expect(chestScan?.attributes('url')).toBe('/pages/exam-journey/index?mode=exam&appointmentId=APPT_1')
    expect(chestScan?.text()).toContain('查看检查安排')
    expect(chestScan?.text()).not.toContain('采血室')
    wrapper.unmount()
  })

  it('报告发布后重新进入首页，在诊患者仍能回到本次就诊的诊室', async () => {
    vi.mocked(listOwnAppointments).mockResolvedValue([{ ...firstAppointment, status: 'IN_PROGRESS' }])
    vi.mocked(getAppointmentQueue).mockResolvedValue({ ...calledQueue, queue_status: 'IN_PROGRESS' })
    vi.mocked(listEncounterExams).mockResolvedValue([{ ...exam, status: 'PUBLISHED' }])
    const completedJourney = { ...journey, status: 'COMPLETED' as const, plan: null, current_task: null, queue: null }
    vi.mocked(getVisitJourney).mockResolvedValue(completedJourney)

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    const returnAction = wrapper.findAll('navigator.guide-action').find(action => action.text().includes('回诊导航'))
    expect(returnAction?.attributes('url')).toBe('/pages/exam-journey/index?mode=normal&target=DOC_001&appointmentId=APPT_1')
    expect(wrapper.text()).toContain('血常规报告已发布')

    vi.mocked(getVisitJourney).mockResolvedValue({
      ...completedJourney, tasks: [{ task_id: 'EXAM_OTHER_VISIT', is_formal: true }],
    })
    await vi.advanceTimersByTimeAsync(60000)
    await flushPromises()
    expect(wrapper.text()).not.toContain('回诊导航')
    wrapper.unmount()
  })

  it('门诊提醒关闭后显示检查叫号弹窗，并在继续轮询时记住关闭状态', async () => {
    vi.mocked(getAppointmentQueue).mockResolvedValue({ ...calledQueue, called_at_ms: 1700000000100 })
    const paidCall = { ...exam, called_at_ms: 1700000001000 }
    const acceptedCall = { ...exam, exam_id: 'EXAM_2', name: '胸部CT', status: 'ACCEPTED' as const, called_at_ms: 1700000000500 }
    vi.mocked(listEncounterExams).mockResolvedValue([acceptedCall, paidCall])
    vi.mocked(getVisitJourney).mockResolvedValue({
      ...journey,
      plan: null,
      current_task: { task_id: exam.exam_id, is_formal: true },
      queue: { location_id: 'blood', location_name: '采血室', my_position: 2 },
    })

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()

    expect(listEncounterExams).toHaveBeenCalledWith('ENC_1')
    expect(getExamOrder).not.toHaveBeenCalled()
    const action = wrapper.findAll('navigator.guide-action').find(card => card.text().includes('血常规已叫号'))
    expect(action?.get('.guide-action-link').text()).toBe('查看检查安排')
    expect(wrapper.get('.queue-dialog').text()).toContain('可以就诊')
    expect(wrapper.find('.exam-call-dialog').exists()).toBe(false)

    await wrapper.get('.queue-dialog-close').trigger('tap')
    const dialog = wrapper.get('.exam-call-dialog')
    expect(dialog.text()).toContain('可以检查了')
    expect(dialog.text()).toContain('血常规')
    expect(dialog.text()).toContain('采血室')
    expect(dialog.text()).not.toContain('胸部CT')

    await wrapper.get('.exam-call-close').trigger('tap')
    await vi.advanceTimersByTimeAsync(10000)
    await flushPromises()
    expect(wrapper.find('.exam-call-dialog').exists()).toBe(false)
    expect(vi.mocked(uni.showToast)).not.toHaveBeenCalled()
    expect(listEncounterExams).toHaveBeenCalledTimes(2)
    expect(getExamOrder).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('就诊中不请求未签署病历，签署完成后病历可见', async () => {
    let signed = false
    vi.mocked(listOwnAppointments).mockImplementation(async () => [
      { ...firstAppointment, status: signed ? 'COMPLETED' : 'IN_PROGRESS' },
    ])
    vi.mocked(getAppointmentQueue).mockResolvedValue({ ...calledQueue, queue_status: 'IN_PROGRESS', called_at_ms: null })
    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('医生正在接诊')
    expect(getVisitOutpatientRecord).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('本次门诊病历已生成')

    signed = true
    await vi.advanceTimersByTimeAsync(60000)
    await flushPromises()
    await flushPromises()

    expect(getVisitOutpatientRecord).toHaveBeenCalledTimes(1)
    expect(getVisitOutpatientRecord).toHaveBeenCalledWith('ENC_1')
    expect(wrapper.text()).toContain('本次门诊病历已生成')
    expect(wrapper.text()).toContain('上呼吸道感染')
    wrapper.unmount()
  })

  it('叫号结束后刷新挂号状态并展示已签署病历', async () => {
    let signed = false
    vi.mocked(listOwnAppointments).mockImplementation(async () => [
      { ...firstAppointment, status: signed ? 'COMPLETED' : 'IN_PROGRESS' },
    ])
    vi.mocked(getAppointmentQueue).mockImplementation(async () => signed
      ? { ...calledQueue, queue_status: 'COMPLETED' as const }
      : { ...calledQueue, queue_status: 'IN_PROGRESS' as const })
    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()
    expect(getVisitOutpatientRecord).not.toHaveBeenCalled()

    signed = true
    await vi.advanceTimersByTimeAsync(10000)
    await flushPromises()
    await flushPromises()

    expect(getVisitOutpatientRecord).toHaveBeenCalledWith('ENC_1')
    expect(wrapper.text()).toContain('本次门诊病历已生成')
    wrapper.unmount()
  })

  it('重复轮询同一叫号不重复提醒，页面卸载后停止请求', async () => {
    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()
    expect(wrapper.text()).toContain('可以就诊')
    await wrapper.get('.queue-dialog-close').trigger('tap')

    await vi.advanceTimersByTimeAsync(10000)
    await flushPromises()
    expect(vi.mocked(getAppointmentQueue)).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).not.toContain('可以就诊')

    const callsBeforeUnmount = vi.mocked(getAppointmentQueue).mock.calls.length
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(70000)
    expect(vi.mocked(getAppointmentQueue)).toHaveBeenCalledTimes(callsBeforeUnmount)
  })

  it('账号切换时清理旧患者数据并重新读取新账号当前就诊', async () => {
    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()
    expect(wrapper.text()).toContain('A012')

    storage.set('patient-token', 'token-two')
    await vi.advanceTimersByTimeAsync(10000)
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('消化内科')
    expect(wrapper.text()).toContain('B002')
    expect(wrapper.text()).not.toContain('A012')
    expect(wrapper.text()).not.toContain('呼吸内科诊室')
    wrapper.unmount()
  })

  it('多预约轮询时按叫号优先级切换到另一位患者预约', async () => {
    let firstCalled = true
    vi.mocked(listOwnAppointments).mockResolvedValue([firstAppointment, secondAppointment])
    vi.mocked(getAppointmentQueue).mockImplementation(async id => {
      if (id === 'APPT_1') return firstCalled ? calledQueue : { ...calledQueue, queue_status: 'WAITING', called_at_ms: null }
      return firstCalled ? secondQueue : { ...secondQueue, queue_status: 'CALLED', called_at_ms: 1700000002000 }
    })
    vi.mocked(listEncounterExams).mockImplementation(async encounterId => encounterId === 'ENC_1' ? [exam] : [])

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()
    expect(wrapper.text()).toContain('呼吸内科')

    firstCalled = false
    await vi.advanceTimersByTimeAsync(10000)
    await flushPromises()
    await flushPromises()
    expect(wrapper.text()).toContain('消化内科')
    expect(wrapper.text()).toContain('B002')
    expect(wrapper.text()).not.toContain('A012')
    wrapper.unmount()
  })

  it('已完成就诊的随访请求延迟一秒且不阻塞病历展示', async () => {
    vi.mocked(listOwnAppointments).mockResolvedValue([
      { ...firstAppointment, status: 'COMPLETED' },
    ])
    vi.mocked(listEncounterExams).mockResolvedValue([])
    vi.mocked(listPendingVisitFollowUps).mockResolvedValue([{
      id: 'TASK_1', plan_id: 'PLAN_1', encounter_id: 'ENC_1', due_at_ms: 1700000000000,
    }])

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('本次门诊病历已生成')
    expect(listPendingVisitFollowUps).not.toHaveBeenCalled()
    expect(listVisitFollowUpPlans).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(999)
    expect(listPendingVisitFollowUps).not.toHaveBeenCalled()
    expect(listVisitFollowUpPlans).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    await flushPromises()
    expect(listPendingVisitFollowUps).toHaveBeenCalledTimes(1)
    expect(listVisitFollowUpPlans).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('有待填写的随访')
    wrapper.unmount()
  })

  it('已完成就诊随访延迟期间切换账号后丢弃旧患者请求', async () => {
    vi.mocked(listOwnAppointments).mockImplementation(async () => [
      storage.get('patient-token') === 'token-one'
        ? { ...firstAppointment, status: 'COMPLETED' }
        : secondAppointment,
    ])
    vi.mocked(listEncounterExams).mockResolvedValue([])

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()
    expect(listPendingVisitFollowUps).not.toHaveBeenCalled()

    storage.set('patient-token', 'token-two')
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    await flushPromises()

    expect(listPendingVisitFollowUps).not.toHaveBeenCalled()
    expect(listVisitFollowUpPlans).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('消化内科')
    wrapper.unmount()
  })

  it('只查询今日未完成在诊挂号的队列，不并发读取已完成历史', async () => {
    const completedHistory = Array.from({ length: 9 }, (_, index) => ({
      ...firstAppointment,
      appointment_id: `HISTORY_${index}`,
      encounter_id: `HISTORY_ENC_${index}`,
      date: '2026-12-20',
      status: 'COMPLETED' as const,
    }))
    const completedToday = {
      ...firstAppointment,
      appointment_id: 'TODAY_DONE',
      encounter_id: 'TODAY_DONE_ENC',
      status: 'COMPLETED' as const,
    }
    vi.mocked(listOwnAppointments).mockResolvedValue([
      ...completedHistory,
      completedToday,
      firstAppointment,
    ])

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()

    expect(vi.mocked(getAppointmentQueue).mock.calls.map(([id]) => id)).toEqual(['APPT_1'])
    expect(wrapper.text()).toContain('呼吸内科')

    await vi.advanceTimersByTimeAsync(10000)
    await flushPromises()
    await flushPromises()
    expect(vi.mocked(getAppointmentQueue).mock.calls.map(([id]) => id)).toEqual(['APPT_1', 'APPT_1'])
    wrapper.unmount()
  })

  it('同次就诊同时展示检查费与药费，检查订单不重复展示为药品', async () => {
    vi.mocked(listEncounterExams).mockResolvedValue([{
      ...exam, status: 'UNPAID', order_no: 'ORD_EXAM', billing_status: 'UNPAID',
    }])
    vi.mocked(listSessionBillingOrders).mockResolvedValue([
      {
        order_no: 'ORD_EXAM', session_id: 'ENC_1', status: 'UNPAID', total_amount_cents: 2500,
        created_at_ms: 1, order_type: 'EXAMINATION', exam_id: 'EXAM_1', exam_name: '血常规',
      },
      {
        order_no: 'ORD_MED', session_id: 'ENC_1', status: 'UNPAID', total_amount_cents: 3200,
        created_at_ms: 2, order_type: 'MEDICATION',
      },
    ])

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()

    const titles = wrapper.findAll('.guide-action-title').map(item => item.text())
    expect(titles.filter(title => title === '血常规待缴费')).toHaveLength(1)
    expect(titles).toContain('药费待支付')
    expect(titles).not.toContain('血常规检查费待支付')
    const urls = wrapper.findAll('navigator').map(item => item.attributes('url'))
    expect(urls.filter(url => url === '/pages/billing/detail?orderNo=ORD_EXAM')).toHaveLength(1)
    expect(urls).toContain('/pages/billing/detail?orderNo=ORD_MED')
    wrapper.unmount()
  })

  it('检查列表未覆盖账单时仍按检查费展示，不显示取药文案', async () => {
    vi.mocked(listEncounterExams).mockResolvedValue([])
    vi.mocked(listSessionBillingOrders).mockResolvedValue([
      {
        order_no: 'ORD_CT', session_id: 'ENC_1', status: 'PAID', total_amount_cents: 18000,
        created_at_ms: 1, order_type: 'EXAMINATION', exam_id: 'EXAM_CT', exam_name: '胸部 CT',
      },
      {
        order_no: 'ORD_MED', session_id: 'ENC_1', status: 'DISPENSE_PENDING', total_amount_cents: 3200,
        created_at_ms: 2, order_type: 'MEDICATION',
      },
    ])

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('胸部 CT检查费已支付')
    expect(wrapper.text()).toContain('检查费账单可在统一账单查看')
    expect(wrapper.text()).toContain('药费已支付，正在配药')
    expect(wrapper.text()).not.toContain('胸部 CT已支付，可以取药')
    wrapper.unmount()
  })

  it('检查缴费订单异步生成后刷新首页入口', async () => {
    let bound = false
    vi.mocked(listEncounterExams).mockImplementation(async () => [{
      ...exam,
      status: 'UNPAID' as const,
      order_no: bound ? 'ORD_EXAM' : null,
      billing_status: bound ? 'UNPAID' : null,
    }])

    const wrapper = mount(PatientVisitGuidance)
    await flushPromises()
    await flushPromises()
    expect(wrapper.text()).toContain('缴费订单正在生成')
    expect(wrapper.findAll('navigator').some(item => item.attributes('url') === '/pages/reports/detail?examId=EXAM_1')).toBe(true)

    bound = true
    await vi.advanceTimersByTimeAsync(10000)
    await flushPromises()
    await flushPromises()
    expect(wrapper.findAll('navigator').some(item => item.attributes('url') === '/pages/billing/detail?orderNo=ORD_EXAM')).toBe(true)
    wrapper.unmount()
  })
})
