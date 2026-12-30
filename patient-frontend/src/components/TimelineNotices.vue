<template>
  <navigator v-if="alerts.length" class="alerts" url="/pages/timeline/index?unread=1">
    <view class="line">
      <text class="summary">{{ alerts[0].notice }}{{ alerts.length > 1 ? '，另有 ' + (alerts.length - 1) + ' 条未读动态' : '' }}</text>
      <view class="link"><text>查看</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
    </view>
  </navigator>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { loadTimeline, mergeTimeline, type TimelineEntry } from '@/api/gateway-timeline'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { readIds } from '@/utils/timeline-notices'

const props = defineProps<{ patient: string }>()
const alerts = ref<TimelineEntry[]>([])
let timer: ReturnType<typeof setTimeout> | undefined
let revision = 0
function stop() {
  revision++
  clearTimeout(timer)
  alerts.value = []
}

// The parent mounts this component only while the home page is visible.
watch(() => props.patient, id => {
  stop()
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  const current = revision
  if (!id || !token) return
  async function refresh() {
    if (current !== revision || token !== uni.getStorageSync(PATIENT_TOKEN_KEY)) return
    const { entries } = await loadTimeline({ visit: 0, order: 0, exam: 0 })
    if (current !== revision) return
    if (token !== uni.getStorageSync(PATIENT_TOKEN_KEY)) return stop()
    const read = readIds(id)
    alerts.value = mergeTimeline([], entries).filter(row => row.notice && !read.has(row.key))
    timer = setTimeout(refresh, 60000)
  }
  // Give the current visit priority over the three background reads.
  // Leaving home before the gateway burst refills cancels them altogether.
  timer = setTimeout(refresh, 2000)
}, { immediate: true })
onUnmounted(stop)
</script>

<style scoped>
.line { display: flex; align-items: center; gap: 12rpx; justify-content: space-between; }
.alerts { padding: 18rpx 20rpx; margin-bottom: 20rpx; border-radius: var(--radius-lg); border: 1rpx solid var(--yn-teal-border); background: var(--yn-teal-light); color: var(--yn-ink); font-size: 26rpx; }
.link { display: flex; align-items: center; gap: 6rpx; color: var(--yn-teal-mark); flex: none; }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
</style>
