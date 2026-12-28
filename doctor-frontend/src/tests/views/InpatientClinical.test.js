import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage, ElSelect } from 'element-plus'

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
import ClinicalRecordsPanel from '@/views/case-assistant/components/ClinicalRecordsPanel.vue'
import ClinicalObservationsPanel from '@/views/case-assistant/components/ClinicalObservationsPanel.vue'
import ClinicalFluidEwsPanel from '@/views/case-assistant/components/ClinicalFluidEwsPanel.vue'
import ClinicalCareDevicesPanel from '@/views/case-assistant/components/ClinicalCareDevicesPanel.vue'
import ClinicalGovernancePanel from '@/views/case-assistant/components/ClinicalGovernancePanel.vue'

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

function mountComponent(component, props = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(component, {
    props,
    global: { plugins: [pinia, ElementPlus] }
  })
}

function findButton(root, text) {
  return root.findAll('button').find((button) => button.text().trim() === text)
}

function findDialog(root, keyword) {
  const dialog = root.findAll('.el-dialog').find((item) => item.text().includes(keyword))
  if (!dialog) throw new Error(`找不到弹窗：${keyword}`)
  return dialog
}

function findFormInput(root, label) {
  const item = root.findAll('.el-form-item').find((formItem) => {
    const labelEl = formItem.find('.el-form-item__label')
    return labelEl.exists() && labelEl.text().trim() === label
  })
  if (!item) throw new Error(`找不到表单项：${label}`)
  const field = item.find('input, textarea')
  if (!field.exists()) throw new Error(`表单项没有输入控件：${label}`)
  return field
}

