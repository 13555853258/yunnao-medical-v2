import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import Exams from '../components/OutpatientExams.vue'
import { gateway } from '../api/online'

vi.mock('../api/online', () => ({ gateway: vi.fn() }))

afterEach(() => {
  vi.restoreAllMocks()
  gateway.mockReset()
})

it('shows PERFORMED as sampled, keeps the encounter blocked, and offers no report review action', async () => {
  gateway.mockResolvedValueOnce({
    total: 1,
    items: [
      {
        exam_id: 'EXAM_1',
        code: 'CBC',
        name: '血常规',
        price_cents: 1500,
        status: 'PERFORMED',
        performed_at_ms: 3000,
      },
    ],
  })
  const view = mount(Exams, {
    props: { encounterId: 'ENC_1', readonly: true },
    global: {
      stubs: {
        ElButton: { template: '<button><slot /></button>' },
      },
    },
  })
  try {
    await flushPromises()
    expect(view.text()).toContain('已采样')
    expect(view.find('article button').exists()).toBe(false)
    expect(view.emitted('blocked').at(-1)).toEqual([true])
  } finally {
    view.unmount()
  }
})
