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
