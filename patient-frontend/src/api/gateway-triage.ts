import type { ScheduleAvailability, TriageReply, TriageSlot } from '@/api/patient'
import { listGatewayDoctors } from '@/api/gateway-doctors'
import type { Registration, RegistrationStatus } from '@/types/api'
import { requestGateway } from '@/utils/request'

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
}

interface GatewayTriageReply {
  session_id: string
  text: string
  state: TriageReply['state']
  department: string | null
  slots: GatewaySlot[]
  booking: GatewayAppointment | null
}

export interface BookingAvailability extends ScheduleAvailability {
  slotId?: string
}

export type BookingRecord = Pick<Registration, 'patientName' | 'departmentName' | 'doctorName' | 'registrationDate' | 'timeSlot' | 'status'> & {
  id: number | string
  checkedInAtMs?: number | null
  encounterId?: string
  signedRecordId?: string
}

export interface BookingReply {
  sessionId: string
  text: string
  state: TriageReply['state']
  department?: { name: string }
  slots: (Omit<TriageSlot, 'slotId' | 'doctorId'> & { slotId: number | string; doctorId: number | string })[]
  booking?: Pick<BookingRecord, 'id' | 'doctorName'> & { date: string; timeSlot: string }
}

const periodName = (period: GatewayTimeSlot): Registration['timeSlot'] => period === 'AM' ? '上午' : '下午'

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
  return record.status === '待就诊' && record.checkedInAtMs == null && record.registrationDate === hospitalDate()
}

function toBooking(appointment: GatewayAppointment): BookingRecord {
  return {
    id: appointment.appointment_id,
    patientName: '',
    departmentName: appointment.department,
    doctorName: appointment.doctor_name,
    registrationDate: appointment.date,
    timeSlot: periodName(appointment.time_slot),
    status: appointmentStatuses[appointment.status],
    checkedInAtMs: appointment.checked_in_at_ms,
    ...(appointment.encounter_id ? { encounterId: appointment.encounter_id } : {}),
    signedRecordId: appointment.status === 'COMPLETED' && appointment.encounter_id
      ? appointment.encounter_id : undefined,
  }
}

function toReply(reply: GatewayTriageReply): BookingReply {
  const booking = reply.booking ? toBooking(reply.booking) : undefined
  return {
    sessionId: reply.session_id,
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
    ?? (slot ? { id: slot.doctorId, name: slot.doctorName, departmentName: slot.department } : undefined)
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

export async function confirmGatewayTriage(sessionId: string, slotId: string) {
  return toReply(await requestGateway<GatewayTriageReply>({
    url: triageUrl + '/confirm',
    method: 'POST',
    data: { session_id: sessionId, slot_id: slotId },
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

export async function updateGatewayBooking(id: string, action: 'cancel' | 'check-in') {
  return toBooking(await requestGateway<GatewayAppointment>({
    url: triageUrl + '/appointments/' + encodeURIComponent(id) + '/' + action,
    method: 'POST',
  }))
}
