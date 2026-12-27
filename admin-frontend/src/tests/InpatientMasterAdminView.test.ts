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
    expect(api.listCampuses).toHaveBeenCalledWith('ops-secret', { include_disabled: true, limit: 20, offset: 0 })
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
    expect(api.listCoverageAssignments).toHaveBeenCalledWith('ops-secret', expect.objectContaining({ limit: 20, offset: 0 }))
    wrapper.unmount()
  })
})
