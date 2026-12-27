import type { ComputedRef, Ref } from 'vue'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { arriveAtLocation, arrivalContext, validateDemoArrivalLocation } from '@/features/exam-journey/arrival'
import { getJourney, type Journey } from '@/features/exam-journey/api'
import { examTaskDisplayName } from '@/features/exam-journey/task-display'

export interface NextNavigationTask {
  current_task_id: string
  task_id: string
  room_id: string
  exam_name?: string
  room_name?: string
  floor?: number | null
}

interface ArrivalFlowOptions {
  journey: Ref<Journey | undefined>
  pageVisible: Ref<boolean>
  pageEpoch: () => number
  sessionToken: () => string
  navigationMode: Ref<'exam' | 'normal'>
  demoMode: Ref<boolean>
  desktopPickerOpen: Ref<boolean>
  busy: Ref<boolean>
  scanPromptOpen: Ref<boolean>
  simulationEnded: Ref<boolean>
  error: Ref<string>
  clock: Ref<number>
  canScan: ComputedRef<boolean>
  canSimulateArrival: ComputedRef<boolean>
  checkWindow: ComputedRef<{ allowed: boolean; message: string }>
  currentDestinationName: ComputedRef<string>
  examInProgress: ComputedRef<boolean>
  mapTarget: Ref<string>
  nextNavigationTask: Ref<NextNavigationTask | undefined>
  supportsArrivalScan: () => boolean
  run: (action: () => Promise<void>) => Promise<void>
  apply: (journey: Journey) => Promise<void>
}

