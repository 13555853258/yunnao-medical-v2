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
import ClinicalCarePlanPanel from '@/views/case-assistant/components/ClinicalCarePlanPanel.vue'
import ClinicalResultsPanel from '@/views/case-assistant/components/ClinicalResultsPanel.vue'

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

function primaryTextWithoutDetails(root) {
  const clone = root.element.cloneNode(true)
  clone.querySelectorAll('details, .el-table__expanded-cell').forEach((el) => el.remove())
  return clone.textContent || ''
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
    expect(wrapper.text()).toContain('已提交')
    expect(wrapper.text()).not.toContain('SUBMITTED')
    await findButton(wrapper, '执行操作').trigger('click')
    await flushPromises()
    const transDialog = findDialog(wrapper, '处理临床记录')
    expect(transDialog.text()).toContain('开始执行')
    expect(transDialog.text()).not.toContain('（START）')
    expect(transDialog.text()).toContain('第二执行者医生工号')
    expect(transDialog.text()).not.toContain('独立第二执行者医生 ID')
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
    const primary = primaryTextWithoutDetails(wrapper)
    expect(primary).toContain('体温')
    expect(primary).toContain('生命体征')
    expect(primary).toContain('中风险')
    expect(primary).not.toContain('TEMPERATURE_C')
    expect(primary).not.toContain('VITAL_SIGNS')
    expect(primary).not.toContain('MODERATE')
    expect(primary).not.toContain('服务端')

    await findButton(wrapper, '记录观察 / 生命体征').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '记录观察 / 生命体征')
    expect(dialog.text()).not.toContain('风险等级（必填）')
    expect(dialog.text()).not.toContain('人工标记异常')
    expect(dialog.findAll('.el-checkbox').length).toBe(0)
    expect(dialog.text()).toContain('异常与风险等级由系统按指标数值自动判定')
    expect(dialog.text()).not.toContain('TEMPERATURE_C')
    expect(dialog.text()).not.toContain('服务端')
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
    expect(primaryTextWithoutDetails(wrapper)).not.toContain('INTAKE')
    expect(primaryTextWithoutDetails(wrapper)).not.toContain('OUTPUT')
    expect(primaryTextWithoutDetails(wrapper)).not.toContain('服务端')
    expect(primaryTextWithoutDetails(wrapper)).not.toContain('伪造')

    await findButton(wrapper, '计算早期预警评分').trigger('click')
    await flushPromises()
    expect(api.calculateDoctorEarlyWarningScore).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      at_ms: expect.any(Number)
    })
    const primary = primaryTextWithoutDetails(wrapper)
    expect(primary).toContain('总分 5')
    expect(primary).toContain('高风险')
    expect(primary).toContain('已自动生成升级护理任务')
    expect(primary).toContain('体温')
    expect(primary).toContain('心率')
    expect(primary).toContain('得分 2 分')
    expect(primary).not.toContain('NTASK_EWS_1')
    expect(primary).not.toContain('temperature')
    expect(primary).not.toContain('heart_rate')
    expect(primary).not.toContain('HIGH')
    const tech = wrapper.find('.obs-ews-card details.ca-tech-details')
    expect(tech.exists()).toBe(true)
    expect(tech.attributes('open')).toBeUndefined()
    expect(tech.find('summary').text()).toBe('技术信息（仅供核对）')
    expect(tech.text()).toContain('NTASK_EWS_1')
    expect(tech.text()).toContain('temperature')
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
    const primary = primaryTextWithoutDetails(wrapper)
    expect(primary).toContain('中心静脉导管')
    expect(primary).toContain('使用中')
    expect(primary).toContain('置入人工号')
    expect(primary).not.toContain('DEV_1')
    expect(primary).not.toContain('ACTIVE')
    expect(primary).not.toContain('CVC 20cm')
    const expandIcon = wrapper.find('.el-table__expand-icon')
    expect(expandIcon.exists()).toBe(true)
    await expandIcon.trigger('click')
    await flushPromises()
    const tech = wrapper.find('.el-table__expanded-cell details.ca-tech-details')
    expect(tech.exists()).toBe(true)
    expect(tech.attributes('open')).toBeUndefined()
    expect(tech.find('summary').text()).toBe('技术信息（仅供核对）')
    expect(tech.text()).toContain('DEV_1')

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
    expect(wrapper.findAll('.el-tabs__item').map((tab) => tab.text().trim())).toContain('主治医生交接')
    expect(wrapper.text()).toContain('当前主治医生')
    expect(wrapper.text()).not.toContain('主管医生')
    await findButton(wrapper, '切换护理等级').trigger('click')
    await flushPromises()
    const levelDialog = findDialog(wrapper, '切换护理等级')
    expect(levelDialog.text()).not.toContain('LEVEL_')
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
    expect(wrapper.text()).toContain('下达医生工号')
    expect(wrapper.text()).not.toContain('下达 / 原因')
    expect(wrapper.text()).toContain('病情稳定，生活部分自理')
    expect(wrapper.text()).toContain('DOC_001')
    expect(wrapper.text()).toContain('二级护理')
    expect(primaryTextWithoutDetails(wrapper)).not.toContain('LEVEL_2')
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
      expect(closedWrapper.findAll('.el-dialog').some((dialog) => dialog.text().includes('确认主治医生交接'))).toBe(false)
      closedWrapper.unmount()
    }

    api.acceptAttendingDoctorChange.mockResolvedValue({
      change: { change_id: 'ATCHG_1', status: 'COMPLETED', version: 2 }
    })
    const wrapper = mountComponent(ClinicalGovernancePanel, { encounter })
    await flushPromises()
    await findButton(wrapper, '确认交接（目标医生）').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '确认主治医生交接')
    expect(dialog.text()).toContain('请填写待确认交接单上的编号与版本')
    expect(dialog.text()).not.toContain('服务端')
    await findFormInput(dialog, '交接单编号（必填）').setValue('ATCHG_1')
    await wrapper.setProps({ encounter: { ...encounter, status: 'DISCHARGED' } })
    await flushPromises()
    await findButton(dialog, '确认接受').trigger('click')
    await flushPromises()
    expect(api.acceptAttendingDoctorChange).not.toHaveBeenCalled()
    expect(dialog.text()).toContain('住院记录已关闭，不能确认主治医生交接')
    expect(ElMessage.warning).toHaveBeenCalledWith('住院记录已关闭，不能确认主治医生交接')

    await wrapper.setProps({ encounter })
    await flushPromises()
    await findButton(dialog, '确认接受').trigger('click')
    await flushPromises()
    expect(api.acceptAttendingDoctorChange).toHaveBeenCalledWith('ATCHG_1', { expected_version: 1 })
    wrapper.unmount()
  })

  it('主治医生交接弹窗使用工号与高级交接事项说明，空事项可提交 {}', async () => {
    api.listInpatientNursingLevels.mockResolvedValue({ levels: [] })
    api.changeAttendingDoctor.mockResolvedValue({
      change: { change_id: 'ATCHG_9', to_doctor_id: 'DOC_002', status: 'COMPLETED', version: 1 }
    })
    const wrapper = mountComponent(ClinicalGovernancePanel, { encounter })
    await flushPromises()
    await findButton(wrapper, '发起主治医生交接').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '发起主治医生交接')
    expect(dialog.text()).toContain('目标医生工号（必填）')
    expect(dialog.text()).not.toContain('目标医生 ID')
    expect(dialog.text()).toContain('交接事项（必填，高级）')
    expect(dialog.text()).toContain('请按模板填写交接事项 JSON；无事项可填写 {}')
    expect(dialog.text()).not.toContain('待交接事项 JSON 对象')

    await findButton(dialog, '发起交接').trigger('click')
    await flushPromises()
    expect(dialog.text()).toContain('请填写目标医生工号')

    await findFormInput(dialog, '目标医生工号（必填）').setValue('DOC_002')
    await findFormInput(dialog, '交接事项（必填，高级）').setValue('不是 JSON')
    await findFormInput(dialog, '交接原因（必填）').setValue('工作调整')
    await findButton(dialog, '发起交接').trigger('click')
    await flushPromises()
    expect(api.changeAttendingDoctor).not.toHaveBeenCalled()
    expect(dialog.text()).toContain('交接事项需按 JSON 对象格式填写；无事项可填写 {}')

    await findFormInput(dialog, '交接事项（必填，高级）').setValue('{}')
    await findButton(dialog, '发起交接').trigger('click')
    await flushPromises()
    expect(api.changeAttendingDoctor).toHaveBeenCalledTimes(1)
    expect(api.changeAttendingDoctor.mock.calls[0][1]).toMatchObject({
      to_doctor_id: 'DOC_002',
      pending_items_json: '{}',
      reason: '工作调整',
      expected_version: 3
    })
    expect(wrapper.text()).toContain('最近发起的交接')
    expect(wrapper.text()).toContain('ATCHG_9')
    expect(wrapper.text()).toContain('已完成')
    expect(wrapper.text()).not.toContain('COMPLETED')
    expect(wrapper.text()).not.toContain('主管医生')
    wrapper.unmount()
  })

  it('终末离院弹窗按类型展示第二复核医生工号字段，技术措辞已清理', async () => {
    api.listInpatientNursingLevels.mockResolvedValue({ levels: [] })
    const wrapper = mountComponent(ClinicalGovernancePanel, { encounter })
    await flushPromises()
    const terminalTab = wrapper.findAll('.el-tabs__item').find((tab) => tab.text().trim() === '终末离院')
    await terminalTab.trigger('click')
    await flushPromises()
    await findButton(wrapper, '办理终末离院').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '办理终末离院')
    expect(dialog.text()).not.toContain('服务端')
    expect(dialog.text()).not.toContain('医生端')
    const typeSelect = dialog.findComponent(ElSelect)
    typeSelect.vm.$emit('update:modelValue', 'DEATH')
    await flushPromises()
    expect(dialog.text()).toContain('第二复核医生工号（必填）')
    expect(dialog.text()).not.toContain('独立第二复核人医生 ID')
    wrapper.unmount()
  })

  it('护理计划与健康教育：状态中文展示，编号与原始数据收进技术信息', async () => {
    api.listDoctorCarePlans.mockResolvedValue({
      plans: [{
        care_plan_id: 'CP_1',
        nursing_diagnosis: '清理呼吸道无效',
        goals_json: '["保持呼吸道通畅"]',
        interventions_json: '["翻身拍背"]',
        status: 'COMPLETED',
        version: 2,
        effective_from_ms: 1700000000000,
        updated_at_ms: 1700000000000
      }]
    })
    api.listDoctorEducation.mockResolvedValue({
      records: [{
        education_id: 'EDU_1',
        topic: '低盐饮食',
        content_json: '{"content":"每日食盐不超过 5 克"}',
        understanding_level: 'PARTIAL',
        patient_response_json: '{"response":"已了解"}',
        delivered_at_ms: 1700000000000,
        next_review_at_ms: 0,
        delivered_by: 'DOC_001'
      }]
    })
    const wrapper = mountComponent(ClinicalCarePlanPanel, { encounter })
    await flushPromises()
    const primary = primaryTextWithoutDetails(wrapper)
    expect(primary).toContain('清理呼吸道无效')
    expect(primary).toContain('保持呼吸道通畅')
    expect(primary).toContain('已完成')
    expect(primary).toContain('低盐饮食')
    expect(primary).toContain('每日食盐不超过 5 克')
    expect(primary).toContain('已了解')
    expect(primary).toContain('部分理解')
    expect(primary).toContain('宣教人工号')
    expect(primary).not.toContain('COMPLETED')
    expect(primary).not.toContain('PARTIAL')
    expect(primary).not.toContain('CP_1')
    expect(primary).not.toContain('EDU_1')
    expect(primary).not.toContain('服务端')

    const expandIcons = wrapper.findAll('.el-table__expand-icon')
    expect(expandIcons.length).toBe(2)
    await expandIcons[0].trigger('click')
    await flushPromises()
    const tech = wrapper.find('.el-table__expanded-cell details.ca-tech-details')
    expect(tech.exists()).toBe(true)
    expect(tech.attributes('open')).toBeUndefined()
    expect(tech.find('summary').text()).toBe('技术信息（仅供核对）')
    expect(tech.text()).toContain('CP_1')
    expect(tech.text()).toContain('保持呼吸道通畅')
    expect(tech.text()).toContain('翻身拍背')
    wrapper.unmount()
  })

  it('临床结果：状态中文展示，报告编号与原始数据收进技术信息', async () => {
    api.listDoctorClinicalResults.mockResolvedValue({
      results: [{
        result_id: 'RES_1',
        result_no: 'RPT_1',
        request_record_id: 'IREC_1',
        request_business_no: 'BIZ_1',
        result_kind: 'LAB',
        report_version: 2,
        status: 'SUPERSEDED',
        critical: true,
        critical_record_id: 'CRIT_1',
        summary: '血钾 6.8 mmol/L',
        content_json: '{"potassium":6.8}',
        source_system: 'LIS',
        source_result_id: 'LIS_1',
        source_version: 1,
        published_at_ms: 1700000000000
      }]
    })
    const wrapper = mountComponent(ClinicalResultsPanel, { encounter })
    await flushPromises()
    const primary = primaryTextWithoutDetails(wrapper)
    expect(primary).toContain('检验')
    expect(primary).toContain('已被新版本取代')
    expect(primary).toContain('危急值')
    expect(primary).toContain('血钾 6.8 mmol/L')
    expect(primary).not.toContain('SUPERSEDED')
    expect(primary).not.toContain('RES_1')
    expect(primary).not.toContain('IREC_1')
    expect(primary).not.toContain('CRIT_1')
    expect(primary).not.toContain('服务端')
    expect(primary).not.toContain('医生端')
    expect(primary).not.toContain('伪造')

    const expandIcon = wrapper.find('.el-table__expand-icon')
    expect(expandIcon.exists()).toBe(true)
    await expandIcon.trigger('click')
    await flushPromises()
    const cell = wrapper.find('.el-table__expanded-cell')
    expect(cell.exists()).toBe(true)
    const tech = cell.find('details.ca-tech-details')
    expect(tech.exists()).toBe(true)
    expect(tech.attributes('open')).toBeUndefined()
    expect(tech.find('summary').text()).toBe('技术信息（仅供核对）')
    expect(tech.text()).toContain('RES_1')
    expect(tech.text()).toContain('IREC_1')
    expect(tech.text()).toContain('CRIT_1')
    expect(tech.text()).toContain('potassium')
    wrapper.unmount()
  })
})
