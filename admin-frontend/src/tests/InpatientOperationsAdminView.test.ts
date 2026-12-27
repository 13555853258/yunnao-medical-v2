import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElDatePicker } from 'element-plus'

vi.mock('@/api/inpatientAdmin', () => ({
  listCampuses: vi.fn(),
  createCampus: vi.fn(),
  listDepartments: vi.fn(),
  createDepartment: vi.fn(),
  setDepartmentDisabled: vi.fn(),
  listNurseStations: vi.fn(),
  createNurseStation: vi.fn(),
  assignBedNurseStation: vi.fn(),
  upsertStaffCredential: vi.fn(),
  getStaffAuthorization: vi.fn(),
  listCoverageAssignments: vi.fn(),
  createCoverageAssignment: vi.fn(),
  cancelCoverageAssignment: vi.fn(),
  listWardStandards: vi.fn(),
  createWardStandard: vi.fn(),
  publishWardStandard: vi.fn(),
  previewWardStandardImpact: vi.fn(),
  migrateInpatientWardStandard: vi.fn(),
  listWardShifts: vi.fn(),
  createWardShift: vi.fn(),
  setWardShiftPublished: vi.fn(),
  listPatientMergeCandidates: vi.fn(),
  createPatientMergeCandidate: vi.fn(),
  decidePatientMergeCandidate: vi.fn(),
  listInpatientAudit: vi.fn(),
  listCaseRevisions: vi.fn(),
}))

import * as api from '@/api/inpatientAdmin'
import InpatientStandardTab from '@/views/inpatient-admin/InpatientStandardTab.vue'
import InpatientShiftTab from '@/views/inpatient-admin/InpatientShiftTab.vue'
import InpatientMergeTab from '@/views/inpatient-admin/InpatientMergeTab.vue'
import InpatientComplianceTab from '@/views/inpatient-admin/InpatientComplianceTab.vue'
import InpatientOperationsAdminView from '@/views/InpatientOperationsAdminView.vue'

function findFormInput(root: VueWrapper | DOMWrapper<Element>, label: string) {
  const item = root.findAll('.el-form-item').find((formItem) => {
    const labelEl = formItem.find('.el-form-item__label')
    return labelEl.exists() && labelEl.text().trim() === label
  })
  if (!item) throw new Error(`找不到表单项：${label}`)
  const field = item.find('input, textarea')
  if (!field.exists()) throw new Error(`表单项没有输入控件：${label}`)
  return field
}

