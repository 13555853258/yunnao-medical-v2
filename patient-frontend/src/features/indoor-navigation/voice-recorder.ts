interface RecordedAudio {
  tempFilePath: string
  duration?: number
}

interface Capture {
  started: boolean
  onStarted?: () => void
  ending: 'stop' | 'cancel' | null
  resolve: (audio: RecordedAudio | null) => void
  reject: (error: Error) => void
}

let recorder: UniApp.RecorderManager | undefined
let active: Capture | undefined

function getRecorder() {
  if (recorder) return recorder
  const manager = uni.getRecorderManager()
  manager.onStart(() => {
    if (!active) return
    active.started = true
    if (active.ending) manager.stop()
    else active.onStarted?.()
  })
  manager.onStop((audio: RecordedAudio) => {
    const capture = active
    active = undefined
    if (!capture) return
    if (capture.ending === 'cancel') capture.resolve(null)
    else if (audio?.tempFilePath) capture.resolve(audio)
    else capture.reject(new Error('没有获得录音，请重试。'))
  })
  manager.onError(() => {
    const capture = active
    active = undefined
    if (!capture) return
    if (capture.ending === 'cancel') capture.resolve(null)
    else capture.reject(new Error('无法录音，请检查麦克风权限。'))
  })
  recorder = manager
  return manager
}

export function startVoiceRecording(onStarted?: () => void) {
  if (active) throw new Error('上一段录音正在结束，请稍后重试。')
  const manager = getRecorder()
  let capture!: Capture
  const audio = new Promise<RecordedAudio | null>((resolve, reject) => {
    capture = { started: false, onStarted, ending: null, resolve, reject }
  })
  active = capture
  try {
    manager.start({ duration: 30_000, sampleRate: 16_000, numberOfChannels: 1, encodeBitRate: 48_000, format: 'mp3' })
  } catch {
    active = undefined
    capture.reject(new Error('无法录音，请检查麦克风权限。'))
  }

  function end(ending: 'stop' | 'cancel') {
    if (active !== capture) return
    if (capture.ending) {
      if (ending === 'cancel') capture.ending = 'cancel'
      return
    }
    capture.ending = ending
    if (capture.started) manager.stop()
  }

  return { audio, stop: () => end('stop'), cancel: () => end('cancel') }
}
