import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CombinedSchedulePlan } from '@/api/scheduling'
import { addDays, mondayOf, shanghaiDate } from '@/utils/scheduleDates'
import ScheduleView from '@/views/ScheduleView.vue'

const api = vi.hoisted(() => ({
  generateCombinedScheduleDraft: vi.fn(),
  getCombinedSchedule: vi.fn(),
  getDepartmentSchedule: vi.fn(),
  getScheduleDoctors: vi.fn(),
  getScheduleWeek: vi.fn(),
  getScheduleHistoryAnalysis: vi.fn(),
  publishCombinedSchedulePlan: vi.fn(),
  saveScheduleDraft: vi.fn(),
  splitCombinedScheduleDraft: vi.fn(),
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

  it('uses the current unified scheduling API by default', async () => {
    const { schedulingMode, schedulingHome } = await import('@/api/scheduling')
    expect(schedulingMode).toBe(true)
    expect(schedulingHome).toBe('/operations')
  })

  it('restores a saved cross-department plan and regenerates it with the same candidates', async () => {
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
    api.getScheduleHistoryAnalysis.mockResolvedValue({ departments: [], recommendations: [] })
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
      await button('全院统一排班').trigger('click')
      await flushPromises()

      expect(api.getCombinedSchedule).toHaveBeenCalledWith(weekStart)
      expect(api.getScheduleHistoryAnalysis).toHaveBeenCalledWith(weekStart, 4)
      expect(wrapper.get('.global-scope').text()).toContain('本周将覆盖 2 个科室、3 位医生')
      expect(wrapper.get('.department-summary').text()).toContain('全科')
      expect(wrapper.get('.department-summary').text()).toContain('皮肤科')
      expect(wrapper.get('[aria-label="全科的候选医生"]').text()).toContain('周明 皮肤科')
      expect(wrapper.findAllComponents(SelectStub).map(item => item.props('modelValue'))).toEqual([
        ['全科', '皮肤科'], ['DOC_001', 'DOC_002'], ['DOC_002'],
      ])
      expect(wrapper.get('textarea').element.value).toBe(rule)
      expect(wrapper.findAllComponents(NumberStub).map(item => item.props('modelValue'))).toEqual([3, 2, 7, 0])
      expect(wrapper.get('tbody').text()).toContain('原科室 皮肤科')
      expect(wrapper.get('tbody').text()).toContain('修改')
      expect(button('统一发布全院排班').element.disabled).toBe(false)

      await button(`${weekStart.slice(5)} 周一`).trigger('click')
      await flushPromises()
      expect(wrapper.get('table').classes()).toContain('day-view-table')
      expect(wrapper.get('table').text()).toContain('时段总号数')
      expect(wrapper.get('table').text()).toContain('全天总号数')
      expect(wrapper.findAll('.day-period-total')[0]!.text()).toBe('12 个号')
      expect(wrapper.findAll('.day-period-total')[1]!.text()).toBe('0 个号')
      expect(wrapper.find('.day-total-cell').text()).toBe('12 个号')

      await button('重新生成全院草稿').trigger('click')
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
        history_aware: true,
        history_weeks: 4,
        locked_assignments: [{ ...supportSlot, department: '全科' }],
      })

      await button('下一周').trigger('click')
      await flushPromises()
      expect(api.getCombinedSchedule).toHaveBeenLastCalledWith(addDays(weekStart, 7))
      expect(wrapper.get('textarea').element.value).toBe('')
      expect(wrapper.find('tbody').exists()).toBe(false)
      expect(wrapper.findAll('button').some(item => item.text() === '统一发布全院排班')).toBe(false)

      const reopened = mount(ScheduleView, options)
      try {
        await flushPromises()
        expect(api.getCombinedSchedule).toHaveBeenCalledTimes(3)
        expect(api.getCombinedSchedule).toHaveBeenLastCalledWith(addDays(weekStart, 7))
        expect(reopened.get('#combined-rule-title').text()).toBe('全院统一排班')
      } finally {
        reopened.unmount()
      }
    } finally {
      wrapper.unmount()
    }
  })

  it('splits a global draft and offers one hospital-wide publication from the overview', async () => {
    const weekStart = addDays(mondayOf(shanghaiDate()), 7)
    const doctors = [
      { doctor_id: 'DOC_001', name: '沈妍', title: '主治医师', department: '全科' },
      { doctor_id: 'DOC_002', name: '周明', title: '主治医师', department: '皮肤科' },
    ]
    const rule = '所有科室工作日每场安排一位医生，每场十二个号。'
    const plan: CombinedSchedulePlan = {
      week_start: weekStart,
      plan_revision: 1,
      status: 'DRAFT',
      rule_text: rule,
      rest_constraints: {},
      preferences: [],
      schedules: doctors.map(doctor => ({
        week_start: weekStart,
        department: doctor.department,
        revision: 1,
        status: 'DRAFT',
        rule_text: rule,
        doctors: [doctor],
        slots: [{ doctor_id: doctor.doctor_id, date: weekStart, time_slot: 'AM', capacity: 12 }],
        locked_assignments: [],
      })),
    }
    const splitPlan: CombinedSchedulePlan = { ...plan, plan_revision: 2, status: 'SPLIT' }
    api.getScheduleDoctors.mockResolvedValue({ doctors })
    api.getScheduleWeek.mockResolvedValue({ schedules: plan.schedules, issues: [] })
    api.getCombinedSchedule.mockResolvedValueOnce({ plan, issues: [] }).mockResolvedValue({ plan: splitPlan, issues: [] })
    api.splitCombinedScheduleDraft.mockResolvedValue({ plan: splitPlan, issues: [] })

    const wrapper = mount(ScheduleView, { global: { stubs: {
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
    } } })
    const button = (label: string) => wrapper.findAll('button').find(item => item.text() === label)!

    try {
      await flushPromises()
      await button('全院统一排班').trigger('click')
      await flushPromises()
      expect(button('拆分为各科室草稿').element.disabled).toBe(false)

      await button('拆分为各科室草稿').trigger('click')
      await flushPromises()

      expect(api.splitCombinedScheduleDraft).toHaveBeenCalledWith({ week_start: weekStart, plan_revision: 1 })
      expect(api.getScheduleWeek).toHaveBeenLastCalledWith(weekStart)
      expect(wrapper.find('#combined-rule-title').exists()).toBe(false)
      expect(wrapper.get('table').text()).toContain('全科')
      expect(wrapper.get('table').text()).toContain('皮肤科')
      expect(button('统一发布全院排班')).toBeTruthy()
      expect(wrapper.get('#hospital-review-title').text()).toBe('全院排班核对')
    } finally {
      wrapper.unmount()
    }
  })

  it.each([false, true])('returns from a department draft with unsaved changes: %s', async (editShift) => {
    const weekStart = addDays(mondayOf(shanghaiDate()), 7)
    const doctors = [
      { doctor_id: 'DOC_001', name: '沈妍', title: '主治医师', department: '全科' },
      { doctor_id: 'DOC_002', name: '周明', title: '主治医师', department: '皮肤科' },
    ]
    const departmentSchedule = {
      week_start: weekStart,
      department: '全科',
      revision: 2,
      status: 'DRAFT' as const,
      rule_text: '所有科室周一上午安排一位医生。',
      doctors: [doctors[0]!],
      slots: [{ doctor_id: 'DOC_001', date: weekStart, time_slot: 'AM' as const, capacity: 12 }],
    }
    const plan: CombinedSchedulePlan = {
      week_start: weekStart,
      plan_revision: 1,
      status: 'DRAFT',
      rule_text: '所有科室周一上午安排一位医生。',
      rest_constraints: {},
      preferences: [],
      schedules: [departmentSchedule, {
        ...departmentSchedule,
        department: '皮肤科',
        doctors: [doctors[1]!],
        slots: [{ doctor_id: 'DOC_002', date: weekStart, time_slot: 'AM', capacity: 12 }],
      }],
    }
    const splitPlan: CombinedSchedulePlan = { ...plan, plan_revision: 2, status: 'SPLIT' }
    api.getScheduleDoctors.mockResolvedValue({ doctors })
    api.getScheduleWeek.mockResolvedValue({ schedules: plan.schedules, issues: [] })
    api.getDepartmentSchedule.mockResolvedValue({ schedule: departmentSchedule, issues: [] })
    api.getCombinedSchedule.mockResolvedValueOnce({ plan, issues: [] }).mockResolvedValue({ plan: splitPlan, issues: [] })
    api.splitCombinedScheduleDraft.mockResolvedValue({ plan: splitPlan, issues: [] })
    const savedSchedule = {
      ...departmentSchedule,
      revision: 3,
      slots: departmentSchedule.slots.map(slot => ({ ...slot, capacity: 8 })),
    }
    api.saveScheduleDraft.mockResolvedValueOnce({ schedule: null, issues: ['班次需要调整'] })
      .mockResolvedValueOnce({ schedule: savedSchedule, issues: [] })

    const wrapper = mount(ScheduleView, { global: { stubs: {
      ElSelect: SelectStub,
      ElOption: { props: ['label'], template: '<span>{{ label }}</span>' },
      ElInputNumber: NumberStub,
      ElInput: InputStub,
      ElCheckbox: { template: '<button type="button" @click="$emit(\'update:model-value\', true)"><slot /></button>' },
      ElButton: { template: '<button type="button"><slot /></button>' },
      ElDatePicker: true,
      ElRadioGroup: true,
      ElRadioButton: true,
      ElDialog: {
        props: ['modelValue'],
        template: '<div v-if="modelValue" role="dialog"><slot /><slot name="footer" /></div>',
      },
      ElForm: { template: '<div><slot /></div>' },
      ElFormItem: { template: '<div><slot /></div>' },
    } } })
    const button = (label: string) => wrapper.findAll('button').find(item => item.text() === label)!

    try {
      await flushPromises()
      await button('全院统一排班').trigger('click')
      await flushPromises()
      await button('拆分为各科室草稿').trigger('click')
      await flushPromises()
      await button('草稿').trigger('click')
      await flushPromises()

      expect(api.getDepartmentSchedule).toHaveBeenCalledWith({ week_start: weekStart, department: '全科' })
      expect(button('返回全院总表')).toBeTruthy()
      expect(button('保存草稿')).toBeUndefined()
      expect(wrapper.findAll('button').some(item => item.text() === '发布排班')).toBe(false)

      if (editShift) {
        await button('修改').trigger('click')
        wrapper.getComponent(NumberStub).vm.$emit('update:modelValue', 8)
        await button('确认调整').trigger('click')
        await button('保存并返回全院总表').trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('班次需要调整')
        expect(wrapper.get('tbody').text()).toContain('8 个号')
        expect(wrapper.find('#combined-rule-title').exists()).toBe(false)
      }

      await button(editShift ? '保存并返回全院总表' : '返回全院总表').trigger('click')
      await flushPromises()

      if (editShift) {
        expect(api.saveScheduleDraft).toHaveBeenCalledTimes(2)
        expect(api.saveScheduleDraft).toHaveBeenLastCalledWith({
          week_start: weekStart,
          department: '全科',
          revision: 2,
          slots: savedSchedule.slots,
        })
      } else {
        expect(api.saveScheduleDraft).not.toHaveBeenCalled()
      }
      expect(api.getCombinedSchedule).toHaveBeenLastCalledWith(weekStart)
      expect(wrapper.find('#combined-rule-title').exists()).toBe(true)
      expect(button('统一发布全院排班')).toBeTruthy()
    } finally {
      wrapper.unmount()
    }
  })
})
