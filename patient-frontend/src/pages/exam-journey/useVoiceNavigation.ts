import { computed, nextTick, ref, type Ref } from 'vue'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import type { NavigationDirectory } from '@/features/indoor-navigation/api'
import type { Route } from '@/features/indoor-navigation/types'
import type { Journey } from '@/features/exam-journey/api'
import { getExamPath } from '@/features/exam-journey/api'
import type { SimulatedLocationProvider } from '@/features/indoor-navigation/location-provider'
import type { useNormalNavigation } from './useNormalNavigation'

export interface VoiceNavigationView {
  pause?: () => void
  refresh?: () => Promise<void>
  setDestination?: (id: string, directory: NavigationDirectory, originId?: string) => boolean
  openDestinationPicker?: () => void
  openOriginPicker?: () => void
  setOrigin?: (id: string, directory: NavigationDirectory) => boolean
  planRoute?: () => void
}

interface VoiceNavigationOptions {
  navigationMode: Ref<'exam' | 'normal'>
  selectedLocationId: Ref<string | undefined>
  pageVisible: Ref<boolean>
  busy: Ref<boolean>
  loggedIn: Ref<boolean>
  journey: Ref<Journey | undefined>
  locations: Ref<{ id: string; name: string; floor: number; x: number; z: number }[]>
  originPickerOpen: Ref<boolean>
  examInProgress: Ref<boolean>
  simulator: SimulatedLocationProvider
  simulationStarted: Ref<boolean>
  simulationEnded: Ref<boolean>
  mapStart: Ref<string>
  mapTarget: Ref<string>
  route: Ref<Route | undefined>
  currentDestinationName: Ref<string>
  normalNavigation: ReturnType<typeof useNormalNavigation>
  selectOrigin: (id: string) => void
  setNavigationMode: (mode: 'exam' | 'normal') => void
  run: (action: () => Promise<void>) => Promise<void>
}

