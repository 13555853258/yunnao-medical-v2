import { getExamOrder, getJourney, isFormalTask, taskAction, type Journey } from './api'
import { examCheckInWindow } from '@/utils/check-in-hours'

export function arrivalContext(journey: Journey) {
  const plan = journey.plan, task = journey.current_task
  if (journey.status !== 'ACTIVE' || !plan?.plan_id || !Number.isInteger(plan.revision) || plan.revision < 1 || !task?.task_id || !task.room_id) {
    throw new Error('暂未读取到有效的当前检查安排，请刷新后重试。')
  }
  return { plan_id: plan.plan_id, revision: plan.revision, task_id: task.task_id, room_id: task.room_id }
}

export function validateDemoArrivalLocation(journey: Journey, content: string) {
  const current = arrivalContext(journey)
  if (!content || content !== content.trim() || content.includes('://') || /[\u0000-\u001f]/.test(content)) {
    throw new Error('无效的地点二维码，请扫描检查区域的地点码。')
  }
  if (content !== current.room_id) {
    const scanned = journey.locations.find(location => location.id === content)?.name || content
    const expected = journey.current_task?.room_name || journey.locations.find(location => location.id === current.room_id)?.name || current.room_id
    throw new Error(`您扫描的是 ${scanned}，当前应先前往 ${expected}。`)
  }
}

export async function arriveAtLocation(snapshot: Journey, content: string, requestId: string, isCurrent: () => boolean) {
  const initial = arrivalContext(snapshot)
  // QR contents are a location id, never an arbitrary link or a room name.
  if (!content || content !== content.trim() || content.includes('://') || /[\u0000-\u001f]/.test(content)) throw new Error('无效的地点二维码，请扫描检查区域的地点码。')
  const latest = await getJourney()
  if (!isCurrent()) throw new Error('登录信息或页面已变化，请重新打开检查安排。')
  const current = arrivalContext(latest)
  if (Object.keys(initial).some(key => initial[key as keyof typeof initial] !== current[key as keyof typeof current])) {
    throw new Error('检查安排已更新，请确认当前项目后重新扫码。')
  }
  if (content !== current.room_id) {
    const scanned = latest.locations.find(location => location.id === content)?.name || content
    const expected = latest.current_task?.room_name || latest.locations.find(location => location.id === current.room_id)?.name || current.room_id
    throw new Error(`您扫描的是 ${scanned}，当前应先前往 ${expected}。`)
  }
  if (latest.current_task?.arrived_at_ms != null) return latest
  const window = examCheckInWindow(undefined, current.task_id)
  if (!window.allowed) throw new Error(window.message)
  if (isFormalTask(latest.current_task)) {
    const exam = await getExamOrder(current.task_id)
    if (!isCurrent()) throw new Error('登录信息或页面已变化，请重新扫码。')
    if (exam.status !== 'PAID' || ['REFUNDING', 'REFUNDED', 'CANCELLED'].includes(exam.billing_status || '')) throw new Error('当前检查尚不可扫码报到，请刷新缴费和检查状态，或联系工作人员。')
  }
  if (!isCurrent()) throw new Error('登录信息或页面已变化，请重新扫码。')
  try {
    return await taskAction(latest, 'arrivals', requestId)
  } catch (error) {
    // A rejected or lost response never proves that arrival failed. Read first.
    if (!isCurrent()) throw error
    const confirmed = await getJourney()
    if (!isCurrent()) throw error
    const task = confirmed.current_task
    if (task?.task_id === current.task_id && task.arrived_at_ms != null) return confirmed
    throw error
  }
}
