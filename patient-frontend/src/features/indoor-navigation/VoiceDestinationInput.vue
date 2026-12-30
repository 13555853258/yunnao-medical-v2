<template>
  <view v-if="available" class="voice-destination">
    <button class="voice-button" :class="{ recording, cancelling, 'is-disabled': disabled || transcribing }" :disabled="disabled || transcribing"
      :aria-label="(expectingOrigin ? '按住说出您当前的位置' : '按住说出起点和目的地') + '，松开发送，上滑取消'" :aria-busy="transcribing"
      @touchstart.stop="begin" @touchmove.stop.prevent="move" @touchend.stop="finish" @touchcancel.stop="cancelTouch">
      {{ transcribing ? '正在识别…' : cancelling ? '松开取消' : recording ? '正在听，松开发送' : preparing ? '正在开启麦克风…' : expectingOrigin ? '按住说出您当前的位置' : '按住说出起点和目的地' }}
    </button>
    <text class="voice-hint">{{ recording || preparing ? '上滑取消，最长录音 30 秒' : expectingOrigin ? '例如：我在一楼采血处。松开发送，上滑取消' : '例如：我在采血处，想去做彩超。松开发送，上滑取消' }}</text>
    <text v-if="context === 'exam'" class="voice-hint">检查目的地由检查安排确定，只需说当前位置；说出要去的地点将使用常规导航。</text>
    <text v-if="transcript" class="voice-transcript">您说：{{ transcript }}</text>
    <text v-if="notice" class="voice-notice" role="status">{{ notice }}</text>
    <view v-if="candidates.length" class="voice-candidates" :aria-label="candidateRole === 'origin' ? '请选择当前位置' : '请选择目的地'">
      <button v-for="location in candidates" :key="location.id" class="voice-candidate" :disabled="disabled" @tap="choose(location)">
        <text>{{ location.name }}</text><text class="voice-candidate-floor">{{ location.floor }}楼</text>
      </button>
    </view>
    <view v-if="readyToConfirm && draftStart && !candidates.length" class="voice-summary" aria-label="请核对导航位置">
      <text class="voice-summary-line">起点：{{ draftStart.floor }}楼 {{ draftStart.name }}</text>
      <text v-if="draftTarget" class="voice-summary-line">目的地：{{ draftTarget.floor }}楼 {{ draftTarget.name }}</text>
      <text class="voice-hint">起点来自您提供的位置，请对照身边标识确认。</text>
      <button class="voice-confirm" :disabled="disabled || transcribing || recording || preparing" @tap="confirmLocations">{{ draftTarget ? '确认并规划路线' : '确认当前位置' }}</button>
    </view>
    <view v-if="showFallback" class="voice-actions">
      <text>可按住上方按钮再说一次</text><button class="voice-manual" :disabled="disabled" @tap="manual">{{ expectingOrigin ? '手动选择当前位置' : '手动选择' }}</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { startVoiceRecording } from './voice-recorder'
import { transcribeNavigationAudio } from './transcription'
import { getNavigationLocations } from './api'
import type { NavigationDirectory, NavigationLocation } from './api'
import { matchVoiceDestination } from './voice-destination'
import type { DestinationMatch } from './voice-destination'
import { parseVoiceNavigation } from './voice-navigation-intent'

