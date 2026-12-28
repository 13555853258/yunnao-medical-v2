import { gateway } from './online'

const root = '/ai-triage/doctor'
const visitPath = (id) => root + '/encounters/' + encodeURIComponent(id)

export function listAppointments(scope, limit, offset) {
  return gateway(root + '/appointments?' + new URLSearchParams({ scope, limit, offset }))
}

export function startVisit(appointmentId, requestId) {
  return gateway(root + '/appointments/' + encodeURIComponent(appointmentId) + '/start', {
    method: 'POST',
    requestId,
  })
}

export async function listCallQueue() {
  const result = await gateway(root + '/call-queue')
  return result?.items || []
}

const appointmentAction = (appointmentId, action) =>
  gateway(root + '/appointments/' + encodeURIComponent(appointmentId) + '/' + action, {
    method: 'POST',
  })

export const callAppointment = (appointmentId) => appointmentAction(appointmentId, 'call')
export const skipAppointment = (appointmentId) => appointmentAction(appointmentId, 'skip')
export const requeueAppointment = (appointmentId) => appointmentAction(appointmentId, 'requeue')
export const callNextPatient = (requestId) =>
  gateway(root + '/call-next', { method: 'POST', requestId })

export const getVisit = (id) => gateway(visitPath(id))
export const getChart = async (id) => (await gateway(visitPath(id) + '/chart')).record
export const saveDraft = (id, data, requestId) =>
  gateway(visitPath(id) + '/draft', { method: 'PUT', data, requestId })
export const signVisit = (id, data, requestId) =>
  gateway(visitPath(id) + '/sign', { method: 'POST', data, requestId })

export async function findDrugs(names) {
  const result = await gateway('/doctor/drugs/specs?match=fuzzy&names=' + encodeURIComponent(names.join(',')))
  return result.drugs || []
}

export function validBoxes({ boxes, stock }) {
  return Number.isInteger(boxes) && boxes > 0 && boxes <= Math.min(999, stock ?? 999)
}

// Price is echoed for the gateway to detect changes, never used to set the charge.
export function prescriptionItems(drugs) {
  if (drugs.length > 20) throw Error('一张处方最多可开 20 项药品')
  return drugs.map(({ name, stock, drug_id, boxes, unit_price_cents, dosage, frequency, duration }) => {
    if (!validBoxes({ boxes, stock }))
      throw Error(name + ' 的盒数须为 1 至 ' + Math.min(999, stock ?? 999) + ' 之间的整数')
    if (![dosage, frequency, duration].every((text) => text.trim() && text.length <= 100))
      throw Error('请填写' + name + '的用量、频次和疗程，每项不超过 100 字')
    return {
      drug_id,
      boxes,
      unit_price_cents,
      dosage: dosage.trim(),
      frequency: frequency.trim(),
      duration: duration.trim(),
    }
  })
}

export const prescriptionStatus = (id) => gateway(visitPath(id) + '/order-status')
export const withdrawPrescription = (id, data, requestId) =>
  gateway(visitPath(id) + '/withdraw', { method: 'POST', data, requestId })
export const reissuePrescription = (id, data, requestId) =>
  gateway(visitPath(id) + '/reissue', { method: 'POST', data, requestId })

export function draftItems(items) {
  return items.map(({ drug_id, name, spec, unit_price_cents, boxes, dosage, frequency, duration }) => ({
    drug_id,
    drug_name: name,
    spec,
    unit_price_cents,
    boxes,
    dosage,
    frequency,
    duration,
  }))
}

export function draftMedicines(items = []) {
  return items.map(({ drug_name, ...item }) => ({ ...item, name: drug_name }))
}
