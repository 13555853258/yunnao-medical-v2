import { describe, expect, it } from 'vitest'
import { buildGuidanceActions, chooseVisit } from '@/features/visit-guidance/visit-guidance-actions'
import type { GuidanceActionsInput } from '@/features/visit-guidance/visit-guidance-actions'

const appointment = { appointment_id: 'APPT_CURRENT', encounter_id: 'ENC_CURRENT', doctor_name: '医生',
  department: '门诊', date: '2026-12-29', time_slot: 'AM' as const, status: 'IN_PROGRESS' as const, checked_in_at_ms: 1 }
const exam = { exam_id: 'EXAM_CURRENT', encounter_id: 'ENC_CURRENT', appointment_id: 'APPT_CURRENT',
  name: '本次CT', price_cents: 100, created_at_ms: 1, status: 'PAID' as const }
function input(overrides: Partial<GuidanceActionsInput> = {}): GuidanceActionsInput {
  return { appointment, exams: [exam], orders: [], followUpTasks: [], followUpPlans: [], ...overrides }
}

describe('current visit scope', () => {
  it('does not select past completed or unstarted appointments as the current visit', () => {
    expect(chooseVisit([
      { ...appointment, date: '2026-12-28', status: 'COMPLETED' },
      { ...appointment, date: '2026-12-28', status: 'BOOKED' },
    ], new Map(), '2026-12-29')).toBeUndefined()
    expect(chooseVisit([{ ...appointment, date: '2026-12-28' }], new Map(), '2026-12-29')?.encounter_id).toBe('ENC_CURRENT')
  })

  it('requires both the encounter and appointment to match before displaying checks', () => {
    const actions = buildGuidanceActions(input({ exams: [exam,
      { ...exam, exam_id: 'OLD_ENCOUNTER', encounter_id: 'ENC_OLD', name: '旧检查' },
      { ...exam, exam_id: 'OLD_APPOINTMENT', appointment_id: 'APPT_OLD', name: '其他挂号检查' },
    ], orders: [{ order_no: 'OLD_ORDER', session_id: 'ENC_OLD', status: 'UNPAID', total_amount_cents: 100, created_at_ms: 1 }] }))
    expect(actions.map(action => action.key)).toEqual(['exam-EXAM_CURRENT'])
  })

  it('does not fall back to patient-wide tasks without a current encounter', () => {
    expect(buildGuidanceActions(input({ appointment: { ...appointment, encounter_id: null },
      followUpTasks: [{ id: 'OLD', plan_id: 'OLD_PLAN', due_at_ms: 1 }],
    }))).toEqual([])
  })

  it('removes completed navigation and reviewed reports from home actions but keeps a new report', () => {
    expect(buildGuidanceActions(input({ exams: [{ ...exam, journey_status: 'COMPLETED' }] }))).toEqual([])
    expect(buildGuidanceActions(input({ exams: [{ ...exam, status: 'REVIEWED' }] }))).toEqual([])
    expect(buildGuidanceActions(input({ exams: [{ ...exam, journey_status: 'COMPLETED', status: 'PUBLISHED' }] }))
      .map(action => action.title)).toEqual(['本次CT报告已发布'])
  })

  it('does not reintroduce a completed check through its paid bill', () => {
    expect(buildGuidanceActions(input({ exams: [{ ...exam, journey_status: 'COMPLETED', order_no: 'ORD_CURRENT' }],
      orders: [{ order_no: 'ORD_CURRENT', session_id: 'ENC_CURRENT', order_type: 'EXAMINATION',
        exam_id: exam.exam_id, status: 'PAID', total_amount_cents: 100, created_at_ms: 1 }],
    }))).toEqual([])
  })

  it('excludes another visit’s record and follow-ups, including entries without an encounter', () => {
    expect(buildGuidanceActions(input({ exams: [],
      record: { id: 'ENC_OLD', appointment_id: 'APPT_OLD', created_at_ms: 1, follow_up_due_at_ms: 1 },
      followUpTasks: [{ id: 'OLD', plan_id: 'OLD_PLAN', encounter_id: 'ENC_OLD', due_at_ms: 1 },
        { id: 'UNBOUND', plan_id: 'UNBOUND', due_at_ms: 1 }],
      followUpPlans: [{ id: 'OLD_PLAN', encounter_id: 'ENC_OLD', disease: '', plan_type: '', total_times: 1, completed_times: 0 }],
    }))).toEqual([])
  })

  it('keeps the selected visit’s record and follow-up after signing', () => {
    expect(buildGuidanceActions(input({ appointment: { ...appointment, status: 'COMPLETED' }, exams: [],
      record: { id: 'ENC_CURRENT', appointment_id: 'APPT_CURRENT', created_at_ms: 1 },
      followUpTasks: [{ id: 'CURRENT_TASK', plan_id: 'CURRENT_PLAN', encounter_id: 'ENC_CURRENT', due_at_ms: 1 }],
    })).map(action => action.key)).toEqual(['followup-CURRENT_TASK', 'record-ENC_CURRENT'])
  })
})
