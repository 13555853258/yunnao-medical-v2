import { nextTick, ref, watch } from 'vue'

export function useOnlineThreadScroll(view) {
  const thread = ref()
  const unread = ref(false)
  const positions = new Map()

  function atEnd(el) {
    return el.scrollHeight - el.clientHeight - el.scrollTop <= 40
  }

  function onScroll() {
    if (thread.value && atEnd(thread.value)) unread.value = false
  }

  function latest() {
    const el = thread.value
    if (el) el.scrollTop = el.scrollHeight
    unread.value = false
  }

  // Read the old viewport before Vue replaces the messages.
  watch(view, async (detail, previous) => {
    const el = thread.value
    const changed = detail?.session_id !== previous?.session_id
    if (changed && previous && el) {
      if (atEnd(el)) positions.delete(previous.session_id)
      else positions.set(previous.session_id, {
        top: el.scrollTop, count: previous.messages?.length || 0, unread: unread.value,
      })
    }
    if (!detail) return
    const count = detail.messages?.length || 0
    const added = count > (previous?.messages?.length || 0)
    const follow = !el || atEnd(el) || (added && detail.messages.at(-1).role === 'assistant')
    await nextTick()
    if (!thread.value || view.value !== detail) return
    if (changed) {
      const saved = positions.get(detail.session_id)
      if (!saved) return latest()
      thread.value.scrollTop = saved.top
      unread.value = !atEnd(thread.value) && (saved.unread || count > saved.count)
    } else if (follow) latest()
    else if (added) unread.value = true
  })

  return { thread, unread, latest, onScroll }
}
