<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { normalizeCode } from './pickup'

const emit = defineEmits(['scan', 'failed'])
const video = ref()
const notice = ref('正在开启摄像头…')
let stream
let timer
let stopped = false

function stop() {
  stopped = true
  clearTimeout(timer)
  stream?.getTracks().forEach(track => track.stop())
  if (video.value) video.value.srcObject = null
}

async function start() {
  if (!navigator.mediaDevices?.getUserMedia) {
    emit('failed', '当前设备不支持摄像头，请手动输入取药码。')
    return
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 960 } },
      audio: false,
    })
    if (stopped) return stop()
    video.value.srcObject = stream
    await video.value.play()
    const { default: decode } = await import('jsqr')
    if (stopped) return
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    notice.value = '请将手机上的取药二维码对准取景框'
    function readFrame() {
      if (stopped) return
      const el = video.value
      const size = Math.min(el.videoWidth, el.videoHeight)
      if (el.readyState >= 2 && size > 0) {
        const side = Math.min(size, 640)
        if (canvas.width !== side) canvas.width = canvas.height = side
        ctx.drawImage(el, (el.videoWidth - size) / 2, (el.videoHeight - size) / 2, size, size, 0, 0, side, side)
        const raw = decode(ctx.getImageData(0, 0, side, side).data, side, side, { inversionAttempts: 'dontInvert' })?.data
        if (raw) {
          if (raw.startsWith('PICK-') && normalizeCode(raw)) {
            stop()
            emit('scan', raw)
            return
          }
          notice.value = '未识别到取药码，请出示药费订单上的二维码'
        }
      }
      timer = setTimeout(scan, 180)
    }
    function scan() {
      try {
        readFrame()
      } catch {
        stop()
        emit('failed', '无法识别画面，请手动输入取药码。')
      }
    }
    scan()
  } catch {
    if (!stopped) {
      stop()
      emit('failed', '摄像头不可用，请检查权限或手动输入取药码。')
    }
  }
}

onMounted(start)
onUnmounted(stop)
</script>

<template>
  <div class="camera">
    <video ref="video" muted playsinline aria-label="取药二维码扫描画面"></video>
    <p aria-live="polite">{{ notice }}</p>
  </div>
</template>
