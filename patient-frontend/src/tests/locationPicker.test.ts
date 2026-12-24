import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import LocationPicker from '@/features/indoor-navigation/LocationPicker.vue'

const locations = [
  { id: 'new-lobby', name: '门诊大厅', floor: 1 },
  { id: 'new-ct', name: '影像检查室', floor: 2 },
  { id: 'new-desk', name: '影像服务台', floor: 1 },
]
describe('shared location picker', () => {
  it('uses API names, combines search with floor filtering, and emits only an explicit choice', async () => {
    const picker = mount(LocationPicker, { props: { locations, title: '选择地点' } })
    expect(picker.findAll('.location-result')).toHaveLength(3)
    expect(picker.emitted('select')).toBeUndefined()
    await picker.find('input').setValue('影像')
    expect(picker.findAll('.location-result')).toHaveLength(2)
    await picker.findAll('.floor-chip').find(button => button.text() === '2楼')!.trigger('tap')
    expect(picker.findAll('.location-result')).toHaveLength(1)
    expect(picker.find('.location-result').text()).toContain('影像检查室')
    expect(picker.find('.location-result').text()).toContain('2楼')
    await picker.find('.location-result').trigger('tap')
    expect(picker.emitted('select')).toEqual([['new-ct']])
    await picker.find('.close-picker').trigger('tap')
    expect(picker.emitted('close')).toHaveLength(1)
  })
  it('shows an empty result without inventing a location', async () => {
    const picker = mount(LocationPicker, { props: { locations, title: '选择地点' } })
    await picker.find('input').setValue('不存在的地点')
    expect(picker.findAll('.location-result')).toHaveLength(0)
    expect(picker.text()).toContain('未找到地点')
    expect(picker.emitted('select')).toBeUndefined()
  })
})
