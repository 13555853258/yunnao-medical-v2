import { computed, type Ref } from 'vue'
import { isExamCalled, isExamPerformed, isFormalTask as formalTask, type ExamOrderDetail, type Journey } from '@/features/exam-journey/api'
import { examTaskDisplayName } from '@/features/exam-journey/task-display'
import type { NextNavigationTask } from './useExamArrivalFlow'

interface JourneyPresentationOptions {
  journey: Ref<Journey | undefined>
  demoMode: Ref<boolean>
  sawFormalTask: Ref<boolean>
  examAppointmentId: Ref<string>
  examDetail: Ref<ExamOrderDetail | undefined>
  nextNavigationTask: Ref<NextNavigationTask | undefined>
  pageVisible: Ref<boolean>
  navigationMode: Ref<'exam' | 'normal'>
}

export function useJourneyPresentation(options: JourneyPresentationOptions) {
  const { journey, demoMode, sawFormalTask, examAppointmentId, examDetail, nextNavigationTask, pageVisible, navigationMode } = options
  const roomName = (id?: string) => journey.value?.locations.find(room => room.id === id)?.name || '检查室'
  const completedCount = computed(() => journey.value?.tasks.filter(t => t.status === 'COMPLETED').length || 0)
  const hasPending = computed(() => journey.value?.tasks.some(t => !['COMPLETED','CANCELLED'].includes(t.status || '')))
  const hasFormalTasks = computed(() => sawFormalTask.value || Boolean(journey.value?.tasks.some(formalTask) || formalTask(journey.value?.current_task)))
  // A completed formal journey may come back without a task list; keep return navigation available.
  const showReturnToClinic = computed(() => hasFormalTasks.value || Boolean(journey.value?.return_location_id || examAppointmentId.value))
  const currentIsFormal = computed(() => formalTask(journey.value?.current_task))
  const isExamInProgress = (exam?: ExamOrderDetail | null) => exam?.status === 'ACCEPTED' && !isExamPerformed(exam)
  const examInProgress = computed(() => isExamInProgress(examDetail.value))
  const examCalled = computed(() => examDetail.value?.status === 'PAID' && isExamCalled(examDetail.value))
  const stageTitle = computed(() => {
    if (demoMode.value) return '演示导航中'
    if (journey.value?.status === 'EMPTY') return '检查安排'
    if (journey.value?.status === 'COMPLETED') return '检查已完成'
    if (journey.value?.current_task?.arrived_at_ms && nextNavigationTask.value && !examInProgress.value && !examCalled.value) return `${currentDestinationName.value}候检中`
    if (currentIsFormal.value) return examInProgress.value ? '科室已受理' : examCalled.value ? '已叫号' : journey.value?.current_task?.arrived_at_ms ? '等待检验科叫号' : '前往检查室'
    if (journey.value?.current_task?.arrived_at_ms) return '已到达 / 候诊中'
    return '前往检查室'
  })
  const currentTargetId = computed(() => journey.value?.current_task?.room_id || journey.value?.queue?.location_id || '')
  const currentDestinationName = computed(() => journey.value?.current_task?.room_name
    || journey.value?.queue?.location_name
    || roomName(currentTargetId.value)
    || '检查室')
  const examCalls = computed(() => {
    const task = journey.value?.current_task
    const calledAt = examDetail.value?.called_at_ms
    if (!pageVisible.value || navigationMode.value !== 'exam' || !examCalled.value || !task || calledAt == null) return []
    return [{ examId: task.task_id, calledAt, name: examTaskDisplayName(task) || '检查项目', location: currentDestinationName.value }]
  })
  const examWaiting = computed(() => {
    const current = journey.value
    if (current?.status !== 'ACTIVE' || !current.current_task) return undefined
    const queue = current.queue
    const mine = queue?.entries?.find(entry => entry.is_me)
    return {
      queue_status: examInProgress.value ? 'IN_PROGRESS' as const : examCalled.value ? 'CALLED' as const : 'WAITING' as const,
      location_id: current.current_task.room_id,
      location_name: current.current_task.room_name || queue?.location_name,
      queue_no: current.current_task.arrived_at_ms != null ? mine?.ticket : undefined,
      my_position: current.current_task.arrived_at_ms != null ? queue?.my_position : undefined,
      waiting_count: queue?.waiting_count,
      in_service_count: queue?.in_service_count,
    }
  })
  const destinationTitle = computed(() => {
    if (nextNavigationTask.value) return [...new Set([examTaskDisplayName(nextNavigationTask.value), nextNavigationTask.value.room_name].filter(Boolean))].join('，') || '下一检查地点'
    const task = journey.value?.current_task
    return [...new Set([examTaskDisplayName(task)?.trim(), task?.room_name?.trim(), journey.value?.queue?.location_name?.trim()].filter(Boolean))].join('，')
      || currentDestinationName.value
  })
  const destinationFloor = computed(() => journey.value?.current_task?.floor != null ? `${journey.value.current_task.floor}楼` : '请核对现场位置')
  const destinationHint = computed(() => {
    if (demoMode.value) return nextNavigationTask.value ? `演示路线下一站：${nextNavigationTask.value.exam_name || nextNavigationTask.value.room_name || '检查地点'}` : '演示路线已完成。'
    if (nextNavigationTask.value) return nextNavigationTask.value.floor != null
      ? `已报到候检，按导航前往${nextNavigationTask.value.floor}楼下一检查地点。`
      : '已报到候检，按导航前往下一检查地点。'
    const task = journey.value?.current_task
    if (!task) return ''
    if (typeof task.estimated_wait_s === 'number') {
      return `${destinationFloor.value}，预计等待约 ${Math.max(0, Math.ceil(task.estimated_wait_s / 60))} 分钟，实际以现场叫号为准`
    }
    if (currentIsFormal.value) return '检验叫号信息以检验科最新状态为准'
    return destinationFloor.value
  })
  function taskState(task: Journey['tasks'][number]) {
    if (demoMode.value && journey.value?.current_task?.task_id === task.task_id && journey.value.current_task.arrived_at_ms) return '演示报到完成'
    if (task.status === 'COMPLETED') return '已完成'
    if (task.status === 'CANCELLED') return '已取消'
    if (nextNavigationTask.value?.task_id === task.task_id) return '下一站导航'
    if (task.is_demo && task.exam_name === '未配置检查项目') return '演示任务'
    if (journey.value?.current_task?.task_id === task.task_id) {
      if (currentIsFormal.value) return examInProgress.value ? '科室已受理' : examCalled.value ? '已叫号' : journey.value.current_task.arrived_at_ms ? '候检中' : '当前前往'
      if (!journey.value.current_task.arrived_at_ms) return '当前前往'
      return '候检中'
    }
    return ({ PAID: '待受理', ACCEPTED: '检验中', PERFORMED: '已采样' } as Record<string,string>)[task.status || ''] || '待安排'
  }
  return { completedCount, hasPending, hasFormalTasks, showReturnToClinic, currentIsFormal, examInProgress, examCalled, stageTitle, currentDestinationName, examCalls, examWaiting, destinationTitle, destinationFloor, destinationHint, taskState }
}
