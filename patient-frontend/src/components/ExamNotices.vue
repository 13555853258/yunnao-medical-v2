<template>
  <view v-if="orders.length" class="exam-notices">
    <text>{{ summary }}</text>
    <navigator :url="examListUrl(encounterId)">查看检查单</navigator>
    <navigator v-if="hasPaid" :url="examJourneyUrl + '&appointmentId=' + encodeURIComponent(appointmentId)">进入检查导航</navigator>
    <text v-if="error" class="error">{{ error }}</text>
  </view>
</template>
<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { canNavigateExam, examJourneyUrl, examListUrl, listExamOrders, type ExamOrder } from '@/api/gateway-exams'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
const props = defineProps<{ patient: string; encounterId: string; appointmentId: string }>()
const orders = ref<ExamOrder[]>([])
const error = ref('')
const hasPaid = computed(() => orders.value.some(canNavigateExam))
const summary = computed(() => {
  const unpaid = orders.value.filter(row => row.status === 'UNPAID').length
  const paid = orders.value.filter(canNavigateExam).length
  return [unpaid ? `${unpaid} 项检查待缴费` : '', paid ? `${paid} 项检查待完成` : ''].filter(Boolean).join('，')
})
let timer: ReturnType<typeof setTimeout> | undefined
let version = 0
function stop() { version++; clearTimeout(timer); orders.value = []; error.value = '' }
watch(() => [props.patient, props.encounterId, props.appointmentId], ([patient, encounterId, appointmentId]) => {
  stop()
  const revision = version
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  const current = () => revision === version && Boolean(token) && token === uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (!patient || !token || !encounterId || !appointmentId) return
  async function refresh() {
    try {
      const all: ExamOrder[] = []
      while (current()) {
        const page = await listExamOrders(encounterId, all.length)
        if (!current()) return
        all.push(...page.items)
        if (!page.items.length || all.length >= page.total) break
      }
      if (!current()) return
      orders.value = all.filter(row => row.encounter_id === encounterId && row.appointment_id === appointmentId)
        .filter(row => row.status === 'UNPAID' && !['REFUNDING','REFUNDED','CANCELLED'].includes(row.billing_status || '') || canNavigateExam(row))
      error.value = ''
    } catch { if (current()) error.value = '检查单刷新失败，请稍后重试。' }
    if (current()) timer = setTimeout(refresh, 12000)
  }
  void refresh()
}, { immediate: true })
onUnmounted(stop)
</script>
<style scoped>
.exam-notices { display: flex; flex-wrap: wrap; gap: 16rpx; margin-bottom: 20rpx; padding: 24rpx; border: 1rpx solid #D5DAD6; border-radius: 16rpx; background: #fff; color: #202621; font-size: 26rpx; }
.exam-notices > text { width: 100%; }
navigator { color: #477F6B; font-weight: 600; }
.error { color: #B7413A; }
</style>
