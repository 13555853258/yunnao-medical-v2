import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElTooltip } from 'element-plus'

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/inpatient'
import { doctorProfileKey, doctorProfileTokenKey, doctorTokenKey } from '@/api/caseAssistantGateway'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import EncounterClinical from '@/views/case-assistant/components/EncounterClinical.vue'
import ClinicalRecordsPanel from '@/views/case-assistant/components/ClinicalRecordsPanel.vue'
import ClinicalSpecialtyPanel from '@/views/case-assistant/components/ClinicalSpecialtyPanel.vue'
import ClinicalConsultationPanel from '@/views/case-assistant/components/ClinicalConsultationPanel.vue'
import ClinicalMdtPanel from '@/views/case-assistant/components/ClinicalMdtPanel.vue'
import ClinicalObservationsPanel from '@/views/case-assistant/components/ClinicalObservationsPanel.vue'
import ClinicalResultsPanel from '@/views/case-assistant/components/ClinicalResultsPanel.vue'
import ClinicalRiskScalePanel from '@/views/case-assistant/components/ClinicalRiskScalePanel.vue'
import ClinicalFluidEwsPanel from '@/views/case-assistant/components/ClinicalFluidEwsPanel.vue'
import ClinicalCareDevicesPanel from '@/views/case-assistant/components/ClinicalCareDevicesPanel.vue'
import ClinicalGovernancePanel from '@/views/case-assistant/components/ClinicalGovernancePanel.vue'
import ClinicalCpoePanel from '@/views/case-assistant/components/ClinicalCpoePanel.vue'
import ClinicalMedReconPanel from '@/views/case-assistant/components/ClinicalMedReconPanel.vue'
import ClinicalOrderSetPanel from '@/views/case-assistant/components/ClinicalOrderSetPanel.vue'
import ClinicalRescuePanel from '@/views/case-assistant/components/ClinicalRescuePanel.vue'
import ClinicalSurgeryPanel from '@/views/case-assistant/components/ClinicalSurgeryPanel.vue'
import ClinicalSurgerySafetyPanel from '@/views/case-assistant/components/ClinicalSurgerySafetyPanel.vue'
import ClinicalTransfusionPanel from '@/views/case-assistant/components/ClinicalTransfusionPanel.vue'
import ClinicalTransfusionSafetyPanel from '@/views/case-assistant/components/ClinicalTransfusionSafetyPanel.vue'
import ClinicalVerbalOrderPanel from '@/views/case-assistant/components/ClinicalVerbalOrderPanel.vue'
import PreAdmissionCreateDialog from '@/views/case-assistant/components/PreAdmissionCreateDialog.vue'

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

function mountWithElement(component, props = {}, options = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(component, {
    props,
    global: {
      plugins: [pinia, ElementPlus],
      stubs: options.stubs || {}
    }
  })
}

