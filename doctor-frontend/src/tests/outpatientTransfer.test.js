import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'

const { route, push } = vi.hoisted(() => ({
  route: { path: '/outpatient/ENC_1', params: { id: 'ENC_1' }, query: {} },
  push: vi.fn(),
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push }),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}))
vi.mock('../api/online', async (importOriginal) => ({
  ...(await importOriginal()),
  gateway: vi.fn(),
}))
vi.mock('@/api/caseAssistant', async (importOriginal) => ({
  ...(await importOriginal()),
  listWards: vi.fn(),
  listBeds: vi.fn(),
  listPreAdmissions: vi.fn(),
  getCase: vi.fn(),
  createPreAdmission: vi.fn(),
}))

import { gateway } from '../api/online'
import { createPreAdmission, getCase, listBeds, listPreAdmissions, listWards } from '@/api/caseAssistant'
import OutpatientTransferDialog from '@/components/OutpatientTransferDialog.vue'
import Visit from '../views/doctor/OutpatientVisit.vue'

const completedVisit = {
  patient_id: 'P1',
  encounter_id: 'ENC_1',
  version: 2,
  status: 'COMPLETED',
  department: '呼吸内科',
  doctor_name: '演示医生',
  chief_complaint: '咳嗽三天',
  diagnosis: '社区获得性肺炎',
  treatment: '收住院治疗',
  triage_summary: '来自导诊的摘要',
}
let wrapper

function findButton(root, text) {
  const button = root.findAll('button').find((item) => item.text().trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
}

async function mountVisit(visit = completedVisit) {
  gateway.mockReset()
  gateway.mockResolvedValueOnce(visit)
  wrapper = mount(Visit, {
    global: {
      plugins: [ElementPlus],
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        OutpatientExams: true,
        PatientPrevisit: true,
      },
    },
  })
  await flushPromises()
  await flushPromises()
}

beforeEach(() => {
  route.params = { id: 'ENC_1' }
  route.query = {}
  push.mockReset()
  listWards.mockReset()
  listBeds.mockReset()
  listPreAdmissions.mockReset()
  getCase.mockReset()
  createPreAdmission.mockReset()
  listPreAdmissions.mockResolvedValue({ pre_admissions: [] })
  listBeds.mockResolvedValue({ beds: [] })
  getCase.mockResolvedValue({
    inpatient_case: {
      case_no: 'CASE_9',
      patient_id: 'P1',
      version: 1,
      profile: { patient_id: 'P1', display_name: '张三' },
    },
  })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.restoreAllMocks()
})

