import { ref, watch, type Ref } from 'vue'
import { getAppointmentQueue, type AppointmentQueue } from '@/api/patient-visit-guidance'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { subscribeToQueueCalls } from '@/utils/queue-events'

export function useOutpatientQueue(appointmentId: Ref<string>, visible: Ref<boolean>) {
  const queue = ref<AppointmentQueue>()
  const error = ref('')
  watch([appointmentId, visible], ([id, shown], [previousId], onCleanup) => {
    const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
    if (id !== previousId || !shown || !token) {
      queue.value = undefined
      error.value = ''
    }
    if (!id || !shown || !token) return

    let active = true
    let pending = false
    let refreshAgain = false
    const current = () => active && uni.getStorageSync(PATIENT_TOKEN_KEY) === token
    async function refresh() {
      if (!current()) {
        if (active) queue.value = undefined
        return
      }
      if (pending) { refreshAgain = true; return }
      pending = true
      try {
        const next = await getAppointmentQueue(id)
        if (current() && next.appointment_id === id) {
          queue.value = next
          error.value = ''
        }
      } catch {
        if (current()) error.value = '队列刷新失败，请留意现场叫号。'
      } finally {
        pending = false
        if (refreshAgain && current()) { refreshAgain = false; void refresh() }
      }
    }

    const unsubscribe = subscribeToQueueCalls(id, () => { void refresh() })
    const timer = setInterval(() => { if (current()) void refresh(); else stop() }, 5000)
    function stop() {
      active = false
      clearInterval(timer)
      unsubscribe()
      queue.value = undefined
    }
    onCleanup(stop)
    void refresh()
  }, { immediate: true, flush: 'sync' })
  return { queue, error }
}