export function useVoiceNavigation(options: VoiceNavigationOptions) {
  const { navigationMode, selectedLocationId, pageVisible, busy, loggedIn, journey, locations,
    originPickerOpen, examInProgress, simulator, simulationStarted, simulationEnded, mapStart, mapTarget, route, currentDestinationName, selectOrigin,
    setNavigationMode, run } = options
  const { normalTargetId, normalStartId, normalPickerOpen, clearNormalTarget } = options.normalNavigation
  const navigationView = ref<VoiceNavigationView>()
  const ordinarySelection = ref({ startId: '', targetId: '' })
  const voiceStartId = computed(() => navigationMode.value === 'exam' ? selectedLocationId.value || '' : normalTargetId.value ? normalStartId.value : ordinarySelection.value.startId)
  const voiceTargetId = computed(() => navigationMode.value === 'exam' ? '' : normalTargetId.value || ordinarySelection.value.targetId)
  const voiceNavigationNotice = ref('')
  const voiceNavigationSequence = ref(0)

  async function prepareVoiceNavigation() {
    const originId = normalTargetId.value ? normalStartId.value : undefined
    clearNormalTarget()
    setNavigationMode('normal')
    const sequence = ++voiceNavigationSequence.value
    const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
    await nextTick()
    if (sequence !== voiceNavigationSequence.value || !pageVisible.value || !token || uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) return
    return { originId }
  }
  async function applyVoiceDestination(id: string, directory: NavigationDirectory) {
    const context = await prepareVoiceNavigation()
    if (!context) return
    const location = directory.locations.find(location => location.id === id)
    const applied = navigationView.value?.setDestination?.(id, directory, context.originId)
    voiceNavigationNotice.value = applied && location ? `已选择：${location.floor}楼 ${location.name}，请确认起点后点击规划路线。` : '目的地设置失败，请重新录音或手动选择。'
  }
  async function applyVoiceOrigin(id: string, directory: NavigationDirectory) {
    if (!directory.locations.some(location => location.id === id)) return
    if (navigationMode.value === 'exam') return applyExamOrigin(id)
    if (normalTargetId.value) {
      const location = directory.locations.find(item => item.id === id)!
      setNavigationMode('normal')
      options.normalNavigation.selectNormalStart(id)
      simulator.prepare()
      simulationStarted.value = simulationEnded.value = false
      voiceNavigationNotice.value = `已选择${location.name}作为出发地，请点击“规划回诊路线”。`
      return
    }
    const targetId = voiceTargetId.value
    const context = await prepareVoiceNavigation()
    if (!context) return
    const applied = directory.locations.some(location => location.id === targetId)
      ? navigationView.value?.setDestination?.(targetId, directory, id)
      : navigationView.value?.setOrigin?.(id, directory)
    const location = directory.locations.find(location => location.id === id)!
    voiceNavigationNotice.value = applied ? `当前位置已设置：${location.floor}楼 ${location.name}。可继续说出目的地。` : '当前位置设置失败，请重新说或手动选择。'
  }
  async function applyExamOrigin(id: string) {
    if (busy.value || !loggedIn.value || !pageVisible.value || navigationMode.value !== 'exam') return
    const location = locations.value.find(location => location.id === id)
    if (!location) { voiceNavigationNotice.value = '该位置不在当前检查导航地点中，请重新选择附近地标。'; return }
    if (journey.value?.status === 'EMPTY') {
      selectOrigin(id)
      voiceNavigationNotice.value = `当前位置已设置：${location.floor}楼 ${location.name}。请点击“安排检查路线”，目的地由检查安排确定。`
      return
    }
    const task = journey.value?.current_task
    const targetId = task?.room_id
    if (journey.value?.status !== 'ACTIVE' || !task || !targetId || task.arrived_at_ms || examInProgress.value) {
      voiceNavigationNotice.value = '当前检查阶段无需重新规划步行路线，请按检查安排继续。'
      originPickerOpen.value = false
      return
    }
    const sequence = ++voiceNavigationSequence.value
    const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
    await run(async () => {
      const nextRoute = await getExamPath(id, targetId, journey.value?.plan?.navigation_cost_version ?? journey.value?.navigation_cost_version)
      if (sequence !== voiceNavigationSequence.value || !pageVisible.value || navigationMode.value !== 'exam' || uni.getStorageSync(PATIENT_TOKEN_KEY) !== token || journey.value?.status !== 'ACTIVE' || journey.value.current_task?.task_id !== task.task_id || journey.value.current_task.arrived_at_ms || examInProgress.value) return
      selectOrigin(id)
      simulator.prepare(nextRoute)
      simulationStarted.value = simulationEnded.value = false
      mapStart.value = id; mapTarget.value = targetId; route.value = nextRoute
      voiceNavigationNotice.value = `已从${location.name}重新规划前往${currentDestinationName.value}的路线，检查安排未变。`
      revealExamMap(sequence)
    })
  }
  function revealExamMap(sequence: number) {
    nextTick(() => {
      if (sequence === voiceNavigationSequence.value && pageVisible.value && navigationMode.value === 'exam' && route.value) {
        uni.pageScrollTo({ selector: '#journey-navigation-map', duration: 300 })
      }
    })
  }
  async function applyVoiceRoute(startId: string, targetId: string, directory: NavigationDirectory) {
    if (startId === targetId || ![startId, targetId].every(id => directory.locations.some(location => location.id === id))) return
    if (!await prepareVoiceNavigation()) return
    if (!navigationView.value?.setDestination?.(targetId, directory, startId)) {
      voiceNavigationNotice.value = '起点或目的地设置失败，请重新说或手动选择。'
      return
    }
    voiceNavigationNotice.value = '已确认起点和目的地，正在规划路线。'
    navigationView.value?.planRoute?.()
  }
  async function openManualDestination(kind: 'start' | 'end' = 'end') {
    if (navigationMode.value === 'exam' && kind === 'start') {
      originPickerOpen.value = true
      return
    }
    if (kind === 'start' && normalTargetId.value) {
      setNavigationMode('normal')
      normalPickerOpen.value = true
      return
    }
    if (!await prepareVoiceNavigation()) return
    voiceNavigationNotice.value = ''
    if (kind === 'start') navigationView.value?.openOriginPicker?.()
    else navigationView.value?.openDestinationPicker?.()
  }

  return { navigationView, ordinarySelection, voiceStartId, voiceTargetId, voiceNavigationNotice,
    voiceNavigationSequence, applyVoiceDestination, applyVoiceOrigin, applyExamOrigin, applyVoiceRoute,
    openManualDestination, revealExamMap }
}