export function useExamArrivalFlow(options: ArrivalFlowOptions) {
  let arrivalKey = ''

  function startDemo(snapshot: Journey) {
    if (!snapshot.can_restart || !snapshot.plan?.exam_sequence.length) {
      throw new Error('当前没有可重播的演示检查安排。')
    }
    const plan = snapshot.plan
    const tasks = snapshot.tasks.map(task => ({ ...task, status: 'PENDING' }))
    const first = plan.exam_sequence.find(item => tasks.some(task => task.task_id === item.task_id))
    if (!first?.room_id) throw new Error('演示安排缺少有效的首个检查地点。')
    const task = tasks.find(item => item.task_id === first.task_id)!
    options.demoMode.value = true
    options.nextNavigationTask.value = undefined
    return options.apply({
      ...snapshot,
      status: 'ACTIVE',
      current_location: snapshot.current_location || snapshot.locations.find(location => location.id === first.room_id)?.id || first.room_id,
      plan,
      tasks,
      current_task: { ...first, ...task, arrived_at_ms: null },
      queue: null,
      can_restart: true,
    })
  }

  async function arriveInDemo() {
    const snapshot = options.journey.value
    const current = snapshot?.current_task
    const plan = snapshot?.plan
    if (!options.demoMode.value || !snapshot || !current || !plan) return
    const index = plan.exam_sequence.findIndex(item => item.task_id === current.task_id)
    const tasks = snapshot.tasks.map(task => task.task_id === current.task_id ? { ...task, status: 'ARRIVED' } : task)
    const next = plan.exam_sequence.slice(index + 1).find(item => tasks.some(task => task.task_id === item.task_id) && item.room_id)
    const local: Journey = {
      ...snapshot,
      tasks,
      current_task: { ...current, arrived_at_ms: Date.now() },
      queue: null,
    }
    if (next?.room_id) {
      const task = tasks.find(item => item.task_id === next.task_id)!
      const room = snapshot.locations.find(item => item.id === next.room_id)
      options.nextNavigationTask.value = {
        current_task_id: current.task_id,
        task_id: next.task_id,
        room_id: next.room_id,
        exam_name: task.exam_name || examTaskDisplayName(task),
        room_name: room?.name,
        floor: room?.floor,
      }
    } else {
      options.nextNavigationTask.value = undefined
    }
    await options.apply(local)
    uni.showModal({
      title: '演示报到成功',
      content: `已模拟${current.room_name || options.currentDestinationName.value}报到，状态仅保存在当前页面。`,
      showCancel: false,
      confirmText: '知道了',
    })
  }

  async function advanceDemo() {
    const snapshot = options.journey.value
    const next = options.nextNavigationTask.value
    if (!options.demoMode.value || !snapshot || !next) return
    const task = snapshot.tasks.find(item => item.task_id === next.task_id)
    if (!task) return
    options.nextNavigationTask.value = undefined
    await options.apply({
      ...snapshot,
      current_location: snapshot.current_task?.room_id || snapshot.current_location,
      current_task: { ...next, ...task, arrived_at_ms: null },
      queue: null,
    })
  }

  function confirmScanAfterSimulation() {
    const journey = options.journey.value
    if (!options.pageVisible.value || options.navigationMode.value !== 'exam' || options.scanPromptOpen.value
      || journey?.status !== 'ACTIVE' || !journey.plan || !journey.current_task?.room_id
      || journey.current_task.arrived_at_ms != null || options.examInProgress.value
      || options.mapTarget.value !== journey.current_task.room_id) return
    options.simulationEnded.value = true
    const planId = journey.plan.plan_id, revision = journey.plan.revision
    const taskId = journey.current_task.task_id, roomId = journey.current_task.room_id
    const token = uni.getStorageSync(PATIENT_TOKEN_KEY), epoch = options.pageEpoch()
    if (!token || token !== options.sessionToken()) return
    options.scanPromptOpen.value = true
    uni.showModal({
      title: '路线演示已结束',
      content: options.demoMode.value
        ? `演示模式：路线演示结束后可模拟${options.currentDestinationName.value}报到，仅更新当前页面。`
        : options.canSimulateArrival.value
        ? `路线演示不代表实际到达。点确认后会打开图片选择器，再按${options.currentDestinationName.value}模拟报到。`
        : options.supportsArrivalScan()
          ? `路线演示不代表实际到达。如果您已实际到达${options.currentDestinationName.value}，是否扫描现场地点码报到？`
          : '路线演示不代表实际到达。如果已实际到达检查区域，请在微信小程序中扫描现场地点码报到。',
      confirmText: options.demoMode.value ? '演示报到' : options.canSimulateArrival.value ? '继续报到' : options.supportsArrivalScan() ? '扫码报到' : '知道了',
      cancelText: '稍后再扫',
      showCancel: true,
      success: result => {
        options.scanPromptOpen.value = false
        if (!result.confirm || (!options.demoMode.value && !options.supportsArrivalScan() && !options.canSimulateArrival.value)
          || !options.pageVisible.value || epoch !== options.pageEpoch()
          || options.navigationMode.value !== 'exam' || token !== uni.getStorageSync(PATIENT_TOKEN_KEY)) return
        const latest = options.journey.value
        if (latest?.plan?.plan_id !== planId || latest.plan.revision !== revision
          || latest.current_task?.task_id !== taskId || latest.current_task.room_id !== roomId) {
          options.error.value = '检查安排已更新，请确认当前项目后重新报到。'
          return
        }
        options.clock.value = Date.now()
        if (!options.demoMode.value && !options.checkWindow.value.allowed) { options.error.value = options.checkWindow.value.message; return }
        if (options.demoMode.value || options.canSimulateArrival.value) void simulateArrival()
        else void scanArrival()
      },
      fail: () => { options.scanPromptOpen.value = false },
    })
  }

  async function scanArrival() {
    const snapshot = options.journey.value
    if (!options.canScan.value || !snapshot) return
    if (!options.supportsArrivalScan()) { options.error.value = '请在微信小程序中扫描现场地点码报到。'; return }
    const token = options.sessionToken(), epoch = options.pageEpoch()
    const current = () => Boolean(epoch === options.pageEpoch() && options.pageVisible.value
      && options.navigationMode.value === 'exam' && token && token === uni.getStorageSync(PATIENT_TOKEN_KEY))
    return options.run(async () => {
      arrivalContext(snapshot)
      const content = await new Promise<string>((resolve, reject) => uni.scanCode({
        onlyFromCamera: !options.demoMode.value, scanType: ['qrCode'],
        success: result => resolve(result.result),
        fail: result => reject(new Error(result.errMsg?.includes('cancel') ? '已取消扫码，尚未报到。' : '扫码未完成，请检查相机权限。')),
      }))
      if (!current()) return
      if (options.demoMode.value) {
        try {
          validateDemoArrivalLocation(snapshot, content)
        } catch (error) {
          uni.showModal({
            title: '扫码地点不匹配',
            content: error instanceof Error ? error.message : '请扫描当前检查室的地点码。',
            showCancel: false,
            confirmText: '知道了',
          })
          return
        }
        await arriveInDemo()
        return
      }
      await submitArrival(snapshot, content, current)
    })
  }

  async function simulateArrival() {
    const snapshot = options.journey.value
    const roomId = snapshot?.current_task?.room_id
    if ((!options.canSimulateArrival.value && !options.demoMode.value) || options.busy.value || options.scanPromptOpen.value) return
    if (!snapshot || !roomId || snapshot.status !== 'ACTIVE' || snapshot.current_task?.arrived_at_ms != null || options.examInProgress.value) {
      options.error.value = '当前没有可报到的检查项目，请刷新检查进度。'
      return
    }
    if (!options.demoMode.value && !options.checkWindow.value.allowed) { options.error.value = options.checkWindow.value.message; return }
    const token = options.sessionToken(), epoch = options.pageEpoch()
    const current = () => Boolean(epoch === options.pageEpoch() && (options.pageVisible.value || options.desktopPickerOpen.value)
      && options.navigationMode.value === 'exam' && token && token === uni.getStorageSync(PATIENT_TOKEN_KEY))
    if (options.demoMode.value) return options.run(async () => {
      if (!current()) return
      options.error.value = ''
      await arriveInDemo()
    })
    options.desktopPickerOpen.value = true
    return options.run(async () => {
      if (!current()) return
      options.error.value = ''
      await openDesktopImagePicker()
      if (current()) await submitArrival(snapshot, roomId, current)
    }).finally(() => { options.desktopPickerOpen.value = false })
  }

  function openDesktopImagePicker() {
    return new Promise<void>(resolve => {
      const done = () => resolve()
      try {
        uni.chooseImage({ count: 1, sourceType: ['album'], success: done, fail: done, complete: done })
      } catch { resolve() }
    })
  }

  async function submitArrival(snapshot: Journey, content: string, current: () => boolean) {
    const initial = arrivalContext(snapshot)
    const key = `${initial.plan_id}:${initial.revision}:${initial.task_id}`
    if (!arrivalKey || !arrivalKey.startsWith(key + '|')) arrivalKey = key + '|exam-' + Date.now() + '-' + Math.random().toString(36).slice(2)
    let next: Journey
    try { next = await arriveAtLocation(snapshot, content, arrivalKey.slice(key.length + 1), current) }
    catch (error) {
      if (current()) {
        try { const latest = await getJourney(); if (current()) await options.apply(latest) } catch { /* Preserve the original failure. */ }
      }
      throw error
    }
    if (!current()) return
    options.nextNavigationTask.value = nextPlannedLocation(next)
    await options.apply(next)
    arrivalKey = ''
    uni.showToast({ title: '报到成功' })
  }

  function nextPlannedLocation(snapshot: Journey): NextNavigationTask | undefined {
    const task = snapshot.current_task, plan = snapshot.plan
    if (snapshot.status !== 'ACTIVE' || !task || !plan) return undefined
    const currentIndex = plan.exam_sequence.findIndex(item => item.task_id === task.task_id)
    if (currentIndex < 0) return undefined
    const pending = new Set(snapshot.tasks.filter(item => item.status === 'PENDING').map(item => item.task_id))
    const next = plan.exam_sequence.slice(currentIndex + 1).find(item => pending.has(item.task_id) && Boolean(item.room_id))
    if (!next?.room_id) return undefined
    const display = snapshot.tasks.find(item => item.task_id === next.task_id)
    const room = snapshot.locations.find(item => item.id === next.room_id)
    return {
      current_task_id: task.task_id,
      task_id: next.task_id,
      room_id: next.room_id,
      exam_name: display ? examTaskDisplayName(display) : undefined,
      room_name: room?.name,
      floor: room?.floor,
    }
  }

  return { confirmScanAfterSimulation, scanArrival, simulateArrival, nextPlannedLocation, startDemo, advanceDemo }
}
