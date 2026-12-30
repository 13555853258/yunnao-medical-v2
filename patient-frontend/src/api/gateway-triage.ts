import type { ScheduleAvailability, TriageReply, TriageSlot } from '@/api/patient'
import { listGatewayDoctors } from '@/api/gateway-doctors'
import type { Registration, RegistrationStatus } from '@/types/api'
import { API_BASE_URL, requestGateway } from '@/utils/request'
import { localDoctorAvatar } from '@/utils/doctor-avatar'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { outpatientCheckInWindow } from '@/utils/check-in-hours'

const triageUrl = '/v1/ai-triage'
const appointmentStatuses = {
  BOOKED: '待就诊',
  IN_PROGRESS: '就诊中',
  COMPLETED: '已就诊',
  CANCELLED: '已取消',
} as const

type AppointmentStatus = keyof typeof appointmentStatuses
type GatewayTimeSlot = 'AM' | 'PM'

interface GatewaySlot {
  slot_id: string
  doctor_id: string
  doctor_name: string
  department: string
  date: string
  time_slot: GatewayTimeSlot
  capacity: number
  remaining: number
  registration_fee_cents?: number | null
}

interface GatewayAppointment {
  appointment_id: string
  patient_id: string
  slot_id: string
  doctor_id: string
  doctor_name: string
  department: string
  date: string
  time_slot: GatewayTimeSlot
  status: AppointmentStatus
  checked_in_at_ms: number | null
  encounter_id?: string | null
  registration_fee_cents?: number | null
  registration_payment_status?: string
}

interface GatewayTriageReply {
  session_id: string
  recommendation_id?: string | null
  text: string
  state: TriageReply['state']
  department: string | null
  slots: GatewaySlot[]
  booking: GatewayAppointment | null
}

export interface TriageFeedbackCandidate {
  recommendationId: string
  appointmentId: string
  department: string
  doctorName: string
  date: string
  timeSlot: string
}

export interface BookingAvailability extends ScheduleAvailability {
  slotId?: string
  registrationFeeCents?: number
}

export type BookingRecord = Pick<Registration, 'patientName' | 'departmentName' | 'doctorName' | 'registrationDate' | 'timeSlot' | 'status'> & {
  id: number | string
  checkedInAtMs?: number | null
  rawTimeSlot?: string
  encounterId?: string
  signedRecordId?: string
  registrationFeeCents?: number
  registrationPaymentStatus?: string
}

export interface BookingReply {
  sessionId: string
  recommendationId?: string
  text: string
  state: TriageReply['state']
  department?: { name: string }
  slots: (Omit<TriageSlot, 'slotId' | 'doctorId'> & {
    slotId: number | string
    doctorId: number | string
    registrationFeeCents?: number
  })[]
  booking?: Pick<BookingRecord, 'id' | 'doctorName'> & { date: string; timeSlot: string }
}

const periodName = (period: GatewayTimeSlot): Registration['timeSlot'] => period === 'AM' ? '上午' : period === 'PM' ? '下午' : '' as Registration['timeSlot']

export function hospitalDate() {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export function newBookingRequestId() {
  return globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const digit = Math.floor(Math.random() * (character === 'x' ? 16 : 4))
    return (character === 'x' ? digit : digit + 8).toString(16)
  })
}

export function appointmentDetailUrl(id: number | string) {
  return `/pages/registrations/detail?id=${encodeURIComponent(id)}`
}

export function bookingConfirmationUrl(doctorId: number | string, slot: BookingAvailability) {
  const fields = [
    `doctorId=${encodeURIComponent(doctorId)}`,
    `registrationDate=${encodeURIComponent(slot.date)}`,
    `timeSlot=${encodeURIComponent(slot.timeSlot)}`,
  ]
  if (slot.slotId) fields.push(`slotId=${encodeURIComponent(slot.slotId)}`)
  return '/pages/booking/confirm?' + fields.join('&')
}

export function bookingStatus(record: BookingRecord) {
  return record.status === '待就诊' && record.checkedInAtMs != null ? '已报到，候诊中' : record.status
}