describe('住院临床工作台增强', () => {
  beforeAll(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
  })

  beforeEach(async () => {
    Object.values(api).forEach((fn) => fn?.mockReset?.())
    ElMessage.success.mockClear()
    ElMessage.warning.mockClear()
    ElMessage.error.mockClear()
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

  it('临床记录：创建医嘱后按状态机执行 START 转换', async () => {
    const created = {
      record_id: 'IREC_1',
      resource_type: 'ORDER',
      business_no: 'ORD_1',
      status: 'SUBMITTED',
      version: 1,
      priority: 'NORMAL',
      data_json: '{"content":"低盐低脂饮食"}',
      effective_at_ms: 1700000000000,
      updated_at_ms: 1700000000000
    }
    let createdFlag = false
    api.listDoctorRecords.mockImplementation(async () => ({ records: createdFlag ? [created] : [] }))
    api.createDoctorRecord.mockImplementation(async () => {
      createdFlag = true
      return { record: created }
    })
    api.transitionDoctorRecord.mockResolvedValue({ record: { ...created, status: 'EXECUTING', version: 2 } })

    const wrapper = mountComponent(ClinicalRecordsPanel, { encounter })
    await flushPromises()
    expect(api.listDoctorRecords).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      resource_type: undefined,
      status: undefined,
      limit: 20,
      offset: 0
    })
    expect(wrapper.text()).toContain('暂无住院临床记录')

    await findButton(wrapper, '新建记录').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '新建住院临床记录')
    await findFormInput(createDialog, '医嘱内容（必填）').setValue('低盐低脂饮食')
    await findButton(createDialog, '创建医嘱').trigger('click')
    await flushPromises()

    expect(api.createDoctorRecord).toHaveBeenCalledTimes(1)
    expect(api.createDoctorRecord.mock.calls[0][0]).toMatchObject({
      resource_type: 'ORDER',
      encounter_no: 'ENC_1',
      priority: 'NORMAL',
      effective_at_ms: 0
    })
    expect(api.createDoctorRecord.mock.calls[0][0].business_no).toMatch(/^ORD_/)
    expect(JSON.parse(api.createDoctorRecord.mock.calls[0][0].data_json)).toMatchObject({
      order_kind: 'LONG_TERM',
      content: '低盐低脂饮食',
      summary: '低盐低脂饮食'
    })

    expect(wrapper.text()).toContain('低盐低脂饮食')
    await findButton(wrapper, '状态转换').trigger('click')
    await flushPromises()
    const transDialog = findDialog(wrapper, '临床记录状态转换')
    await findFormInput(transDialog, '操作原因（必填）').setValue('开始执行医嘱')
    await findButton(transDialog, '确认执行').trigger('click')
    await flushPromises()

    expect(api.transitionDoctorRecord).toHaveBeenCalledTimes(1)
    expect(api.transitionDoctorRecord).toHaveBeenCalledWith('IREC_1', {
      action: 'START',
      expected_version: 1,
      reason: '开始执行医嘱',
      effective_at_ms: 0
    })
  }, 30000)

  it('临床观察：记录体温时按数值提交并保留服务端异常判定', async () => {
    api.listDoctorObservations.mockResolvedValue({
      observations: [{
        observation_id: 'OBS_1',
        category: 'VITAL_SIGNS',
        code: 'TEMPERATURE_C',
        numeric_value: 38.6,
        has_numeric_value: true,
        unit: '℃',
        measured_at_ms: 1700000000000,
        recorded_at_ms: 1700000001000,
        abnormal: true,
        risk_level: 'MODERATE',
        data_json: '{"note":"畏寒"}',
        recorded_by: 'DOC_001'
      }]
    })
    api.recordDoctorObservation.mockResolvedValue({ observation: { observation_id: 'OBS_2' } })

    const wrapper = mountComponent(ClinicalObservationsPanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('38.6 ℃')
    expect(wrapper.text()).toContain('异常')

    await findButton(wrapper, '记录观察 / 生命体征').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '记录观察 / 生命体征')
    expect(dialog.text()).not.toContain('风险等级（必填）')
    expect(dialog.text()).not.toContain('人工标记异常')
    expect(dialog.findAll('.el-checkbox').length).toBe(0)
    expect(dialog.text()).toContain('异常与风险等级由服务端按指标数值阈值自动判定')
    await findFormInput(dialog, '数值（有数值结果时填写）').setValue('39.1')
    await findFormInput(dialog, '观察说明（可选）').setValue('高热')
    await findButton(dialog, '保存观察记录').trigger('click')
    await flushPromises()

    expect(api.recordDoctorObservation).toHaveBeenCalledTimes(1)
    const payload = api.recordDoctorObservation.mock.calls[0][0]
    expect(payload).toMatchObject({
      encounter_no: 'ENC_1',
      category: 'VITAL_SIGNS',
      code: 'TEMPERATURE_C',
      numeric_value: 39.1,
      has_numeric_value: true,
      unit: '℃',
      abnormal: false,
      risk_level: 'NONE'
    })
    expect(payload.measured_at_ms).toBeGreaterThan(0)
    expect(JSON.parse(payload.data_json)).toEqual({ note: '高热', source: 'DOCTOR' })
  })

  it('观察分类与指标代码联动不静默改写分类，也不跨分类同步单位', async () => {
    api.listDoctorObservations.mockResolvedValue({ observations: [] })
    api.recordDoctorObservation.mockResolvedValue({ observation: { observation_id: 'OBS_3' } })

    const wrapper = mountComponent(ClinicalObservationsPanel, { encounter })
    await flushPromises()
    await findButton(wrapper, '记录观察 / 生命体征').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '记录观察 / 生命体征')
    const selects = dialog.findAllComponents(ElSelect)
    expect(selects.length).toBe(2)
    const categorySelect = selects[0]
    const codeSelect = selects[1]

    // 同一分类内选择常用指标时同步单位
    codeSelect.vm.$emit('update:modelValue', 'HEART_RATE')
    codeSelect.vm.$emit('change', 'HEART_RATE')
    await flushPromises()
    expect(categorySelect.props('modelValue')).toBe('VITAL_SIGNS')
    expect(findFormInput(dialog, '单位').element.value).toBe('次/分')

    // 主动切换到无建议项的 ASSESSMENT 分类
    categorySelect.vm.$emit('update:modelValue', 'ASSESSMENT')
    categorySelect.vm.$emit('change', 'ASSESSMENT')
    await flushPromises()
    expect(codeSelect.props('modelValue')).toBe('')
    expect(findFormInput(dialog, '单位').element.value).toBe('')

    // 输入常用生命体征代码不得把分类改回 VITAL_SIGNS，也不应同步其他分类建议的单位
    codeSelect.vm.$emit('update:modelValue', 'TEMPERATURE_C')
    codeSelect.vm.$emit('change', 'TEMPERATURE_C')
    await flushPromises()
    expect(categorySelect.props('modelValue')).toBe('ASSESSMENT')
    expect(findFormInput(dialog, '单位').element.value).toBe('')
    await findFormInput(dialog, '数值（有数值结果时填写）').setValue('2')
    await findButton(dialog, '保存观察记录').trigger('click')
    await flushPromises()

    expect(api.recordDoctorObservation).toHaveBeenCalledTimes(1)
    const payload = api.recordDoctorObservation.mock.calls[0][0]
    expect(payload).toMatchObject({
      category: 'ASSESSMENT',
      code: 'TEMPERATURE_C',
      abnormal: false,
      risk_level: 'NONE'
    })
    expect(payload.unit).toBeUndefined()
    wrapper.unmount()
  })

  it('出入量与早期预警评分：服务端汇总与升级任务可见', async () => {
    api.getDoctorFluidBalance.mockResolvedValue({
      intake_ml: 2000,
      output_ml: 1500,
      balance_ml: 500,
      entry_count: 3,
      daily_json: '{"2026-12-27":{"intake_ml":2000,"output_ml":1500,"balance_ml":500}}'
    })
    api.calculateDoctorEarlyWarningScore.mockResolvedValue({
      total_score: 5,
      risk_level: 'HIGH',
      components_json: '{"temperature":2,"heart_rate":1}',
      task_id: 'NTASK_EWS_1'
    })

    const wrapper = mountComponent(ClinicalFluidEwsPanel, { encounter })
    await flushPromises()
    expect(api.getDoctorFluidBalance).toHaveBeenCalledWith(expect.objectContaining({
      encounter_no: 'ENC_1',
      from_ms: expect.any(Number),
      to_ms: expect.any(Number)
    }))
    expect(wrapper.text()).toContain('总入量2000 ml')
    expect(wrapper.text()).toContain('净平衡500 ml')
    expect(wrapper.text()).toContain('2026-12-27')

    await findButton(wrapper, '计算早期预警评分').trigger('click')
    await flushPromises()
    expect(api.calculateDoctorEarlyWarningScore).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      at_ms: expect.any(Number)
    })
    expect(wrapper.text()).toContain('总分 5')
    expect(wrapper.text()).toContain('高风险')
    expect(wrapper.text()).toContain('NTASK_EWS_1')
  })

  it('约束与管路：登记设备并执行每日复核', async () => {
    const device = {
      device_id: 'DEV_1',
      encounter_no: 'ENC_1',
      device_type: 'CVC',
      device_identifier: '右颈内 CVC',
      status: 'ACTIVE',
      version: 1,
      placed_at_ms: 1700000000000,
      review_due_at_ms: 1700086400000
    }
    api.listDoctorCareDevices.mockResolvedValue({ devices: [device] })
    api.placeDoctorCareDevice.mockResolvedValue({ device, task_id: 'NTASK_DEV_1' })
    api.reviewDoctorCareDevice.mockResolvedValue({ device: { ...device, version: 2 }, task_id: 'NTASK_DEV_2' })

    const wrapper = mountComponent(ClinicalCareDevicesPanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('右颈内 CVC')

    await findButton(wrapper, '登记护理设备').trigger('click')
    await flushPromises()
    const placeDialog = findDialog(wrapper, '登记约束 / 管路设备')
    await findFormInput(placeDialog, '设备标识（必填，如导管位置/编号）').setValue('右锁骨下 CVC')
    await findButton(placeDialog, '确认登记').trigger('click')
    await flushPromises()
    expect(api.placeDoctorCareDevice).toHaveBeenCalledWith(expect.objectContaining({
      encounter_no: 'ENC_1',
      device_type: 'CVC',
      device_identifier: '右锁骨下 CVC',
      placed_at_ms: expect.any(Number),
      data_json: '{"note":""}'
    }))

    await findButton(wrapper, '每日复核').trigger('click')
    await flushPromises()
    const reviewDialog = findDialog(wrapper, '护理设备每日复核')
    await findButton(reviewDialog, '确认复核').trigger('click')
    await flushPromises()
    expect(api.reviewDoctorCareDevice).toHaveBeenCalledWith('DEV_1', expect.objectContaining({
      next_review_due_at_ms: expect.any(Number),
      expected_version: 1,
      reason: '每日复核设备位置及必要性',
      data_json: '{"note":""}'
    }))
  })

  it('护理等级切换提交最新版本，终末转院需接收机构确认', async () => {
    api.listInpatientNursingLevels.mockResolvedValue({ levels: [] })
    api.setInpatientNursingLevel.mockResolvedValue({ level: { level_order_id: 'LVL_1' } })
    api.terminateInpatientStay.mockResolvedValue({
      encounter: { ...encounter, status: 'TRANSFERRED', version: 4 },
      record: { record_id: 'IREC_T_1' }
    })

    const wrapper = mountComponent(ClinicalGovernancePanel, { encounter })
    await flushPromises()
    await findButton(wrapper, '切换护理等级').trigger('click')
    await flushPromises()
    const levelDialog = findDialog(wrapper, '切换护理等级')
    await findFormInput(levelDialog, '护理依据（必填）').setValue('病情稳定，生活部分自理')
    await findFormInput(levelDialog, '变更原因（必填）').setValue('医嘱调整护理级别')
    await findButton(levelDialog, '确认切换').trigger('click')
    await flushPromises()

    expect(api.setInpatientNursingLevel).toHaveBeenCalledWith('ENC_1', {
      nursing_level: 'LEVEL_2',
      basis: '病情稳定，生活部分自理',
      effective_from_ms: 0,
      expected_version: 3,
      reason: '医嘱调整护理级别'
    })
    expect(wrapper.emitted('refresh-encounter')).toBeTruthy()

    const terminalTab = wrapper.findAll('.el-tabs__item').find((tab) => tab.text().trim() === '终末离院')
    await terminalTab.trigger('click')
    await flushPromises()
    await findButton(wrapper, '办理终末离院').trigger('click')
    await flushPromises()
    const terminateDialog = findDialog(wrapper, '办理终末离院')
    await findFormInput(terminateDialog, '接收机构确认信息（必填）').setValue('市一医院急诊科已接收')
    await findFormInput(terminateDialog, '原因（必填）').setValue('患者家属要求转院')
    await findFormInput(terminateDialog, '离院/终末摘要（必填）').setValue('病情稳定，转上级医院继续治疗')
    await findButton(terminateDialog, '确认终末离院').trigger('click')
    await flushPromises()

    expect(api.terminateInpatientStay).toHaveBeenCalledWith('ENC_1', {
      termination_type: 'TRANSFER',
      occurred_at_ms: expect.any(Number),
      reason: '患者家属要求转院',
      summary_json: '{"summary":"病情稳定，转上级医院继续治疗"}',
      notification_evidence_json: expect.any(String),
      receiver_confirmation: '市一医院急诊科已接收'
    })
    const evidence = JSON.parse(api.terminateInpatientStay.mock.calls[0][1].notification_evidence_json)
    expect(evidence).toHaveProperty('patient_or_family_notified', false)
    expect(evidence).toHaveProperty('recorded_at_ms', expect.any(Number))
  })

  it('护理等级历史只展示 basis 与下达医生，不渲染后端不存在的 reason 字段', async () => {
    api.listInpatientNursingLevels.mockResolvedValue({
      levels: [
        {
          level_order_id: 'LVL_1',
          nursing_level: 'LEVEL_2',
          basis: '病情稳定，生活部分自理',
          ordered_by: 'DOC_001',
          reason: '后端不存在的旧原因字段',
          effective_from_ms: 1700000000000,
          version: 1
        }
      ]
    })
    const wrapper = mountComponent(ClinicalGovernancePanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('下达医生')
    expect(wrapper.text()).not.toContain('下达 / 原因')
    expect(wrapper.text()).toContain('病情稳定，生活部分自理')
    expect(wrapper.text()).toContain('DOC_001')
    expect(wrapper.text()).not.toContain('后端不存在的旧原因字段')
    wrapper.unmount()
  })

  it('关闭住院周期时禁用确认交接且弹窗打开后仍拦截提交；在院时可正常确认交接', async () => {
    api.listInpatientNursingLevels.mockResolvedValue({ levels: [] })
    for (const status of ['DISCHARGED', 'DECEASED']) {
      const closedWrapper = mountComponent(ClinicalGovernancePanel, { encounter: { ...encounter, status } })
      await flushPromises()
      const acceptButton = findButton(closedWrapper, '确认交接（目标医生）')
      expect(acceptButton.attributes('disabled')).toBeDefined()
      await acceptButton.trigger('click')
      await flushPromises()
      expect(closedWrapper.findAll('.el-dialog').some((dialog) => dialog.text().includes('确认主管医生交接'))).toBe(false)
      closedWrapper.unmount()
    }

    api.acceptAttendingDoctorChange.mockResolvedValue({
      change: { change_id: 'ATCHG_1', status: 'COMPLETED', version: 2 }
    })
    const wrapper = mountComponent(ClinicalGovernancePanel, { encounter })
    await flushPromises()
    await findButton(wrapper, '确认交接（目标医生）').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '确认主管医生交接')
    await findFormInput(dialog, '交接单编号（必填）').setValue('ATCHG_1')
    await wrapper.setProps({ encounter: { ...encounter, status: 'DISCHARGED' } })
    await flushPromises()
    await findButton(dialog, '确认接受').trigger('click')
    await flushPromises()
    expect(api.acceptAttendingDoctorChange).not.toHaveBeenCalled()
    expect(dialog.text()).toContain('住院周期已关闭，不能确认主管医生交接')
    expect(ElMessage.warning).toHaveBeenCalledWith('住院周期已关闭，不能确认主管医生交接')

    await wrapper.setProps({ encounter })
    await flushPromises()
    await findButton(dialog, '确认接受').trigger('click')
    await flushPromises()
    expect(api.acceptAttendingDoctorChange).toHaveBeenCalledWith('ATCHG_1', { expected_version: 1 })
    wrapper.unmount()
  })
})
