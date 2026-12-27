import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const hooks = vi.hoisted(() => ({
  show: undefined as undefined | (() => void),
  load: undefined as undefined | ((options?: Record<string, string | undefined>) => void),
}))
vi.mock('@dcloudio/uni-app', () => ({
  onShow: (fn: () => void) => {
    hooks.show = fn
  },
  onLoad: (fn: (options?: Record<string, string | undefined>) => void) => {
    hooks.load = fn
  },
}))

vi.mock('@/api/gateway-inpatient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/gateway-inpatient')>()
  return {
    ...actual,
    getInpatientPortal: vi.fn(),
    getPatientInpatientBilling: vi.fn(),
    respondPatientInpatientRecord: vi.fn(),
    submitPatientInpatientRequest: vi.fn(),
    listPatientMedicalRecordArchives: vi.fn(),
  }
})

import * as api from '@/api/gateway-inpatient'
import Page from '@/pages/inpatient/index.vue'

const now = 1766800000000

function portalData() {
  return {
    portal: {
      patient_id: 'P10001',
      active_encounter: {
        encounter_no: 'ENC_1',
        case_no: 'CASE_1',
        patient_id: 'P10001',
        department: '心血管内科',
        ward_id: 'WARD_1',
        bed_id: 'BED_21',
        attending_doctor_id: 'DOC_001',
        nursing_level: '一级护理',
        condition_level: '稳定',
        chief_complaint: '胸闷 3 天',
        admission_diagnosis: '冠心病',
        status: 'IN_HOSPITAL',
        admitted_at_ms: now - 86400000,
        version: 2,
      },
      encounters: [
        {
          encounter_no: 'ENC_1',
          case_no: 'CASE_1',
          patient_id: 'P10001',
          department: '心血管内科',
          admission_diagnosis: '冠心病',
          status: 'IN_HOSPITAL',
          admitted_at_ms: now - 86400000,
        },
      ],
      pre_admissions: [],
      nursing_levels: [
        {
          level_order_id: 'LVL_1',
          encounter_no: 'ENC_1',
          nursing_level: 'LEVEL_1',
          basis: '入院后病情观察',
          effective_from_ms: now - 3600000,
        },
      ],
      observations: [
        {
          observation_id: 'OBS_1',
          encounter_no: 'ENC_1',
          category: 'VITAL_SIGNS',
          code: 'TEMPERATURE_C',
          numeric_value: 38.6,
          has_numeric_value: true,
          unit: '℃',
          abnormal: true,
          risk_level: 'MODERATE',
          measured_at_ms: now - 1800000,
        },
      ],
      clinical_results: [
        {
          result_id: 'RES_1',
          result_no: 'LAB001',
          report_version: 1,
          result_kind: 'LAB',
          status: 'PUBLISHED',
          summary: '白细胞升高',
          critical: true,
          source_system: 'LIS',
          published_at_ms: now - 1000000,
        },
      ],
      records: [
        {
          record_id: 'IREC_CONFIRM',
          resource_type: 'PATIENT_CONFIRMATION',
          status: 'PUBLISHED',
          data_json: JSON.stringify({ title: '入院须知确认', statement: '请确认已知悉入院须知' }),
          updated_at_ms: now - 100000,
        },
        {
          record_id: 'IREC_CONSENT',
          resource_type: 'INFORMED_CONSENT',
          status: 'PRESENTED',
          data_json: JSON.stringify({
            consent_type: 'SURGERY',
            title: '手术知情同意',
            statement: '拟行冠脉造影',
            risks: '出血、感染',
            alternatives: '药物治疗',
          }),
          updated_at_ms: now - 200000,
        },
      ],
      generated_at_ms: now,
    },
  }
}

