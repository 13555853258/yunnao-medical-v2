import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

const mockRoute = { path: '/case-assistant/cases/CASE_1', fullPath: '/case-assistant/cases/CASE_1', query: {} }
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
  mocked.normalizeLegacyCaseGender = async (caseData, reason = '规范化患者性别编码以校验床位') => {
    const current = caseData?.inpatient_case || caseData || null
    if (!current?.case_no) return { changed: false, inpatient_case: current }
    const raw = String(current.profile?.gender ?? '').trim()
    const gender = raw === '男' ? 'MALE' : raw === '女' ? 'FEMALE' : ''
    if (!gender) return { changed: false, inpatient_case: current }
    const data = await mocked.updateCase(current.case_no, {
      expected_version: current.version,
      profile: { ...(current.profile || {}), patient_id: current.patient_id, gender },
      changed_fields: ['gender'],
      field_states: { gender: 'AVAILABLE' },
      reason
    })
    return {
      changed: true,
      inpatient_case: data?.inpatient_case || { ...current, profile: { ...current.profile, gender } }
    }
  }
  return mocked
})

import * as api from '@/api/caseAssistant'
import { doctorProfileKey, doctorProfileTokenKey, doctorTokenKey } from '@/api/caseAssistantGateway'
import CaseDetail from '@/views/case-assistant/CaseDetail.vue'
import EncounterWorkspace from '@/views/case-assistant/EncounterWorkspace.vue'
import PreAdmissionView from '@/views/case-assistant/PreAdmissionView.vue'

const caseData = {
  case_no: 'CASE_1',
  patient_id: 'P10001',
  version: 4,
  profile: {
    patient_id: 'P10001',
    display_name: '张明',
    gender: '男',
    age: 40,
    identity_no: '',
    contact: '',
    allergies: [],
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
    contact: 'NOT_PROVIDED',
    allergies: 'KNOWN_NONE',
    chronic_diseases: 'KNOWN_NONE',
    past_history: 'NOT_PROVIDED',
    personal_history: 'NOT_PROVIDED',
    family_history: 'NOT_PROVIDED',
    immunizations: 'KNOWN_NONE',
    history_summary: 'NOT_PROVIDED'
  },
  demo: false
}

const encounterData = {
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  patient_id: 'P10001',
  department: '呼吸内科',
  ward_id: 'WARD_1',
  bed_id: 'BED_OLD',
  attending_doctor_id: 'DOC_001',
  nursing_level: '二级护理',
  condition_level: '稳定',
  chief_complaint: '发热 2 天',
  admission_diagnosis: '发热待查',
  status: 'IN_HOSPITAL',
  admitted_at_ms: 1700000000000,
  version: 1,
  demo: false,
  updated_at_ms: 1700000000000
}

const dialogStub = {
  props: ['modelValue', 'title'],
  template: '<div v-if="modelValue" class="test-dialog"><div class="test-dialog-title">{{ title }}</div><slot /><slot name="footer" /></div>'
}
const selectStub = {
  props: ['modelValue', 'placeholder', 'disabled', 'loading'],
  emits: ['update:modelValue', 'change'],
  template: '<select class="test-select" :value="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.value); $emit(\'change\', $event.target.value)"><slot /></select>'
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

function mountWithStubs(component, props) {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(component, {
    props,
    global: {
      plugins: [pinia, ElementPlus],
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        ElDialog: dialogStub,
        ElSelect: selectStub,
        ElOption: optionStub,
        ElInput: inputStub,
        ElButton: buttonStub,
        ElForm: formStub,
        ElFormItem: formItemStub,
        CaseProfilePanel: true,
        CaseProfileDialog: true,
        CaseImportPanel: true,
        WardBedDialog: true,
        CaPager: true,
        EncounterDocuments: true,
        EncounterDeadlines: true,
        EncounterQuality: true,
        EncounterHomepage: true,
        EncounterNursing: true,
        EncounterArchive: true,
        EncounterTimeline: true
      }
    }
  })
}

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

