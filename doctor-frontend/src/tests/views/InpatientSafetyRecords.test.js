import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'
import { reactive } from 'vue'

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/inpatient'
import { useClinicalRecords } from '@/views/case-assistant/useClinicalRecords'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import ClinicalRecordCreateDialog from '@/views/case-assistant/components/ClinicalRecordCreateDialog.vue'
import ClinicalRecordsPanel from '@/views/case-assistant/components/ClinicalRecordsPanel.vue'

const encounter = {
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  patient_id: 'P10001',
  department: '呼吸内科',
  ward_id: 'WARD_1',
  bed_id: 'BED_1',
  attending_doctor_id: 'DOC_001',
  nursing_level: '二级护理',
  condition_level: '稳定',
  status: 'IN_HOSPITAL',
  version: 3
}

function record(overrides) {
  return {
    record_id: 'IREC_1',
    resource_type: 'CRITICAL_VALUE',
    business_no: 'BIZ_1',
    encounter_no: 'ENC_1',
    status: 'OPEN',
    version: 1,
    priority: 'URGENT',
    source_type: '',
    source_id: '',
    effective_at_ms: 1700000000000,
    updated_at_ms: 1700000000000,
    data_json: '{}',
    ...overrides
  }
}

describe('临床安全记录（危急值/安全事件/隔离/不良事件/职业暴露）', () => {
  beforeAll(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
  })

  beforeEach(() => {
    Object.values(api).forEach((fn) => fn?.mockReset?.())
    sessionStorage.clear()
    setActivePinia(createPinia())
    api.listDoctorRecords.mockResolvedValue({ records: [] })
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('不良反应/职业暴露创建校验必填字段并提交服务端字段', async () => {
    const flow = useClinicalRecords({ encounter })
    flow.openCreate('ADVERSE_EVENT')
    expect(flow.createType.value).toBe('ADVERSE_EVENT')
    expect(flow.createForm.incident_severity).toBe('MODERATE')

    flow.createForm.incident_category = '给药错误'
    flow.createForm.incident_severity = 'SEVERE'
    flow.createForm.description = '患者输注抗生素后出现皮疹'
    flow.createForm.immediate_action = '立即停药并给予抗过敏治疗'
    const now = Date.now()
    flow.createForm.occurred_at = new Date(now - 60000)
    flow.createForm.discovered_at = new Date(now)
    flow.createForm.notes = '已通知值班医生'
    api.createDoctorRecord.mockResolvedValue({ record: record({ resource_type: 'ADVERSE_EVENT' }) })

    await flow.submitCreate()
    expect(api.createDoctorRecord).toHaveBeenCalledTimes(1)
    const payload = api.createDoctorRecord.mock.calls[0][0]
    expect(payload).toMatchObject({
      resource_type: 'ADVERSE_EVENT',
      encounter_no: 'ENC_1',
      priority: 'NORMAL',
      effective_at_ms: 0
    })
    expect(payload.business_no).toMatch(/^AE_/)
    const data = JSON.parse(payload.data_json)
    expect(data).toMatchObject({
      category: '给药错误',
      severity: 'SEVERE',
      description: '患者输注抗生素后出现皮疹',
      immediate_action: '立即停药并给予抗过敏治疗',
      notes: '已通知值班医生'
    })
    expect(data.occurred_at_ms).toBe(now - 60000)
    expect(data.discovered_at_ms).toBe(now)
    expect(flow.createVisible.value).toBe(false)
  })

  it('发现时间早于发生时间时拒绝不良事件提交', async () => {
    const flow = useClinicalRecords({ encounter })
    flow.openCreate('OCCUPATIONAL_EXPOSURE')
    flow.createForm.incident_category = '针刺伤'
    flow.createForm.description = '采血时被针头刺伤'
    flow.createForm.immediate_action = '挤出血液并消毒'
    flow.createForm.occurred_at = new Date(Date.now())
    flow.createForm.discovered_at = new Date(Date.now() - 60000)
    await flow.submitCreate()
    expect(api.createDoctorRecord).not.toHaveBeenCalled()
    expect(flow.createError.value).toContain('发现时间不能早于发生时间')
  })

  it('危急值关闭校验 disposition 并要求独立第二执行者，可执行关闭转换', async () => {
    const critical = record({
      record_id: 'IREC_CV',
      status: 'ACKNOWLEDGED',
      version: 2,
      data_json: JSON.stringify({ title: '血钾 6.8 mmol/L', summary: '危急值' })
    })
    const safetyEvent = record({
      record_id: 'IREC_SAFE',
      resource_type: 'SAFETY_EVENT',
      status: 'OPEN',
      version: 1,
      data_json: JSON.stringify({ title: '病区跌倒', summary: '患者夜间跌倒' })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [critical] })
    const flow = useClinicalRecords({ encounter })
    await flow.loadRecords()
    const target = flow.records.value[0]
    expect(flow.actionNeedsSecondary(target, 'CLOSE')).toBe(true)
    expect(flow.actionNeedsSecondary(safetyEvent, 'CLOSE')).toBe(false)

    flow.openTransition(target)
    expect(flow.transitionForm.action).toBe('RESOLVE')
    flow.transitionForm.action = 'CLOSE'
    flow.onTransitionActionChange()
    expect(flow.transitionForm.data_json).toBe('')
    expect(flow.transitionForm.disposition).toBe('')
    flow.transitionForm.reason = '已复查血钾正常并完成交班'
    flow.transitionForm.secondary_actor_id = 'DOC_002'

    await flow.submitTransition()
    expect(api.transitionDoctorRecord).not.toHaveBeenCalled()
    expect(flow.transitionError.value).toContain('处置说明')

    flow.transitionForm.disposition = '复查血钾 4.2 mmol/L，已解除警报'
    flow.transitionForm.data_json = JSON.stringify({ notes: '已告知患者' })
    api.transitionDoctorRecord.mockResolvedValue({ record: { ...critical, status: 'CLOSED', version: 3 } })
    await flow.submitTransition()
    expect(api.transitionDoctorRecord).toHaveBeenCalledWith('IREC_CV', {
      action: 'CLOSE',
      expected_version: 2,
      reason: '已复查血钾正常并完成交班',
      data_json: '{"notes":"已告知患者","disposition":"复查血钾 4.2 mmol/L，已解除警报"}',
      secondary_actor_id: 'DOC_002',
      effective_at_ms: 0
    })
  })

  it('安全记录创建弹窗与临床记录列表支持新类型展示', async () => {
    const critical = record({
      record_id: 'IREC_CV',
      business_no: 'CRIT_1',
      data_json: JSON.stringify({ title: '血钾 6.8 mmol/L 危急值', summary: '血钾 6.8 mmol/L' })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [critical] })
    const panel = mount(ClinicalRecordsPanel, {
      props: { encounter },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(panel.text()).toContain('血钾 6.8 mmol/L')
    expect(panel.text()).toContain('执行操作')

    const form = reactive({
      priority: 'URGENT',
      effective_at: null,
      incident_category: '',
      incident_severity: 'MODERATE',
      description: '',
      immediate_action: '',
      occurred_at: null,
      discovered_at: null,
      notes: ''
    })
    const dialog = mount(ClinicalRecordCreateDialog, {
      props: { modelValue: true, type: 'ADVERSE_EVENT', form, creating: false, error: '' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(dialog.text()).toContain('事件类别（必填）')
    expect(dialog.text()).toContain('立即处理措施（必填）')
    expect(dialog.text()).toContain('不良事件')
    dialog.unmount()
    panel.unmount()
  }, 30000)
})
