import { getCurrentInstance, nextTick, ref, watch, type Ref } from 'vue'

export function useMessageScroll(sessionId: () => string | undefined, messageCount: () => number, handoff: Ref<boolean>, pending: () => boolean) {
  const messageList = ref<{ $el: HTMLElement }>()
  const scrollTarget = ref('')
  const hasNewMessages = ref(false)
  const readingLong = ref(false)
  let following = true
  let revision = 0
  let positioned = ''
  // #ifdef MP-WEIXIN
  const instance = getCurrentInstance()?.proxy
  // #endif

  function onMessageScroll(event: { detail: { deltaY: number; scrollTop: number; scrollHeight: number } }) {
    const { deltaY, scrollTop, scrollHeight } = event.detail
    // #ifdef H5
    // The browser also emits an upward scroll when the input shrinks.
    const height = messageList.value?.$el?.clientHeight
    if (height && scrollHeight - scrollTop - height <= 40) {
      followLatest()
      return
    }
    // #endif
    if (deltaY > 0) {
      following = false
      scrollTarget.value = ''
    }
  }

  function followLatest() {
    following = true
    readingLong.value = false
    hasNewMessages.value = false
  }

  async function showLatest(forceEnd = false) {
    if (!following || handoff.value || (!sessionId() && !pending())) return
    const version = ++revision
    scrollTarget.value = ''
    await nextTick()
    if (!following || version !== revision) return
    const id = 'turn-' + (messageCount() - 1)
    const turnKey = sessionId() + '/' + id
    function position(height = 0, available = 0) {
      if (!following || version !== revision) return
      const firstView = !pending() && positioned !== turnKey
      if (!pending()) positioned = turnKey
      if (!forceEnd && firstView && available && height > available) {
        following = false
        readingLong.value = hasNewMessages.value = true
        scrollTarget.value = id
      } else scrollTarget.value = 'messages-end'
    }
    // #ifdef H5
    const list = messageList.value?.$el
    const turn = list?.querySelector?.('#' + id + ':not(.mine)')
    position(turn?.getBoundingClientRect().height, list?.clientHeight)
    // #endif
    // #ifdef MP-WEIXIN
    if (instance && typeof window === 'undefined' && uni.createSelectorQuery) {
      const query = uni.createSelectorQuery().in(instance)
      query.select('.messages').boundingClientRect()
      query.select('#' + id + '.received').boundingClientRect()
      query.exec(([list, turn]) => position(turn?.height, list?.height))
    }
    // #endif
  }

  function scrollIfFollowing() { return showLatest() }

  function jumpToLatest() {
    followLatest()
    void showLatest(true)
  }

  watch([sessionId, messageCount, handoff],
    ([id, count, transferring], [previousId, previousCount, wasTransferring]) => {
      if (!id || transferring) return
      if (id !== previousId || wasTransferring) {
        followLatest()
        void scrollIfFollowing()
      }
      else if (count > previousCount && !following) {
        readingLong.value = false
        hasNewMessages.value = true
      }
      else void scrollIfFollowing()
    })

  return { messageList, scrollTarget, hasNewMessages, readingLong, onMessageScroll, followLatest, jumpToLatest, scrollIfFollowing }
}
