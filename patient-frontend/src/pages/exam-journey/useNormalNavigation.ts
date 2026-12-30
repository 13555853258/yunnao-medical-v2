import { computed, ref } from 'vue'
import { getNavigationLocations, getNavigationPath } from '@/features/indoor-navigation/api'
import type { Route } from '@/features/indoor-navigation/types'

export interface JourneyLocation {
  id: string
  name: string
  floor: number
  x: number
  z: number
}

export function useNormalNavigation() {
  const normalTargetId = ref('')
  const normalLocations = ref<JourneyLocation[]>([])
  const normalCatalogVersion = ref<string | null>(null)
  const normalTargetLoading = ref(false)
  const normalTargetError = ref('')
  const normalStartId = ref('')
  const normalPickerOpen = ref(false)
  const normalRoute = ref<Route>()
  const normalBusy = ref(false)
  let normalLoadSequence = 0

  const normalTarget = computed(() => normalLocations.value.find(location => location.id === normalTargetId.value))
  const normalStart = computed(() => normalLocations.value.find(location => location.id === normalStartId.value))

  function clearNormalTarget() {
    normalLoadSequence++
    normalTargetId.value = ''
    normalRoute.value = undefined
    normalTargetLoading.value = false
    normalTargetError.value = ''
    normalPickerOpen.value = false
  }

  function selectNormalStart(id: string) {
    normalStartId.value = id
    normalRoute.value = undefined
    normalPickerOpen.value = false
  }

  async function loadNormalTarget() {
    if (!normalTargetId.value) return
    const sequence = ++normalLoadSequence
    normalTargetLoading.value = true
    normalTargetError.value = ''
    try {
      const data = await getNavigationLocations()
      if (sequence !== normalLoadSequence) return
      normalLocations.value = data.locations
      normalCatalogVersion.value = data.navigation_cost_version
      if (!data.locations.some(location => location.id === normalTargetId.value)) {
        normalTargetError.value = '暂未找到回诊目的地，可继续使用常规导航选择地点。'
      }
    } catch (e) {
      if (sequence !== normalLoadSequence) return
      normalLocations.value = []
      normalTargetError.value = '回诊导航服务暂不可用，可继续使用常规导航选择地点。'
    } finally {
      if (sequence === normalLoadSequence) normalTargetLoading.value = false
    }
  }

  async function planNormalRoute() {
    if (normalBusy.value || !normalStart.value || !normalTarget.value) return
    normalBusy.value = true
    normalTargetError.value = ''
    try {
      normalRoute.value = await getNavigationPath(normalStartId.value, normalTargetId.value, normalCatalogVersion.value)
    } catch (e) {
      normalTargetError.value = e instanceof Error ? e.message : '回诊路线暂不可用，请稍后重试。'
    } finally {
      normalBusy.value = false
    }
  }

  return {
    normalTargetId, normalLocations, normalCatalogVersion, normalTargetLoading,
    normalTargetError, normalStartId, normalPickerOpen, normalRoute, normalBusy,
    normalTarget, normalStart, selectNormalStart, loadNormalTarget, planNormalRoute, clearNormalTarget,
  }
}