export function canCheckIn(record: BookingRecord) {
  return record.status === '待就诊' && record.checkedInAtMs == null
    && outpatientCheckInWindow(record.registrationDate, record.rawTimeSlot ?? record.timeSlot, undefined, record.id).allowed
}

function toBooking(appointment: GatewayAppointment): BookingRecord {
  return {
    id: appointment.appointment_id,
    patientName: '',
    departmentName: appointment.department,
    doctorName: appointment.doctor_name,
    registrationDate: appointment.date,
    timeSlot: periodName(appointment.time_slot),
    rawTimeSlot: appointment.time_slot,
    status: appointmentStatuses[appointment.status],
    checkedInAtMs: appointment.checked_in_at_ms,
    ...(appointment.registration_fee_cents != null ? { registrationFeeCents: appointment.registration_fee_cents } : {}),
    ...(appointment.registration_payment_status ? { registrationPaymentStatus: appointment.registration_payment_status } : {}),
    ...(appointment.encounter_id ? { encounterId: appointment.encounter_id } : {}),
    signedRecordId: appointment.status === 'COMPLETED' && appointment.encounter_id
      ? appointment.encounter_id : undefined,
  }
}

function toReply(reply: GatewayTriageReply): BookingReply {
  const booking = reply.booking ? toBooking(reply.booking) : undefined
  return {
    sessionId: reply.session_id,
    ...(reply.recommendation_id ? { recommendationId: reply.recommendation_id } : {}),
    text: reply.text,
    state: reply.state,
    department: reply.department ? { name: reply.department } : undefined,
    slots: reply.slots.map(slot => ({
      slotId: slot.slot_id,
      doctorId: slot.doctor_id,
      doctorName: slot.doctor_name,
      date: slot.date,
      timeSlot: periodName(slot.time_slot),
      remaining: slot.remaining,
      registrationFeeCents: slot.registration_fee_cents ?? undefined,
    })),
    booking: booking ? {
      id: booking.id,
      doctorName: booking.doctorName,
      date: booking.registrationDate,
      timeSlot: booking.timeSlot,
    } : undefined,
  }
}

export async function getGatewaySlots(filters: { doctorId?: string; department?: string; date?: string } = {}) {
  const data: Record<string, string> = {}
  if (filters.doctorId) data.doctor_id = filters.doctorId
  if (filters.department) data.department = filters.department
  if (filters.date) data.date = filters.date
  const { slots } = await requestGateway<{ slots: GatewaySlot[] }>({ url: triageUrl + '/slots', data })
  return slots.map(slot => ({
    slotId: slot.slot_id,
    doctorId: slot.doctor_id,
    doctorName: slot.doctor_name,
    department: slot.department,
    date: slot.date,
    timeSlot: periodName(slot.time_slot),
    capacity: slot.capacity,
    remaining: slot.remaining,
    registrationFeeCents: slot.registration_fee_cents ?? undefined,
  }))
}

export async function getGatewayDoctorBooking(doctorId: string) {
  const [directory, published] = await Promise.allSettled([
    listGatewayDoctors(),
    getGatewaySlots({ doctorId }),
  ])
  const slots = published.status === 'fulfilled' ? published.value : []
  const slot = slots[0]
  const doctor = (directory.status === 'fulfilled' ? directory.value.find(profile => profile.id === doctorId) : undefined)
    ?? (slot ? {
      id: slot.doctorId,
      name: slot.doctorName,
      departmentName: slot.department,
      avatar: localDoctorAvatar(slot.doctorId),
    } : undefined)
  if (!doctor) {
    if (directory.status === 'rejected') throw directory.reason
    if (published.status === 'rejected') throw published.reason
    throw new Error('该医生的信息暂不可用。')
  }
  const scheduleError = published.status === 'rejected'
    ? (published.reason instanceof Error ? published.reason.message : '排班暂时无法加载。')
    : ''
  return { doctor, slots, scheduleError }
}

export async function sendGatewayTriageMessage(text: string, sessionId?: string) {
  return toReply(await requestGateway<GatewayTriageReply>({
    url: triageUrl + '/messages',
    method: 'POST',
    data: sessionId ? { text, session_id: sessionId } : { text },
  }))
}