describe('门诊转住院', () => {
  it('仅在已签署门诊病历展示转住院入口', async () => {
    gateway.mockReset()
    gateway
      .mockResolvedValueOnce({ ...completedVisit, status: 'IN_PROGRESS', version: 1 })
      .mockResolvedValueOnce({ record: { patient_id: 'P1', gender: '男' } })
    wrapper = mount(Visit, {
      global: {
        plugins: [ElementPlus],
        stubs: {
          RouterLink: { template: '<a><slot /></a>' },
          OutpatientExams: true,
          PatientPrevisit: true,
        },
      },
    })
    await flushPromises()
    expect(wrapper.findAll('button').some((item) => item.text().trim() === '转住院')).toBe(false)
    wrapper.unmount()

    await mountVisit()
    expect(findButton(wrapper, '转住院').exists()).toBe(true)
  })

  it('校验必填项后提交门诊来源预入院，并支持跳转住院管理待入院列表', async () => {
    listWards.mockResolvedValue({
      wards: [
        { ward_id: 'WARD_1', name: '呼吸病区', department: '呼吸内科', enabled: true },
        { ward_id: 'WARD_2', name: '停用病区', department: '心内科', enabled: false },
      ],
    })
    createPreAdmission.mockResolvedValue({
      pre_admission: {
        pre_admission_no: 'PRE_9',
        case_no: 'CASE_9',
        patient_id: 'P1',
        status: 'WAITING',
        source: 'OUTPATIENT',
        source_encounter_id: 'ENC_1',
        version: 1,
      },
    })
    await mountVisit()
    await findButton(wrapper, '转住院').trigger('click')
    await flushPromises()

    const dialog = wrapper.findComponent(OutpatientTransferDialog)
    expect(dialog.exists()).toBe(true)
    expect(listWards).toHaveBeenCalledWith({ limit: 100 })
    expect(dialog.vm.enabledWards.map((ward) => ward.ward_id)).toEqual(['WARD_1'])
    expect(dialog.vm.form.department).toBe('呼吸内科')
    expect(dialog.vm.form.admission_reason).toBe('社区获得性肺炎')
    expect(dialog.vm.form.preliminary_diagnosis).toBe('社区获得性肺炎')

    await findButton(wrapper, '确认转住院').trigger('click')
    await flushPromises()
    expect(createPreAdmission).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('请选择目标病区')

    dialog.vm.form.ward_id = 'WARD_1'
    dialog.vm.onWardChange('WARD_1')
    await flushPromises()
    await findButton(wrapper, '确认转住院').trigger('click')
    await flushPromises()

    expect(createPreAdmission).toHaveBeenCalledTimes(1)
    const [payload, options] = createPreAdmission.mock.calls[0]
    expect(payload).toEqual({
      source: 'OUTPATIENT',
      source_encounter_id: 'ENC_1',
      department: '呼吸内科',
      ward_id: 'WARD_1',
      admission_reason: '社区获得性肺炎',
      preliminary_diagnosis: '社区获得性肺炎',
      expected_admitted_at_ms: 0,
      priority: 'NORMAL',
      attention: undefined,
    })
    expect(payload).not.toHaveProperty('case_no')
    expect(options.requestId).toEqual(expect.any(String))

    expect(wrapper.text()).toContain('预入院登记成功')
    expect(wrapper.text()).toContain('PRE_9')
    expect(wrapper.text()).toContain('CASE_9')
    expect(wrapper.text()).toContain('等待床位')

    await findButton(wrapper, '前往住院管理').trigger('click')
    await flushPromises()
    expect(push).toHaveBeenCalledWith({
      path: '/inpatient',
      query: { tab: 'pending', patient_id: 'P1' },
    })
  })

  it('失败后保留输入并展示错误，重试相同内容复用请求编号', async () => {
    listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_1', name: '呼吸病区', department: '呼吸内科', enabled: true }],
    })
    createPreAdmission
      .mockRejectedValueOnce(new Error('暂时无法建立患者住院授权，请稍后重试'))
      .mockResolvedValueOnce({
        pre_admission: {
          pre_admission_no: 'PRE_10',
          case_no: 'CASE_10',
          patient_id: 'P1',
          status: 'WAITING',
          source: 'OUTPATIENT',
          source_encounter_id: 'ENC_1',
          version: 1,
        },
      })
    await mountVisit()
    await findButton(wrapper, '转住院').trigger('click')
    await flushPromises()

    const dialog = wrapper.findComponent(OutpatientTransferDialog)
    dialog.vm.form.ward_id = 'WARD_1'
    dialog.vm.onWardChange('WARD_1')
    await flushPromises()
    await findButton(wrapper, '确认转住院').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('暂时无法建立患者住院授权，请稍后重试')
    expect(wrapper.text()).not.toContain('预入院登记成功')
    expect(dialog.vm.form.admission_reason).toBe('社区获得性肺炎')

    await findButton(wrapper, '确认转住院').trigger('click')
    await flushPromises()
    expect(createPreAdmission).toHaveBeenCalledTimes(2)
    expect(createPreAdmission.mock.calls[1][1].requestId).toBe(
      createPreAdmission.mock.calls[0][1].requestId
    )
    expect(wrapper.text()).toContain('预入院登记成功')
  })

  it('已转住院的门诊就诊展示状态并隐藏转住院入口，可直接前往住院待入院列表', async () => {
    listPreAdmissions.mockResolvedValue({
      pre_admissions: [
        {
          pre_admission_no: 'PRE_ACTIVE',
          patient_id: 'P1',
          case_no: 'CASE_1',
          status: 'WAITING',
          source: 'OUTPATIENT',
          source_encounter_id: 'ENC_1',
        },
      ],
    })
    await mountVisit()

    expect(wrapper.text()).toContain('已转住院')
    expect(wrapper.text()).toContain('PRE_ACTIVE')
    expect(wrapper.text()).toContain('等待床位')
    expect(wrapper.findAll('button').some((item) => item.text().trim() === '转住院')).toBe(false)
    await findButton(wrapper, '查看住院').trigger('click')
    expect(push).toHaveBeenCalledWith({
      path: '/inpatient',
      query: { tab: 'pending', patient_id: 'P1' },
    })
  })

  it('已入院的转住院记录点击查看住院进入患者页', async () => {
    listPreAdmissions.mockResolvedValue({
      pre_admissions: [
        {
          pre_admission_no: 'PRE_ADMITTED',
          patient_id: 'P1',
          case_no: 'CASE_1',
          status: 'ADMITTED',
          encounter_no: 'ENC_IN_1',
          source: 'OUTPATIENT',
          source_encounter_id: 'ENC_1',
        },
      ],
    })
    await mountVisit()

    expect(wrapper.text()).toContain('住院号')
    expect(wrapper.text()).toContain('ENC_IN_1')
    await findButton(wrapper, '查看住院').trigger('click')
    expect(push).toHaveBeenCalledWith({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_IN_1' },
    })
  })

  it('已取消的历史转住院只作提示，允许重新办理转住院', async () => {
    listPreAdmissions.mockResolvedValue({
      pre_admissions: [
        {
          pre_admission_no: 'PRE_OLD',
          patient_id: 'P1',
          case_no: 'CASE_1',
          status: 'CANCELLED',
          source: 'OUTPATIENT',
          source_encounter_id: 'ENC_1',
        },
      ],
    })
    await mountVisit()

    expect(wrapper.text()).toContain('历史转住院记录')
    expect(wrapper.text()).toContain('已取消')
    expect(findButton(wrapper, '转住院').exists()).toBe(true)
  })

  it('选择空闲床位后提交 bed_id，成功展示已预留床位并可前往确认入院', async () => {
    listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_1', name: '呼吸病区', department: '呼吸内科', enabled: true }],
    })
    listBeds.mockResolvedValue({
      beds: [
        { bed_id: 'BED_1', ward_id: 'WARD_1', room_no: '301', bed_no: '1', status: 'AVAILABLE', allowed_gender: 'ANY' },
        { bed_id: 'BED_2', ward_id: 'WARD_1', room_no: '301', bed_no: '2', status: 'OCCUPIED', allowed_gender: 'ANY' },
      ],
    })
    createPreAdmission.mockResolvedValue({
      pre_admission: {
        pre_admission_no: 'PRE_11',
        case_no: 'CASE_11',
        patient_id: 'P1',
        status: 'RESERVED',
        reserved_bed_id: 'BED_1',
        source: 'OUTPATIENT',
        source_encounter_id: 'ENC_1',
        version: 1,
      },
    })
    await mountVisit()
    await findButton(wrapper, '转住院').trigger('click')
    await flushPromises()

    const dialog = wrapper.findComponent(OutpatientTransferDialog)
    dialog.vm.form.ward_id = 'WARD_1'
    dialog.vm.onWardChange('WARD_1')
    await flushPromises()
    expect(listBeds).toHaveBeenCalledWith({ ward_id: 'WARD_1', status: 'AVAILABLE', limit: 100 })
    expect(dialog.vm.availableBeds.map((bed) => bed.bed_id)).toEqual(['BED_1'])

    dialog.vm.form.bed_id = 'BED_1'
    await findButton(wrapper, '确认转住院').trigger('click')
    await flushPromises()

    expect(createPreAdmission.mock.calls[0][0]).toMatchObject({ bed_id: 'BED_1' })
    expect(wrapper.text()).toContain('已预留床位')
    expect(wrapper.text()).toContain('301 房 1 床')
    await findButton(wrapper, '前往确认入院').trigger('click')
    expect(push).toHaveBeenCalledWith({
      path: '/inpatient',
      query: { tab: 'pending', patient_id: 'P1' },
    })
  })

  it('从门诊列表带 transfer=1 进入时自动打开发起转住院弹窗', async () => {
    route.query = { transfer: '1' }
    listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_1', name: '呼吸病区', department: '呼吸内科', enabled: true }],
    })
    await mountVisit()

    expect(wrapper.findComponent(OutpatientTransferDialog).props('modelValue')).toBe(true)
    expect(listWards).toHaveBeenCalledWith({ limit: 100 })
  })

  it('转住院状态读取失败时不阻塞门诊病历查看与转住院入口', async () => {
    listPreAdmissions.mockRejectedValue(new Error('network down'))
    await mountVisit()

    expect(wrapper.text()).not.toContain('已转住院')
    expect(findButton(wrapper, '转住院').exists()).toBe(true)
    expect(findButton(wrapper, '转住院').attributes('disabled')).toBeUndefined()
  })

  it('转住院登记成功后可打开导入门诊/健康档案资料弹窗', async () => {
    listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_1', name: '呼吸病区', department: '呼吸内科', enabled: true }],
    })
    createPreAdmission.mockResolvedValue({
      pre_admission: {
        pre_admission_no: 'PRE_12',
        case_no: 'CASE_9',
        patient_id: 'P1',
        status: 'WAITING',
        source: 'OUTPATIENT',
        source_encounter_id: 'ENC_1',
        version: 1,
      },
    })
    await mountVisit()
    await findButton(wrapper, '转住院').trigger('click')
    await flushPromises()
    const dialog = wrapper.findComponent(OutpatientTransferDialog)
    dialog.vm.form.ward_id = 'WARD_1'
    dialog.vm.onWardChange('WARD_1')
    await flushPromises()
    await findButton(wrapper, '确认转住院').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('把门诊病历与健康档案带入住院病案')

    await findButton(wrapper, '导入门诊/健康档案资料').trigger('click')
    await flushPromises()
    expect(getCase).toHaveBeenCalledWith('CASE_9')
    expect(document.body.textContent).toContain('从健康档案导入')
  })
})
