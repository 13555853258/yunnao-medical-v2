import * as legacy from '@/api/patient'
import type {
  CriticalValueWarning, Examination, ExaminationInterpretation, MedicationGuide, PageData,
  Prescription, PrescriptionDrug,
} from '@/types/api'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { requestGateway } from '@/utils/request'

export type CareId = string | number
type CareDocument<T> = Omit<T, 'id'> & { id: CareId; demo?: boolean }
export type CareExamination = CareDocument<Examination>
export type CarePrescription = CareDocument<Prescription>
export type CareInterpretation = Omit<ExaminationInterpretation, 'id' | 'examinationId'> & {
  id?: CareId; examinationId?: CareId; itemName?: string; demo?: boolean
}
export type CareCriticalValue = CareDocument<Omit<CriticalValueWarning, 'examinationId'>> & { examinationId: CareId }
export type CareMedicationGuide = CareDocument<Omit<MedicationGuide, 'prescriptionId'>> & { prescriptionId: CareId }

interface PageQuery { page: number; size: number }
interface GatewayPage<T> { items: T[]; total: number }
interface GatewayDocument { id: string; created_at_ms: number; demo: boolean }
interface GatewayExamination extends GatewayDocument {
  item_name: string; type?: string; doctor_name?: string; result?: string; status: 'COMPLETED' | 'PENDING'; completed_at_ms?: number
}
interface GatewayPrescription extends GatewayDocument {
  doctor_name?: string; status: 'DISPENSED' | 'PENDING'; drugs: PrescriptionDrug[]; total_amount_cents?: number; dispensed_at_ms?: number
}
interface GatewayInterpretation extends GatewayDocument {
  examination_id: string; item_name?: string; abnormal_items: unknown[]; interpretation_patient: string;
  suggestions?: string; review_reminder?: string
}
interface GatewayCriticalValue extends GatewayDocument {
  examination_id: string; doctor_name?: string; critical_items?: string; warning_level?: string;
  status: 'PENDING' | 'CONFIRMED' | 'PROCESSED'; doctor_remark?: string; lab_remark?: string
}
interface GatewayMedication extends Pick<MedicationGuide['medications'][number], 'name' | 'specification' | 'quantity' | 'unit' | 'usage' | 'precautions'> {
  taking_time: string; diet_restrictions: string; adverse_reactions: string; missed_dose: string
}
interface GatewayMedicationGuide extends GatewayDocument {
  prescription_id: string; patient_name?: string; patient_age?: number; patient_gender?: string; allergy_history?: string;
  diagnosis?: string; doctor_name?: string; medications: GatewayMedication[]; general_advice?: string[];
  follow_up_advice?: string; print_count: number; ai_generated: boolean; source?: string
}

const root = '/v1/ai-triage'
const criticalStatus = { PENDING: 'pending', CONFIRMED: 'confirmed', PROCESSED: 'processed' } as const

export function parseCareId(value: string | undefined): CareId | undefined {
  if (USE_UNIFIED_GATEWAY) return value && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

export function formatCareId(id: CareId, prefix: string) {
  return typeof id === 'number' ? `${prefix}${String(id).padStart(6, '0')}` : id
}

export function parsePrescriptionDrugs(value?: string): PrescriptionDrug[] {
  try {
    const parsed: unknown = JSON.parse(value || '[]')
    return Array.isArray(parsed)
      ? parsed.filter(drug => drug && typeof drug === 'object' && !Array.isArray(drug))
      : []
  } catch {
    return []
  }
}

function time(ms?: number) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return undefined
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().replace('Z', '+08:00')
}

async function carePage<T, U>(path: string, query: PageQuery, map: (data: T) => U, filters = {}): Promise<PageData<U>> {
  const { page, size } = query
  const result = await requestGateway<GatewayPage<T>>({
    url: `${root}${path}`,
    data: { ...filters, limit: size, offset: (page - 1) * size },
  })
  return {
    content: result.items.map(map), totalElements: result.total, totalPages: Math.ceil(result.total / size),
    size, number: page - 1, numberOfElements: result.items.length,
  }
}

function examination(item: GatewayExamination): CareExamination {
  return {
    id: item.id, demo: item.demo, itemName: item.item_name, type: item.type, doctorName: item.doctor_name,
    status: item.status === 'COMPLETED' ? '已完成' : '待检查', result: item.result,
    createTime: time(item.created_at_ms), completeTime: time(item.completed_at_ms),
  }
}

