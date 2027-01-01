import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage, ElTooltip } from 'element-plus'

const mockRoute = { path: '/case-assistant/cases', fullPath: '/case-assistant/cases', query: {} }
const mockRouter = { push: vi.fn(), replace: vi.fn() }
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => mockRouter,
  onBeforeRouteLeave: () => {}
}))

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  mocked.normalizeLegacyCaseGender = vi.fn(async (caseData) => {
    const current = caseData?.inpatient_case || caseData || null
    return { changed: false, inpatient_case: current }
  })
  return mocked
})

import * as api from '@/api/caseAssistant'
import { doctorProfileKey, doctorProfileTokenKey, doctorTokenKey } from '@/api/caseAssistantGateway'
import {
  findStaleImportFields,
  isImportFieldSnapshotCurrent,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'
import CaPager from '@/views/case-assistant/components/CaPager.vue'
import CaseImportPanel from '@/views/case-assistant/components/CaseImportPanel.vue'
import CaseList from '@/views/case-assistant/CaseList.vue'
import CaseDetail from '@/views/case-assistant/CaseDetail.vue'
import EncounterWorkspace from '@/views/case-assistant/EncounterWorkspace.vue'

const dialogStub = {
  props: ['modelValue', 'title'],
  emits: ['update:modelValue'],
  template: '<div v-if="modelValue" class="test-dialog"><div class="test-dialog-title">{{ title }}</div><slot /><slot name="footer" /></div>'
}
const selectStub = {
  props: ['modelValue', 'placeholder', 'disabled', 'loading'],
  emits: ['update:modelValue', 'change'],
  template: '<select class="test-select" :value="modelValue" :disabled="disabled" :data-placeholder="placeholder" @change="$emit(\'update:modelValue\', $event.target.value); $emit(\'change\', $event.target.value)"><slot /></select>'
}
const optionStub = {
  props: ['value', 'label'],
  template: '<option :value="value">{{ label ?? value }}</option>'
}
const inputStub = {
  props: ['modelValue', 'placeholder', 'disabled'],
  emits: ['update:modelValue'],
  template: '<input class="test-input" :value="modelValue" :placeholder="placeholder" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />'
}
const buttonStub = {
  props: ['disabled', 'loading'],
  emits: ['click'],
  template: '<button type="button" :disabled="disabled" @click="$emit(\'click\', $event)"><slot /></button>'
}
const formStub = { template: '<form @submit.prevent=""><slot /></form>' }
const formItemStub = { template: '<div class="test-form-item"><slot /></div>' }
const datePickerStub = {
  props: ['modelValue', 'disabled'],
  emits: ['update:modelValue'],
  template: '<input class="test-date" :disabled="disabled" />'
}
const tableStub = { template: '<div class="test-table"><slot /></div>' }
const tableColumnStub = { template: '<div class="test-column"></div>' }
const tagStub = { template: '<span class="test-tag"><slot /></span>' }

const baseCase = {
  case_no: 'CASE_1',
  patient_id: 'P10001',
  version: 1,
  profile: {
    patient_id: 'P10001',
    display_name: '张明',
    gender: 'MALE',
    age: 40,
    identity_no: '',
    contact: '111',
    allergies: ['青霉素'],
    chronic_diseases: [],
    past_history: '',
    personal_history: '',
    family_history: '',
    immunizations: [],
    history_summary: ''
  },
  field_states: {
    display_name: 'AVAILABLE',
    gender: 'AVAILABLE',
    age: 'AVAILABLE',
    identity_no: 'NOT_PROVIDED',
    contact: 'AVAILABLE',
    allergies: 'AVAILABLE',
    chronic_diseases: 'NOT_PROVIDED',
    past_history: 'NOT_PROVIDED',
    personal_history: 'NOT_PROVIDED',
    family_history: 'NOT_PROVIDED',
    immunizations: 'NOT_PROVIDED',
    history_summary: 'NOT_PROVIDED'
  },
  updated_at_ms: 1000
}

const encounterData = {
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  patient_id: 'P10001',
  department: '呼吸内科',
  ward_id: 'WARD_1',
  bed_id: 'BED_1',
  attending_doctor_id: 'DOC_001',
  nursing_level: '二级护理',
  condition_level: '稳定',
  chief_complaint: '发热 2 天',
  admission_diagnosis: '发热待查',
  status: 'IN_HOSPITAL',
  admitted_at_ms: 1700000000000,
  version: 1,
  updated_at_ms: 1700000000000
}

function makeCandidate(overrides = {}) {
  return {
    candidate_id: 'IMP_1',
    patient_id: 'P10001',
    case_no: 'CASE_1',
    status: 'PENDING',
    source_version: 'V1',
    fetched_at_ms: 1700000000000,
    field_states: { allergies: 'AVAILABLE' },
    diff_fields: { allergies: '["头孢"]' },
    current_values: { allergies: '["青霉素"]' },
    ...overrides
  }
}

function mountWithElement(component, { props, stubs, attachTo } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(component, {
    props,
    attachTo,
    global: {
      plugins: [pinia, ElementPlus],
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        ...(stubs || {})
      }
    }
  })
}

