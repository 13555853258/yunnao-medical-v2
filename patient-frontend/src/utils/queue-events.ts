import { API_BASE_URL } from '@/utils/request'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'

export function subscribeToQueueCalls(appointmentId: string, onCall: () => void): () => void {
  let stopped = false
  let task: any
  let controller: AbortController | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let buffer = ''

  const consume = (chunk: string) => {
    buffer += chunk
    const events = buffer.split(/\r?\n\r?\n/)
    buffer = events.pop() || ''
    for (const event of events) {
      const name = event.split(/\r?\n/).find(line => line.startsWith('event:'))?.slice(6).trim()
      if (name === 'called' || name === 'ready') onCall()
    }
  }

  const reconnect = () => {
    if (!stopped) retry = setTimeout(connect, 1500)
  }

  const connect = async () => {
    const token = String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
    if (!token || stopped) return
    buffer = ''
    // #ifdef H5
    controller = new AbortController()
    try {
      const response = await fetch(`${API_BASE_URL}/v1/ai-triage/appointments/${encodeURIComponent(appointmentId)}/queue/events`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        signal: controller.signal,
      })
      if (!response.ok || !response.body) throw new Error('叫号连接失败')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      while (!stopped) {
        const { done, value } = await reader.read()
        if (done) break
        consume(decoder.decode(value, { stream: true }))
      }
    } catch {
      // Reconnect while the appointment page remains visible.
    }
    reconnect()
    return
    // #endif
    // #ifndef H5
    task = (uni as any).request({
      url: `${API_BASE_URL}/v1/ai-triage/appointments/${encodeURIComponent(appointmentId)}/queue/events`,
      method: 'GET',
      header: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      enableChunked: true,
      success: reconnect,
      fail: reconnect,
    })
    // Queue event names and appointment IDs are ASCII.
    task?.onChunkReceived?.((res: { data: ArrayBuffer }) => {
      let chunk = ''
      for (const byte of new Uint8Array(res.data)) chunk += String.fromCharCode(byte)
      consume(chunk)
    })
    // #endif
  }

  void connect()
  return () => {
    stopped = true
    if (retry) clearTimeout(retry)
    controller?.abort()
    task?.abort?.()
  }
}
