import { isExamOrder, isInpatientOrder, listOrders, orderDetailUrl, orderStatusLabel } from './gateway-billing'
import { examStatus, examUrl, listExamOrders } from './gateway-exams'
import { canResumeConsult, getGatewayRecords, gatewayRecordStateLabel, resumeConsultUrl } from './gateway-records'
import { getOutpatientRecords, outpatientStatus, recordDetailUrl } from './gateway-visit-records'

export const sources = {
  visit: '门诊病历',
  consult: '在线问诊',
  exam: '检验检查',
  order: '药费订单',
}
export type Source = keyof typeof sources
export const channels = Object.keys(sources) as Source[]
export type TimelineEntry = {
  key: string
  source: Source
  time: number
  title: string
  status: string
  url: string
  notice?: string
}

const size = 20
export async function loadChannel(source: Source, offset: number): Promise<{ entries: TimelineEntry[]; more: boolean }> {
  switch (source) {
    case 'visit': {
      const { items, total } = await getOutpatientRecords(size, offset)
      return {
        more: offset + items.length < total,
        // Historic demonstration snapshots are still available in the archive.
        entries: items.filter(item => !item.demo).map(item => ({
          key: 'visit:' + item.id, source, time: item.created_at_ms, status: outpatientStatus(item),
          title: item.doctor_name || '门诊病历', url: recordDetailUrl(item.id, 'outpatient'),
          notice: item.appointment_id ? '门诊病历已签署' : undefined,
        })),
      }
    }
    case 'consult': {
      const { sessions } = await getGatewayRecords(size + 1, offset)
      return {
        more: (sessions?.length || 0) > size,
        entries: (sessions || []).slice(0, size).map(row => ({
          key: 'consult:' + row.session_id, source, time: row.created_at_ms,
          title: row.consult_mode === 'AI' ? 'AI 在线问诊' : row.doctor_name || '医生问诊',
          status: gatewayRecordStateLabel(row.final_state),
          url: canResumeConsult(row.final_state) ? resumeConsultUrl(row.session_id) : recordDetailUrl(row.session_id, 'consult'),
        })),
      }
    }
    case 'exam': {
      const { items, total } = await listExamOrders('', offset)
      return {
        more: offset + items.length < total,
        entries: items.map(row => ({
          key: 'exam:' + row.exam_id, source, time: row.published_at_ms || row.created_at_ms,
          title: row.name, status: examStatus[row.status], url: examUrl(row.exam_id),
          notice: ['PUBLISHED', 'REVIEWED'].includes(row.status) ? '检查报告已发布' : undefined,
        })),
      }
    }
    case 'order': {
      const { orders, total } = await listOrders(size, offset)
      return {
        more: offset + orders.length < total,
        entries: orders.filter(row => !isExamOrder(row)).map(row => ({
          key: 'order:' + row.order_no, source, time: row.paid_at_ms || row.created_at_ms,
          title: isInpatientOrder(row) ? '住院费用结算' : row.source === 'OUTPATIENT' ? '门诊处方' : '在线问诊处方',
          status: orderStatusLabel(row.status, row),
          url: orderDetailUrl(row.order_no),
          notice: !isInpatientOrder(row) && row.status === 'PAID' && row.pickup_code ? '处方可以取药了' : undefined,
        })),
      }
    }
  }
}

export async function loadTimeline(offsets: Partial<Record<Source, number>>) {
  const pending = channels.filter(source => offsets[source] !== undefined)
  const results = await Promise.allSettled(pending.map(source => loadChannel(source, offsets[source]!)))
  const entries: TimelineEntry[] = []
  const failures: Source[] = []
  const next: Partial<Record<Source, number>> = {}
  results.forEach((result, index) => {
    const source = pending[index]
    if (result.status === 'rejected') {
      failures.push(source)
      next[source] = offsets[source]
    } else {
      entries.push(...result.value.entries)
      if (result.value.more) next[source] = offsets[source]! + size
    }
  })
  return { entries, failures, next }
}

export function mergeTimeline(previous: TimelineEntry[], incoming: TimelineEntry[]) {
  const byKey = new Map([...previous, ...incoming].map(entry => [entry.key, entry]))
  return Array.from(byKey.values()).sort((a, b) => b.time - a.time || a.key.localeCompare(b.key))
}
