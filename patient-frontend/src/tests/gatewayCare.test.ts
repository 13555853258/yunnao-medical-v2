import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  formatCareId, getExaminationDetail, getPrescriptionDetail, markMedicationGuidePrinted, parseCareId,
} from '@/api/gateway-care'

const requests = vi.hoisted(() => ({ gateway: vi.fn(), legacyExamination: vi.fn(), unified: true }))
vi.mock('@/utils/request', () => ({ requestGateway: requests.gateway }))
vi.mock('@/utils/patient-api-config', () => ({ get USE_UNIFIED_GATEWAY() { return requests.unified } }))
vi.mock('@/api/patient', () => ({ getExaminationDetail: requests.legacyExamination }))

describe('joint gateway patient care adapter', () => {
  beforeEach(() => {
    requests.unified = true
    requests.gateway.mockReset()
    requests.legacyExamination.mockReset()
  })

  it('preserves report IDs and maps a completed report for the existing detail page', async () => {
    requests.gateway.mockResolvedValue({
      id: 'RPT_DEMO_001', status: 'COMPLETED', item_name: '血常规（演示）', created_at_ms: 1770000000000,
      result: '示例结果', demo: true,
    })
    const id = parseCareId('RPT_DEMO_001')

    expect(id).toBe('RPT_DEMO_001')
    await expect(getExaminationDetail(id!)).resolves.toMatchObject({ id, status: '已完成', demo: true })
    expect(requests.gateway).toHaveBeenCalledWith({ url: '/v1/ai-triage/examinations/RPT_DEMO_001' })
    expect(formatCareId(id!, 'EX')).toBe('RPT_DEMO_001')
  })

  it('converts cents and records guide printing against its prescription ID', async () => {
    requests.gateway.mockResolvedValueOnce({
      id: 'RX_DEMO_001', status: 'DISPENSED', drugs: [{ name: '示例药品' }], total_amount_cents: 1890,
    }).mockResolvedValueOnce({ print_count: 4 })

    await expect(getPrescriptionDetail('RX_DEMO_001')).resolves.toMatchObject({ status: '已发药', totalAmount: 18.9 })
    await expect(markMedicationGuidePrinted({ id: 'MG_001', prescriptionId: 'RX_DEMO_001', medications: [] })).resolves.toBe(4)
    expect(requests.gateway).toHaveBeenLastCalledWith({
      url: '/v1/ai-triage/prescriptions/RX_DEMO_001/medication-guide/print', method: 'POST',
    })
  })

  it('keeps numeric report IDs usable with the old backend', async () => {
    requests.unified = false
    requests.legacyExamination.mockResolvedValue({ id: 42 })
    const id = parseCareId('42')

    expect(id).toBe(42)
    expect(formatCareId(id!, 'EX')).toBe('EX000042')
    await expect(getExaminationDetail(id!)).resolves.toEqual({ id: 42 })
    expect(requests.legacyExamination).toHaveBeenCalledWith(42)
    expect(requests.gateway).not.toHaveBeenCalled()
  })
})
