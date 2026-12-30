import { effectScope, ref } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearConsultDrafts, useConsultDrafts } from '@/utils/consult-drafts'

const original = { url: location.href, state: history.state }
let scope: ReturnType<typeof effectScope>
beforeEach(() => { scope = effectScope() })
function visit(patient: string, id: string) {
  return scope.run(() => {
    const complaint = ref('')
    const reply = ref('')
    const draft = useConsultDrafts(() => patient, () => id, complaint, reply)
    return { complaint, reply, ...draft }
  })!
}

afterEach(() => {
  scope.stop()
  clearConsultDrafts()
  history.replaceState(original.state, '', original.url)
  vi.useRealTimers()
})

it('isolates text by entry, patient and conversation, and forgets sent, expired and logged-out drafts', () => {
  vi.useFakeTimers()
  history.replaceState({ position: 1 }, '', '#/pages/consult/index')
  visit('A', '').complaint.value = '主诉草稿'
  expect(visit('A', '').complaint.value).toBe('主诉草稿')
  expect(JSON.stringify(history.state)).not.toContain('主诉草稿')
  history.replaceState({ position: 2 }, '', '#/pages/consult/index')
  expect(visit('A', '').complaint.value).toBe('')
  visit('A', 'SES_1').reply.value = '未发送'
  expect(visit('B', 'SES_1').reply.value).toBe('')
  expect(visit('A', 'SES_2').reply.value).toBe('')
  const resumed = visit('A', 'SES_1')
  expect(resumed.reply.value).toBe('未发送')
  resumed.discardDraft()
  expect(visit('A', 'SES_1').reply.value).toBe('')
  resumed.reply.value = '过期'
  vi.advanceTimersByTime(31 * 60 * 1000)
  expect(visit('A', 'SES_1').reply.value).toBe('')
  resumed.reply.value = '退出'
  clearConsultDrafts()
  expect(visit('A', 'SES_1').reply.value).toBe('')
})

it('recovers the intended recipient and the original retry ID with the H5 complaint', () => {
  history.replaceState({ position: 3 }, '', '#/pages/consult/index')
  function intake() {
    return scope.run(() => {
      const fields = {
        ai: ref(false), selectedId: ref<string | number>(), handoff: ref(), reports: ref([]),
        reportOpen: ref(false), activeReport: ref(0), pendingRequest: ref(), media: ref<string[]>([]),
        state: () => undefined, sending: () => false,
      }
      const text = ref('')
      useConsultDrafts(() => 'A', () => '', text, ref(''), fields)
      return { ...fields, text }
    })!
  }
  const first = intake()
  first.ai.value = true
  first.text.value = '主诉'
  expect(intake().ai.value).toBe(true)
  first.ai.value = false
  first.selectedId.value = 'DOC_1'
  first.pendingRequest.value = { key: 'same-body', id: 'retry-1' }
  const restored = intake()
  expect(restored.ai.value).toBe(false)
  expect(restored.selectedId.value).toBe('DOC_1')
  expect(restored.pendingRequest.value).toEqual({ key: 'same-body', id: 'retry-1' })
})
