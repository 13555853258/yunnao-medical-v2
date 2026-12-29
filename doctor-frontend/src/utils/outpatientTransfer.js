// 门诊转住院闭环：门诊就诊、预入院记录与住院页面的互相定位。
import {
  PRE_ADMISSION_STATUS_LABELS,
  PRE_ADMISSION_STATUS_TONES,
  labelOf
} from './caseAssistant'

// 已取消/已过期的预入院不再占用该门诊就诊，可重新办理转住院。
export const CLOSED_TRANSFER_STATUSES = ['CANCELLED', 'EXPIRED']

export function isClosedTransferStatus(status) {
  return CLOSED_TRANSFER_STATUSES.includes(String(status || '').toUpperCase())
}

/** 预入院记录是否仍然有效（等待/预留/已入院）。 */
export function isActiveTransfer(record) {
  return Boolean(record) && !isClosedTransferStatus(record.status)
}

/**
 * 从预入院列表中找出某次门诊就诊对应的记录。
 * 优先返回仍然有效的记录；没有有效记录时返回最近一条历史记录（用于提示已取消/已过期）。
 */
export function findOutpatientTransfer(preAdmissions, encounterId) {
  const target = String(encounterId || '').trim()
  if (!target || !Array.isArray(preAdmissions)) return null
  const matched = preAdmissions.filter(
    (item) =>
      item &&
      String(item.source_encounter_id || '').trim() === target &&
      String(item.status || '').toUpperCase() !== 'DISCARDED'
  )
  if (!matched.length) return null
  return matched.find((item) => isActiveTransfer(item)) || matched[0]
}

/** 该预入院对应的住院页地址：已入院进入患者页，否则进入待入院列表并按患者筛选。 */
export function transferInpatientLink(record, patientId) {
  const encounterNo = String(record?.encounter_no || '').trim()
  if (encounterNo) {
    return { name: 'CaseAssistantEncounter', params: { encounterNo } }
  }
  const resolvedPatientId = String(record?.patient_id || patientId || '').trim()
  return {
    path: '/inpatient',
    query: { tab: 'pending', ...(resolvedPatientId ? { patient_id: resolvedPatientId } : {}) }
  }
}

export function transferStatusLabel(status) {
  return labelOf(PRE_ADMISSION_STATUS_LABELS, status) || status || '—'
}

export function transferStatusTone(status) {
  return labelOf(PRE_ADMISSION_STATUS_TONES, status) || 'info'
}

/** 从预入院列表里按住院号找来源记录（用于住院患者页显示“门诊转入”来源）。 */
export function findAdmissionSource(preAdmissions, encounterNo) {
  const target = String(encounterNo || '').trim()
  if (!target || !Array.isArray(preAdmissions)) return null
  return (
    preAdmissions.find(
      (item) =>
        item &&
        String(item.encounter_no || '').trim() === target &&
        String(item.source_encounter_id || '').trim() !== ''
    ) || null
  )
}
