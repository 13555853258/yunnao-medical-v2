import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { getScheduleHistoryAnalysis, getScheduleWeek, getScheduleResources, type ScheduleResources } from '@/api/scheduling'
import { getQaQualityOverview, type QaQualityOverview } from '@/api/qa-quality'
import { mondayOf, addDays, shanghaiDate } from '@/utils/scheduleDates'
import { getExamRooms, type ExamRoom } from '@/api/exam-rooms'
import { attendance } from './metrics'

export function useOperations() {
  const today = ref(shanghaiDate())
  const updated = ref('')
  const loading = ref(false)
  const errors = ref<string[]>([])
  const current = shallowRef<ReturnType<typeof attendance>>()
  const previous = shallowRef<ReturnType<typeof attendance>>()
  const resources = shallowRef<ScheduleResources>()
  const rooms = shallowRef<ExamRoom[]>()
  const qa = shallowRef<QaQualityOverview>()
  const issues = ref<string[]>([])
  const trend = computed(() => [...(previous.value?.trend ?? []), ...(current.value?.trend ?? [])].slice(-7))
  const summary = computed(() => qa.value?.summary)
  const reminders = computed(() => {
    const lines = [...errors.value.map(name => name + '加载失败，请刷新重试'), ...issues.value]
    const waiting = rooms.value?.reduce((total, room) => total + room.waiting_count, 0) ?? 0
    if (waiting > 0) lines.push('当前检查候检共 ' + waiting + ' 人，请关注检查室接诊进度')
    if (summary.value?.unresolved_questions) lines.push('今日有 ' + summary.value.unresolved_questions + ' 条知识库查询未匹配')
    if (resources.value) lines.push('已发布排班覆盖今日 ' + resources.value.departments + ' 个科室')
    return lines
  })
  const flow = computed(() => {
    const rows = qa.value?.department_recommendations
    return [
      ['导诊推荐', summary.value?.triage_recommendations],
      ['关联预约', rows?.reduce((n, r) => n + r.booking_count, 0)],
      ['完成就诊', rows?.reduce((n, r) => n + r.completed_visit_count, 0)],
    ]
  })
  async function refresh() {
    if (loading.value) return
    loading.value = true
    const day = shanghaiDate(), start = mondayOf(day)
    if (day !== today.value) {
      today.value = day
      current.value = previous.value = resources.value = qa.value = undefined
      rooms.value = undefined
      issues.value = []
      updated.value = ''
    }
    const failures: string[] = []
    async function load<T>(name: string, request: () => Promise<T>, apply: (result?: T) => void) {
      try { apply(await request()) }
      catch { failures.push(name); apply(undefined) }
    }
    const week = async (end: string) => {
      const report = await getScheduleHistoryAnalysis(end, 1)
      if (report.from !== addDays(end, -7) || report.history_weeks !== 1) throw Error('统计周期不匹配')
      return report.departments.length ? attendance(report, day) : undefined
    }
    await Promise.all([
      load('本周到诊', () => week(addDays(start, 7)), v => { current.value = v }),
      load('上周到诊', () => week(start), v => { previous.value = v }),
      load('今日号源', () => getScheduleResources(day), v => { resources.value = v }),
      load('周排班', () => getScheduleWeek(start), v => {
        issues.value = v?.issues ?? []
      }),
      load('检查室', getExamRooms, v => { rooms.value = v }),
      load('AI 问答', () => getQaQualityOverview(day, addDays(day, 1)), v => { qa.value = v }),
    ])
    errors.value = failures
    updated.value = new Date().toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
    loading.value = false
  }
  let timer: number
  function visibleRefresh() { if (!document.hidden) void refresh() }
  onMounted(() => {
    void refresh()
    timer = window.setInterval(visibleRefresh, 60000)
    document.addEventListener('visibilitychange', visibleRefresh)
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', visibleRefresh)
  })
  return { rooms, today, updated, loading, errors, refresh, trend, current, resources, summary, reminders, flow }
}