const props = defineProps<{ context: string; disabled?: boolean; startId?: string; targetId?: string }>()
const emit = defineEmits<{
  (event: 'select', id: string, directory: NavigationDirectory): void
  (event: 'manual', kind: 'start' | 'end'): void
  (event: 'origin', id: string, directory: NavigationDirectory): void
  (event: 'route', startId: string, targetId: string, directory: NavigationDirectory): void
  (event: 'start'): void
  (event: 'auth-expired'): void
}>()
const available = USE_UNIFIED_GATEWAY && typeof uni.getRecorderManager === 'function'
const recording = ref(false), preparing = ref(false), cancelling = ref(false), transcribing = ref(false)
const transcript = ref(''), notice = ref(''), showFallback = ref(false)
const candidates = ref<NavigationLocation[]>([])
const directory = ref<NavigationDirectory>()
const draft = ref<{ startId: string; targetId: string }>()
const candidateRole = ref<'origin' | 'destination'>('destination')
const readyToConfirm = ref(false)
const pendingRole = ref<'origin' | 'destination'>()
let pendingMatches: { role: 'origin' | 'destination'; result: DestinationMatch }[] = []
const expectingOrigin = computed(() => pendingRole.value === 'origin' || (props.context === 'exam' && !draft.value?.targetId) || Boolean((draft.value?.targetId ?? props.targetId) && !(draft.value?.startId ?? props.startId)))
const draftStart = computed(() => directory.value?.locations.find(location => location.id === draft.value?.startId))
const draftTarget = computed(() => directory.value?.locations.find(location => location.id === draft.value?.targetId))
let capture: ReturnType<typeof startVoiceRecording> | undefined
let attempt = 0, startY = 0
let session = ''
type Touch = { touches?: ArrayLike<{ clientY: number }> }

function current(sequence: number) {
  return sequence === attempt && Boolean(session) && uni.getStorageSync(PATIENT_TOKEN_KEY) === session
}

function cancelCapture() {
  attempt++
  capture?.cancel()
  capture = undefined
  preparing.value = recording.value = cancelling.value = transcribing.value = false
  candidates.value = []
  directory.value = undefined
  readyToConfirm.value = false
  candidateRole.value = 'destination'
  pendingMatches = []
}
function cancelPending() {
  cancelCapture()
  draft.value = undefined
  pendingRole.value = undefined
}

function isUnreliableTranscript(text: string) {
  const normalized = text.normalize('NFKC').replace(/[\s，。！？、,.!?：:；;]+/g, '')
  if ([...normalized].length > 100) return true
  for (let width = 2; width <= Math.min(12, Math.floor(normalized.length / 3)); width++) {
    for (let start = 0; start + width * 3 <= normalized.length; start++) {
      const phrase = normalized.slice(start, start + width)
      if (normalized.slice(start, start + width * 3) === phrase.repeat(3)) return true
    }
  }
  return false
}

async function begin(event: Touch) {
  if (!available || props.disabled || preparing.value || recording.value || transcribing.value) return
  cancelCapture()
  const sequence = attempt
  session = uni.getStorageSync(PATIENT_TOKEN_KEY) as string
  transcript.value = notice.value = ''
  emit('start')
  showFallback.value = false
  if (!session) { notice.value = '请登录后再使用语音导航。'; emit('auth-expired'); return }
  startY = event.touches?.[0]?.clientY || 0
  preparing.value = true
  try {
    capture = startVoiceRecording(() => {
      if (!current(sequence)) return
      preparing.value = false
      recording.value = true
    })
    const audio = await capture.audio
    if (!current(sequence)) return
    capture = undefined
    preparing.value = recording.value = cancelling.value = false
    if (!audio) { notice.value = '已取消录音。'; return }
    if (audio.duration != null && audio.duration < 500) {
      notice.value = '录音太短，请按住按钮后说出当前位置或目的地。'
      showFallback.value = true
      return
    }
    transcribing.value = true
    // Both operations are independent; a failure must not leave an unhandled upload promise.
    const [text, catalog] = await Promise.all([
      transcribeNavigationAudio(audio.tempFilePath),
      getNavigationLocations().catch(error => {
        throw new Error(`导航地点加载失败：${error instanceof Error ? error.message : '请稍后重试'}`)
      }),
    ])
    if (!current(sequence)) return
    transcript.value = text
    receiveText(text, catalog)
  } catch (error) {
    if (sequence !== attempt) return
    if (uni.getStorageSync(PATIENT_TOKEN_KEY) && !current(sequence)) return
    notice.value = error instanceof Error ? error.message : '语音识别失败，请重试或手动选择。'
    showFallback.value = true
    if (!uni.getStorageSync(PATIENT_TOKEN_KEY)) emit('auth-expired')
  } finally {
    if (sequence === attempt) {
      capture = undefined
      preparing.value = recording.value = cancelling.value = transcribing.value = false
    }
  }
}

