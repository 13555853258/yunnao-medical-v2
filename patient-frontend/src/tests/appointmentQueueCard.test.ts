import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AppointmentQueueCard from '@/components/AppointmentQueueCard.vue'
import type { AppointmentQueue } from '@/api/patient-visit-guidance'

vi.mock('@/api/patient-visit-guidance', () => ({
  examJourneyUrl: (id?: string) => id ? `/pages/exam-journey/index?mode=normal&target=${id}` : '/pages/exam-journey/index?mode=exam',
}))

const baseQueue: AppointmentQueue = {
  appointment_id: 'APPT_1', queue_no: 'A021', current_no: 'A020', ahead_count: 1,
  estimated_minutes: 4, queue_status: 'WAITING', called_at_ms: null,
  location_id: 'DOC_001', location_name: '呼吸内科诊室',
}

const mountCard = (queue: AppointmentQueue) =>
  mount(AppointmentQueueCard, { props: { queue } })

describe('AppointmentQueueCard 状态展示', () => {
  it('候诊中保留实时叫号和候诊信息', () => {
    const wrapper = mountCard(baseQueue)
    const text = wrapper.text()
    expect(text).toContain('实时叫号')
    expect(text).toContain('候诊中')
    expect(text).toContain('A020')
    expect(text).toContain('约 4 分钟')
    expect(wrapper.find('navigator').exists()).toBe(true)
    expect(text).toContain('请以现场叫号为准')
  })

  it('候诊中缺少当前号时不展示空字段', () => {
    const wrapper = mountCard({ ...baseQueue, current_no: null })
    expect(wrapper.text()).not.toContain('当前号')
  })

  it('门诊已叫号时保留状态和诊室导航入口', () => {
    const wrapper = mountCard({ ...baseQueue, queue_status: 'CALLED' })
    expect(wrapper.text()).toContain('实时叫号')
    expect(wrapper.text()).toContain('已叫号')
    expect(wrapper.text()).toContain('呼吸内科诊室')
    expect(wrapper.text()).toContain('前往科室')
    expect(wrapper.text()).toContain('约 4 分钟')
    expect(wrapper.get('navigator').attributes('url')).toBe('/pages/exam-journey/index?mode=normal&target=DOC_001')
  })

  it('接诊中不显示更新中和无效候诊信息', () => {
    const wrapper = mountCard({ ...baseQueue, queue_status: 'IN_PROGRESS', current_no: null })
    const text = wrapper.text()
    expect(text).toContain('医生正在接诊')
    expect(text).not.toContain('更新中')
    expect(text).not.toContain('实时叫号')
    expect(text).not.toContain('预计等待')
    expect(text).not.toContain('前方人数')
    expect(wrapper.find('navigator').exists()).toBe(false)
    expect(text).not.toContain('前往科室')
    expect(text).not.toContain('请以现场叫号为准')
  })

  it('已完成时收起叫号和候诊信息，仅保留结束提示', () => {
    const wrapper = mountCard({ ...baseQueue, queue_status: 'COMPLETED', current_no: null })
    const text = wrapper.text()
    expect(text).toContain('本次就诊已完成')
    expect(text).toContain('本次叫号流程已结束')
    expect(text).not.toContain('实时叫号')
    expect(text).not.toContain('更新中')
    expect(text).not.toContain('预计等待')
    expect(text).not.toContain('前方人数')
    expect(text).not.toContain('前往诊室')
    expect(text).not.toContain('请以现场叫号为准')
    expect(text).not.toContain('A021')
    expect(wrapper.find('navigator').exists()).toBe(false)
    expect(wrapper.find('.queue-metrics').exists()).toBe(false)
  })

  it('检查复用呈现但不填充门诊号或推算前方人数', () => {
    const wrapper = mount(AppointmentQueueCard, { props: { kind: 'exam', queue: { queue_status: 'WAITING', location_id: 'blood', location_name: '采血处', my_position: 3 }, error: '离线' } })
    expect(wrapper.text()).toContain('候检中')
    expect(wrapper.text()).toContain('第 3 位')
    expect(wrapper.text()).not.toContain('暂不可用')
    expect(wrapper.text()).not.toContain('2 人')
    expect(wrapper.text()).not.toContain('NaN')
    expect(wrapper.text()).toContain('以上为上次查询结果')
    expect(wrapper.find('navigator').exists()).toBe(false)
  })

  it('检查候检卡片只展示队列信息，不提供重复前往按钮', () => {
    const wrapper = mount(AppointmentQueueCard, { props: { kind: 'exam', queue: { queue_status: 'WAITING', location_id: 'blood', location_name: '采血处', my_position: 3 } } })
    expect(wrapper.text()).toContain('采血处')
    expect(wrapper.find('navigator').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('前往当前检查')
  })
})
