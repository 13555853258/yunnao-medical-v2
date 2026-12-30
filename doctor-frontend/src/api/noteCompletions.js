import { gateway } from './online'

export async function streamNote(id, data, signal, receive) {
  const body = await gateway('/ai-triage/doctor/encounters/' + encodeURIComponent(id) + '/completions', {
    method: 'POST', data, signal, stream: true,
  })
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) throw Error('补全连接已断开')
      pending += decoder.decode(value, { stream: true })
      const lines = pending.split('\n')
      pending = lines.pop()
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (event.done) return
        if (event.error) throw Object.assign(Error('补全未完成'), { code: event.error === 'stale' ? 40901 : event.error === 'timeout' ? 50401 : 50301 })
        receive(event)
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