describe('临床页签与面板帮助提示收拢', () => {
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
    api.listDoctorRecords.mockResolvedValue({ records: [] })
    api.listDoctorCareDevices.mockResolvedValue({ devices: [] })
    api.listDoctorClinicalResults.mockResolvedValue({ results: [] })
    api.listDoctorObservations.mockResolvedValue({ observations: [] })
    api.listInpatientNursingLevels.mockResolvedValue({ levels: [] })
    sessionStorage.clear()
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_001', name: '张文远' }))
    setActivePinia(createPinia())
    useCaseAssistantStore().restoreDoctor()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('EncounterClinical 页签说明融合到页签栏右侧，不再渲染独立说明行且提示可交互', async () => {
    const wrapper = mountWithElement(EncounterClinical, { encounter }, {
      stubs: {
        ClinicalRecordsPanel: true,
        ClinicalObservationsPanel: true,
        ClinicalResultsPanel: true,
        ClinicalSpecialtyPanel: true,
        ClinicalRiskScalePanel: true,
        ClinicalFluidEwsPanel: true,
        ClinicalCareDevicesPanel: true,
        ClinicalCarePlanPanel: true,
        ClinicalGovernancePanel: true
      }
    })
    await flushPromises()
    expect(wrapper.find('.clinical-help-row').exists()).toBe(false)

    const outerHelp = wrapper.find('.ca-tabs-with-help > .ca-help-abs')
    expect(outerHelp.exists()).toBe(true)
    expect(outerHelp.find('.ca-help-btn').text()).toBe('?')
    expect(outerHelp.find('.ca-sr-only').text()).toContain('在这里完成日常医嘱与临床记录、观察与生命体征')
    const tooltip = outerHelp.findComponent(ElTooltip)
    expect(tooltip.exists()).toBe(true)
    expect(tooltip.props('visible')).toBe(false)
    await outerHelp.trigger('mouseenter')
    expect(tooltip.props('visible')).toBe(true)
    await outerHelp.trigger('mouseleave')
    expect(tooltip.props('visible')).toBe(false)
    await outerHelp.find('.ca-help-btn').trigger('click')
    expect(tooltip.props('visible')).toBe(true)
    await outerHelp.find('.ca-help-btn').trigger('keydown', { key: 'Escape' })
    expect(tooltip.props('visible')).toBe(false)

    const moreTab = wrapper.findAll('.el-tabs__item').find((item) => item.text().trim() === '更多临床流程')
    expect(moreTab).toBeTruthy()
    await moreTab.trigger('click')
    await flushPromises()
    const helps = wrapper.findAll('.ca-tabs-with-help > .ca-help-abs')
    expect(helps.length).toBeGreaterThanOrEqual(2)
    const innerHelp = helps.find((item) => item.find('.ca-sr-only').text().includes('专科流程与低频辅助能力'))
    expect(innerHelp).toBeTruthy()
    expect(innerHelp.find('.ca-help-btn').exists()).toBe(true)
    expect(wrapper.find('.clinical-help-row').exists()).toBe(false)
    wrapper.unmount()
  })

  it('临床专科主面板顶部静态 .ca-hint 收进页签栏问号提示', async () => {
    const wrapper = mountWithElement(ClinicalSpecialtyPanel, { encounter })
    await flushPromises()
    expect(wrapper.find('.ca-hint').exists()).toBe(false)
    const help = wrapper.find('.ca-tabs-with-help > .ca-help-abs')
    expect(help.exists()).toBe(true)
    expect(help.find('.ca-help-btn').exists()).toBe(true)
    expect(help.find('.ca-sr-only').text()).toContain('专科流程覆盖院内会诊、多学科讨论（MDT）')
    wrapper.unmount()
  })

  it('重点临床面板不再常驻静态 .ca-hint，说明保留在问号提示的 sr-only 文本中', async () => {
    const cases = [
      [ClinicalRecordsPanel, '医嘱、药品医嘱、通用临床申请'],
      [ClinicalConsultationPanel, '发起会诊后可指派会诊医生'],
      [ClinicalMdtPanel, '多学科讨论（MDT）创建后进入进行中状态'],
      [ClinicalObservationsPanel, '记录生命体征、护理评估、出入量与病情观察'],
      [ClinicalResultsPanel, '临床结果由检验、影像、病理等科室发布'],
      [ClinicalRiskScalePanel, '选择量表并填写各条目分值'],
      [ClinicalFluidEwsPanel, '出入量按北京时间自然日汇总'],
      [ClinicalCareDevicesPanel, '约束具与各类管路请在此登记和复核'],
      [ClinicalGovernancePanel, '死亡、转院或自动离院请通过终末离院办理'],
      [ClinicalCpoePanel, '便捷医嘱入口包括口头/代录药品医嘱'],
      [ClinicalMedReconPanel, '用药重整先保存为草稿'],
      [ClinicalOrderSetPanel, '选择或填写已发布模板编号后应用到当前住院'],
      [ClinicalRescuePanel, '抢救记录启动后进入进行中状态'],
      [ClinicalSurgeryPanel, '手术申请可依次办理排期、加台、术前准备'],
      [ClinicalSurgerySafetyPanel, '手术安全核查需绑定到具体手术申请'],
      [ClinicalTransfusionPanel, '输血申请可依次办理配血、发血'],
      [ClinicalTransfusionSafetyPanel, '输血核对仅可绑定已发血且已填写血袋编号的输血申请'],
      [ClinicalVerbalOrderPanel, '口头或代录药品医嘱提交后状态为待确认']
    ]

    for (const [component, expectedText] of cases) {
      const wrapper = mountWithElement(component, { encounter })
      await flushPromises()
      expect(wrapper.find('.ca-hint').exists(), `${component.__name || component.name} 不应有静态 .ca-hint`).toBe(false)
      expect(wrapper.find('.ca-help-btn').exists(), `${component.__name || component.name} 应渲染问号帮助按钮`).toBe(true)
      expect(wrapper.findAll('.ca-sr-only').some((el) => el.text().includes(expectedText))).toBe(true)
      wrapper.unmount()
    }
  })

  it('弹窗静态说明收进默认插槽内的紧凑 CaHelpTip，DialogStub 下仍可读到 sr-only 原文', async () => {
    const DialogStub = {
      props: ['modelValue'],
      template: '<div v-if="modelValue" class="test-dialog"><slot /><slot name="footer" /></div>'
    }
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(PreAdmissionCreateDialog, {
      props: {
        modelValue: true,
        form: {
          case_no: '',
          source: 'OUTPATIENT',
          ward_id: '',
          department: '',
          priority: 'NORMAL',
          bed_id: '',
          admission_reason: '',
          preliminary_diagnosis: '',
          expected_admitted_at: null,
          reservation_expires_at: null,
          attention: ''
        },
        wards: [],
        beds: [],
        patientGender: 'MALE',
        creating: false,
        error: ''
      },
      global: {
        plugins: [pinia, ElementPlus],
        stubs: { ElDialog: DialogStub }
      }
    })
    const dialog = wrapper.find('.test-dialog')
    expect(dialog.exists()).toBe(true)
    expect(dialog.find('.ca-dialog-tip').exists()).toBe(false)
    expect(dialog.find('.ca-dialog-help-row .ca-help-btn').exists()).toBe(true)
    expect(dialog.text()).toContain('正式入院前需先登记预入院')
    wrapper.unmount()
  })

  it('动态结果提示仍直接可见：风险量表评估结果与 MDT 共同意见保留 .ca-hint', async () => {
    api.calculateDoctorRiskScale.mockResolvedValue({
      observation: { observation_id: 'OBS_NEW' },
      total_score: 7,
      risk_level: 'HIGH',
      task_ids: ['NTASK_1']
    })
    const scale = mountWithElement(ClinicalRiskScalePanel, { encounter })
    await flushPromises()
    const row = scale.findAll('.rs-answer-row')[0]
    const inputs = row.findAll('input')
    await inputs[0].setValue('sensory_perception')
    await inputs[1].setValue('3')
    await scale.findAll('button').find((button) => button.text().trim() === '提交量表评估').trigger('click')
    await flushPromises()
    const result = scale.find('.ca-hint[role="status"]')
    expect(result.exists()).toBe(true)
    expect(result.text()).toContain('评估结果：')
    expect(result.text()).toContain('高风险')
    scale.unmount()

    api.listDoctorRecords.mockResolvedValue({
      records: [
        {
          record_id: 'MDT_CLOSED',
          resource_type: 'MDT',
          business_no: 'MDT_BIZ',
          status: 'CLOSED',
          version: 3,
          data_json: JSON.stringify({
            team_name: '呼吸 MDT',
            member_ids: ['DOC_001', 'DOC_002'],
            purpose: '明确方案',
            patient_summary: '肺部占位',
            planned_at_ms: 1700000000000,
            opinions: [
              { opinion_id: 'OP1', author_id: 'DOC_001', opinion: '建议手术', recommendation: '评估', recorded_at_ms: 1700000000000 },
              { opinion_id: 'OP2', author_id: 'DOC_002', opinion: '同意', recommendation: '完善检查', recorded_at_ms: 1700000001000 }
            ],
            common_opinion: '建议多学科评估后手术',
            closed_at_ms: 1700000002000,
            closed_by: 'DOC_001'
          })
        }
      ]
    })
    const mdt = mountWithElement(ClinicalMdtPanel, { encounter })
    await flushPromises()
    const expand = mdt.find('.el-table__expand-icon')
    expect(expand.exists()).toBe(true)
    await expand.trigger('click')
    await flushPromises()
    const opinion = mdt.find('.ca-hint')
    expect(opinion.exists()).toBe(true)
    expect(opinion.text()).toContain('建议多学科评估后手术')
    mdt.unmount()
  })
})