function move(event: Touch) {
  if (!capture || !event.touches?.length) return
  cancelling.value = startY - event.touches[0].clientY > 60
}
function finish() {
  if (cancelling.value) capture?.cancel()
  else capture?.stop()
}
function cancelTouch() { capture?.cancel() }
function receiveText(text: string, catalog: NavigationDirectory) {
  if (isUnreliableTranscript(text)) {
    transcript.value = ''
    pendingRole.value = expectingOrigin.value ? 'origin' : undefined
    notice.value = '没有听清有效语音，请在安静环境下重新录制，或手动选择。'
    showFallback.value = true
    return
  }
  const intent = parseVoiceNavigation(text, expectingOrigin.value)
  directory.value = catalog
  candidates.value = []
  pendingMatches = []
  if (intent.unknownOrigin || intent.unsupported) {
    const targetId = draft.value?.targetId || (props.context === 'exam' ? '' : props.targetId) || ''
    draft.value = intent.unknownOrigin ? { startId: '', targetId } : undefined
    if (intent.unknownOrigin) pendingRole.value = 'origin'
    notice.value = intent.unknownOrigin
      ? '语音不能自动确定位置。请看一下附近科室或标志，再说“我在……”；也可以手动选择。'
      : props.context === 'exam' ? '请说出当前位置，例如“我在采血处”；如需常规导航，请说“从采血处到CT室”。' : '请一次说清一个起点和目的地，例如“我在采血处，想去做彩超”。'
    showFallback.value = true
    return
  }
  const previous = draft.value || { startId: props.startId || '', targetId: props.context === 'exam' ? '' : props.targetId || '' }
  draft.value = {
    startId: catalog.locations.some(location => location.id === previous.startId) ? previous.startId : '',
    targetId: catalog.locations.some(location => location.id === previous.targetId) ? previous.targetId : '',
  }
  for (const role of ['origin', 'destination'] as const) {
    const phrase = intent[role]
    if (!phrase) continue
    const result = matchVoiceDestination(phrase, catalog.locations)
    const key = role === 'origin' ? 'startId' : 'targetId'
    draft.value[key] = result.kind === 'matched' ? result.locations[0].id : ''
    if (result.kind !== 'matched') pendingMatches.push({ role, result })
  }
  advanceMatches()
}
function advanceMatches() {
  readyToConfirm.value = false
  const pending = pendingMatches.shift()
  if (pending) {
    pendingRole.value = pending.role
    candidateRole.value = pending.role
    candidates.value = pending.result.locations
    const label = pending.role === 'origin' ? '当前位置' : '目的地'
    notice.value = pending.result.kind === 'unmatched'
      ? `未找到明确的${label}，请重新说出附近科室或地点，或手动选择。症状咨询请使用AI导诊。`
      : `${pending.result.confirmation ? '可能听错了，' : ''}请点击确认您的${label}：`
    showFallback.value = true
    return
  }
  pendingRole.value = undefined
  candidates.value = []
  if (draftStart.value && draftTarget.value && draftStart.value.id === draftTarget.value.id) {
    notice.value = '起点和目的地相同，请核对当前位置或重新说出目的地。'
    showFallback.value = true
    return
  }
  if (draftStart.value) {
    readyToConfirm.value = true
    notice.value = draftTarget.value ? '请核对起点和目的地，确认后将使用常规导航规划路线。' : props.context === 'exam' ? '请核对您当前的位置，检查目的地沿用已有检查安排。' : '请核对您当前的位置，确认后继续说目的地。'
    showFallback.value = !draftTarget.value
  } else if (draftTarget.value && directory.value) {
    notice.value = '目的地已设置。您现在附近有什么科室或标志？请按住说“我在……”。'
    showFallback.value = true
    emit('select', draftTarget.value.id, directory.value)
  }
}
function choose(location: NavigationLocation) {
  if (!directory.value || !draft.value || props.disabled) return
  if (!current(attempt)) { cancelPending(); notice.value = '登录状态已变化，请重新录音。'; return }
  draft.value[candidateRole.value === 'origin' ? 'startId' : 'targetId'] = location.id
  candidates.value = []
  advanceMatches()
}
function confirmLocations() {
  if (!readyToConfirm.value || !directory.value || !draftStart.value || props.disabled || transcribing.value || recording.value || preparing.value || pendingMatches.length || candidates.value.length) return
  if (!current(attempt)) { cancelPending(); notice.value = '登录状态已变化，请重新录音。'; return }
  if (draftTarget.value) {
    if (draftStart.value.id === draftTarget.value.id) return
    emit('route', draftStart.value.id, draftTarget.value.id, directory.value)
  } else {
    emit('origin', draftStart.value.id, directory.value)
    notice.value = props.context === 'exam' ? '已确认当前位置，检查目的地沿用已有检查安排。' : '当前位置已设置，请继续说出您想去的地方。'
  }
  draft.value = undefined
  readyToConfirm.value = false
  candidateRole.value = 'destination'
}
function manual() {
  const kind = expectingOrigin.value ? 'start' : 'end'
  cancelPending(); notice.value = ''; emit('manual', kind)
}
watch(() => [props.startId, props.targetId], cancelPending)
watch(() => props.context, cancelPending)
watch(() => props.disabled, disabled => { if (disabled) cancelPending() })
onHide(cancelPending)
onShow(() => {
  if (session && uni.getStorageSync(PATIENT_TOKEN_KEY) !== session) {
    cancelPending(); transcript.value = notice.value = ''; showFallback.value = false
  }
})
onUnmounted(cancelPending)
</script>

