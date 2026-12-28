import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElDatePicker } from 'element-plus'

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/inpatient'
import ClinicalConsultationPanel from '@/views/case-assistant/components/ClinicalConsultationPanel.vue'
import ClinicalMdtPanel from '@/views/case-assistant/components/ClinicalMdtPanel.vue'
import ClinicalSpecialtyPanel from '@/views/case-assistant/components/ClinicalSpecialtyPanel.vue'
import DoctorNotificationsView from '@/views/case-assistant/DoctorNotificationsView.vue'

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

const RouterLinkStub = {
  name: 'RouterLink',
  props: { to: { type: [String, Object], default: '' } },
  template: `<a :data-to="typeof to === 'string' ? to : JSON.stringify(to)"><slot /></a>`
}

function mountComponent(component, props = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(component, {
    props,
    global: { plugins: [pinia, ElementPlus], stubs: { RouterLink: RouterLinkStub } }
  })
}

function findButton(root, text) {
  return root.findAll('button').find((button) => button.text().trim() === text)
}

function findLink(root, text) {
  return root.findAll('a').find((link) => link.text().trim() === text)
}

function routeOf(link) {
  return JSON.parse(link.attributes('data-to'))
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

async function setDatePicker(wrapper, date) {
  const pickers = wrapper.findAllComponents(ElDatePicker)
  if (pickers.length === 0) throw new Error('找不到日期时间选择器')
  pickers[pickers.length - 1].vm.$emit('update:modelValue', date)
  await flushPromises()
}

function record(overrides) {
  return {
    record_id: 'IREC_1',
    resource_type: 'CLINICAL_REQUEST',
    business_no: 'BIZ_1',
    encounter_no: 'ENC_1',
    status: 'REQUESTED',
    version: 1,
    priority: 'NORMAL',
    source_type: '',
    source_id: '',
    effective_at_ms: 1700000000000,
    updated_at_ms: 1700000000000,
    data_json: '{}',
    ...overrides
  }
}

describe('住院专科流程：会诊、MDT 与医生通知', () => {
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
    sessionStorage.clear()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('会诊列表只显示 CONSULT 申请，可发起会诊并提交会诊意见', async () => {
    const consultation = record({
      record_id: 'IREC_CONSULT',
      status: 'IN_PROGRESS',
      version: 2,
      priority: 'URGENT',
      data_json: JSON.stringify({
        request_kind: 'CONSULT',
        target_department: '心血管内科',
        assigned_doctor_id: 'DOC_2',
        purpose: '协助评估胸痛',
        patient_summary: '胸痛 2 小时',
        urgency: 'URGENT',
        expected_due_at_ms: Date.now() + 3600000
      })
    })
    const labRequest = record({
      record_id: 'IREC_LAB',
      business_no: 'BIZ_LAB',
      data_json: JSON.stringify({ request_kind: 'LAB', purpose: '胸部 CT 平扫' })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [consultation, labRequest] })
    api.createDoctorConsultation.mockResolvedValue({ consultation: record({ record_id: 'IREC_NEW' }) })
    api.transitionDoctorConsultation.mockResolvedValue({
      consultation: { ...consultation, status: 'REPORTED', version: 3 }
    })

    const wrapper = mountComponent(ClinicalConsultationPanel, { encounter })
    await flushPromises()
    expect(api.listDoctorRecords).toHaveBeenCalledWith({
      resource_type: 'CLINICAL_REQUEST',
      limit: 100,
      offset: 0,
      encounter_no: 'ENC_1'
    })
    expect(wrapper.text()).toContain('心血管内科')
    expect(wrapper.text()).toContain('受邀医生工号 DOC_2')
    expect(wrapper.text()).toContain('协助评估胸痛')
    expect(wrapper.text()).not.toContain('胸部 CT 平扫')

    await findButton(wrapper, '发起会诊').trigger('click')
    await flushPromises()
    const createDialog = findDialog(wrapper, '发起院内会诊')
    await findFormInput(createDialog, '受邀科室（必填）').setValue('呼吸内科')
    await findFormInput(createDialog, '受邀医生工号（可选，指定后仅该医生可接受）').setValue('DOC_3')
    await setDatePicker(wrapper, new Date(Date.now() + 7200000))
    await findFormInput(createDialog, '会诊目的（必填）').setValue('协助评估肺部阴影')
    await findFormInput(createDialog, '患者病情摘要（必填）').setValue('咳嗽咳痰 1 周')
    await findFormInput(createDialog, '会诊关键结果（选填，高级）').setValue('{"ct":"右肺上叶结节"}')
    await findButton(createDialog, '提交会诊申请').trigger('click')
    await flushPromises()

    expect(api.createDoctorConsultation).toHaveBeenCalledTimes(1)
    const createPayload = api.createDoctorConsultation.mock.calls[0][0]
    expect(createPayload).toMatchObject({
      encounter_no: 'ENC_1',
      target_department: '呼吸内科',
      target_doctor_id: 'DOC_3',
      urgency: 'NORMAL',
      purpose: '协助评估肺部阴影',
      patient_summary: '咳嗽咳痰 1 周',
      key_results_json: '{"ct":"右肺上叶结节"}'
    })
    expect(createPayload.expected_due_at_ms).toBeGreaterThan(Date.now())

    await findButton(wrapper, '状态转换').trigger('click')
    await flushPromises()
    const transitionDialog = findDialog(wrapper, '会诊状态转换')
    expect(transitionDialog.text()).toContain('提交会诊意见')
    await findFormInput(transitionDialog, '操作原因（必填）').setValue('已完成会诊并答复')
    await findFormInput(transitionDialog, '会诊意见（必填）').setValue('建议完善冠脉 CTA，排除冠心病')
    await findButton(transitionDialog, '确认执行').trigger('click')
    await flushPromises()

    expect(api.transitionDoctorConsultation).toHaveBeenCalledWith('IREC_CONSULT', {
      action: 'REPORT',
      reason: '已完成会诊并答复',
      expected_version: 2,
      opinion: '建议完善冠脉 CTA，排除冠心病'
    })
    wrapper.unmount()
  })

  it('MDT 页面展示意见进度，至少两名独立作者才可汇总关闭，并可提交成员意见', async () => {
    const pending = record({
      record_id: 'MDT_1',
      resource_type: 'MDT',
      business_no: 'MDT_BIZ_1',
      status: 'IN_PROGRESS',
      version: 2,
      data_json: JSON.stringify({
        team_name: '肿瘤 MDT 团队',
        member_ids: ['DOC_1', 'DOC_2'],
        purpose: '制定治疗方案',
        patient_summary: '确诊肺癌',
        planned_at_ms: Date.now() + 3600000,
        opinions: [{ opinion_id: 'MDTOP_1', author_id: 'DOC_1', opinion: '建议手术', recommendation: '完善术前评估', recorded_at_ms: 1700000000000 }]
      })
    })
    const ready = record({
      record_id: 'MDT_2',
      resource_type: 'MDT',
      business_no: 'MDT_BIZ_2',
      status: 'IN_PROGRESS',
      version: 3,
      data_json: JSON.stringify({
        team_name: '胰腺 MDT 团队',
        member_ids: ['DOC_1', 'DOC_2', 'DOC_3'],
        purpose: '明确手术指征',
        patient_summary: '胰腺占位',
        planned_at_ms: Date.now() + 3600000,
        opinions: [
          { opinion_id: 'MDTOP_1', author_id: 'DOC_1', opinion: '建议手术', recommendation: '评估可切除性', recorded_at_ms: 1700000000000 },
          { opinion_id: 'MDTOP_2', author_id: 'DOC_2', opinion: '同意手术', recommendation: '完善血管评估', recorded_at_ms: 1700000001000 }
        ]
      })
    })
    api.listDoctorRecords.mockResolvedValue({ records: [pending, ready] })
    api.appendDoctorMdtOpinion.mockResolvedValue({ mdt: { ...pending, version: 3 } })
    api.closeDoctorMdt.mockResolvedValue({ mdt: { ...ready, status: 'CLOSED', version: 4 } })

    const wrapper = mountComponent(ClinicalMdtPanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('肿瘤 MDT 团队')
    expect(wrapper.text()).toContain('胰腺 MDT 团队')
    expect(wrapper.text()).toContain('独立作者 1 名')
    expect(wrapper.text()).toContain('独立作者 2 名')

    const closeButtons = wrapper.findAll('button').filter((button) => button.text().trim() === '汇总关闭')
    expect(closeButtons).toHaveLength(2)
    expect(closeButtons[0].attributes('disabled')).toBeDefined()
    expect(closeButtons[1].attributes('disabled')).toBeUndefined()
    await closeButtons[1].trigger('click')
    await flushPromises()

    const closeDialog = findDialog(wrapper, '汇总意见并关闭 MDT')
    await findFormInput(closeDialog, '共同意见（必填）').setValue('先行胰十二指肠切除术，术后辅助化疗')
    await findFormInput(closeDialog, '后续事项（可选，每行一条）').setValue('完善术前评估\n预约 ICU 床位')
    await findFormInput(closeDialog, '关闭原因（必填）').setValue('讨论达成一致')
    await findButton(closeDialog, '确认关闭 MDT').trigger('click')
    await flushPromises()
    expect(api.closeDoctorMdt).toHaveBeenCalledWith('MDT_2', {
      common_opinion: '先行胰十二指肠切除术，术后辅助化疗',
      followup_items: ['完善术前评估', '预约 ICU 床位'],
      reason: '讨论达成一致',
      expected_version: 3
    })

    const opinionButtons = wrapper.findAll('button').filter((button) => button.text().trim() === '提交意见')
    await opinionButtons[0].trigger('click')
    await flushPromises()
    const opinionDialog = findDialog(wrapper, '提交 MDT 意见')
    await findFormInput(opinionDialog, '本专业意见（必填）').setValue('同意手术，建议术前营养支持')
    await findFormInput(opinionDialog, '建议措施（必填）').setValue('营养科会诊')
    await findButton(opinionDialog, '提交意见').trigger('click')
    await flushPromises()
    expect(api.appendDoctorMdtOpinion).toHaveBeenCalledWith('MDT_1', {
      opinion: '同意手术，建议术前营养支持',
      recommendation: '营养科会诊',
      expected_version: 2
    })
    wrapper.unmount()
  })

  it('创建 MDT 校验至少两名成员和未来计划时间', async () => {
    api.listDoctorRecords.mockResolvedValue({ records: [] })
    api.createDoctorMdt.mockResolvedValue({ mdt: record({ record_id: 'MDT_NEW', resource_type: 'MDT', status: 'IN_PROGRESS' }) })

    const wrapper = mountComponent(ClinicalMdtPanel, { encounter })
    await flushPromises()
    await findButton(wrapper, '创建 MDT').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '创建多学科讨论（MDT）')
    await findFormInput(dialog, '团队名称（必填）').setValue('呼吸重症 MDT')
    await findFormInput(dialog, '参与成员医生工号（必填，至少 2 名，用逗号或换行分隔）').setValue('DOC_1')
    await findButton(dialog, '创建 MDT').trigger('click')
    await flushPromises()
    expect(dialog.text()).toContain('MDT 至少需要两名参与成员')
    expect(api.createDoctorMdt).not.toHaveBeenCalled()

    await findFormInput(dialog, '参与成员医生工号（必填，至少 2 名，用逗号或换行分隔）').setValue('DOC_1\nDOC_1')
    await findButton(dialog, '创建 MDT').trigger('click')
    await flushPromises()
    expect(api.createDoctorMdt).not.toHaveBeenCalled()

    await findFormInput(dialog, '参与成员医生工号（必填，至少 2 名，用逗号或换行分隔）').setValue('DOC_1\nDOC_2')
    await setDatePicker(wrapper, new Date(Date.now() + 3600000))
    await findFormInput(dialog, '讨论目的（必填）').setValue('明确呼吸支持方案')
    await findFormInput(dialog, '患者病情摘要（必填）').setValue('ARDS 加重')
    await findButton(dialog, '创建 MDT').trigger('click')
    await flushPromises()
    expect(api.createDoctorMdt).toHaveBeenCalledTimes(1)
    const payload = api.createDoctorMdt.mock.calls[0][0]
    expect(payload).toMatchObject({
      encounter_no: 'ENC_1',
      team_name: '呼吸重症 MDT',
      member_ids: ['DOC_1', 'DOC_2'],
      purpose: '明确呼吸支持方案',
      patient_summary: 'ARDS 加重'
    })
    expect(payload.planned_at_ms).toBeGreaterThan(Date.now())
    wrapper.unmount()
  })

  it('专科流程容器可渲染，显示会诊与 MDT 子页签', async () => {
    api.listDoctorRecords.mockResolvedValue({ records: [] })
    const wrapper = mountComponent(ClinicalSpecialtyPanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).toContain('院内会诊')
    expect(wrapper.text()).toContain('多学科讨论（MDT）')
    expect(wrapper.text()).toContain('暂无会诊申请')
    wrapper.unmount()
  })

  it('医生通知页可按状态确认通知并提交最新版本', async () => {
    const notice = {
      notification_id: 'NOTICE_1',
      recipient_id: 'DOC_001',
      recipient_role: 'DOCTOR',
      ward_id: 'WARD_1',
      encounter_no: 'ENC_1',
      patient_id: 'P10001',
      source_type: 'CRITICAL_VALUE',
      source_id: 'IREC_CV_1',
      title: '危急值：血钾 6.8 mmol/L',
      severity: 'CRITICAL',
      status: 'OPEN',
      due_at_ms: 1700003600000,
      data_json: '{"value":"6.8"}',
      version: 2,
      created_at_ms: 1700000000000,
      acknowledged_at_ms: 0
    }
    let acknowledged = false
    api.listDoctorNotifications.mockImplementation(async () => ({
      notifications: [acknowledged ? { ...notice, status: 'ACKNOWLEDGED', version: 3, acknowledged_at_ms: 1700000500000 } : notice]
    }))
    api.acknowledgeDoctorNotification.mockImplementation(async () => {
      acknowledged = true
      return { notification: { ...notice, status: 'ACKNOWLEDGED', version: 3 } }
    })

    const wrapper = mountComponent(DoctorNotificationsView)
    await flushPromises()
    expect(api.listDoctorNotifications).toHaveBeenCalledWith({
      ward_id: undefined,
      status: undefined,
      limit: 20,
      offset: 0
    })
    expect(wrapper.text()).toContain('医生通知')
    expect(wrapper.text()).toContain('危急值：血钾 6.8 mmol/L')
    expect(wrapper.text()).toContain('待确认')
    expect(wrapper.text()).toContain('来源：危急值')
    expect(wrapper.text()).toContain('紧急')
    expect(wrapper.text()).toContain('医生')
    expect(wrapper.text()).toContain('病区 WARD_1')
    expect(wrapper.text()).toContain('患者 P10001')
    expect(wrapper.find('input[placeholder="按病区编号筛选（可选）"]').exists()).toBe(true)

    const encounterLink = findLink(wrapper, 'ENC_1')
    expect(encounterLink).toBeTruthy()
    expect(routeOf(encounterLink)).toEqual({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_1' },
      query: { tab: 'clinical', from: 'notifications' }
    })
    const primaryText = primaryTextWithoutDetails(wrapper)
    expect(primaryText).not.toContain('DOCTOR')
    expect(primaryText).not.toContain('DOC_001')
    expect(primaryText).not.toContain('CRITICAL_VALUE')

    await findButton(wrapper, '确认通知').trigger('click')
    await flushPromises()
    const dialog = findDialog(wrapper, '确认医生通知')
    expect(dialog.text()).toContain('危急值：血钾 6.8 mmol/L')
    await findFormInput(dialog, '确认说明 / 处置原因（必填）').setValue('已核对危急值并完成降钾处理')
    await findButton(dialog, '确认通知').trigger('click')
    await flushPromises()
    expect(api.acknowledgeDoctorNotification).toHaveBeenCalledWith('NOTICE_1', {
      expected_version: 2,
      reason: '已核对危急值并完成降钾处理'
    })
    expect(wrapper.text()).toContain('已确认')
    expect(api.listDoctorNotifications.mock.calls.length).toBeGreaterThanOrEqual(2)
    wrapper.unmount()
  })

  it('医生通知来源类型显示中文标签，短页仍可尝试下一页', async () => {
    const observationNotice = {
      notification_id: 'NOTICE_OBS',
      recipient_id: 'DOC_001',
      recipient_role: 'DOCTOR',
      ward_id: 'WARD_1',
      encounter_no: 'ENC_1',
      patient_id: 'P10001',
      source_type: 'OBSERVATION',
      source_id: 'OBS_1',
      title: '异常观察结果: TEMPERATURE_C',
      severity: 'HIGH',
      status: 'ACKNOWLEDGED',
      due_at_ms: 1700003600000,
      data_json: JSON.stringify({
        category: 'VITAL_SIGNS',
        code: 'TEMPERATURE_C',
        unit: '℃',
        risk_level: 'HIGH'
      }),
      version: 2,
      created_at_ms: 1700000000000,
      acknowledged_at_ms: 1700000500000
    }
    const consultationNotice = {
      ...observationNotice,
      notification_id: 'NOTICE_CONS',
      source_type: 'CONSULTATION',
      source_id: 'IREC_CONS_1',
      title: '会诊响应超时，请立即处理',
      severity: 'CRITICAL',
      status: 'OPEN',
      acknowledged_at_ms: 0,
      data_json: JSON.stringify({
        target_department: '心血管内科',
        urgency: 'EMERGENT',
        expected_due_at_ms: Date.now() + 3600000
      })
    }
    api.listDoctorNotifications.mockImplementation(async ({ offset }) => ({
      notifications: offset === 0 ? [observationNotice, consultationNotice] : []
    }))
    const wrapper = mountComponent(DoctorNotificationsView)
    await flushPromises()
    expect(wrapper.text()).toContain('病情观察')
    expect(wrapper.text()).toContain('会诊')
    expect(wrapper.text()).toContain('异常观察结果')
    expect(wrapper.findAll('.notif-title').map((el) => el.text())).toEqual([
      '异常观察结果：体温',
      '会诊响应超时，请立即处理'
    ])
    expect(wrapper.text()).toContain('来源：病情观察')
    expect(wrapper.text()).toContain('来源：会诊')
    expect(wrapper.text()).toContain('医生')
    expect(wrapper.text()).toContain('高')
    expect(wrapper.text()).toContain('紧急')

    const mainLinks = wrapper.findAll('a').filter((link) => link.text().trim() === 'ENC_1')
    expect(mainLinks.length).toBe(2)
    expect(routeOf(mainLinks[0])).toEqual({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_1' },
      query: { tab: 'clinical', from: 'notifications' }
    })
    const primaryText = primaryTextWithoutDetails(wrapper)
    for (const rawValue of ['DOCTOR', 'DOC_001', 'TEMPERATURE_C', 'OBSERVATION', 'CONSULTATION', 'IREC_CONS_1', 'OBS_1']) {
      expect(primaryText).not.toContain(rawValue)
    }

    const expandIcon = wrapper.find('.el-table__expand-icon')
    expect(expandIcon.exists()).toBe(true)
    await expandIcon.trigger('click')
    await flushPromises()
    const expandedCell = wrapper.find('.el-table__expanded-cell')
    expect(expandedCell.exists()).toBe(true)
    const detailText = expandedCell.text()
    for (const expected of ['通知详情', '观察分类', '生命体征', '观察指标', '体温', '风险等级', '高风险', '单位', '℃']) {
      expect(detailText).toContain(expected)
    }
    const workbenchLink = findLink(expandedCell, '前往住院工作台')
    expect(workbenchLink).toBeTruthy()
    expect(routeOf(workbenchLink)).toEqual({
      name: 'CaseAssistantEncounter',
      params: { encounterNo: 'ENC_1' },
      query: { tab: 'clinical', from: 'notifications' }
    })
    const techDetails = expandedCell.find('details.ca-tech-details')
    expect(techDetails.exists()).toBe(true)
    expect(techDetails.attributes('open')).toBeUndefined()
    expect(techDetails.find('summary').text()).toBe('技术信息（仅供核对）')
    const techText = techDetails.text()
    for (const expected of ['NOTICE_OBS', 'OBSERVATION', 'OBS_1', 'TEMPERATURE_C']) {
      expect(techText).toContain(expected)
    }
    expect(techDetails.find('pre').exists()).toBe(true)

    const nextButton = findButton(wrapper, '下一页')
    expect(nextButton).toBeTruthy()
    expect(nextButton.attributes('disabled')).toBeUndefined()
    await nextButton.trigger('click')
    await flushPromises()
    // 空页时分页组件会自动退回上一页，因此这里断言“曾请求下一页”而不是最后一次调用。
    expect(api.listDoctorNotifications).toHaveBeenCalledWith({
      ward_id: undefined,
      status: undefined,
      limit: 20,
      offset: 20
    })
    wrapper.unmount()
  })
})
