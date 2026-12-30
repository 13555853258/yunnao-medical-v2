import { computed, ref, watch } from 'vue'
import { getScheduleHistoryAnalysis, type ScheduleHistoryAnalysis } from '@/api/scheduling'
import type { ScheduleBase } from './useScheduleBase'
import type { CombinedSchedule } from './useCombinedSchedule'

export function useScheduleAnalytics(base: ScheduleBase, combined: CombinedSchedule) {
  const analysis = ref<ScheduleHistoryAnalysis>()
  const loading = ref(false)
  const error = ref('')
  let sequence = 0

  const topDepartments = computed(() => analysis.value?.departments.slice(0, 6) ?? [])
  const topRecommendations = computed(() => analysis.value?.recommendations.slice(0, 8) ?? [])

  async function load() {
    const current = ++sequence
    loading.value = true
    error.value = ''
    try {
      const result = await getScheduleHistoryAnalysis(base.weekStart.value, combined.historyWeeks.value)
      if (current === sequence) analysis.value = result
    } catch (problem) {
      if (current === sequence) {
        analysis.value = undefined
        error.value = problem instanceof Error ? problem.message : '历史门诊数据暂时无法读取'
      }
    } finally {
      if (current === sequence) loading.value = false
    }
  }

  watch([base.weekStart, combined.historyWeeks, base.combinedMode], () => {
    if (base.combinedMode.value) void load()
  })

  return { analysis, loading, error, topDepartments, topRecommendations, load }
}