function prescription(item: GatewayPrescription): CarePrescription {
  return {
    id: item.id, demo: item.demo, doctorName: item.doctor_name,
    status: item.status === 'DISPENSED' ? '已发药' : '待发药', drugs: JSON.stringify(item.drugs),
    totalAmount: item.total_amount_cents === undefined ? undefined : item.total_amount_cents / 100,
    createTime: time(item.created_at_ms), dispenseTime: time(item.dispensed_at_ms),
  }
}

function criticalValue(item: GatewayCriticalValue): CareCriticalValue {
  return {
    id: item.id, demo: item.demo, examinationId: item.examination_id, doctorName: item.doctor_name,
    criticalItems: item.critical_items, warningLevel: item.warning_level, status: criticalStatus[item.status],
    doctorRemark: item.doctor_remark, labRemark: item.lab_remark, createTime: time(item.created_at_ms),
  }
}

function medicationGuide(item: GatewayMedicationGuide): CareMedicationGuide {
  return {
    id: item.id, demo: item.demo, prescriptionId: item.prescription_id, patientName: item.patient_name,
    patientAge: item.patient_age, patientGender: item.patient_gender, allergyHistory: item.allergy_history,
    diagnosis: item.diagnosis, doctorName: item.doctor_name, prescriptionStatus: '已发药',
    medications: item.medications.map(({ taking_time, diet_restrictions, adverse_reactions, missed_dose, ...medicine }) => ({
      ...medicine, takingTime: taking_time, dietRestrictions: diet_restrictions,
      adverseReactions: adverse_reactions, missedDose: missed_dose,
    })),
    generalAdvice: item.general_advice, followUpAdvice: item.follow_up_advice, printCount: item.print_count,
    source: item.source, aiGenerated: item.ai_generated, createTime: time(item.created_at_ms),
  }
}

export function getPatientExaminations(query: PageQuery): Promise<PageData<CareExamination>> {
  return USE_UNIFIED_GATEWAY ? carePage('/examinations', query, examination) : legacy.getPatientExaminations(query)
}

export async function getExaminationDetail(id: CareId): Promise<CareExamination> {
  if (!USE_UNIFIED_GATEWAY) return legacy.getExaminationDetail(Number(id))
  const item = await requestGateway<GatewayExamination>({ url: `${root}/examinations/${encodeURIComponent(id)}` })
  return examination(item)
}

export async function getPatientInterpretation(id: CareId): Promise<CareInterpretation> {
  if (!USE_UNIFIED_GATEWAY) return legacy.getPatientInterpretation(Number(id))
  const item = await requestGateway<GatewayInterpretation>({ url: `${root}/examinations/${encodeURIComponent(id)}/interpretation` })
  return {
    id: item.id, demo: item.demo, examinationId: item.examination_id, itemName: item.item_name,
    abnormalItems: JSON.stringify(item.abnormal_items), interpretationPatient: item.interpretation_patient,
    suggestions: item.suggestions, reviewReminder: item.review_reminder, createTime: time(item.created_at_ms),
  }
}

export function getPatientCriticalWarnings(query: PageQuery & { activeOnly?: boolean }): Promise<PageData<CareCriticalValue>> {
  if (!USE_UNIFIED_GATEWAY) return legacy.getPatientCriticalWarnings(query)
  return carePage('/critical-values', query, criticalValue, query.activeOnly ? { active_only: true } : {})
}

export function getPatientPrescriptions(query: PageQuery): Promise<PageData<CarePrescription>> {
  return USE_UNIFIED_GATEWAY ? carePage('/prescriptions', query, prescription) : legacy.getPatientPrescriptions(query)
}

export async function getPrescriptionDetail(id: CareId): Promise<CarePrescription> {
  if (!USE_UNIFIED_GATEWAY) return legacy.getPrescriptionDetail(Number(id))
  const item = await requestGateway<GatewayPrescription>({ url: `${root}/prescriptions/${encodeURIComponent(id)}` })
  return prescription(item)
}

export async function generateMedicationGuide(id: CareId): Promise<CareMedicationGuide> {
  if (!USE_UNIFIED_GATEWAY) return legacy.generateMedicationGuide(Number(id))
  const item = await requestGateway<GatewayMedicationGuide>({
    url: `${root}/prescriptions/${encodeURIComponent(id)}/medication-guide`, method: 'POST',
  })
  return medicationGuide(item)
}

export async function markMedicationGuidePrinted(guide: CareMedicationGuide): Promise<number> {
  if (!USE_UNIFIED_GATEWAY) {
    await legacy.markMedicationGuidePrinted(Number(guide.id))
    return (guide.printCount || 0) + 1
  }
  const item = await requestGateway<GatewayMedicationGuide>({
    url: `${root}/prescriptions/${encodeURIComponent(guide.prescriptionId)}/medication-guide/print`, method: 'POST',
  })
  return item.print_count
}