function mountCaseDetail(caseNo = 'CASE_1') {
  return mountWithElement(CaseDetail, {
    props: { caseNo },
    stubs: {
      ElDialog: dialogStub,
      ElSelect: selectStub,
      ElOption: optionStub,
      ElInput: inputStub,
      ElButton: buttonStub,
      ElForm: formStub,
      ElFormItem: formItemStub,
      ElDatePicker: datePickerStub,
      ElTable: tableStub,
      ElTableColumn: tableColumnStub,
      ElTag: tagStub,
      CaseProfilePanel: true,
      CaseProfileDialog: true,
      CaseImportPanel: true,
      WardBedDialog: true,
      CaPager: true
    }
  })
}

function mountEncounterWorkspace(encounterNo = 'ENC_1') {
  return mountWithElement(EncounterWorkspace, {
    props: { encounterNo },
    stubs: {
      ElDialog: dialogStub,
      ElSelect: selectStub,
      ElOption: optionStub,
      ElInput: inputStub,
      ElButton: buttonStub,
      ElForm: formStub,
      ElFormItem: formItemStub,
      ElDatePicker: datePickerStub,
      ElTag: tagStub,
      EncounterDocuments: true,
      EncounterDeadlines: true,
      EncounterQuality: true,
      EncounterHomepage: true,
      EncounterNursing: true,
      EncounterArchive: true,
      EncounterTimeline: true
    }
  })
}

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  Object.values(api).forEach((fn) => {
    if (typeof fn?.mockReset === 'function') fn.mockReset()
  })
  api.normalizeLegacyCaseGender.mockImplementation(async (caseData) => {
    const current = caseData?.inpatient_case || caseData || null
    return { changed: false, inpatient_case: current }
  })
  ElMessage.warning.mockClear()
  ElMessage.error.mockClear()
  ElMessage.success.mockClear()
  mockRouter.push.mockReset()
  mockRouter.replace.mockReset()
})