const billingData = {
  charges: [
    { charge_id: 'CHG_1', encounter_no: 'ENC_1', item_code: '床位费', category: '床位', quantity: 2, amount_cents: 12345, status: 'ACTIVE' },
  ],
  settlements: [
    { settlement_id: 'STL_1', encounter_no: 'ENC_1', status: 'PRE_SETTLED', total_charge_cents: 12345, paid_cents: 0, refunded_cents: 0, net_due_cents: 12345 },
  ],
  orders: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(uni.getStorageSync).mockReturnValue('patient-token')
  vi.mocked(uni.showToast).mockReset()
  vi.mocked(api.getInpatientPortal).mockResolvedValue(portalData() as never)
  vi.mocked(api.getPatientInpatientBilling).mockResolvedValue(billingData as never)
  vi.mocked(api.respondPatientInpatientRecord).mockResolvedValue({ record: { record_id: 'IREC_CONFIRM', resource_type: 'PATIENT_CONFIRMATION', status: 'CONFIRMED' } } as never)
  vi.mocked(api.submitPatientInpatientRequest).mockResolvedValue({ record: { record_id: 'IREC_REQ', resource_type: 'COMPLAINT', status: 'OPEN' } } as never)
  vi.mocked(api.listPatientMedicalRecordArchives).mockResolvedValue({
    archives: [
      {
        archive_id: 'ARC_1',
        encounter_no: 'ENC_OLD',
        case_no: 'CASE_1',
        snapshot_version: 2,
        snapshot_hash: 'a'.repeat(64),
        status: 'READY',
        manifest_json: JSON.stringify({ documents: ['出院小结'], title: '归档清单' }),
        created_at_ms: now - 864000000,
      },
    ],
  } as never)
  hooks.show = undefined
  hooks.load = undefined
})

afterEach(() => {
  document.body.innerHTML = ''
})

async function mountPage(options?: Record<string, string | undefined>) {
  const wrapper = mount(Page)
  hooks.load?.(options)
  hooks.show?.()
  await flushPromises()
  return wrapper
}

