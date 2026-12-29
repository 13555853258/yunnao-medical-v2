import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

const { route, push, replace } = vi.hoisted(() => ({
  route: { query: {}, path: '/inpatient/ENC_1', params: { encounterNo: 'ENC_1' } },
  push: vi.fn(),
  replace: vi.fn()
}))

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push, replace })
}))

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as caseApi from '@/api/caseAssistant'
import EncounterWorkspace from '@/views/case-assistant/EncounterWorkspace.vue'

const encounter = {
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  patient_id: 'P10001',
  department: '呼吸内科',
  ward_id: 'WARD_1',
  bed_id: 'BED_1',
  attending_doctor_id: 'DOC_001',
  nursing_level: 'LEVEL_2',
  condition_level: '稳定',
  chief_complaint: '咳嗽',
  admission_diagnosis: '社区获得性肺炎',
  status: 'IN_HOSPITAL',
  version: 3,
  admitted_at_ms: 1700000000000
}

const stubs = {
  EncounterDocuments: true,
  EncounterClinical: true,
  EncounterHomepage: true,
  EncounterArchive: true,
  EncounterDischargeDialog: true,
  CaseProfileDialog: true,
  CaseImportDialog: {
    name: 'CaseImportDialog',
    props: ['modelValue', 'caseNo', 'caseData', 'patientId'],
    template: '<div class="case-import-stub" />'
  }
}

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
  Object.values(caseApi).forEach((fn) => fn?.mockReset?.())
  push.mockReset()
  replace.mockReset()
  route.query = {}
  caseApi.getEncounter.mockResolvedValue({ encounter })
  caseApi.getCase.mockResolvedValue({
    inpatient_case: { case_no: 'CASE_1', patient_id: 'P10001', version: 1, profile: { display_name: '张三' } }
  })
  caseApi.listPreAdmissions.mockResolvedValue({
    pre_admissions: [
      {
        pre_admission_no: 'PRE_SRC_1',
        case_no: 'CASE_1',
        patient_id: 'P10001',
        source: 'OUTPATIENT',
        source_encounter_id: 'ENC_VISIT_9',
        encounter_no: 'ENC_1',
        status: 'ADMITTED'
      }
    ]
  })
  caseApi.listWards.mockResolvedValue({ wards: [] })
  caseApi.listBeds.mockResolvedValue({ beds: [] })
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('住院患者页来源回链与资料导入入口', () => {
  it('展示门诊来源、预入院号与门诊就诊号，可跳回门诊病历并打开导入弹窗', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(EncounterWorkspace, {
      props: { encounterNo: 'ENC_1' },
      global: { plugins: [pinia, ElementPlus], stubs }
    })
    await flushPromises()
    await flushPromises()

    expect(caseApi.getEncounter).toHaveBeenCalledWith('ENC_1')
    expect(caseApi.listPreAdmissions).toHaveBeenCalledWith({ patient_id: 'P10001', limit: 100 })
    expect(wrapper.text()).toContain('来源：门诊')
    expect(wrapper.text()).toContain('PRE_SRC_1')
    expect(wrapper.text()).toContain('ENC_VISIT_9')

    const sourceButton = wrapper.findAll('button').find((item) => item.text().trim() === '查看门诊病历')
    expect(sourceButton).toBeTruthy()
    await sourceButton.trigger('click')
    expect(push).toHaveBeenCalledWith('/outpatient/ENC_VISIT_9')

    const importDialog = wrapper.findComponent({ name: 'CaseImportDialog' })
    expect(importDialog.props('modelValue')).toBe(false)
    const importButton = wrapper.findAll('button').find((item) => item.text().trim() === '导入门诊资料')
    await importButton.trigger('click')
    expect(importDialog.props('modelValue')).toBe(true)
    expect(importDialog.props('caseNo')).toBe('CASE_1')
    wrapper.unmount()
  })

  it('非门诊来源的住院记录不展示来源回链', async () => {
    caseApi.listPreAdmissions.mockResolvedValue({
      pre_admissions: [
        { pre_admission_no: 'PRE_DIRECT', source: 'DIRECT', source_encounter_id: '', encounter_no: 'ENC_1', status: 'ADMITTED' }
      ]
    })
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(EncounterWorkspace, {
      props: { encounterNo: 'ENC_1' },
      global: { plugins: [pinia, ElementPlus], stubs }
    })
    await flushPromises()
    await flushPromises()
    expect(wrapper.text()).not.toContain('来源：')
    expect(wrapper.text()).not.toContain('查看门诊病历')
    wrapper.unmount()
  })
})
