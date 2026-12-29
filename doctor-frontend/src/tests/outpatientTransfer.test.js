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
  createPreAdmission: vi.fn(),
}))

import { gateway } from '../api/online'
import { createPreAdmission, listWards } from '@/api/caseAssistant'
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
}

beforeEach(() => {
  route.params = { id: 'ENC_1' }
  route.query = {}
  push.mockReset()
  listWards.mockReset()
  createPreAdmission.mockReset()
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
})