function findButton(root: VueWrapper | DOMWrapper<Element>, text: string) {
  const button = root.findAll('button').find((item) => item.text().trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
}

function findControlByPlaceholder(root: VueWrapper | DOMWrapper<Element>, placeholder: string) {
  const input = root.find(`[placeholder="${placeholder}"]`)
  if (!input.exists()) throw new Error(`找不到输入框：${placeholder}`)
  return input
}

function findDialog(wrapper: VueWrapper, keyword: string) {
  const dialog = wrapper.findAll('.el-dialog').find((item) => item.text().includes(keyword))
  if (!dialog) throw new Error(`找不到弹窗：${keyword}`)
  return dialog
}

async function setLastDatePicker(wrapper: VueWrapper, date: Date) {
  const pickers = wrapper.findAllComponents(ElDatePicker)
  if (pickers.length === 0) throw new Error('找不到日期时间选择器')
  pickers[pickers.length - 1].vm.$emit('update:modelValue', date)
  await flushPromises()
}

describe('住院运营与合规审计', () => {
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
    vi.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    vi.mocked(api.listWardStandards).mockResolvedValue({ standards: [] })
    vi.mocked(api.listWardShifts).mockResolvedValue({ shifts: [] })
    vi.mocked(api.listPatientMergeCandidates).mockResolvedValue({ candidates: [] })
    vi.mocked(api.listInpatientAudit).mockResolvedValue({ events: [] })
    vi.mocked(api.listCaseRevisions).mockResolvedValue({ revisions: [] })
  })

  it('病区标准：创建草稿、影响预览、发布并迁移住院周期', async () => {
    const draft = {
      standard_id: 'STD_1', ward_id: 'WARD_1', standard_version: 1, ward_type: 'GENERAL', status: 'DRAFT',
      supported_care_levels: ['SPECIAL', 'LEVEL_1', 'LEVEL_2'], config_json: '{}',
      effective_from_ms: Date.now(), effective_until_ms: 0, published_by: '', published_at_ms: 0,
      version: 1, reason: '标准升级', updated_at_ms: 1
    }
    const published = {
      ...draft, standard_id: 'STD_2', status: 'PUBLISHED', version: 2, standard_version: 2, reason: '正式发布'
    }
    vi.mocked(api.listWardStandards).mockResolvedValue({ standards: [draft, published] })
    vi.mocked(api.createWardStandard).mockResolvedValue({ standard: { ...draft, standard_id: 'STD_3' } })
    vi.mocked(api.previewWardStandardImpact).mockResolvedValue({
      impact: {
        standard_id: 'STD_1', ward_id: 'WARD_1', active_encounters: 2, active_nursing_tasks: 5,
        active_charges: 3, estimated_impact_amount_cents: 12345, impact_json: '{}'
      }
    })
    vi.mocked(api.publishWardStandard).mockResolvedValue({ standard: { ...draft, status: 'PUBLISHED' } })
    vi.mocked(api.migrateInpatientWardStandard).mockResolvedValue({ encounter: { encounter_no: 'ENC_1' } })

    const wrapper = mount(InpatientStandardTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(api.listWardStandards).toHaveBeenCalledWith('ops-secret', { limit: 20, offset: 0 })
    expect(wrapper.text()).toContain('普通病区')
    expect(wrapper.text()).toContain('特级护理、一级护理、二级护理')

    await findFormInput(wrapper, '病区 ID（必填）').setValue('WARD_1')
    await findFormInput(wrapper, '创建原因（必填）').setValue('呼吸病区标准升级')
    await findButton(wrapper, '保存标准草稿').trigger('click')
    await flushPromises()
    expect(api.createWardStandard).toHaveBeenCalledWith(
      'ops-secret',
      {
        ward_id: 'WARD_1',
        ward_type: 'GENERAL',
        supported_care_levels: ['SPECIAL', 'LEVEL_1', 'LEVEL_2', 'LEVEL_3', 'SELF_CARE'],
        config_json: '{}',
        effective_from_ms: expect.any(Number),
        reason: '呼吸病区标准升级'
      },
      expect.any(String)
    )

    const impactButtons = wrapper.findAll('button').filter((item) => item.text().trim() === '影响预览')
    await impactButtons[0].trigger('click')
    await flushPromises()
    expect(api.previewWardStandardImpact).toHaveBeenCalledWith('ops-secret', 'STD_1')
    expect(wrapper.text()).toContain('¥123.45')
    expect(wrapper.text()).toContain('在院周期 2 个')

    await findButton(wrapper, '发布').trigger('click')
    await flushPromises()
    const publishDialog = findDialog(wrapper, '发布病区标准')
    await findFormInput(publishDialog, '发布原因（必填）').setValue('审核完成，正式启用')
    await findButton(publishDialog, '确认发布').trigger('click')
    await flushPromises()
    expect(api.publishWardStandard).toHaveBeenCalledWith(
      'ops-secret', 'STD_1', { expected_version: 1, reason: '审核完成，正式启用' }, expect.any(String)
    )

    await findButton(wrapper, '迁移住院周期').trigger('click')
    await flushPromises()
    const migrateDialog = findDialog(wrapper, '迁移住院周期到病区标准')
    await findFormInput(migrateDialog, '住院号（必填）').setValue('ENC_1')
    await findFormInput(migrateDialog, '住院周期最新版本号（必填）').setValue('5')
    await findFormInput(migrateDialog, '迁移原因（必填）').setValue('病区标准切换')
    await findButton(migrateDialog, '确认迁移').trigger('click')
    await flushPromises()
    expect(api.migrateInpatientWardStandard).toHaveBeenCalledWith(
      'ops-secret',
      'ENC_1',
      { standard_id: 'STD_2', expected_version: 5, reason: '病区标准切换' },
      expect.any(String)
    )
    wrapper.unmount()
  })

  it('病房排班：创建草稿并发布/撤回', async () => {
    const draft = {
      shift_id: 'SHIFT_1', ward_id: 'WARD_1', shift_type: 'NIGHT', coverage_scope: '夜间值守',
      primary_staff_id: 'DOC_001', backup_staff_id: 'DOC_002', escalation_staff_id: '',
      starts_at_ms: Date.now(), ends_at_ms: Date.now() + 3600000, status: 'DRAFT', version: 1,
      reason: '开科排班', created_at_ms: Date.now()
    }
    vi.mocked(api.listWardShifts).mockResolvedValue({ shifts: [draft] })
    vi.mocked(api.createWardShift).mockResolvedValue({ shift: { ...draft, shift_id: 'SHIFT_2' } })
    vi.mocked(api.setWardShiftPublished).mockResolvedValue({ shift: { ...draft, status: 'PUBLISHED', version: 2 } })

    const wrapper = mount(InpatientShiftTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('夜间值守')

    await findFormInput(wrapper, '病区 ID（必填）').setValue('WARD_1')
    await findFormInput(wrapper, '覆盖范围/职责（必填）').setValue('呼吸一病区白班值守')
    await findFormInput(wrapper, '主班人员 ID（必填）').setValue('DOC_001')
    await setLastDatePicker(wrapper, new Date(Date.now() + 7200000))
    await findFormInput(wrapper, '排班原因（必填）').setValue('新病区开科排班')
    await findButton(wrapper, '保存排班草稿').trigger('click')
    await flushPromises()
    expect(api.createWardShift).toHaveBeenCalledTimes(1)
    const [token, payload, requestId] = vi.mocked(api.createWardShift).mock.calls[0]
    expect(token).toBe('ops-secret')
    expect(payload).toMatchObject({
      ward_id: 'WARD_1',
      shift_type: 'DAY',
      coverage_scope: '呼吸一病区白班值守',
      primary_staff_id: 'DOC_001',
      reason: '新病区开科排班'
    })
    expect(payload.ends_at_ms).toBeGreaterThan(payload.starts_at_ms)
    expect(requestId).toBeTruthy()

    await findButton(wrapper, '发布排班').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '发布病房排班')
    await findFormInput(dialog, '操作原因（必填）').setValue('排班审核通过')
    await findButton(dialog, '确认发布').trigger('click')
    await flushPromises()
    expect(api.setWardShiftPublished).toHaveBeenCalledWith(
      'ops-secret', 'SHIFT_1', { published: true, expected_version: 1, reason: '排班审核通过' }, expect.any(String)
    )
    wrapper.unmount()
  })

  it('患者合并：登记申请并完成双人审批', async () => {
    const pending = {
      candidate_id: 'PMERGE_1', source_patient_id: 'P10002', target_patient_id: 'P10001',
      reason: '重复建档', evidence_json: '{"idCardMatch":true}', status: 'PENDING', version: 2,
      decision_reason: '', secondary_actor_id: '', decided_by: '', decided_at_ms: 0,
      created_by: 'TECH_ADMIN', created_at_ms: 1
    }
    vi.mocked(api.listPatientMergeCandidates).mockResolvedValue({ candidates: [pending] })
    vi.mocked(api.createPatientMergeCandidate).mockResolvedValue({ candidate: { ...pending, candidate_id: 'PMERGE_2' } })
    vi.mocked(api.decidePatientMergeCandidate).mockResolvedValue({ candidate: { ...pending, status: 'APPROVED', version: 3 } })

    const wrapper = mount(InpatientMergeTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('P10002')
    expect(wrapper.text()).toContain('待双人审批')

    await findFormInput(wrapper, '源患者 ID（必填，将被合并）').setValue('P10003')
    await findFormInput(wrapper, '目标患者 ID（必填，保留主档）').setValue('P10001')
    await findFormInput(wrapper, '合并原因（必填）').setValue('同一患者重复建档')
    await findButton(wrapper, '创建合并申请').trigger('click')
    await flushPromises()
    expect(api.createPatientMergeCandidate).toHaveBeenCalledWith(
      'ops-secret',
      { source_patient_id: 'P10003', target_patient_id: 'P10001', reason: '同一患者重复建档', evidence_json: '{}' },
      expect.any(String)
    )

    await findButton(wrapper, '审批').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '患者合并双人审批')
    await findFormInput(dialog, '第二审批人 ID（必填，须具备 PATIENT_MERGE_APPROVE 权限且不能为 TECH_ADMIN）').setValue('QUALITY_001')
    await findFormInput(dialog, '审批原因（必填）').setValue('核对身份证确认同一人')
    await findButton(dialog, '提交审批决定').trigger('click')
    await flushPromises()
    expect(api.decidePatientMergeCandidate).toHaveBeenCalledWith(
      'ops-secret',
      'PMERGE_1',
      { action: 'APPROVE', expected_version: 2, reason: '核对身份证确认同一人', secondary_actor_id: 'QUALITY_001' },
      expect.any(String)
    )
    wrapper.unmount()
  })

  it('合规查询：住院审计与病案修订历史', async () => {
    vi.mocked(api.listInpatientAudit).mockResolvedValue({
      events: [{
        audit_id: 'AUD_1', actor_id: 'DOC_001', action: 'INPATIENT_RECORD_CREATE', resource_type: 'inpatient_record',
        resource_id: 'IREC_1', request_id: 'req-1', details_json: '{"resource_type":"ORDER"}', created_at_ms: 1700000000000
      }]
    })
    vi.mocked(api.listCaseRevisions).mockResolvedValue({
      revisions: [{
        revision_id: 'REV_1', case_no: 'CASE_1', version: 2, source_type: 'IMPORT_ACCEPT', actor_id: 'DOC_001',
        reason: '修正过敏史', changed_fields: ['allergies'], before_json: '{"allergies":[]}',
        after_json: '{"allergies":["青霉素"]}', request_id: 'req-2', created_at_ms: 1700000001000
      }]
    })

    const wrapper = mount(InpatientComplianceTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(api.listInpatientAudit).toHaveBeenCalledWith('ops-secret', { limit: 20, offset: 0 })
    expect(wrapper.text()).toContain('INPATIENT_RECORD_CREATE')
    expect(wrapper.text()).toContain('DOC_001')

    await findButton(wrapper, '查询修订历史').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('请填写病案号')
    expect(api.listCaseRevisions).not.toHaveBeenCalled()

    await findControlByPlaceholder(wrapper, '病案号（必填），例如 CASE_0001').setValue('CASE_1')
    await findButton(wrapper, '查询修订历史').trigger('click')
    await flushPromises()
    expect(api.listCaseRevisions).toHaveBeenCalledWith('ops-secret', 'CASE_1', { limit: 20, offset: 0 })
    expect(wrapper.text()).toContain('修正过敏史')
    expect(wrapper.text()).toContain('allergies')
    wrapper.unmount()
  })

  it('运营页面令牌只保存在内存，切换页签按令牌加载数据', async () => {
    const wrapper = mount(InpatientOperationsAdminView, { global: { plugins: [ElementPlus] } })
    expect(wrapper.text()).toContain('尚未填写管理令牌')
    await wrapper.find('.ipa-token-row input').setValue('ops-secret')
    expect(wrapper.text()).toContain('已填写管理令牌')
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(wrapper.text()).toContain('病区标准与迁移')
    expect(wrapper.text()).toContain('病房排班')
    expect(wrapper.text()).toContain('患者合并')
    expect(wrapper.text()).toContain('审计与病案修订')

    const auditTab = wrapper.findAll('.el-tabs__item').find((item) => item.text().trim() === '审计与病案修订')
    await auditTab!.trigger('click')
    await flushPromises()
    expect(api.listInpatientAudit).toHaveBeenCalledWith('ops-secret', { limit: 20, offset: 0 })
    wrapper.unmount()
  })
})