describe('H3 导入候选快照一致性校验', () => {
  it('按字段解析数组、年龄、性别与文本快照', () => {
    expect(isImportFieldSnapshotCurrent({ allergies: '["青霉素"]' }, 'allergies', { allergies: ['青霉素'] })).toBe(true)
    expect(isImportFieldSnapshotCurrent({ allergies: '["青霉素"]' }, 'allergies', { allergies: ['头孢'] })).toBe(false)
    expect(isImportFieldSnapshotCurrent({ allergies: 'null' }, 'allergies', { allergies: [] })).toBe(true)
    expect(isImportFieldSnapshotCurrent({ age: '35' }, 'age', { age: 35 })).toBe(true)
    expect(isImportFieldSnapshotCurrent({ age: '0' }, 'age', { age: null })).toBe(true)
    expect(isImportFieldSnapshotCurrent({ gender: '"男"' }, 'gender', { gender: 'MALE' })).toBe(true)
    expect(isImportFieldSnapshotCurrent({ display_name: '"张明"' }, 'display_name', { display_name: '张明' })).toBe(true)
    expect(isImportFieldSnapshotCurrent({ display_name: '"张明"' }, 'display_name', { display_name: '张明改' })).toBe(false)
    expect(isImportFieldSnapshotCurrent({ past_history: '"既往体健"' }, 'past_history', { past_history: '既往体健' })).toBe(true)
    expect(isImportFieldSnapshotCurrent({}, 'allergies', { allergies: [] })).toBe(false)
    expect(
      findStaleImportFields(
        { allergies: '["青霉素"]', display_name: '"张明"' },
        ['allergies', 'display_name'],
        { allergies: ['头孢'], display_name: '张明' }
      )
    ).toEqual(['allergies'])
  })

  it('病案在候选生成后被人工修改时阻止接受，显示最新当前值并提供重新生成入口', async () => {
    const candidate = makeCandidate()
    api.createCaseImport.mockResolvedValue({ candidate })
    api.getCase.mockResolvedValue({
      inpatient_case: {
        ...baseCase,
        version: 2,
        profile: { ...baseCase.profile, allergies: ['头孢'] },
        updated_at_ms: 2000
      }
    })
    api.getCaseImport.mockResolvedValue({ candidate })

    const wrapper = mountWithElement(CaseImportPanel, {
      props: { caseData: baseCase },
      stubs: { ElDialog: dialogStub }
    })
    await findButton(wrapper, '从健康档案导入').trigger('click')
    await flushPromises()
    expect(api.createCaseImport).toHaveBeenCalledWith('P10001')

    await findButton(wrapper, '全选').trigger('click')
    await findButton(wrapper, '接受所选字段（1）').trigger('click')
    await flushPromises()

    expect(api.acceptCaseImport).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('病案资料已更新，请重新生成导入候选')
    // 当前值列应展示最新病案值，而不是候选生成时的旧快照
    expect(wrapper.text()).toContain('头孢')
    expect(wrapper.text()).toContain('生成候选时的旧值：青霉素')
    expect(findButton(wrapper, '重新生成导入候选')).toBeTruthy()
    expect(findButton(wrapper, '刷新病案')).toBeTruthy()
    expect(ElMessage.warning).toHaveBeenCalledWith('病案资料已更新，请重新生成导入候选')
  })

  it('快照与最新病案一致时正常接受所选字段', async () => {
    const candidate = makeCandidate()
    api.createCaseImport.mockResolvedValue({ candidate })
    api.getCase.mockResolvedValue({ inpatient_case: baseCase })
    api.acceptCaseImport.mockResolvedValue({
      inpatient_case: { ...baseCase, version: 2, profile: { ...baseCase.profile, allergies: ['头孢'] } }
    })
    api.getCaseImport.mockResolvedValue({ candidate: { ...candidate, status: 'ACCEPTED' } })

    const wrapper = mountWithElement(CaseImportPanel, {
      props: { caseData: baseCase },
      stubs: { ElDialog: dialogStub }
    })
    await findButton(wrapper, '从健康档案导入').trigger('click')
    await flushPromises()
    await findButton(wrapper, '全选').trigger('click')
    await findButton(wrapper, '接受所选字段（1）').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('确认接受')

    await findButton(wrapper, '确认接受').trigger('click')
    await flushPromises()

    expect(api.acceptCaseImport).toHaveBeenCalledTimes(1)
    expect(api.acceptCaseImport).toHaveBeenCalledWith('IMP_1', {
      case_no: 'CASE_1',
      selected_fields: ['allergies'],
      reason: '接受健康档案导入字段'
    })
    expect(wrapper.emitted('updated')?.length).toBe(1)
  })

  it('拉取最新病案失败时阻止接受，不退回过期父组件病案放行', async () => {
    const candidate = makeCandidate()
    api.createCaseImport.mockResolvedValue({ candidate })
    api.getCase.mockRejectedValueOnce(Object.assign(new Error('服务暂时不可用'), { code: 50001 }))
    api.getCaseImport.mockResolvedValue({ candidate })

    const wrapper = mountWithElement(CaseImportPanel, {
      props: { caseData: baseCase },
      stubs: { ElDialog: dialogStub }
    })
    await findButton(wrapper, '从健康档案导入').trigger('click')
    await flushPromises()
    await findButton(wrapper, '全选').trigger('click')
    await findButton(wrapper, '接受所选字段（1）').trigger('click')
    await flushPromises()

    expect(api.getCase).toHaveBeenCalledWith('CASE_1')
    expect(api.acceptCaseImport).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('无法获取最新病案资料，请刷新后重试')
    expect(ElMessage.error).toHaveBeenCalledWith('无法获取最新病案资料，请刷新后重试')
  })

  it('接受请求期间禁用字段复选框与相关按钮', async () => {
    const candidate = makeCandidate()
    api.createCaseImport.mockResolvedValue({ candidate })
    api.getCase.mockResolvedValue({ inpatient_case: baseCase })
    const pendingAccept = deferred()
    api.acceptCaseImport.mockReturnValue(pendingAccept.promise)
    api.getCaseImport.mockResolvedValue({ candidate: { ...candidate, status: 'ACCEPTED' } })

    const wrapper = mountWithElement(CaseImportPanel, {
      props: { caseData: baseCase },
      stubs: { ElDialog: dialogStub }
    })
    await findButton(wrapper, '从健康档案导入').trigger('click')
    await flushPromises()
    await findButton(wrapper, '全选').trigger('click')
    await findButton(wrapper, '接受所选字段（1）').trigger('click')
    await flushPromises()
    await findButton(wrapper, '确认接受').trigger('click')
    await flushPromises()

    const checkbox = wrapper.find('.el-checkbox input[type="checkbox"]')
    expect(checkbox.attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '接受所选字段（1）').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '放弃候选').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '重新导入').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '确认接受').attributes('disabled')).toBeDefined()
    expect(findButton(wrapper, '取消').attributes('disabled')).toBeDefined()

    pendingAccept.resolve({
      inpatient_case: { ...baseCase, version: 2, profile: { ...baseCase.profile, allergies: ['头孢'] } }
    })
    await flushPromises()
    expect(api.acceptCaseImport).toHaveBeenCalledTimes(1)
  })
})

