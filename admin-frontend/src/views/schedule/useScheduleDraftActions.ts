import { ElMessage } from 'element-plus'
import { generateScheduleDraft, saveScheduleDraft } from '@/api/scheduling'
import { scopeRuleToDepartment } from './scheduleModel'
import type { ScheduleBase } from './useScheduleBase'
import type { ScheduleDraft } from './useScheduleDraft'
import type { ScheduleView } from './useScheduleView'
import type { ScheduleGuard } from './useScheduleGuard'

export function useScheduleDraftActions(
  base: ScheduleBase,
  draft: ScheduleDraft,
  view: ScheduleView,
  guard: ScheduleGuard,
) {
  async function generateDraft() {
    const selected = base.current.value
    if (base.busy.value || !base.department.value || selected?.status === 'PUBLISHED'
      || !await guard.confirmDiscard(false)) return
    const revision = selected ? { revision: selected.revision } : {}
    await base.perform('正在生成排班草稿…', async () => {
      const result = await generateScheduleDraft({
        week_start: base.weekStart.value,
        department: base.department.value,
        candidate_doctor_ids: draft.candidateIds.value,
        rule_text: scopeRuleToDepartment(draft.ruleText.value.trim(), base.department.value),
        ...revision,
      })
      base.issues.value = result.issues
      base.agentSummary.value = result.agent_summary || ''
      if (result.issues.length || !result.schedule) return
      base.schedules.value = [result.schedule]
      draft.resetEditor(result.schedule)
      view.ensureDoctorSelection()
      ElMessage.success('草稿已生成，请核对班次和号数')
    })
  }

  async function saveDraft() {
    const selected = base.current.value
    if (!selected || !draft.dirty.value || base.busy.value) return
    await base.perform('正在保存草稿…', async () => {
      const result = await saveScheduleDraft({
        week_start: selected.week_start,
        department: selected.department,
        revision: selected.revision,
        slots: draft.draftSlots.value,
      })
      base.issues.value = result.issues
      base.agentSummary.value = result.agent_summary || ''
      if (result.issues.length || !result.schedule) return
      base.schedules.value = [result.schedule]
      draft.draftSlots.value = result.schedule.slots.map(slot => ({ ...slot }))
      ElMessage.success('草稿已保存')
    })
  }

  return { generateDraft, saveDraft }
}
