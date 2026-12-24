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

export const getVisit = (id) => gateway(visitPath(id))
export const getChart = async (id) => (await gateway(visitPath(id) + '/chart')).record
export const saveDraft = (id, data, requestId) =>
  gateway(visitPath(id) + '/draft', { method: 'PUT', data, requestId })
export const signVisit = (id, data, requestId) =>
  gateway(visitPath(id) + '/sign', { method: 'POST', data, requestId })