describe('H4 权限过滤后分页兼容', () => {
  it('默认分页行为不变：短页禁用下一页，满页允许下一页', async () => {
    const shortPager = mountWithElement(CaPager, {
      props: { page: 1, limit: 20, count: 5 }
    })
    expect(findButton(shortPager, '下一页').attributes('disabled')).toBeDefined()

    const fullPager = mountWithElement(CaPager, {
      props: { page: 1, limit: 20, count: 20 }
    })
    const next = findButton(fullPager, '下一页')
    expect(next.attributes('disabled')).toBeUndefined()
    await next.trigger('click')
    expect(fullPager.emitted('update:page')?.[0]).toEqual([2])
  })

  it('开启兼容模式后，过滤后的短页仍可尝试下一页，空页退回上一页且不重复触发', async () => {
    const shortPager = mountWithElement(CaPager, {
      props: { page: 2, limit: 20, count: 5, mayHaveMore: true }
    })
    const next = findButton(shortPager, '下一页')
    expect(next.attributes('disabled')).toBeUndefined()
    expect(shortPager.text()).not.toContain('后端未返回总数')
    expect(shortPager.find('.ca-pager-note').exists()).toBe(false)
    await next.trigger('click')
    expect(shortPager.emitted('update:page')?.[0]).toEqual([3])

    const emptyPager = mountWithElement(CaPager, {
      props: { page: 3, limit: 20, count: 0, mayHaveMore: true }
    })
    expect(findButton(emptyPager, '下一页').attributes('disabled')).toBeDefined()
    expect(emptyPager.emitted('update:page')?.[0]).toEqual([2])
    // 父组件未回写 page 时重复的 loading/count 变化不应再次触发回退。
    await emptyPager.setProps({ loading: true })
    await emptyPager.setProps({ loading: false })
    expect(emptyPager.emitted('update:page')).toHaveLength(1)
    await emptyPager.setProps({ page: 2 })
    expect(emptyPager.emitted('update:page')?.[1]).toEqual([1])
  })

  it('CaseList 使用兼容分页：短页可翻到下一页，后端返回空页后自动退回上一页', async () => {
    api.listCases
      .mockResolvedValueOnce({ cases: [{ ...baseCase }, { ...baseCase, case_no: 'CASE_2' }] })
      .mockResolvedValueOnce({ cases: [] })
      .mockResolvedValueOnce({ cases: [{ ...baseCase }, { ...baseCase, case_no: 'CASE_2' }] })

    const wrapper = mountWithElement(CaseList)
    await flushPromises()
    expect(api.listCases).toHaveBeenCalledWith({ patient_id: undefined, limit: 20, offset: 0 })
    const next = findButton(wrapper, '下一页')
    expect(next.attributes('disabled')).toBeUndefined()
    await next.trigger('click')
    await flushPromises()
    expect(api.listCases).toHaveBeenCalledWith({ patient_id: undefined, limit: 20, offset: 20 })
    expect(api.listCases).toHaveBeenLastCalledWith({ patient_id: undefined, limit: 20, offset: 0 })
    expect(wrapper.text()).toContain('第 1 页')
    expect(findButton(wrapper, '下一页').attributes('disabled')).toBeUndefined()
  })
})