export interface TriageFeedback {
  suitable: boolean
  reason: string | null
}

export function saveGatewayTriageFeedback(recommendationId: string, suitable: boolean, reason: string) {
  return requestGateway<TriageFeedback>({
    url: triageUrl + '/recommendations/' + encodeURIComponent(recommendationId) + '/feedback',
    method: 'PUT',
    data: { suitable, ...(reason ? { reason } : {}) },
  })
}

export async function listGatewayTriageFeedbackCandidates() {
  const candidates = await requestGateway<{
    recommendation_id: string
    appointment_id: string
    department: string
    doctor_name: string
    date: string
    time_slot: GatewayTimeSlot
  }[]>({ url: triageUrl + '/recommendations/feedback-candidates' })
  return candidates.map(candidate => ({
    recommendationId: candidate.recommendation_id,
    appointmentId: candidate.appointment_id,
    department: candidate.department,
    doctorName: candidate.doctor_name,
    date: candidate.date,
    timeSlot: periodName(candidate.time_slot),
  }))
}

export function transcribeGatewayTriageAudio(filePath: string): Promise<string> {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY) as string
  if (!token) return Promise.reject(new Error('请登录后再使用语音输入。'))
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: API_BASE_URL + triageUrl + '/transcriptions',
      timeout: 38_000,
      filePath,
      name: 'file',
      header: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      success: ({ statusCode, data }) => {
        let result: { code?: number; msg?: string; data?: { text?: unknown } } | null
        try {
          result = JSON.parse(data)
        } catch {
          result = null
        }
        if (statusCode === 401 || result?.code === 40101) {
          if (uni.getStorageSync(PATIENT_TOKEN_KEY) === token) uni.removeStorageSync(PATIENT_TOKEN_KEY)
          reject(new Error('登录已过期，请重新登录。'))
          return
        }
        const message = result?.data?.text
        if (statusCode >= 200 && statusCode < 300 && result?.code === 0) {
          if (typeof message === 'string' && message.trim()) resolve(message.trim())
          else reject(new Error('没有识别到清晰的语音，请重试。'))
          return
        }
        reject(new Error(result?.msg || '语音转写暂时不可用。'))
      },
      fail: error => reject(new Error(error.errMsg?.toLowerCase().includes('timeout')
        ? '语音识别超时，请重试或继续打字。' : '无法上传录音，请检查网络。')),
    })
  })
}

export async function confirmGatewayTriage(sessionId: string, slotId: string) {
  return toReply(await requestGateway<GatewayTriageReply>({
    url: triageUrl + '/confirm',
    method: 'POST',
    data: { session_id: sessionId, slot_id: slotId },
    timeout: 55_000,
  }))
}

export async function createGatewayBooking(slotId: string, requestId: string) {
  return toBooking(await requestGateway<GatewayAppointment>({
    url: triageUrl + '/appointments',
    method: 'POST',
    data: { slot_id: slotId },
    requestId,
  }))
}

export async function listGatewayBookings(limit: number, offset: number, status?: RegistrationStatus) {
  const data: Record<string, string | number> = { limit, offset }
  if (status) {
    const value = Object.keys(appointmentStatuses).find(key => appointmentStatuses[key as AppointmentStatus] === status)
    if (value) data.status = value
  }
  const result = await requestGateway<{ appointments: GatewayAppointment[] }>({ url: triageUrl + '/appointments', data })
  return result.appointments.map(toBooking)
}

export async function getGatewayBooking(id: string) {
  return toBooking(await requestGateway<GatewayAppointment>({ url: triageUrl + '/appointments/' + encodeURIComponent(id) }))
}

export async function updateGatewayBooking(id: string, action: 'cancel' | 'check-in', requestId?: string) {
  return toBooking(await requestGateway<GatewayAppointment>({
    url: triageUrl + '/appointments/' + encodeURIComponent(id) + '/' + action,
    method: 'POST',
    requestId: requestId || newBookingRequestId(),
  }))
}
