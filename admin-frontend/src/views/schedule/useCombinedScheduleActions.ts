import { ElMessage, ElMessageBox } from 'element-plus'
import {
  generateCombinedScheduleDraft,
  publishCombinedSchedulePlan,
  splitCombinedScheduleDraft,
} from '@/api/scheduling'
import type { ScheduleBase } from './useScheduleBase'
import type { CombinedSchedule } from './useCombinedSchedule'
import type { ScheduleView } from './useScheduleView'

interface SplitOptions {
  label?: string
  announce?: boolean
  requireUnchanged?: boolean
}

export function useCombinedScheduleActions(
  base: ScheduleBase,
  combined: CombinedSchedule,
  view: ScheduleView,
) {
  async function generateCombinedDraft() {
    if (base.busy.value || !combined.combinedCanGenerate.value) return
    await base.perform('正在生成跨科室联合排班草稿…', async () => {
      const result = await generateCombinedScheduleDraft({
        week_start: base.weekStart.value,
        departments: combined.combinedDepartments.value.map(name => ({
          department: name,
          candidate_doctor_ids: combined.combinedCandidates[name] || [],
        })),
        rule_text: combined.combinedRuleText.value.trim(),
        plan_revision: combined.combinedPlan.value?.plan_revision,
        rest_constraints: {
          max_consecutive_work_days: combined.maxConsecutiveWorkDays.value,
          min_rest_days_per_week: combined.minRestDaysPerWeek.value,
        },
        preferences: combined.combinedPreferences.value,
        history_aware: combined.historyAware.value,
        history_weeks: combined.historyAware.value ? combined.historyWeeks.value : undefined,
        locked_assignments: combined.combinedLockedAssignments.value.map(slot => ({ ...slot })),
      })
      base.issues.value = result.issues
      base.agentSummary.value = result.agent_summary || ''
      if (result.issues.length || !result.plan) return
      combined.applyCombinedPlan(result.plan)
      view.view.value = 'week'
      ElMessage.success('联合排班草稿已生成，请核对跨科室班次后发布')
    })
  }

  async function splitCombinedPlan(options: SplitOptions = {}) {
    const selected = combined.combinedPlan.value
    if (!selected || selected.status !== 'DRAFT' || base.busy.value
      || (options.requireUnchanged !== false && combined.combinedChanged.value)) return false
    let splitSucceeded = false
    await base.perform(options.label ?? '正在拆分全院排班草稿…', async () => {
      const result = await splitCombinedScheduleDraft({
        week_start: selected.week_start,
        plan_revision: selected.plan_revision,
      })
      base.issues.value = result.issues
      base.agentSummary.value = result.agent_summary || ''
      if (result.issues.length || !result.plan) return
      combined.applyCombinedPlan(result.plan)
      splitSucceeded = true
      if (options.announce !== false) ElMessage.success('已拆分为各科室草稿，可分别调整和发布')
    })
    return splitSucceeded
  }

  async function publishCombinedDraft() {
    const selected = combined.combinedPlan.value
    const splitPlan = selected?.status === 'SPLIT'
    if (!selected || base.busy.value || (!splitPlan && !combined.combinedCanManage.value)
      || (!splitPlan && combined.combinedChanged.value)) return
    const confirmed = await ElMessageBox.confirm(
      `发布 ${selected.week_start} 起一周的全部科室排班？确认后患者可以查询并预约这批号源。`,
      '统一发布全院排班',
      { type: 'warning', confirmButtonText: '确认统一发布', cancelButtonText: '继续检查' },
    ).then(() => true, () => false)
    if (!confirmed || base.busy.value || combined.combinedPlan.value !== selected
      || (!splitPlan && !combined.combinedCanManage.value)
      || (!splitPlan && combined.combinedChanged.value)) return
    await base.perform('正在发布联合排班…', async () => {
      const result = await publishCombinedSchedulePlan({
        week_start: selected.week_start,
        plan_revision: selected.plan_revision,
      })
      base.issues.value = result.issues
      base.agentSummary.value = result.agent_summary || ''
      if (result.issues.length || !result.plan) return
      combined.applyCombinedPlan(result.plan)
      ElMessage.success('联合排班已发布')
    })
  }

  return { generateCombinedDraft, splitCombinedPlan, publishCombinedDraft }
}
