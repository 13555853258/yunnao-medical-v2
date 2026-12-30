import { flushPromises, mount } from '@vue/test-utils'
import { ElMessageBox } from 'element-plus'
import { afterEach, expect, it, vi } from 'vitest'
import { defineComponent, h, inject, provide, toRef } from 'vue'
import type { PropType, Ref } from 'vue'
import type { ManagedKnowledge } from '@/api/hospital-knowledge'
import HospitalKnowledgeView from '@/views/HospitalKnowledgeView.vue'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  publish: vi.fn(),
  save: vi.fn(),
}))

vi.mock('@/api/hospital-knowledge', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/hospital-knowledge')>(),
  hospitalKnowledge: api,
}))

const rowsKey = Symbol('knowledge test rows')
const TableStub = defineComponent({
  props: { data: { type: Array as PropType<ManagedKnowledge[]>, required: true } },
  setup(props, { slots }) {
    provide(rowsKey, toRef(props, 'data'))
    return () => h('div', slots.default?.())
  },
})

it('lets administrators associate service hours with a map place and preserves the ID on save', async () => {
  const draft: ManagedKnowledge = {
    id: 'HOURS_BLOOD', version: 1, status: 'DRAFT', published_version: null, updated_at_ms: 0,
    category: 'SERVICE_HOURS', question: '采血处几点开放？', answer: '08:00—11:00。',
    campus: null, exam_name: null, source_title: '采血服务公告', source_url: null,
    source_note: '现场公示', navigation_location_id: null,
  }
  api.list.mockResolvedValue({ items: [draft] })
  api.save.mockResolvedValue(undefined)
  const wrapper = mount(HospitalKnowledgeView, {
    global: {
      stubs: {
        ElTable: TableStub, ElTableColumn: ColumnStub,
        ElButton: { template: '<button type="button"><slot /></button>' },
        ElDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /><slot name="footer" /></div>' },
        ElForm: { template: '<div><slot /></div>' },
        ElFormItem: { props: ['label'], template: '<label>{{ label }}<slot /></label>' },
        ElInput: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
        ElSelect: { template: '<div><slot /></div>' }, ElOption: true,
      },
      directives: { loading: {} },
    },
  })
  try {
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === '编辑')!.trigger('click')
    const location = wrapper.get('input[placeholder="填写后在对应地图地点卡片展示，如 blood、ct"]')
    await location.setValue('blood')
    await wrapper.findAll('button').find(button => button.text() === '保存草稿')!.trigger('click')
    await flushPromises()
    expect(api.save).toHaveBeenCalledWith('HOURS_BLOOD', 1, expect.objectContaining({
      category: 'SERVICE_HOURS', navigation_location_id: 'blood', answer: '08:00—11:00。',
    }))
  } finally {
    wrapper.unmount()
  }
})
const ColumnStub = defineComponent({
  setup(_props, { slots }) {
    const rows = inject<Ref<ManagedKnowledge[]>>(rowsKey)
    return () => h('div', rows?.value.flatMap(row => slots.default?.({ row }) ?? []))
  },
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

it('publishes the selected draft only after the administrator confirms its version', async () => {
  const draft: ManagedKnowledge = {
    id: 'GUIDE_1', version: 3, status: 'DRAFT', published_version: 2, updated_at_ms: 0,
    category: 'SERVICE_HOURS', question: '门诊几点开门？', answer: '工作日上午八点。',
    campus: null, exam_name: null, source_title: '门诊服务公告', source_url: null,
    source_note: '门诊大厅公示', navigation_location_id: null,
  }
  api.list.mockResolvedValueOnce({ items: [draft] })
    .mockResolvedValue({ items: [{ ...draft, status: 'PUBLISHED', published_version: 3 }] })
  api.publish.mockResolvedValueOnce(undefined)
  vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel').mockResolvedValueOnce('confirm')
  const wrapper = mount(HospitalKnowledgeView, {
    global: {
      stubs: {
        ElTable: TableStub,
        ElTableColumn: ColumnStub,
        ElButton: { template: '<button type="button"><slot /></button>' },
        ElDialog: true,
      },
      directives: { loading: {} },
    },
  })
  const publishButton = () => wrapper.findAll('button').find(button => button.text() === '发布')
  try {
    await flushPromises()
    expect(wrapper.text()).toContain('患者端可见第 2 版')
    expect(wrapper.text()).not.toContain('提交审核')

    await publishButton()?.trigger('click')
    await flushPromises()
    expect(api.publish).not.toHaveBeenCalled()

    await publishButton()?.trigger('click')
    await flushPromises()
    expect(api.publish).toHaveBeenCalledExactlyOnceWith('GUIDE_1', 3)
    expect(wrapper.text()).toContain('患者端可见第 3 版')
    expect(publishButton()).toBeUndefined()
  } finally {
    wrapper.unmount()
  }
})
