import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { getTodayRegistrations, startConsultation } from '../api/doctor'
import {
  getSampleTodayRegistrations,
  isLocalSampleDataEnabled,
  normalizeRegistrations
} from '../data/doctorSampleData'

/**
 * 挂号记录 Store
 * - 管理今日挂号队列
 * - 提供状态筛选、搜索等计算属性
 * - 封装开始就诊的业务逻辑
 */
export const useRegistrationStore = defineStore('registration', () => {
  const registrations = ref([])
  const isSampleData = ref(false)
  const isLoading = ref(false)
  const lastLoadTime = ref(null)
  let pendingLoad = null
  let queueRevision = 0

  // ==================== 过滤条件 ====================
  const keyword = ref('')
  const statusFilter = ref('')

  const STATUSES = ['待就诊', '就诊中', '已就诊', '已取消']

  // ==================== 计算属性 ====================
  const filteredList = computed(() =>
    registrations.value.filter(r =>
      (!statusFilter.value || r.status === statusFilter.value) &&
      (!keyword.value || r.patientName?.includes(keyword.value.trim()))
    )
  )

  const totalCount = computed(() => registrations.value.length)

  const statusCount = computed(() => {
    const map = {}
    STATUSES.forEach(s => {
      map[s] = registrations.value.filter(r => r.status === s).length
    })
    return map
  })

  const waitingCount = computed(() => statusCount.value['待就诊'] || 0)
  const activeCount = computed(() => statusCount.value['就诊中'] || 0)
  const doneCount = computed(() => statusCount.value['已就诊'] || 0)

  // ==================== 当前就诊挂号单 ====================
  const currentRegistrationId = ref(null)
  const currentRegistration = computed(() =>
    currentRegistrationId.value
      ? registrations.value.find(r => r.id === currentRegistrationId.value) || null
      : null
  )

  // ==================== Actions ====================

  /** 加载今日挂号列表 */
  async function loadTodayRegistrations({ background = false } = {}) {
    if (pendingLoad) return pendingLoad
    const revision = queueRevision
    isLoading.value = !background
    const request = getTodayRegistrations({ quiet: true }).then(response => {
      if (revision !== queueRevision) return
      const records = normalizeRegistrations(response.data || [])
      registrations.value = records.length || !isLocalSampleDataEnabled
        ? records
        : getSampleTodayRegistrations()
      isSampleData.value = registrations.value.some(record => record.sampleData)
      lastLoadTime.value = new Date()
    }).catch(error => {
      if (!isLocalSampleDataEnabled) throw error
      if (revision !== queueRevision) return
      registrations.value = getSampleTodayRegistrations()
      isSampleData.value = true
      lastLoadTime.value = new Date()
    })
    pendingLoad = request
    try {
      await request
    } finally {
      if (pendingLoad === request) {
        pendingLoad = null
        isLoading.value = false
      }
    }
  }

  /** 开始就诊（更新本地状态，减少不必要的重新请求） */
  async function startRegistration(registrationId) {
    await startConsultation(registrationId)
    queueRevision++
    // 乐观更新本地状态
    const item = registrations.value.find(r => r.id === registrationId)
    if (item) item.status = '就诊中'
    currentRegistrationId.value = registrationId
  }

  /** 就诊完成后更新状态 */
  function markDone(registrationId) {
    queueRevision++
    const item = registrations.value.find(r => r.id === registrationId)
    if (item) item.status = '已就诊'
  }

  /** 设置当前操作的挂号单 */
  function setCurrentRegistration(id) {
    currentRegistrationId.value = id
  }

  /** 设置过滤关键词 */
  function setKeyword(val) {
    keyword.value = val
  }

  /** 设置状态过滤 */
  function setStatusFilter(val) {
    statusFilter.value = val
  }

  /** 重置过滤条件 */
  function resetFilter() {
    keyword.value = ''
    statusFilter.value = ''
  }

  /** 清除所有数据（退出登录时） */
  function clearAll() {
    queueRevision++
    pendingLoad = null
    isLoading.value = false
    lastLoadTime.value = null
    registrations.value = []
    isSampleData.value = false
    currentRegistrationId.value = null
    resetFilter()
  }

  return {
    // state
    registrations, isLoading, lastLoadTime, isSampleData, keyword, statusFilter,
    STATUSES,
    // computed
    filteredList, totalCount, statusCount, waitingCount, activeCount, doneCount,
    currentRegistrationId, currentRegistration,
    // actions
    loadTodayRegistrations, startRegistration, markDone, setCurrentRegistration,
    setKeyword, setStatusFilter, resetFilter, clearAll
  }
})
