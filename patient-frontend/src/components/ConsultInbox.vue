<template>
  <ExamNotices v-if="USE_UNIFIED_GATEWAY && patient && visit?.encounter_id" :patient="patient" :encounter-id="visit.encounter_id" :appointment-id="visit.appointment_id" />
  <TimelineNotices v-if="USE_UNIFIED_GATEWAY && patient" :patient="patient" />
  <view v-if="notices.length" class="consult-inbox">
    <navigator v-for="notice in notices" :key="notice.id" :url="notice.url" class="notice"
      @tap="read(notice.id)">
      <text>{{ notice.doctor }} 已回复您的问诊</text><view class="notice-action"><text>查看</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
    </navigator>
  </view>
</template>

<script setup lang="ts">
import TimelineNotices from './TimelineNotices.vue'
import ExamNotices from './ExamNotices.vue'
import { computed, ref, onUnmounted, watch } from 'vue'
import { getGatewayRecords } from '@/api/gateway-records'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { trackResponse, unreadConsults, waitingIds } from '@/utils/consult-inbox'
import { useAuthStore } from '@/stores/auth'
import type { VisitAppointment } from '@/api/patient-visit-guidance'

defineProps<{ visit?: VisitAppointment }>()

const auth = useAuthStore()
const patient = computed(() => auth.gatewayProfile?.patient_id)
const notices = ref<ReturnType<typeof unreadConsults>>([])
let revision = 0
let timer: ReturnType<typeof setTimeout> | undefined
function stop() {
  clearTimeout(timer)
  revision++
  notices.value = []
}
function start() {
  stop()
  const id = patient.value
  if (!USE_UNIFIED_GATEWAY || !id) return
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  const version = revision
  async function check(owner: string) {
    if (!token || token !== uni.getStorageSync(PATIENT_TOKEN_KEY) || !waitingIds(owner).length) return
    try {
      const { sessions } = await getGatewayRecords(20, 0)
      if (version === revision && token === uni.getStorageSync(PATIENT_TOKEN_KEY)) {
        notices.value = unreadConsults(owner, sessions || [])
      }
    } catch {
      // A notification check cannot block normal use of the dashboard.
    }
    if (version === revision) timer = setTimeout(() => check(owner), 12000)
  }
  void check(id)
}
function read(id: string) {
  trackResponse(patient.value, id, false)
  notices.value = notices.value.filter(n => n.id !== id)
}
watch(patient, start, { immediate: true })
onUnmounted(stop)
</script>

<style scoped>
.consult-inbox { margin-bottom: 20rpx; border-radius: var(--radius-lg); border: 1rpx solid var(--yn-teal-border); background: var(--yn-teal-light); }
.notice { display: flex; gap: 12rpx; justify-content: space-between; align-items: center; padding: 18rpx; color: var(--yn-ink); font-size: 26rpx; }
.notice-action { display: flex; align-items: center; gap: 6rpx; flex: none; color: var(--yn-teal-mark); }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
</style>
