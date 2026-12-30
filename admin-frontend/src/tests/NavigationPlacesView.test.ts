import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, inject, provide, toRef, type Ref } from 'vue'
import Places from '@/views/NavigationPlacesView.vue'
import { listNavigationPlaces, saveNavigationPlace, type NavigationPlace } from '@/api/navigation-places'

vi.mock('@/api/navigation-places', () => ({ listNavigationPlaces: vi.fn(), saveNavigationPlace: vi.fn() }))
const place: NavigationPlace = { id: 'model:demo-2-32', name: '影像质控室', floor: 2, description: '原介绍', version: 3 }
const rowsKey = Symbol('places')
const Table = defineComponent({ props: ['data'], setup(props, { slots }) {
  provide(rowsKey, toRef(props, 'data')); return () => h('div', slots.default?.())
} })
const Column = defineComponent({ props: ['prop'], setup(props, { slots }) {
  const rows = inject<Ref<NavigationPlace[]>>(rowsKey)!
  return () => h('div', rows.value.flatMap(row => slots.default?.({ row })
    ?? [String(row[props.prop as keyof NavigationPlace] || '')]))
} })
function open() {
  return mount(Places, { global: { directives: { loading: {} }, stubs: {
    ElTable: Table, ElTableColumn: Column,
    ElButton: { template: '<button><slot /></button>' },
    ElInput: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
    ElSelect: { template: '<div><slot /></div>' }, ElOption: true,
    ElAlert: { props: ['title'], template: '<p>{{ title }}</p>' },
    ElDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /><slot name="footer" /></div>' },
  } } })
}
beforeEach(() => {
  vi.mocked(listNavigationPlaces).mockReset().mockResolvedValue({ items: [place] })
  vi.mocked(saveNavigationPlace).mockReset().mockResolvedValue({ updated: true })
})

it('edits a model description with its stable ID and version', async () => {
  const page = open(); await flushPromises()
  expect(page.text()).toContain('影像质控室')
  expect(page.text()).toContain('地图标注')
  await page.findAll('button').find(button => button.text() === '编辑')!.trigger('click')
  await page.get('[aria-label="地点介绍"]').setValue('影像质量检查与管理用房。')
  await page.findAll('button').find(button => button.text() === '保存介绍')!.trigger('click')
  await flushPromises()
  expect(saveNavigationPlace).toHaveBeenCalledWith({ id: place.id, version: 3, description: '影像质量检查与管理用房。' })
  expect(listNavigationPlaces).toHaveBeenCalledTimes(2)
  page.unmount()
})

it('keeps the editor content when the server rejects a stale version', async () => {
  vi.mocked(saveNavigationPlace).mockRejectedValue(new Error('地点资料已更新，请刷新后重新编辑'))
  const page = open(); await flushPromises()
  await page.findAll('button').find(button => button.text() === '编辑')!.trigger('click')
  await page.get('[aria-label="地点介绍"]').setValue('待保存的介绍')
  await page.findAll('button').find(button => button.text() === '保存介绍')!.trigger('click')
  await flushPromises()
  expect(page.text()).toContain('地点资料已更新')
  expect((page.get('[aria-label="地点介绍"]').element as HTMLInputElement).value).toBe('待保存的介绍')
  page.unmount()
})