describe('M12 入院/出院冲突恢复', () => {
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
    sessionStorage.clear()
    localStorage.clear()
    Object.values(api).forEach((fn) => {
      if (typeof fn?.mockReset === 'function') fn.mockReset()
    })
    api.normalizeLegacyCaseGender.mockImplementation(async (caseData) => {
      const current = caseData?.inpatient_case || caseData || null
      return { changed: false, inpatient_case: current }
    })
    mockRouter.push.mockReset()
    mockRouter.replace.mockReset()
    ElMessage.warning.mockClear()
    ElMessage.error.mockClear()
    ElMessage.success.mockClear()

    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_001', name: '张文远', department: '呼吸内科' }))

    api.getCase.mockResolvedValue({ inpatient_case: baseCase })
    api.listEncounters.mockResolvedValue({ encounters: [] })
    api.listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_1', name: '一病区', department: '呼吸内科', enabled: true }]
    })
    api.listBeds.mockResolvedValue({
      beds: [{ bed_id: 'BED_1', ward_id: 'WARD_1', room_no: 'A', bed_no: '01', status: 'AVAILABLE', allowed_gender: 'ANY', version: 1 }]
    })
    api.getEncounter.mockResolvedValue({ encounter: encounterData })
    api.listCases.mockResolvedValue({ cases: [] })
  })

  it('后端 bed or active encounter conflict 映射为中文提示', () => {
    const message = translateCaseAssistantMessage('bed or active encounter conflict', 40901)
    expect(message).toContain('在院/有效住院记录')
    expect(message).toContain('床位')
  })

  it('CaseDetail 存在在院记录时阻止重复办理入院；无在院记录时跳转预入院登记', async () => {
    api.listEncounters.mockResolvedValue({ encounters: [{ ...encounterData, status: 'IN_HOSPITAL' }] })
    const activeWrapper = mountCaseDetail()
    await flushPromises()
    expect(activeWrapper.text()).toContain('当前存在在院或有效住院记录')

    await findButton(activeWrapper, '办理入院').trigger('click')
    await flushPromises()
    expect(mockRouter.push).not.toHaveBeenCalled()
    expect(ElMessage.warning).toHaveBeenCalled()

    api.listEncounters.mockResolvedValue({ encounters: [] })
    const idleWrapper = mountCaseDetail()
    await flushPromises()
    await findButton(idleWrapper, '办理入院').trigger('click')
    await flushPromises()
    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'CaseAssistantAdmissions',
      query: { case_no: 'CASE_1', patient_id: 'P10001' }
    })
  })

  it('CaseDetail 并发冲突后点击“刷新最新病案”重新请求病案并更新版本、清除冲突提示', async () => {
    api.getCase
      .mockResolvedValueOnce({ inpatient_case: { ...baseCase, version: 1 } })
      .mockResolvedValueOnce({
        inpatient_case: {
          ...baseCase,
          version: 2,
          profile: { ...baseCase.profile, contact: '222' }
        }
      })
    api.updateCase.mockRejectedValueOnce(Object.assign(new Error('病案版本已变化'), { code: 40901 }))
    const wrapper = mountWithElement(CaseDetail, {
      props: { caseNo: 'CASE_1' },
      stubs: {
        CaseProfilePanel: true,
        CaseImportPanel: true,
        WardBedDialog: true,
        CaPager: true
      }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('当前版本 v1')

    await findButton(wrapper, '编辑病案资料').trigger('click')
    await flushPromises()
    const dialog = wrapper.find('.el-dialog')
    const nameItem = dialog.findAll('.el-form-item').find((item) => {
      const label = item.find('.el-form-item__label')
      return label.exists() && label.text().trim() === '姓名'
    })
    await nameItem.find('input').setValue('张明改')
    await findButton(wrapper, '保存病案资料').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('病案版本已变化')
    expect(findButton(wrapper, '刷新最新病案')).toBeTruthy()
    expect(api.getCase).toHaveBeenCalledTimes(1)

    await findButton(wrapper, '刷新最新病案').trigger('click')
    await flushPromises()

    expect(api.getCase).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('当前版本 v2')
    expect(wrapper.text()).toContain('已加载最新病案版本 v2')
    expect(wrapper.text()).not.toContain('你的输入已保留，没有覆盖任何数据')
    wrapper.unmount()
  })

  it('CaseDetail 办理入院前按有效状态补查分页外住院记录，发现有效记录时阻止跳转', async () => {
    api.listEncounters.mockImplementation(async (params = {}) => {
      if (params.status === 'IN_HOSPITAL') {
        return { encounters: [{ ...encounterData, status: 'IN_HOSPITAL' }] }
      }
      return { encounters: [] }
    })
    const wrapper = mountCaseDetail()
    await flushPromises()
    expect(wrapper.text()).not.toContain('当前存在在院或有效住院记录')

    await findButton(wrapper, '办理入院').trigger('click')
    await flushPromises()
    expect(api.listEncounters).toHaveBeenCalledWith(
      expect.objectContaining({ case_no: 'CASE_1', status: 'IN_HOSPITAL' })
    )
    expect(mockRouter.push).not.toHaveBeenCalled()
    expect(ElMessage.warning).toHaveBeenCalledWith(expect.stringContaining('在院/有效住院记录'))
    wrapper.unmount()
  })

  it('终末状态（死亡/转院/自动离院）也视为已关闭住院周期', async () => {
    for (const status of ['DECEASED', 'TRANSFERRED', 'LEFT_AGAINST_ADVICE']) {
      api.getEncounter.mockResolvedValue({ encounter: { ...encounterData, status } })
      const wrapper = mountEncounterWorkspace()
      await flushPromises()
      const buttons = wrapper.findAll('button')
      const edit = buttons.find((item) => item.text().trim() === '编辑住院信息')
      const transfer = buttons.find((item) => item.text().trim() === '转床')
      const discharge = buttons.find((item) => item.text().trim() === '办理出院')
      expect(edit.attributes('disabled')).toBeDefined()
      expect(transfer.attributes('disabled')).toBeDefined()
      expect(discharge.attributes('disabled')).toBeDefined()
      expect(wrapper.text()).toContain({
        DECEASED: '已死亡',
        TRANSFERRED: '已转院',
        LEFT_AGAINST_ADVICE: '自动离院'
      }[status])
      wrapper.unmount()
    }
  })

  it('EncounterWorkspace 加载住院周期时旧响应不会覆盖新住院状态', async () => {
    const first = deferred()
    const second = deferred()
    api.getEncounter.mockImplementation((encounterNo) => {
      if (encounterNo === 'ENC_1') return first.promise
      return second.promise
    })

    const wrapper = mountEncounterWorkspace('ENC_1')
    await flushPromises()
    await wrapper.setProps({ encounterNo: 'ENC_2' })
    await flushPromises()

    second.resolve({ encounter: { ...encounterData, encounter_no: 'ENC_2', version: 2 } })
    await flushPromises()
    expect(wrapper.text()).toContain('住院号 ENC_2')

    first.resolve({ encounter: { ...encounterData, encounter_no: 'ENC_1', version: 1 } })
    await flushPromises()
    expect(wrapper.text()).toContain('住院号 ENC_2')
    expect(wrapper.text()).not.toContain('住院号 ENC_1')
  })

  it('EncounterWorkspace 返回按钮统一返回住院管理，不再依赖 query.from', async () => {
    const origins = [
      { from: 'admissions', tab: 'clinical' },
      { from: 'archives', tab: 'homepage' },
      { from: 'notifications' },
      { from: 'agent-tasks' },
      {}
    ]
    for (const query of origins) {
      mockRoute.query = query
      mockRouter.push.mockReset()
      const wrapper = mountEncounterWorkspace()
      await flushPromises()
      const back = wrapper.find('.ca-back')
      expect(back.text()).toBe('← 返回住院管理')
      await back.trigger('click')
      expect(mockRouter.push).toHaveBeenCalledWith({ name: 'InpatientHome' })
      wrapper.unmount()
    }
    mockRoute.query = {}
  })

  it('EncounterWorkspace 患者姓名读取失败时静默降级为患者编号', async () => {
    api.getCase.mockRejectedValueOnce(new Error('读取病案失败'))
    const wrapper = mountEncounterWorkspace()
    await flushPromises()
    expect(wrapper.text()).toContain('住院号 ENC_1')
    expect(wrapper.text()).toContain('患者编号 P10001')
    expect(wrapper.text()).not.toContain('读取病案失败')
    wrapper.unmount()
  })

  it('EncounterWorkspace 顶部「AI 助手」按钮携带患者与住院上下文进入住院智能体任务页', async () => {
    const wrapper = mountEncounterWorkspace()
    await flushPromises()
    const button = findButton(wrapper, 'AI 助手')
    expect(button).toBeTruthy()
    await button.trigger('click')
    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'InpatientAgentTasks',
      query: {
        encounter_no: 'ENC_1',
        patient_id: 'P10001',
        from: 'encounter',
        from_tab: 'documents'
      }
    })
    wrapper.unmount()
  })

  it('EncounterWorkspace 从其他页签点 AI 助手时携带当前页签 as from_tab', async () => {
    mockRoute.query = { tab: 'homepage' }
    const wrapper = mountEncounterWorkspace()
    await flushPromises()
    const button = findButton(wrapper, 'AI 助手')
    expect(button).toBeTruthy()
    await button.trigger('click')
    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'InpatientAgentTasks',
      query: {
        encounter_no: 'ENC_1',
        patient_id: 'P10001',
        from: 'encounter',
        from_tab: 'homepage'
      }
    })
    wrapper.unmount()
    mockRoute.query = {}
  })

  it('EncounterWorkspace 顶部操作区按通知/患者操作/住院操作分为三组且按钮顺序稳定', async () => {
    const wrapper = mountEncounterWorkspace()
    await flushPromises()

    const groups = wrapper.findAll('.ca-page-actions .ca-action-group')
    expect(groups).toHaveLength(3)
    const groupTexts = groups.map((group) =>
      group.findAll('button').map((button) => button.text().trim())
    )
    expect(groupTexts[0]).toEqual(['通知', 'AI 助手'])
    expect(groupTexts[1]).toEqual(['刷新', '病案资料', '导入门诊资料'])
    expect(groupTexts[2]).toEqual(['编辑住院信息', '转床', '办理出院'])
    // 页签说明已融合到页签栏右侧的问号提示，不再占用独立说明行；sr-only 文本仍保留完整说明。
    expect(wrapper.find('.workspace-tab-guide-row').exists()).toBe(false)
    const tabHelp = wrapper.find('.ca-tabs-with-help > .ca-help-abs')
    expect(tabHelp.exists()).toBe(true)
    expect(tabHelp.find('.ca-help-btn').exists()).toBe(true)
    expect(tabHelp.find('.ca-sr-only').text()).toContain('「病历文书」是入院记录、病程记录、出院小结等需要提交和签署的正式文书')
    const tooltip = tabHelp.findComponent(ElTooltip)
    expect(tooltip.exists()).toBe(true)
    expect(tooltip.props('visible')).toBe(false)
    await tabHelp.trigger('mouseenter')
    expect(tooltip.props('visible')).toBe(true)
    await tabHelp.trigger('mouseleave')
    expect(tooltip.props('visible')).toBe(false)
    wrapper.unmount()
  })
})