describe('中文性别病案办理入院/转床', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => {
      if (typeof fn?.mockReset === 'function') fn.mockReset()
    })
    sessionStorage.clear()
    localStorage.clear()
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_001', name: '张文远', department: '呼吸内科' }))
    mockRouter.push.mockReset()
    mockRouter.replace.mockReset()

    api.getCase.mockResolvedValue({ inpatient_case: caseData })
    api.listPreAdmissions.mockResolvedValue({ pre_admissions: [] })
    api.createPreAdmission.mockResolvedValue({ pre_admission: { pre_admission_no: 'PRE_1', case_no: 'CASE_1', patient_id: 'P10001', status: 'RESERVED', version: 1 } })
    api.admitPreAdmission.mockResolvedValue({ encounter: { encounter_no: 'ENC_NEW' }, pre_admission: { pre_admission_no: 'PRE_1', status: 'ADMITTED', version: 2 } })
    api.listEncounters.mockResolvedValue({ encounters: [] })
    api.listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_1', name: '一病区', department: '呼吸内科', enabled: true }]
    })
    api.listBeds.mockResolvedValue({
      beds: [
        { bed_id: 'BED_M', ward_id: 'WARD_1', room_no: 'A', bed_no: '01', status: 'AVAILABLE', allowed_gender: 'MALE', version: 1 },
        { bed_id: 'BED_F', ward_id: 'WARD_1', room_no: 'A', bed_no: '02', status: 'AVAILABLE', allowed_gender: 'FEMALE', version: 1 }
      ]
    })
    api.getEncounter.mockResolvedValue({ encounter: encounterData })
    api.updateCase.mockResolvedValue({
      inpatient_case: { ...caseData, version: 5, profile: { ...caseData.profile, gender: 'MALE' } }
    })
    api.transferEncounterBed.mockResolvedValue({
      encounter: { ...encounterData, bed_id: 'BED_M', version: 2 }
    })
    api.listDocuments.mockResolvedValue({ documents: [] })
    api.listQualityDefects.mockResolvedValue({ defects: [] })
    api.getHomepage.mockResolvedValue({ homepage: { encounter_no: 'ENC_1', version: 1, status: 'DRAFT', fields: {}, field_states: {}, diagnoses: [] } })
    api.listDocumentDeadlines.mockResolvedValue({ deadlines: [] })
    api.getArchive.mockResolvedValue({})
    api.listEncounterEvents.mockResolvedValue({ events: [] })
    api.listStandardPackages.mockResolvedValue({ packages: [] })
  })

  it('预入院预留床位前把病案中文性别规范化为英文枚举，并只允许选择符合性别的空闲床位', async () => {
    mockRoute.query = { case_no: 'CASE_1', patient_id: 'P10001' }
    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()

    await findButton(wrapper, '新建预入院').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('登记并进入等待队列')

    const dialog = wrapper.find('.test-dialog')
    const selects = dialog.findAll('select')
    await selects[1].setValue('WARD_1')
    await flushPromises()
    const refreshedSelects = wrapper.find('.test-dialog').findAll('select')
    const bedOptions = refreshedSelects[3].findAll('option').map((option) => option.attributes('value'))
    expect(bedOptions).toEqual(['BED_M'])
    await refreshedSelects[3].setValue('BED_M')
    await flushPromises()
    expect(wrapper.text()).toContain('登记并预留床位')
    await wrapper.find('.test-dialog input[placeholder="例如 CASE_..."]').setValue('CASE_1')
    await wrapper.find('.test-dialog input[placeholder="例如 胸闷气促待查"]').setValue('胸闷待查')

    api.listPreAdmissions.mockResolvedValue({
      pre_admissions: [{ pre_admission_no: 'PRE_1', case_no: 'CASE_1', patient_id: 'P10001', status: 'RESERVED', version: 1, preferred_ward_id: 'WARD_1', preferred_bed_id: 'BED_M', reserved_bed_id: 'BED_M', admission_reason: '胸闷待查' }]
    })
    await findButton(wrapper, '登记并预留床位').trigger('click')
    await flushPromises()

    expect(api.getCase).toHaveBeenCalledWith('CASE_1')
    expect(api.createPreAdmission).toHaveBeenCalledTimes(1)
    expect(api.createPreAdmission.mock.calls[0][0]).toMatchObject({
      case_no: 'CASE_1',
      ward_id: 'WARD_1',
      department: '呼吸内科',
      bed_id: 'BED_M',
      admission_reason: '胸闷待查',
      source: 'OUTPATIENT',
      priority: 'NORMAL'
    })
    expect(api.updateCase.mock.calls[0][1]).toMatchObject({
      changed_fields: ['gender'],
      field_states: { gender: 'AVAILABLE' }
    })
    expect(api.updateCase.mock.invocationCallOrder[0]).toBeLessThan(
      api.createPreAdmission.mock.invocationCallOrder[0]
    )

    api.getCase.mockResolvedValue({
      inpatient_case: { ...caseData, version: 5, profile: { ...caseData.profile, gender: 'MALE' } }
    })
    await findButton(wrapper, '确认入院').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('确认正式入院')
    await wrapper.find('input[placeholder="例如 发热 2 天"]').setValue('发热 2 天')
    await wrapper.find('input[placeholder="例如 发热待查"]').setValue('发热待查')
    const admitButton = wrapper.findAll('button').filter((button) => button.text().trim() === '确认入院').pop()
    await admitButton.trigger('click')
    await flushPromises()
    expect(api.admitPreAdmission).toHaveBeenCalledTimes(1)
    expect(api.admitPreAdmission.mock.calls[0][0]).toBe('PRE_1')
    expect(api.admitPreAdmission.mock.calls[0][1]).toMatchObject({
      attending_doctor_id: 'DOC_001',
      expected_version: 1
    })
    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_NEW' },
      query: { from: 'admissions' }
    })
    mockRoute.query = {}
  }, 30000)

  it('办理转床前把病案中文性别规范化为英文枚举，并按性别过滤床位', async () => {
    const wrapper = mountWithStubs(EncounterWorkspace, { encounterNo: 'ENC_1' })
    await flushPromises()

    await findButton(wrapper, '转床').trigger('click')
    await flushPromises()

    const selects = wrapper.findAll('.test-dialog select')
    const bedValues = selects[1].findAll('option').map((option) => option.attributes('value'))
    expect(bedValues).toEqual(['BED_M'])
    await selects[1].setValue('BED_M')
    await wrapper.find('.test-dialog input.test-input').setValue('调整床位')
    await findButton(wrapper, '确认转床').trigger('click')
    await flushPromises()

    expect(api.updateCase).toHaveBeenCalledTimes(1)
    const [caseNo, payload] = api.updateCase.mock.calls[0]
    expect(caseNo).toBe('CASE_1')
    expect(payload.changed_fields).toEqual(['gender'])
    expect(payload.profile.gender).toBe('MALE')
    expect(api.transferEncounterBed).toHaveBeenCalledTimes(1)
    expect(api.transferEncounterBed).toHaveBeenCalledWith('ENC_1', {
      bed_id: 'BED_M',
      reason: '调整床位',
      expected_version: 1
    })
    expect(api.updateCase.mock.invocationCallOrder[0]).toBeLessThan(
      api.transferEncounterBed.mock.invocationCallOrder[0]
    )
  }, 30000)

  it('预入院预留床位按目标预入院的病案性别过滤可选床位', async () => {
    mockRoute.query = {}
    api.listPreAdmissions.mockResolvedValue({
      pre_admissions: [
        {
          pre_admission_no: 'PRE_WAIT',
          case_no: 'CASE_1',
          patient_id: 'P10001',
          status: 'WAITING',
          version: 1,
          preferred_ward_id: 'WARD_1',
          admission_reason: '待入院'
        }
      ]
    })
    const wrapper = mountWithStubs(PreAdmissionView, {})
    await flushPromises()

    await findButton(wrapper, '预留床位').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('预留床位')
    const dialog = wrapper.find('.test-dialog')
    const bedSelect = dialog.findAll('select').find((select) =>
      select.findAll('option').some((option) => option.attributes('value') === 'BED_M')
    )
    expect(bedSelect).toBeTruthy()
    const bedOptions = bedSelect.findAll('option').map((option) => option.attributes('value'))
    expect(bedOptions).toEqual(['BED_M'])
    expect(bedOptions).not.toContain('BED_F')
    expect(api.getCase).toHaveBeenCalledWith('CASE_1')
    wrapper.unmount()
  }, 30000)
})