function findButton(wrapper: ReturnType<typeof mount>, text: string) {
  const button = wrapper.findAll('button').find(item => item.text().trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
}

describe('患者住院服务页面', () => {
  it('展示在院摘要、护理等级、体征、临床结果、费用与待确认事项', async () => {
    const wrapper = await mountPage()

    expect(api.getInpatientPortal).toHaveBeenCalledTimes(1)
    expect(api.getPatientInpatientBilling).toHaveBeenCalledTimes(1)
    const text = wrapper.text()
    expect(text).toContain('当前住院')
    expect(text).toContain('ENC_1')
    expect(text).toContain('在院')
    expect(text).toContain('BED_21')
    expect(text).toContain('一级护理')
    expect(text).toContain('护理等级变化')
    expect(text).toContain('38.6 ℃')
    expect(text).toContain('异常')
    expect(text).toContain('中风险')
    expect(text).toContain('白细胞升高')
    expect(text).toContain('危急值')
    expect(text).toContain('待确认事项')
    expect(text).toContain('入院须知确认')
    expect(text).toContain('手术知情同意')
    expect(text).toContain('¥123.45')
    expect(text).toContain('待支付')
    expect(text).toContain('住院费用')
  })

  it('确认/拒绝患者事项时保留失败请求的 requestId 以便安全重试', async () => {
    vi.mocked(api.respondPatientInpatientRecord)
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockResolvedValueOnce({ record: { record_id: 'IREC_CONFIRM', resource_type: 'PATIENT_CONFIRMATION', status: 'CONFIRMED' } } as never)
    const wrapper = await mountPage()

    const buttons = wrapper.findAll('button').filter(item => item.text().trim() === '查看并确认 / 拒绝')
    expect(buttons).toHaveLength(2)
    await buttons[0].trigger('tap')
    await flushPromises()
    expect(wrapper.text()).toContain('处理：入院须知确认')
    expect(wrapper.text()).toContain('请确认已知悉入院须知')

    const reason = wrapper.find('textarea.reason-input')
    expect((reason.element as HTMLTextAreaElement).value).toBe('本人已阅读并确认')
    await reason.setValue('本人已阅读并理解入院须知')
    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()

    expect(api.respondPatientInpatientRecord).toHaveBeenCalledTimes(1)
    const first = vi.mocked(api.respondPatientInpatientRecord).mock.calls[0]
    expect(first[0]).toBe('IREC_CONFIRM')
    expect(first[1]).toMatchObject({ action: 'CONFIRM', reason: '本人已阅读并理解入院须知' })
    expect(first[1].requestId).toBeTruthy()
    expect(wrapper.text()).toContain('网络异常')

    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    expect(api.respondPatientInpatientRecord).toHaveBeenCalledTimes(2)
    const second = vi.mocked(api.respondPatientInpatientRecord).mock.calls[1]
    expect(second[1].requestId).toBe(first[1].requestId)
    expect(uni.showToast).toHaveBeenCalledWith({ title: '已确认', icon: 'none' })
    expect(api.getInpatientPortal).toHaveBeenCalledTimes(2)
  })

  it('提交患者请求时构造 data_json 并刷新门户', async () => {
    const wrapper = await mountPage()
    const titleInput = wrapper.find('input[placeholder="例如 对病区服务的建议"]')
    await titleInput.setValue('病区夜间噪音')
    const detail = wrapper.find('textarea[placeholder="请填写具体情况、时间或诉求"]')
    await detail.setValue('夜间走廊推车声音较大，影响休息')
    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()

    expect(api.submitPatientInpatientRequest).toHaveBeenCalledTimes(1)
    const payload = vi.mocked(api.submitPatientInpatientRequest).mock.calls[0][0]
    expect(payload).toMatchObject({
      request_type: 'CARE_COMPLAINT',
      title: '病区夜间噪音',
    })
    expect(JSON.parse(payload.data_json)).toEqual({ detail: '夜间走廊推车声音较大，影响休息' })
    expect(payload.requestId).toBeTruthy()
    expect(payload.encounter_no).toBeUndefined()
    expect(uni.showToast).toHaveBeenCalledWith({ title: '请求已提交', icon: 'none' })
    expect(api.getInpatientPortal).toHaveBeenCalledTimes(2)
  })

  it('切换到归档病案只读查看快照与归档清单', async () => {
    const wrapper = mount(Page)
    hooks.load?.({ tab: 'archives' })
    hooks.show?.()
    await flushPromises()

    expect(api.listPatientMedicalRecordArchives).toHaveBeenCalledWith({ limit: 20, offset: 0 })
    expect(wrapper.text()).toContain('归档病案')
    expect(wrapper.text()).toContain('ARC_1')
    expect(wrapper.text()).toContain('ENC_OLD')
    expect(wrapper.text()).toContain('v2')
    expect(wrapper.text()).toContain('a'.repeat(64))

    await findButton(wrapper, '查看归档清单').trigger('tap')
    await flushPromises()
    expect(wrapper.text()).toContain('出院小结')
    expect(wrapper.text()).toContain('归档清单')
    expect(api.getInpatientPortal).not.toHaveBeenCalled()
  })

  it('支持从住院门户切换到归档病案按需加载', async () => {
    const wrapper = await mountPage()
    expect(api.listPatientMedicalRecordArchives).not.toHaveBeenCalled()
    await findButton(wrapper, '归档病案').trigger('tap')
    await flushPromises()
    expect(api.listPatientMedicalRecordArchives).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('ARC_1')

    await findButton(wrapper, '住院门户').trigger('tap')
    await flushPromises()
    expect(wrapper.text()).toContain('当前住院')
  })

  it('未登录时提示登录且不请求住院接口', async () => {
    vi.mocked(uni.getStorageSync).mockReturnValue('')
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('请先登录患者账号')
    expect(wrapper.find('a.login-link').exists() || wrapper.text().includes('前往登录')).toBe(true)
    expect(api.getInpatientPortal).not.toHaveBeenCalled()
    expect(api.getPatientInpatientBilling).not.toHaveBeenCalled()
  })
})