<style scoped>
.voice-destination{margin:-4px 0 18px;padding:14px;border:1px solid #d8e3dc;border-radius:var(--yn-radius-card,8px);background:#fff;color:#233d35}
.voice-button{box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:100%;min-height:60px;margin:0;padding:14px 12px;border-radius:var(--yn-radius-card,8px);background:#477f6b;color:#fff;font-size:18px;font-weight:600;line-height:1.6;user-select:none;touch-action:none}.voice-confirm::after,.voice-button::after,.voice-candidate::after,.voice-actions .voice-manual::after{border:0}
.voice-button.recording{background:#315e4c}.voice-button.cancelling{background:#a74736}.voice-button.is-disabled{background:#e5ebe7;color:#607469}
.voice-hint,.voice-transcript,.voice-notice{display:block;margin-top:10px;font-size:14px;line-height:1.7;overflow-wrap:anywhere}.voice-hint{color:#60746a}.voice-notice{font-size:16px}
.voice-candidates{margin-top:12px;border:1px solid #dce7e1;border-radius:8px;overflow:hidden}.voice-candidate{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:56px;margin:0;padding:12px;background:#f7faf8;color:#233d35;border-radius:0;font-size:17px;text-align:left;line-height:1.6}.voice-candidate+.voice-candidate{border-top:1px solid #dce7e1}.voice-candidate-floor{flex-shrink:0;color:#60746a;font-size:15px}
.voice-actions{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:12px;color:#60746a;font-size:14px}.voice-actions .voice-manual{margin:0;padding:8px 14px;border:1px solid #d8e3dc;border-radius:8px;background:#fff;color:#315e4c;font-size:16px;line-height:1.6}
.voice-summary{margin-top:12px;padding:12px;border:1px solid #dce7e1;border-radius:var(--yn-radius-card,8px);background:#f7faf8}.voice-summary-line{display:block;margin-bottom:8px;font-size:17px;line-height:1.6}.voice-confirm{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;margin:12px 0 0;padding:10px;background:#477f6b;color:#fff;border-radius:8px;font-size:18px;line-height:1.6}
</style>
