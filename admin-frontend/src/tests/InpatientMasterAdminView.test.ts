import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElDatePicker, ElSelect } from 'element-plus'
import { AdminRequestError } from '@/api/medicalRecordAdmin'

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
import InpatientOrgTab from '@/views/inpatient-admin/InpatientOrgTab.vue'
import InpatientStationTab from '@/views/inpatient-admin/InpatientStationTab.vue'
import InpatientStaffTab from '@/views/inpatient-admin/InpatientStaffTab.vue'
import InpatientCoverageTab from '@/views/inpatient-admin/InpatientCoverageTab.vue'
import InpatientMasterAdminView from '@/views/InpatientMasterAdminView.vue'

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

function findInputByPlaceholder(root: VueWrapper, placeholder: string) {
  const input = root.find(`input[placeholder="${placeholder}"]`)
  if (!input.exists()) throw new Error(`找不到输入框：${placeholder}`)
  return input
}

describe('住院主数据与人员资质管理', () => {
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
    vi.mocked(api.listCampuses).mockResolvedValue({ campuses: [] })
    vi.mocked(api.listDepartments).mockResolvedValue({ departments: [] })
    vi.mocked(api.listNurseStations).mockResolvedValue({ nurse_stations: [] })
    vi.mocked(api.listCoverageAssignments).mockResolvedValue({ assignments: [] })
  })

  it('院区与科室：创建院区/科室并按版本停用科室', async () => {
    const campus = { campus_id: 'CAMPUS_1', name: '东院区', status: 'ACTIVE', version: 1, created_at_ms: 1, updated_at_ms: 1 }
    const department = {
      department_id: 'DEPT_1', campus_id: 'CAMPUS_1', name: '呼吸内科', status: 'ACTIVE',
      version: 2, created_at_ms: 1, updated_at_ms: 1
    }
    vi.mocked(api.listCampuses).mockResolvedValue({ campuses: [campus] })
    vi.mocked(api.listDepartments).mockResolvedValue({ departments: [department] })
    vi.mocked(api.createCampus).mockResolvedValue({ campus: { ...campus, campus_id: 'CAMPUS_2', name: '西院区' } })
    vi.mocked(api.createDepartment).mockResolvedValue({ department: { ...department, department_id: 'DEPT_2', name: '心内科' } })
    vi.mocked(api.setDepartmentDisabled).mockResolvedValue({ department: { ...department, status: 'DISABLED', version: 3 } })

    const wrapper = mount(InpatientOrgTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(api.listCampuses).toHaveBeenCalledWith('ops-secret', { include_disabled: true, limit: 21, offset: 0 })
    expect(wrapper.text()).toContain('东院区')
    expect(wrapper.text()).toContain('呼吸内科')

    await findInputByPlaceholder(wrapper, '新院区名称，例如 东院区').setValue('西院区')
    await findButton(wrapper, '创建院区').trigger('click')
    await flushPromises()
    expect(api.createCampus).toHaveBeenCalledTimes(1)
    const [token, payload, requestId] = vi.mocked(api.createCampus).mock.calls[0]
    expect(token).toBe('ops-secret')
    expect(payload).toEqual({ name: '西院区' })
    expect(requestId).toBeTruthy()

    await findInputByPlaceholder(wrapper, '所属院区 ID（必填）').setValue('CAMPUS_1')
    await findInputByPlaceholder(wrapper, '科室名称（必填）').setValue('心内科')
    await findButton(wrapper, '创建科室').trigger('click')
    await flushPromises()
    expect(api.createDepartment).toHaveBeenCalledWith('ops-secret', { campus_id: 'CAMPUS_1', name: '心内科' }, expect.any(String))

    await findButton(wrapper, '停用').trigger('click')
    await flushPromises()
    const dialog = wrapper.findAll('.el-dialog').find((item) => item.text().includes('停用科室'))
    if (!dialog) throw new Error('找不到停用科室弹窗')
    await findFormInput(dialog, '变更原因（必填）').setValue('科室撤并，停止新收治')
    await findButton(dialog, '确认停用').trigger('click')
    await flushPromises()
    expect(api.setDepartmentDisabled).toHaveBeenCalledWith(
      'ops-secret',
      'DEPT_1',
      { disabled: true, expected_version: 2, reason: '科室撤并，停止新收治' },
      expect.any(String)
    )
    wrapper.unmount()
  })

  it('护士站与床位归属：创建护士站并保存床位归属', async () => {
    vi.mocked(api.listNurseStations).mockResolvedValue({
      nurse_stations: [{
        nurse_station_id: 'NS_1', ward_id: 'WARD_1', name: '呼吸一病区护士站',
        enabled: true, demo: false, created_at_ms: 1, updated_at_ms: 2
      }]
    })
    vi.mocked(api.createNurseStation).mockResolvedValue({
      nurse_station: { nurse_station_id: 'NS_2', ward_id: 'WARD_1', name: '呼吸二病区护士站', enabled: true, demo: false, created_at_ms: 1, updated_at_ms: 1 }
    })
    vi.mocked(api.assignBedNurseStation).mockResolvedValue({ bed: { bed_id: 'BED_1', nurse_station_id: 'NS_1' } })

    const wrapper = mount(InpatientStationTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('呼吸一病区护士站')

    await findInputByPlaceholder(wrapper, '所属病区 ID（必填）').setValue('WARD_1')
    await findInputByPlaceholder(wrapper, '护士站名称（必填）').setValue('呼吸二病区护士站')
    await findButton(wrapper, '创建护士站').trigger('click')
    await flushPromises()
    expect(api.createNurseStation).toHaveBeenCalledWith(
      'ops-secret', { ward_id: 'WARD_1', name: '呼吸二病区护士站' }, expect.any(String)
    )

    await findFormInput(wrapper, '床位 ID（必填）').setValue('BED_1')
    await findFormInput(wrapper, '护士站 ID（必填）').setValue('NS_1')
    await findFormInput(wrapper, '床位最新版本号（必填）').setValue('3')
    await findFormInput(wrapper, '变更原因（必填）').setValue('病区床位调整')
    await findButton(wrapper, '保存床位归属').trigger('click')
    await flushPromises()
    expect(api.assignBedNurseStation).toHaveBeenCalledWith(
      'ops-secret',
      'BED_1',
      { nurse_station_id: 'NS_1', expected_version: 3, reason: '病区床位调整' },
      expect.any(String)
    )
    expect(wrapper.text()).toContain('已归属护士站')
    wrapper.unmount()
  })

  it('人员资质与授权校验：拆分权限标识并展示校验结果', async () => {
    vi.mocked(api.upsertStaffCredential).mockResolvedValue({
      credential: {
        credential_id: 'CRED_1', staff_id: 'DOC_001', staff_kind: 'DOCTOR', job_role: '主治医师',
        professional_title: '', nursing_level: '', status: 'ACTIVE',
        permissions: ['INPATIENT_RECORD_VIEW', 'NURSING_TASK_EXECUTE'], valid_from_ms: 0, valid_until_ms: 0,
        version: 1, reason: '新入职', updated_at_ms: 1
      }
    })
    vi.mocked(api.getStaffAuthorization).mockResolvedValue({
      allowed: true,
      reasons: [],
      credential: {
        credential_id: 'CRED_1', staff_id: 'DOC_001', staff_kind: 'DOCTOR', job_role: '主治医师',
        professional_title: '', nursing_level: '', status: 'ACTIVE',
        permissions: ['INPATIENT_RECORD_VIEW'], valid_from_ms: 0, valid_until_ms: 0,
        version: 1, reason: '新入职', updated_at_ms: 1
      }
    })

    const wrapper = mount(InpatientStaffTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_001')
    await findFormInput(wrapper, '岗位角色（必填）').setValue('主治医师')
    await findFormInput(wrapper, '权限标识（必填，逗号或换行分隔）').setValue('INPATIENT_RECORD_VIEW\nNURSING_TASK_EXECUTE')
    await findFormInput(wrapper, '变更原因（必填）').setValue('新入职人员开通住院权限')
    await findButton(wrapper, '保存人员资质').trigger('click')
    await flushPromises()
    expect(api.upsertStaffCredential).toHaveBeenCalledWith(
      'ops-secret',
      'DOC_001',
      {
        staff_kind: 'DOCTOR',
        job_role: '主治医师',
        status: 'ACTIVE',
        permissions: ['INPATIENT_RECORD_VIEW', 'NURSING_TASK_EXECUTE'],
        valid_from_ms: 0,
        valid_until_ms: 0,
        reason: '新入职人员开通住院权限'
      },
      expect.any(String)
    )
    expect(wrapper.text()).toContain('资质已保存')

    await findFormInput(wrapper, '被校验人员 ID（必填）').setValue('DOC_001')
    await findFormInput(wrapper, '病区 ID（可选）').setValue('WARD_1')
    await findButton(wrapper, '校验授权').trigger('click')
    await flushPromises()
    expect(api.getStaffAuthorization).toHaveBeenCalledWith('ops-secret', 'DOC_001', {
      ward_id: 'WARD_1',
      action: 'INPATIENT_RECORD_VIEW'
    })
    expect(wrapper.text()).toContain('允许')
    expect(wrapper.text()).toContain('当前资质：主治医师')
    wrapper.unmount()
  })

  it('临时覆盖授权：创建、展示并按版本取消', async () => {
    const coverage = {
      coverage_id: 'COV_1', staff_id: 'DOC_002', staff_kind: 'DOCTOR', ward_id: 'WARD_1',
      nurse_station_id: 'NS_1', coverage_role: '值班覆盖', scopes: ['INPATIENT_RECORD_VIEW'],
      valid_from_ms: Date.now() - 1000, valid_until_ms: Date.now() + 86400000,
      status: 'ACTIVE', reason: '张医生休假期间覆盖', version: 2, updated_at_ms: 1
    }
    vi.mocked(api.listCoverageAssignments).mockResolvedValue({ assignments: [coverage] })
    vi.mocked(api.createCoverageAssignment).mockResolvedValue({ coverage: { ...coverage, coverage_id: 'COV_2' } })
    vi.mocked(api.cancelCoverageAssignment).mockResolvedValue({ coverage: { ...coverage, status: 'CANCELLED', version: 3 } })

    const wrapper = mount(InpatientCoverageTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('DOC_002')
    expect(wrapper.text()).toContain('值班覆盖')

    await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_003')
    await findFormInput(wrapper, '病区 ID（必填）').setValue('WARD_1')
    await findFormInput(wrapper, '覆盖角色（必填）').setValue('夜班覆盖')
    await findFormInput(wrapper, '覆盖操作范围（必填，逗号或换行分隔）').setValue('INPATIENT_RECORD_VIEW, VITAL_SIGNS_RECORD')
    const pickers = wrapper.findAllComponents(ElDatePicker)
    pickers[pickers.length - 1].vm.$emit('update:modelValue', new Date(Date.now() + 86400000))
    await flushPromises()
    await findFormInput(wrapper, '授权原因（必填）').setValue('临时支援夜班')
    await findButton(wrapper, '创建覆盖授权').trigger('click')
    await flushPromises()
    expect(api.createCoverageAssignment).toHaveBeenCalledWith(
      'ops-secret',
      expect.objectContaining({
        staff_id: 'DOC_003',
        staff_kind: 'DOCTOR',
        ward_id: 'WARD_1',
        coverage_role: '夜班覆盖',
        scopes: ['INPATIENT_RECORD_VIEW', 'VITAL_SIGNS_RECORD'],
        reason: '临时支援夜班'
      }),
      expect.any(String)
    )

    await findButton(wrapper, '取消授权').trigger('click')
    await flushPromises()
    const dialog = wrapper.findAll('.el-dialog').find((item) => item.text().includes('取消临时覆盖授权'))
    if (!dialog) throw new Error('找不到取消覆盖授权弹窗')
    await findFormInput(dialog, '取消原因（必填）').setValue('被覆盖人员已返岗')
    await findButton(dialog, '确认取消授权').trigger('click')
    await flushPromises()
    expect(api.cancelCoverageAssignment).toHaveBeenCalledWith(
      'ops-secret',
      'COV_1',
      { expected_version: 2, reason: '被覆盖人员已返岗' },
      expect.any(String)
    )
    wrapper.unmount()
  })

  it('主数据页面令牌只保存在内存，切换页签展示全部管理区域', async () => {
    const wrapper = mount(InpatientMasterAdminView, { global: { plugins: [ElementPlus] } })
    expect(wrapper.text()).toContain('尚未填写管理令牌')
    const tokenInput = wrapper.find('.ipa-token-row input')
    await tokenInput.setValue('ops-secret')
    expect(wrapper.text()).toContain('已填写管理令牌')
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(wrapper.text()).toContain('院区与科室')
    expect(wrapper.text()).toContain('护士站与床位归属')
    expect(wrapper.text()).toContain('人员资质与授权校验')
    expect(wrapper.text()).toContain('临时覆盖授权')

    const coverageTab = wrapper.findAll('.el-tabs__item').find((item) => item.text().trim() === '临时覆盖授权')
    await coverageTab!.trigger('click')
    await flushPromises()
    expect(api.listCoverageAssignments).toHaveBeenCalledWith('ops-secret', expect.objectContaining({ limit: 21, offset: 0 }))
    wrapper.unmount()
  })

  it('读取现有资质后回填全部字段，修改状态并追加权限保存时保留原职称、能级、权限与有效期', async () => {
    const validFrom = Date.now() - 86400000
    const validUntil = Date.now() + 30 * 86400000
    const existing = {
      credential_id: 'CRED_EXIST', staff_id: 'DOC_001', staff_kind: 'DOCTOR', job_role: '主治医师',
      professional_title: '副主任医师', nursing_level: 'N2', status: 'ACTIVE',
      permissions: ['INPATIENT_RECORD_VIEW', 'NURSING_TASK_EXECUTE'],
      valid_from_ms: validFrom, valid_until_ms: validUntil, version: 4, reason: '原资质', updated_at_ms: 1
    }
    vi.mocked(api.getStaffAuthorization).mockResolvedValue({ allowed: true, reasons: ['credential_found'], credential: existing })
    vi.mocked(api.upsertStaffCredential).mockResolvedValue({
      credential: { ...existing, status: 'ON_LEAVE', permissions: [...existing.permissions, 'VITAL_SIGNS_RECORD'], version: 5 }
    })

    const wrapper = mount(InpatientStaffTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    expect(wrapper.text()).toContain('保存为整体替换')
    await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_001')
    await findButton(wrapper, '读取现有资质').trigger('click')
    await flushPromises()
    expect(api.getStaffAuthorization).toHaveBeenCalledWith('ops-secret', 'DOC_001', { at_ms: expect.any(Number) })
    expect(wrapper.text()).toContain('已读取现有资质')
    expect((findFormInput(wrapper, '岗位角色（必填）').element as HTMLInputElement).value).toBe('主治医师')
    expect((findFormInput(wrapper, '职称（可选）').element as HTMLInputElement).value).toBe('副主任医师')
    expect((findFormInput(wrapper, '护理能级（可选）').element as HTMLInputElement).value).toBe('N2')
    const permissionsField = findFormInput(wrapper, '权限标识（必填，逗号或换行分隔）')
    expect((permissionsField.element as HTMLTextAreaElement).value).toBe('INPATIENT_RECORD_VIEW\nNURSING_TASK_EXECUTE')

    const statusSelect = wrapper.findAllComponents(ElSelect).find((item) => item.props('modelValue') === 'ACTIVE')
    if (!statusSelect) throw new Error('找不到在岗状态下拉框')
    statusSelect.vm.$emit('update:modelValue', 'ON_LEAVE')
    await flushPromises()
    await permissionsField.setValue('INPATIENT_RECORD_VIEW\nNURSING_TASK_EXECUTE\nVITAL_SIGNS_RECORD')
    await findFormInput(wrapper, '变更原因（必填）').setValue('休假返岗调整')
    await findButton(wrapper, '保存人员资质').trigger('click')
    await flushPromises()
    expect(api.upsertStaffCredential).toHaveBeenCalledWith(
      'ops-secret',
      'DOC_001',
      {
        staff_kind: 'DOCTOR',
        job_role: '主治医师',
        professional_title: '副主任医师',
        nursing_level: 'N2',
        status: 'ON_LEAVE',
        permissions: ['INPATIENT_RECORD_VIEW', 'NURSING_TASK_EXECUTE', 'VITAL_SIGNS_RECORD'],
        valid_from_ms: validFrom,
        valid_until_ms: validUntil,
        reason: '休假返岗调整'
      },
      expect.any(String)
    )
    expect(wrapper.text()).toContain('资质已保存')
    expect(wrapper.text()).not.toContain('已读取现有资质')
    wrapper.unmount()
  })

  it('人员资质：读取失败或返回无资质时清除旧保存结果，重新保存后不残留旧读取提示', async () => {
    const savedA = {
      credential_id: 'CRED_A', staff_id: 'DOC_001', staff_kind: 'DOCTOR', job_role: '主治医师',
      professional_title: '', nursing_level: '', status: 'ACTIVE',
      permissions: ['INPATIENT_RECORD_VIEW'], valid_from_ms: 0, valid_until_ms: 0,
      version: 1, reason: '首次登记', updated_at_ms: 1
    }
    const savedB = { ...savedA, credential_id: 'CRED_B', staff_id: 'DOC_404', version: 2, reason: '再次登记' }
    vi.mocked(api.upsertStaffCredential)
      .mockResolvedValueOnce({ credential: savedA })
      .mockResolvedValueOnce({ credential: savedB })
    vi.mocked(api.getStaffAuthorization)
      .mockRejectedValueOnce(new AdminRequestError('未找到对应对象，请核对编号或配置', { code: 40401, status: 404 }))
      .mockResolvedValueOnce({ allowed: false, reasons: ['credential_missing'], credential: null })
    const wrapper = mount(InpatientStaffTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_001')
    await findFormInput(wrapper, '岗位角色（必填）').setValue('主治医师')
    await findFormInput(wrapper, '权限标识（必填，逗号或换行分隔）').setValue('INPATIENT_RECORD_VIEW')
    await findFormInput(wrapper, '变更原因（必填）').setValue('首次登记')
    await findButton(wrapper, '保存人员资质').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('资质已保存')

    // 读取返回 404：旧“资质已保存”结果应清除并展示未找到提示
    await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_404')
    await findButton(wrapper, '读取现有资质').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('未读取到该人员的现有资质')
    expect(wrapper.text()).not.toContain('资质已保存')

    // 再次保存后读取返回无资质（credential=null）：旧保存结果同样应清除
    await findFormInput(wrapper, '变更原因（必填）').setValue('再次登记')
    await findButton(wrapper, '保存人员资质').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('资质已保存')
    expect(api.upsertStaffCredential).toHaveBeenCalledTimes(2)
    await findButton(wrapper, '读取现有资质').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('未读取到该人员的现有资质')
    expect(wrapper.text()).not.toContain('资质已保存')
    wrapper.unmount()
  })

  it('未读取到现有资质时给出明确提示且不崩溃', async () => {
    vi.mocked(api.getStaffAuthorization)
      .mockRejectedValueOnce(new AdminRequestError('未找到对应对象，请核对编号或配置', { code: 40401, status: 404 }))
      .mockResolvedValueOnce({ allowed: false, reasons: ['credential_missing'], credential: null })
    const wrapper = mount(InpatientStaffTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_404')
    await findButton(wrapper, '读取现有资质').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('未读取到该人员的现有资质')
    await findButton(wrapper, '读取现有资质').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('未读取到该人员的现有资质')
    expect(api.upsertStaffCredential).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('人员资质：生效时间留空时失效时间为过去时间被拦截，不调用保存接口', async () => {
    const wrapper = mount(InpatientStaffTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_001')
    await findFormInput(wrapper, '岗位角色（必填）').setValue('主治医师')
    await findFormInput(wrapper, '权限标识（必填，逗号或换行分隔）').setValue('INPATIENT_RECORD_VIEW')
    await findFormInput(wrapper, '变更原因（必填）').setValue('新入职')
    const pickers = wrapper.findAllComponents(ElDatePicker)
    // 第 2 个日期选择器为人员资质的失效时间
    pickers[1].vm.$emit('update:modelValue', new Date(Date.now() - 60000))
    await flushPromises()
    await findButton(wrapper, '保存人员资质').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('失效时间必须晚于当前时间')
    expect(api.upsertStaffCredential).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('授权校验结果原因码展示为中文，未知原因保留原文', async () => {
    vi.mocked(api.getStaffAuthorization).mockResolvedValue({
      allowed: false,
      reasons: ['credential_found', 'credential_not_active', 'credential_outside_validity', 'action_not_permitted', 'ward_scope_missing', 'custom_reason'],
      credential: {
        credential_id: 'CRED_1', staff_id: 'DOC_001', staff_kind: 'DOCTOR', job_role: '主治医师',
        professional_title: '', nursing_level: '', status: 'ON_LEAVE',
        permissions: ['INPATIENT_RECORD_VIEW'], valid_from_ms: 0, valid_until_ms: 0,
        version: 1, reason: '', updated_at_ms: 1
      }
    })
    const wrapper = mount(InpatientStaffTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await findFormInput(wrapper, '被校验人员 ID（必填）').setValue('DOC_001')
    await findButton(wrapper, '校验授权').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('已找到人员资质档案')
    expect(wrapper.text()).toContain('资质当前不在岗或已停用')
    expect(wrapper.text()).toContain('当前时间不在资质有效期内')
    expect(wrapper.text()).toContain('资质权限不包含该操作')
    expect(wrapper.text()).toContain('缺少病区授权范围')
    expect(wrapper.text()).toContain('custom_reason')
    expect(wrapper.text()).not.toContain('credential_not_active')
    wrapper.unmount()
  })

  it('院区分页按 limit+1 探测下一页，满页不误判可翻页', async () => {
    const campuses = Array.from({ length: 21 }, (_, index) => ({
      campus_id: `CAMPUS_${index + 1}`, name: `院区${index + 1}`, status: 'ACTIVE',
      version: 1, created_at_ms: 1, updated_at_ms: 1
    }))
    vi.mocked(api.listCampuses)
      .mockResolvedValueOnce({ campuses })
      .mockResolvedValueOnce({ campuses: campuses.slice(20) })
      .mockResolvedValueOnce({ campuses: campuses.slice(0, 20) })

    const wrapper = mount(InpatientOrgTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(api.listCampuses).toHaveBeenNthCalledWith(1, 'ops-secret', { include_disabled: true, limit: 21, offset: 0 })
    expect(wrapper.text()).toContain('本页 20 条')
    expect(wrapper.text()).not.toContain('院区21')
    expect(findButton(wrapper, '下一页').attributes('disabled')).toBeUndefined()

    await findButton(wrapper, '下一页').trigger('click')
    await flushPromises()
    expect(api.listCampuses).toHaveBeenNthCalledWith(2, 'ops-secret', { include_disabled: true, limit: 21, offset: 20 })
    expect(wrapper.text()).toContain('第 2 页 · 本页 1 条')
    expect(findButton(wrapper, '下一页').attributes('disabled')).toBeDefined()

    // 回到第一页，后端恰好返回 20 条（满页）时下一页必须禁用，避免翻到空页
    await findButton(wrapper, '上一页').trigger('click')
    await flushPromises()
    expect(api.listCampuses).toHaveBeenNthCalledWith(3, 'ops-secret', { include_disabled: true, limit: 21, offset: 0 })
    expect(wrapper.text()).toContain('本页 20 条')
    expect(findButton(wrapper, '下一页').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('覆盖授权筛选使用已应用快照：未点查询翻页沿用旧条件，查询后使用新条件并回到第 1 页', async () => {
    const assignments = Array.from({ length: 21 }, (_, index) => ({
      coverage_id: `COV_${index + 1}`, staff_id: `DOC_${index + 1}`, staff_kind: 'DOCTOR', ward_id: 'WARD_1',
      nurse_station_id: 'NS_1', coverage_role: '值班覆盖', scopes: ['INPATIENT_RECORD_VIEW'],
      valid_from_ms: 1, valid_until_ms: 2, status: 'ACTIVE', reason: '覆盖', version: 1, updated_at_ms: 1
    }))
    vi.mocked(api.listCoverageAssignments).mockResolvedValue({ assignments })
    const wrapper = mount(InpatientCoverageTab, {
      props: { token: 'ops-secret' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(api.listCoverageAssignments).toHaveBeenNthCalledWith(
      1, 'ops-secret', expect.objectContaining({ limit: 21, offset: 0 })
    )
    expect(api.listCoverageAssignments.mock.calls[0][1].staff_id).toBeUndefined()

    await findInputByPlaceholder(wrapper, '按人员 ID 筛选').setValue('DOC_UNQUERIED')
    await findButton(wrapper, '下一页').trigger('click')
    await flushPromises()
    expect(api.listCoverageAssignments.mock.calls[1][1]).toMatchObject({ limit: 21, offset: 20 })
    expect(api.listCoverageAssignments.mock.calls[1][1].staff_id).toBeUndefined()

    await findButton(wrapper, '查询').trigger('click')
    await flushPromises()
    expect(api.listCoverageAssignments.mock.calls[2][1]).toMatchObject({
      limit: 21, offset: 0, staff_id: 'DOC_UNQUERIED'
    })
    wrapper.unmount()
  })

  it('覆盖授权页签：切换或清空令牌时清空列表、错误与幂等编号', async () => {
    const coverageA = {
      coverage_id: 'COV_A', staff_id: 'DOC_A', staff_kind: 'DOCTOR', ward_id: 'WARD_1',
      nurse_station_id: '', coverage_role: '值班覆盖', scopes: ['INPATIENT_RECORD_VIEW'],
      valid_from_ms: 1, valid_until_ms: 2, status: 'ACTIVE', reason: 'A', version: 1, updated_at_ms: 1
    }
    vi.mocked(api.listCoverageAssignments).mockResolvedValue({ assignments: [coverageA] })
    vi.mocked(api.createCoverageAssignment).mockRejectedValueOnce(new Error('创建失败'))
    const wrapper = mount(InpatientCoverageTab, {
      props: { token: 'token-a' },
      global: { plugins: [ElementPlus] }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('DOC_A')
    await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_NEW')
    await findFormInput(wrapper, '病区 ID（必填）').setValue('WARD_1')
    await findFormInput(wrapper, '覆盖角色（必填）').setValue('夜班覆盖')
    await findFormInput(wrapper, '覆盖操作范围（必填，逗号或换行分隔）').setValue('INPATIENT_RECORD_VIEW')
    const pickers = wrapper.findAllComponents(ElDatePicker)
    pickers[0].vm.$emit('update:modelValue', new Date(1900000000000))
    pickers[1].vm.$emit('update:modelValue', new Date(1900003600000))
    await flushPromises()
    await findFormInput(wrapper, '授权原因（必填）').setValue('临时支援')
    await findButton(wrapper, '创建覆盖授权').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('创建失败')
    const oldId = vi.mocked(api.createCoverageAssignment).mock.calls[0][2]

    await wrapper.setProps({ token: 'token-b' })
    await flushPromises()
    expect(wrapper.text()).not.toContain('创建失败')
    expect(wrapper.text()).not.toContain('DOC_NEW')
    expect(api.listCoverageAssignments).toHaveBeenLastCalledWith('token-b', expect.objectContaining({ limit: 21, offset: 0 }))

    // 新令牌下重新填写相同内容（相同载荷）不应复用旧请求编号
    await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_NEW')
    await findFormInput(wrapper, '病区 ID（必填）').setValue('WARD_1')
    await findFormInput(wrapper, '覆盖角色（必填）').setValue('夜班覆盖')
    await findFormInput(wrapper, '覆盖操作范围（必填，逗号或换行分隔）').setValue('INPATIENT_RECORD_VIEW')
    const pickersAfter = wrapper.findAllComponents(ElDatePicker)
    pickersAfter[0].vm.$emit('update:modelValue', new Date(1900000000000))
    pickersAfter[1].vm.$emit('update:modelValue', new Date(1900003600000))
    await flushPromises()
    await findFormInput(wrapper, '授权原因（必填）').setValue('临时支援')
    vi.mocked(api.createCoverageAssignment).mockRejectedValueOnce(new Error('再次失败'))
    await findButton(wrapper, '创建覆盖授权').trigger('click')
    await flushPromises()
    const newId = vi.mocked(api.createCoverageAssignment).mock.calls[1][2]
    expect(newId).toBeTruthy()
    expect(newId).not.toBe(oldId)

    await wrapper.setProps({ token: '' })
    await flushPromises()
    expect(wrapper.text()).not.toContain('再次失败')
    expect(wrapper.text()).not.toContain('DOC_A')
    wrapper.unmount()
  })

  it('主数据父页面：初始空令牌输入后默认页签自动加载并展示数据；清空令牌清除数据与结果；切换令牌不复用旧编号', async () => {
    const campusA = { campus_id: 'CAMPUS_A', name: '东院区A', status: 'ACTIVE', version: 1, created_at_ms: 1, updated_at_ms: 1 }
    const campusB = { campus_id: 'CAMPUS_B', name: '西院区B', status: 'ACTIVE', version: 1, created_at_ms: 1, updated_at_ms: 1 }
    vi.mocked(api.listCampuses).mockImplementation(async (token: string) => ({
      campuses: token === 'token-a' ? [campusA] : token === 'token-b' ? [campusB] : []
    }))
    const wrapper = mount(InpatientMasterAdminView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(api.listCampuses).not.toHaveBeenCalled()
    expect(api.listDepartments).not.toHaveBeenCalled()

    const tokenInput = wrapper.find('.ipa-token-row input')
    await tokenInput.setValue('token-a')
    await flushPromises()
    expect(api.listCampuses).toHaveBeenCalledWith('token-a', expect.objectContaining({ limit: 21, offset: 0 }))
    expect(wrapper.text()).toContain('东院区A')

    await findInputByPlaceholder(wrapper, '新院区名称，例如 东院区').setValue('新院区')
    vi.mocked(api.createCampus).mockRejectedValueOnce(new Error('创建网络错误'))
    await findButton(wrapper, '创建院区').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('创建网络错误')
    const firstId = vi.mocked(api.createCampus).mock.calls[0][2]

    await tokenInput.setValue('')
    await flushPromises()
    expect(wrapper.text()).not.toContain('东院区A')
    expect(wrapper.text()).not.toContain('创建网络错误')
    const callsAfterClear = vi.mocked(api.listCampuses).mock.calls.length
    expect(callsAfterClear).toBe(1)

    await tokenInput.setValue('token-b')
    await flushPromises()
    expect(api.listCampuses).toHaveBeenLastCalledWith('token-b', expect.objectContaining({ limit: 21, offset: 0 }))
    expect(wrapper.text()).toContain('西院区B')
    expect(wrapper.text()).not.toContain('东院区A')

    vi.mocked(api.createCampus).mockResolvedValueOnce({ campus: { ...campusB, campus_id: 'CAMPUS_C', name: '新院区' } })
    await findInputByPlaceholder(wrapper, '新院区名称，例如 东院区').setValue('新院区')
    await findButton(wrapper, '创建院区').trigger('click')
    await flushPromises()
    const secondId = vi.mocked(api.createCampus).mock.calls[1][2]
    expect(secondId).toBeTruthy()
    expect(secondId).not.toBe(firstId)
    wrapper.unmount()
  })

  it('人员资质页签：切换或清空令牌时清空结果、错误与幂等编号', async () => {
    const fillCredential = async (wrapper: VueWrapper) => {
      await findFormInput(wrapper, '人员 ID（必填）').setValue('DOC_001')
      await findFormInput(wrapper, '岗位角色（必填）').setValue('主治医师')
      await findFormInput(wrapper, '权限标识（必填，逗号或换行分隔）').setValue('INPATIENT_RECORD_VIEW')
      await findFormInput(wrapper, '变更原因（必填）').setValue('新入职')
    }
    vi.mocked(api.upsertStaffCredential).mockRejectedValueOnce(new Error('资质保存失败'))
    const wrapper = mount(InpatientStaffTab, {
      props: { token: 'token-a' },
      global: { plugins: [ElementPlus] }
    })
    await fillCredential(wrapper)
    await findButton(wrapper, '保存人员资质').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('资质保存失败')
    const firstId = vi.mocked(api.upsertStaffCredential).mock.calls[0][3]

    await wrapper.setProps({ token: 'token-b' })
    await flushPromises()
    expect(wrapper.text()).not.toContain('资质保存失败')
    expect(api.getStaffAuthorization).not.toHaveBeenCalled()

    await fillCredential(wrapper)
    vi.mocked(api.upsertStaffCredential).mockRejectedValueOnce(new Error('资质保存失败2'))
    await findButton(wrapper, '保存人员资质').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('资质保存失败2')
    const secondId = vi.mocked(api.upsertStaffCredential).mock.calls[1][3]
    expect(secondId).toBeTruthy()
    expect(secondId).not.toBe(firstId)

    await wrapper.setProps({ token: '' })
    await flushPromises()
    expect(wrapper.text()).not.toContain('资质保存失败2')
    wrapper.unmount()
  })
})
