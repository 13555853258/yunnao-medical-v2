import { computed, ref } from 'vue'
import { hospitalDate } from '@/api/gateway-triage'
import type { ExamOrder } from '@/api/gateway-exams'

export type Report = { source?: string; exam_name: string; reported_at: string; summary: string }

export const blankReport = (): Report => ({ exam_name: '', reported_at: hospitalDate(), summary: '' })
export const hasContent = (r: Report) => !!(r.source || r.exam_name.trim() || r.summary.trim())

export function useReports(canEdit: () => boolean) {
  const reports = ref<Report[]>([blankReport()])
  const activeReport = ref(0)
  const reportOpen = ref(false)
  const results = computed(() => reports.value.filter(hasContent).map(r => ({
    exam_name: r.exam_name.trim(), reported_at: r.reported_at, summary: r.summary.trim(),
  })))
  function resetReports() {
    reportOpen.value = false
    reports.value = [blankReport()]
    activeReport.value = 0
  }
  function fillReport(order: ExamOrder) {
    if (!canEdit() || !order.published_at_ms || !order.summary || !order.exam_id) return
    reportOpen.value = true
    const existing = reports.value.findIndex(r => r.source === order.exam_id)
    if (existing >= 0) {
      activeReport.value = existing
      uni.showToast({ title: '已定位到这份报告，保留您的修改', icon: 'none' })
      return
    }
    const report = {
      source: order.exam_id, exam_name: order.name,
      reported_at: new Date(order.published_at_ms + 8 * 3600000).toISOString().slice(0, 10),
      summary: order.summary,
    }
    const empty = reports.value.findIndex(r => !hasContent(r))
    const index = empty < 0 ? reports.value.length : empty
    reports.value.splice(index, 1, report)
    activeReport.value = index
    uni.showToast({ title: '已填入报告摘要，请核对后提交', icon: 'none' })
  }
  return { reports, activeReport, reportOpen, results, resetReports, fillReport }
}
