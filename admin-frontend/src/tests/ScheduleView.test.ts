import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CombinedSchedulePlan } from '@/api/scheduling'
import { addDays, mondayOf, shanghaiDate } from '@/utils/scheduleDates'
import ScheduleView from '@/views/ScheduleView.vue'

const api = vi.hoisted(() => ({
  generateCombinedScheduleDraft: vi.fn(),
  getCombinedSchedule: vi.fn(),
  getScheduleDoctors: vi.fn(),
  getScheduleWeek: vi.fn(),
  publishCombinedSchedulePlan: vi.fn(),
}))

vi.mock('@/api/scheduling', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/scheduling')>(),
  ...api,
}))

const SelectStub = { name: 'ElSelect', props: ['modelValue'], template: '<div><slot /></div>' }
const NumberStub = { name: 'ElInputNumber', props: ['modelValue'], template: '<input type="number" :value="modelValue">' }
const InputStub = { name: 'ElInput', props: ['modelValue'], template: '<textarea :value="modelValue"></textarea>' }

describe('combined scheduling workbench', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    sessionStorage.clear()
  })

  it('restores a saved cross-department plan and regenerates it with the same candidates, settings, and locks', async () => {
    const weekStart = addDays(mondayOf(shanghaiDate()), 7)
    const doctors = [
      { doctor_id: 'DOC_001', name: '沈妍', title: '主治医师', department: '全科' },
      { doctor_id: 'DOC_002', name: '周明', title: '主治医师', department: '皮肤科' },
    ]
    const supportSlot = { doctor_id: 'DOC_002', date: weekStart, time_slot: 'AM' as const, capacity: 12 }
    const rest = { max_consecutive_work_days: 3, min_rest_days_per_week: 2 }
    const preferences = [{ type: 'BALANCE_WORKLOAD' as const, weight: 7 }]
    const rule = '每场安排一个医生，放十二个号。'
    const plan: CombinedSchedulePlan = {
      week_start: weekStart,
      plan_revision: 4,
      status: 'DRAFT',
      rule_text: rule,
      rest_constraints: rest,
      preferences,
      schedules: [
        { week_start: weekStart, department: '全科', revision: 4, status: 'DRAFT', rule_text: rule,
          doctors, slots: [supportSlot], locked_assignments: [supportSlot] },
        { week_start: weekStart, department: '皮肤科', revision: 4, status: 'DRAFT', rule_text: rule,
          doctors: [doctors[1]!], slots: [], locked_assignments: [] },
      ],
    }
    api.getScheduleDoctors.mockResolvedValue({ doctors })
    api.getScheduleWeek.mockResolvedValue({ schedules: [], issues: [] })
    api.getCombinedSchedule.mockResolvedValueOnce({ plan, issues: [] }).mockResolvedValue({ plan: null, issues: [] })
    api.generateCombinedScheduleDraft.mockResolvedValue({ plan, issues: [] })

    const options = { global: { stubs: {
      ElSelect: SelectStub,
      ElOption: { props: ['label'], template: '<span>{{ label }}</span>' },
      ElInputNumber: NumberStub,
      ElInput: InputStub,
      ElCheckbox: { template: '<button type="button" @click="$emit(\'update:model-value\', true)"><slot /></button>' },
      ElButton: { template: '<button type="button"><slot /></button>' },
      ElDatePicker: true,
      ElRadioGroup: true,
      ElRadioButton: true,
      ElDialog: true,
    } } }
    const wrapper = mount(ScheduleView, options)
    const button = (label: string) => wrapper.findAll('button').find(item => item.text() === label)!

    try {
      await flushPromises()
      await button('跨科室联合排班').trigger('click')
      await flushPromises()

      expect(api.getCombinedSchedule).toHaveBeenCalledWith(weekStart)
      expect(wrapper.get('[aria-label="全科的候选医生"]').text()).toContain('周明 · 皮肤科')
      expect(wrapper.findAllComponents(SelectStub).map(item => item.props('modelValue'))).toEqual([
        ['全科', '皮肤科'], ['DOC_001', 'DOC_002'], ['DOC_002'],
      ])
      expect(wrapper.get('textarea').element.value).toBe(rule)
      expect(wrapper.findAllComponents(NumberStub).map(item => item.props('modelValue'))).toEqual([3, 2, 7, 0])
      expect(wrapper.get('tbody').text()).toContain('原科室 皮肤科')
      expect(wrapper.get('tbody').text()).toContain('已锁定')
      expect(button('发布联合排班').element.disabled).toBe(false)

      await button('重新生成联合排班草稿').trigger('click')
      await flushPromises()
      expect(api.generateCombinedScheduleDraft).toHaveBeenCalledWith({
        week_start: weekStart,
        plan_revision: 4,
        departments: [
          { department: '全科', candidate_doctor_ids: ['DOC_001', 'DOC_002'] },
          { department: '皮肤科', candidate_doctor_ids: ['DOC_002'] },
        ],
        rule_text: rule,
        rest_constraints: rest,
        preferences,
        locked_assignments: [{ ...supportSlot, department: '全科' }],
      })

      await button('下一周').trigger('click')
      await flushPromises()
      expect(api.getCombinedSchedule).toHaveBeenLastCalledWith(addDays(weekStart, 7))
      expect(wrapper.get('textarea').element.value).toBe('')
      expect(wrapper.find('tbody').exists()).toBe(false)
      expect(button('发布联合排班').element.disabled).toBe(true)

      const reopened = mount(ScheduleView, options)
      try {
        await flushPromises()
        expect(api.getCombinedSchedule).toHaveBeenCalledTimes(3)
        expect(api.getCombinedSchedule).toHaveBeenLastCalledWith(addDays(weekStart, 7))
        expect(reopened.get('#combined-rule-title').text()).toBe('跨科室联合排班')
      } finally {
        reopened.unmount()
      }
    } finally {
      wrapper.unmount()
    }
  })
})
