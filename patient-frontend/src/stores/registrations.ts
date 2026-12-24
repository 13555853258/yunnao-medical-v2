import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { listGatewayBookings } from '@/api/gateway-triage'
import type { BookingRecord } from '@/api/gateway-triage'
import { getRegistrations } from '@/api/patient'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import type { RegistrationStatus } from '@/types/api'

export const useRegistrationsStore = defineStore('patient-registrations', () => {
  const records = ref<BookingRecord[]>([])
  const activeStatus = ref<RegistrationStatus | ''>('')
  const loading = ref(false)
  const hasMore = ref(false)
  const pageSize = 20
  let sequence = 0
  const allCount = computed(() => records.value.length)
  const pendingCount = computed(() => records.value.filter(item => item.status === '待就诊').length)

  async function load(status = activeStatus.value, append = false) {
    const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
    const loadId = ++sequence
    if (!token) {
      records.value = []
      hasMore.value = false
      loading.value = false
      return
    }
    if (!append || activeStatus.value !== status) {
      records.value = []
      hasMore.value = false
    }
    loading.value = true
    activeStatus.value = status
    try {
      if (USE_UNIFIED_GATEWAY) {
        const page = await listGatewayBookings(pageSize + 1, append ? records.value.length : 0, status || undefined)
        if (loadId !== sequence || uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) return
        const visible = page.slice(0, pageSize)
        records.value = append ? [...records.value, ...visible] : visible
        hasMore.value = page.length > pageSize
      } else {
        const result = await getRegistrations({ status: status || undefined, page: 1, size: 50 })
        if (loadId === sequence) records.value = result.content || []
      }
    } catch (error) {
      if (loadId === sequence) throw error
    } finally {
      if (loadId === sequence) loading.value = false
    }
  }

  async function changeStatus(status: RegistrationStatus | '') {
    await load(status)
  }

  async function loadMore() {
    if (!loading.value && hasMore.value) await load(activeStatus.value, true)
  }

  return { records, activeStatus, loading, hasMore, allCount, pendingCount, load, changeStatus, loadMore }
})
