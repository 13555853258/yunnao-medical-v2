import { formatCareId, getPatientExaminations, getPatientPrescriptions, parsePrescriptionDrugs } from '@/api/gateway-care'
import { getGatewayRecords } from '@/api/gateway-records'
import { getOutpatientRecords } from '@/api/gateway-visit-records'
import { getMedicalRecords } from '@/api/patient'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { patientTimestamp } from '@/utils/patient-date'

export type TimelineSource = 'outpatient' | 'consult' | 'reports' | 'prescriptions'

export interface TimelineEvent {
  key: string
  title: string
  detail?: string
  date?: number
  url: string
  demo?: boolean
  medicines?: string[]
}

interface TimelinePage {
  items: TimelineEvent[]
  hasMore: boolean
}

const size = 15

export const timelineSourceLabels: Record<TimelineSource, string> = {
  outpatient: '门诊病历',
  consult: '在线问诊',
  reports: '检查报告',
  prescriptions: '处方',
}

async function loadOutpatient(page: number): Promise<TimelinePage> {
  if (!USE_UNIFIED_GATEWAY) {
    const result = await getMedicalRecords({ page, size })
    return {
      items: (result.content ?? []).map(item => ({
        key: `outpatient:${item.id}`,
        title: item.diagnosis || '门诊病历',
        detail: item.doctorName,
        date: patientTimestamp(item.createTime),
        url: `/pages/medical-records/detail?id=${item.id}`,
      })),
      hasMore: page < result.totalPages,
    }
  }

  const offset = (page - 1) * size
  const result = await getOutpatientRecords(size, offset)
  return {
    items: result.items.map(item => ({
      key: `outpatient:${item.id}`,
      title: item.diagnosis || '门诊病历',
      detail: item.doctor_name,
      date: patientTimestamp(item.created_at_ms),
      url: `/pages/medical-records/detail?id=${encodeURIComponent(item.id)}&type=outpatient`,
      demo: item.demo,
    })),
    hasMore: offset + result.items.length < result.total,
  }
}

async function loadConsult(page: number): Promise<TimelinePage> {
  const result = await getGatewayRecords(size + 1, (page - 1) * size)
  const sessions = result.sessions ?? []
  return {
    items: sessions.slice(0, size).map(item => ({
      key: `consult:${item.session_id}`,
      title: item.diagnosis_summary || item.chief_complaint || '在线问诊',
      detail: item.doctor_name || (item.consult_mode === 'AI' ? 'AI 问诊' : undefined),
      date: patientTimestamp(item.created_at_ms),
      url: `/pages/medical-records/detail?id=${encodeURIComponent(item.session_id)}&type=consult`,
    })),
    hasMore: sessions.length > size,
  }
}

async function loadReports(page: number): Promise<TimelinePage> {
  const result = await getPatientExaminations({ page, size })
  return {
    items: (result.content ?? []).map(item => ({
      key: `reports:${item.id}`,
      title: item.itemName?.replace(/^AI演示·/, '') || '检查报告',
      detail: item.status,
      date: patientTimestamp(item.completeTime) ?? patientTimestamp(item.createTime),
      url: `/pages/reports/detail?id=${encodeURIComponent(item.id)}`,
      demo: item.demo,
    })),
    hasMore: page < result.totalPages,
  }
}

async function loadPrescriptions(page: number): Promise<TimelinePage> {
  const result = await getPatientPrescriptions({ page, size })
  return {
    items: (result.content ?? []).map(item => ({
      key: `prescriptions:${item.id}`,
      title: `处方 ${formatCareId(item.id, 'RX')}`,
      detail: item.doctorName,
      date: patientTimestamp(item.createTime),
      url: `/pages/prescriptions/detail?id=${encodeURIComponent(item.id)}`,
      demo: item.demo,
      medicines: [...new Set(parsePrescriptionDrugs(item.drugs)
        .map(drug => drug.medicineName || drug.name)
        .filter((name): name is string => typeof name === 'string' && Boolean(name.trim()))
        .map(name => name.trim()))],
    })),
    hasMore: page < result.totalPages,
  }
}

export const timelineLoaders: Record<TimelineSource, (page: number) => Promise<TimelinePage>> = {
  outpatient: loadOutpatient,
  consult: loadConsult,
  reports: loadReports,
  prescriptions: loadPrescriptions,
}
