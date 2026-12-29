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
import InpatientArchivePanel from '@/pages/inpatient/components/InpatientArchivePanel.vue'
import InpatientPortalPanel from '@/pages/inpatient/components/InpatientPortalPanel.vue'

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

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function archiveItem(archiveId: string, encounterNo = 'ENC_OLD') {
  return {
    archive_id: archiveId,
    encounter_no: encounterNo,
    case_no: 'CASE_1',
    snapshot_version: 1,
    snapshot_hash: 'b'.repeat(64),
    status: 'READY',
    created_at_ms: now - 1000,
  }
}

describe('患者住院服务页面', () => {
  it('展示在院摘要、护理等级、体征、临床结果、费用与待确认事项', async () => {
    const wrapper = await mountPage()

    expect(api.getInpatientPortal).toHaveBeenCalledTimes(1)
    expect(api.getPatientInpatientBilling).toHaveBeenCalledTimes(1)
    expect(api.getPatientInpatientBilling).toHaveBeenCalledWith({ encounter_no: 'ENC_1', limit: 100, offset: 0 })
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

  it('出院后 active_encounter 为空对象时不渲染空在院卡片', async () => {
    const portal = portalData().portal
    vi.mocked(api.getInpatientPortal).mockResolvedValue({
      portal: { ...portal, active_encounter: {}, encounters: [] },
    } as never)

    const wrapper = await mountPage()
    const text = wrapper.text()
    expect(text).not.toContain('当前住院')
    expect(text).not.toContain('状态未知')
    expect(wrapper.find('.hero-card').exists()).toBe(false)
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

  it('确认响应丢失后同内容重试遇 not found 按可能已处理刷新并本地标记', async () => {
    vi.mocked(api.respondPatientInpatientRecord)
      .mockRejectedValueOnce(Object.assign(new Error('请求超时，请稍后重试'), { code: 50401 }))
      .mockRejectedValueOnce(Object.assign(new Error('not found'), { code: 40401 }))
    const wrapper = await mountPage()

    const buttons = wrapper.findAll('button').filter(item => item.text().trim() === '查看并确认 / 拒绝')
    expect(buttons).toHaveLength(2)
    await buttons[0].trigger('tap')
    await flushPromises()
    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    expect(wrapper.text()).toContain('请求超时，请稍后重试')
    expect(wrapper.text()).not.toContain('该事项可能已处理')

    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    expect(api.respondPatientInpatientRecord).toHaveBeenCalledTimes(2)
    const first = vi.mocked(api.respondPatientInpatientRecord).mock.calls[0][1]
    const second = vi.mocked(api.respondPatientInpatientRecord).mock.calls[1][1]
    expect(second.requestId).toBe(first.requestId)
    const text = wrapper.text()
    expect(text).not.toContain('未找到对应住院记录')
    expect(text).toContain('该事项可能已处理，已刷新最新状态，请核对')
    expect(api.getInpatientPortal).toHaveBeenCalledTimes(2)
    expect(api.getPatientInpatientBilling).toHaveBeenCalledTimes(2)
    const pendingCards = wrapper.findAll('.pending-card').map(card => card.text())
    expect(pendingCards).toHaveLength(1)
    expect(pendingCards[0]).toContain('手术知情同意')
    expect(text).toContain('共 1 项')
    expect(wrapper.findAll('button').filter(item => item.text().trim() === '查看并确认 / 拒绝')).toHaveLength(1)
  })

  it('确认首次即返回 not found 时正常报错，重试仍不触发可能已处理兜底', async () => {
    vi.mocked(api.respondPatientInpatientRecord)
      .mockRejectedValueOnce(Object.assign(new Error('not found'), { code: 40401 }))
      .mockRejectedValueOnce(Object.assign(new Error('not found'), { code: 40401 }))
    const wrapper = await mountPage()

    const buttons = wrapper.findAll('button').filter(item => item.text().trim() === '查看并确认 / 拒绝')
    expect(buttons).toHaveLength(2)
    await buttons[0].trigger('tap')
    await flushPromises()
    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    expect(wrapper.text()).toContain('未找到对应住院记录')
    expect(wrapper.text()).not.toContain('该事项可能已处理')
    expect(api.getInpatientPortal).toHaveBeenCalledTimes(1)

    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    expect(api.respondPatientInpatientRecord).toHaveBeenCalledTimes(2)
    const first = vi.mocked(api.respondPatientInpatientRecord).mock.calls[0][1]
    const second = vi.mocked(api.respondPatientInpatientRecord).mock.calls[1][1]
    expect(second.requestId).toBe(first.requestId)
    expect(wrapper.text()).toContain('未找到对应住院记录')
    expect(wrapper.text()).not.toContain('该事项可能已处理')
    expect(api.getInpatientPortal).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('.pending-card')).toHaveLength(2)
    expect(uni.showToast).not.toHaveBeenCalled()
  })

  it('确认响应丢失后同内容重试遇版本冲突时同样按可能已处理刷新', async () => {
    vi.mocked(api.respondPatientInpatientRecord)
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockRejectedValueOnce(Object.assign(new Error('record version conflict'), { code: 40901 }))
    const wrapper = await mountPage()
    const buttons = wrapper.findAll('button').filter(item => item.text().trim() === '查看并确认 / 拒绝')
    await buttons[0].trigger('tap')
    await flushPromises()
    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    expect(wrapper.text()).toContain('网络异常')
    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    const text = wrapper.text()
    expect(text).not.toContain('记录已被更新')
    expect(text).toContain('该事项可能已处理，已刷新最新状态，请核对')
    expect(api.getInpatientPortal).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('.pending-card')).toHaveLength(1)
  })

  it('住院流程记录中的投诉状态显示已受理和已升级处理中文标签', async () => {
    const base = portalData().portal
    vi.mocked(api.getInpatientPortal).mockResolvedValue({
      portal: {
        ...base,
        records: [
          {
            record_id: 'IREC_COMPLAINT_ACK',
            resource_type: 'COMPLAINT',
            status: 'ACKNOWLEDGED',
            data_json: JSON.stringify({ title: '投诉已受理测试' }),
            updated_at_ms: now - 1000,
          },
          {
            record_id: 'IREC_COMPLAINT_ESC',
            resource_type: 'COMPLAINT',
            status: 'ESCALATED',
            data_json: JSON.stringify({ title: '投诉升级测试' }),
            updated_at_ms: now - 2000,
          },
        ],
      },
    } as never)
    const wrapper = await mountPage()
    const text = wrapper.text()
    expect(text).toContain('投诉已受理测试')
    expect(text).toContain('已受理')
    expect(text).toContain('投诉升级测试')
    expect(text).toContain('已升级处理')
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
    expect(findButton(wrapper, '归档病案').classes()).toContain('selected')

    await findButton(wrapper, '住院门户').trigger('tap')
    await flushPromises()
    expect(wrapper.text()).toContain('当前住院')
    expect(findButton(wrapper, '住院门户').classes()).toContain('selected')
  })

  it('旧归档入口深链（?tab=archives）仍直接进入住院服务归档 Tab', async () => {
    const wrapper = await mountPage({ tab: 'archives' })
    expect(findButton(wrapper, '归档病案').classes()).toContain('selected')
    expect(findButton(wrapper, '住院门户').exists()).toBe(true)
    expect(api.listPatientMedicalRecordArchives).toHaveBeenCalledWith({ limit: 20, offset: 0 })
    expect(wrapper.text()).toContain('ARC_1')
    expect(api.getInpatientPortal).not.toHaveBeenCalled()
  })

  it('未登录时提示登录且不请求住院接口', async () => {
    vi.mocked(uni.getStorageSync).mockReturnValue('')
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('请先登录患者账号')
    expect(wrapper.find('a.login-link').exists() || wrapper.text().includes('前往登录')).toBe(true)
    expect(api.getInpatientPortal).not.toHaveBeenCalled()
    expect(api.getPatientInpatientBilling).not.toHaveBeenCalled()
  })

  it('当前周期费用超过一页时分页拉取全部记录并汇总', async () => {
    const billingCalls: Array<{ encounter_no?: string; limit?: number; offset?: number } | undefined> = []
    vi.mocked(api.getPatientInpatientBilling).mockImplementation(async (params) => {
      billingCalls.push(params)
      const offset = params?.offset || 0
      if (offset === 0) {
        return {
          charges: Array.from({ length: 100 }, (_, index) => ({
            charge_id: `CHG_${index}`,
            encounter_no: 'ENC_1',
            item_code: '床位费',
            quantity: 1,
            amount_cents: 100,
            status: 'ACTIVE',
          })),
          settlements: [],
          adjustments: [],
          orders: [],
        } as never
      }
      if (offset === 100) {
        return {
          charges: Array.from({ length: 25 }, (_, index) => ({
            charge_id: `CHG_${100 + index}`,
            encounter_no: 'ENC_1',
            item_code: '护理费',
            quantity: 1,
            amount_cents: 100,
            status: 'ACTIVE',
          })),
          settlements: [],
          adjustments: [],
          orders: [],
        } as never
      }
      throw new Error(`非法 offset ${offset}`)
    })
    const wrapper = await mountPage()
    expect(billingCalls).toEqual([
      { encounter_no: 'ENC_1', limit: 100, offset: 0 },
      { encounter_no: 'ENC_1', limit: 100, offset: 100 },
    ])
    expect(wrapper.text()).toContain('¥125.00')
  })

  it('费用分页跨页按唯一键去重后汇总，并继续请求到短页停止', async () => {
    const billingCalls: Array<{ encounter_no?: string; limit?: number; offset?: number } | undefined> = []
    vi.mocked(api.getPatientInpatientBilling).mockImplementation(async (params) => {
      billingCalls.push(params)
      const offset = params?.offset || 0
      if (offset === 0) {
        return {
          charges: Array.from({ length: 100 }, (_, index) => ({
            charge_id: `CHG_${index}`,
            encounter_no: 'ENC_1',
            item_code: '床位费',
            quantity: 1,
            amount_cents: 100,
            status: 'ACTIVE',
          })),
          adjustments: [
            { adjustment_id: 'ADJ_1', encounter_no: 'ENC_1', charge_id: 'CHG_0', adjustment_cents: -1000, status: 'APPLIED' },
          ],
          settlements: [
            { settlement_id: 'STL_1', encounter_no: 'ENC_1', version: 1, status: 'PRE_SETTLED', total_charge_cents: 10000, paid_cents: 1000, refunded_cents: 0, net_due_cents: 9000 },
          ],
          orders: [
            { order_no: 'ORD_1', total_amount_cents: 10000, status: 'PAID' },
          ],
        } as never
      }
      if (offset === 100) {
        return {
          charges: [
            {
              charge_id: 'CHG_99',
              encounter_no: 'ENC_1',
              item_code: '床位费',
              quantity: 1,
              amount_cents: 100,
              status: 'ACTIVE',
            },
            {
              charge_id: 'CHG_100',
              encounter_no: 'ENC_1',
              item_code: '护理费',
              quantity: 1,
              amount_cents: 100,
              status: 'ACTIVE',
            },
          ],
          adjustments: [
            { adjustment_id: 'ADJ_1', encounter_no: 'ENC_1', charge_id: 'CHG_0', adjustment_cents: -1000, status: 'APPLIED' },
          ],
          settlements: [
            { settlement_id: 'STL_1', encounter_no: 'ENC_1', version: 1, status: 'PRE_SETTLED', total_charge_cents: 10000, paid_cents: 1000, refunded_cents: 0, net_due_cents: 9000 },
            { settlement_id: 'STL_1', encounter_no: 'ENC_1', version: 2, status: 'SETTLED', total_charge_cents: 10100, paid_cents: 10100, refunded_cents: 0, net_due_cents: 0 },
          ],
          orders: [
            { order_no: 'ORD_1', total_amount_cents: 10000, status: 'PAID' },
            { order_no: 'ORD_2', total_amount_cents: 100, status: 'PAID' },
          ],
        } as never
      }
      throw new Error(`非法 offset ${offset}`)
    })
    const wrapper = await mountPage()
    expect(billingCalls).toEqual([
      { encounter_no: 'ENC_1', limit: 100, offset: 0 },
      { encounter_no: 'ENC_1', limit: 100, offset: 100 },
    ])
    // 101 条费用 × 100 分 - 一次 1000 分调整 = 9100 分（¥91.00）。
    // 若重复计入则为 ¥82.00（均重复）、¥81.00（仅费用去重）或 ¥92.00（仅调整去重）。
    const text = wrapper.text()
    expect(text).toContain('¥91.00')
    expect(text).not.toContain('¥82.00')
    expect(text).not.toContain('¥81.00')
    expect(text).not.toContain('¥92.00')
    expect(text).not.toContain('费用记录超过 5000 条')
    const billingProp = wrapper.findComponent(InpatientPortalPanel).props('billing') as {
      charges?: Array<{ charge_id: string }>
      settlements?: Array<{ settlement_id: string; version?: number }>
      adjustments?: Array<{ adjustment_id: string }>
      orders?: Array<{ order_no: string }>
    }
    expect(billingProp.charges).toHaveLength(101)
    expect(billingProp.charges?.map(item => item.charge_id)).toEqual(
      expect.arrayContaining(['CHG_0', 'CHG_99', 'CHG_100']),
    )
    expect(billingProp.adjustments).toHaveLength(1)
    expect(billingProp.settlements).toHaveLength(2)
    expect(billingProp.orders).toHaveLength(2)
  })

  it('费用分页去重后仍按原始页长度继续翻页，不会因重复记录提前停止', async () => {
    const offsets: number[] = []
    vi.mocked(api.getPatientInpatientBilling).mockImplementation(async (params) => {
      const offset = params?.offset || 0
      offsets.push(offset)
      if (offset === 0) {
        return {
          charges: Array.from({ length: 100 }, (_, index) => ({
            charge_id: `CHG_${index}`,
            encounter_no: 'ENC_1',
            amount_cents: 100,
            status: 'ACTIVE',
          })),
          settlements: [],
          adjustments: [],
          orders: [],
        } as never
      }
      if (offset === 100) {
        return {
          charges: Array.from({ length: 100 }, (_, index) => ({
            charge_id: `CHG_${index}`,
            encounter_no: 'ENC_1',
            amount_cents: 100,
            status: 'ACTIVE',
          })),
          settlements: [],
          adjustments: [],
          orders: [],
        } as never
      }
      if (offset === 200) {
        return {
          charges: [
            { charge_id: 'CHG_NEW', encounter_no: 'ENC_1', amount_cents: 100, status: 'ACTIVE' },
          ],
          settlements: [],
          adjustments: [],
          orders: [],
        } as never
      }
      throw new Error(`非法 offset ${offset}`)
    })
    const wrapper = await mountPage()
    expect(offsets).toEqual([0, 100, 200])
    expect(wrapper.text()).toContain('¥101.00')
    expect(wrapper.text()).not.toContain('¥201.00')
    expect(wrapper.text()).not.toContain('¥100.00')
  })

  it('费用分页达到 50 页上限时提示截断，重新加载后清除提示', async () => {
    const offsets: number[] = []
    vi.mocked(api.getPatientInpatientBilling).mockImplementation(async (params) => {
      const offset = params?.offset || 0
      offsets.push(offset)
      return {
        charges: Array.from({ length: 100 }, (_, index) => ({
          charge_id: `CHG_${offset + index}`,
          encounter_no: 'ENC_1',
          item_code: '床位费',
          quantity: 1,
          amount_cents: 100,
          status: 'ACTIVE',
        })),
        settlements: [],
        adjustments: [],
        orders: [],
      } as never
    })
    const wrapper = await mountPage()
    expect(offsets).toHaveLength(50)
    expect(offsets[49]).toBe(4900)
    expect(wrapper.text()).toContain('费用记录超过 5000 条，当前汇总仅包含最近 5000 条，请以医院结算为准')
    expect(wrapper.text()).toContain('¥5000.00')

    vi.mocked(api.getPatientInpatientBilling).mockResolvedValue({
      charges: [
        { charge_id: 'CHG_1', encounter_no: 'ENC_1', item_code: '床位费', quantity: 1, amount_cents: 12345, status: 'ACTIVE' },
      ],
      settlements: [],
      adjustments: [],
      orders: [],
    } as never)
    await findButton(wrapper, '刷新').trigger('tap')
    await flushPromises()
    expect(wrapper.text()).not.toContain('费用记录超过 5000 条')
    expect(wrapper.text()).toContain('¥123.45')
  })

  it('费用分页中途失败时展示错误且不渲染截断汇总', async () => {
    let call = 0
    vi.mocked(api.getPatientInpatientBilling).mockImplementation(async () => {
      call++
      if (call === 1) {
        return {
          charges: Array.from({ length: 100 }, (_, index) => ({
            charge_id: `CHG_${index}`,
            encounter_no: 'ENC_1',
            item_code: '床位费',
            quantity: 1,
            amount_cents: 100,
            status: 'ACTIVE',
          })),
          settlements: [],
          adjustments: [],
          orders: [],
        } as never
      }
      throw new Error('服务暂时不可用')
    })
    const wrapper = await mountPage()
    expect(api.getPatientInpatientBilling).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('服务暂时不可用')
    expect(wrapper.text()).not.toContain('¥100.00')
    expect(wrapper.text()).not.toContain('有效费用合计')
  })

  it('同一结算单多个历史版本按最新快照汇总，不重复累计已支付', async () => {
    vi.mocked(api.getPatientInpatientBilling).mockResolvedValue({
      charges: [
        { charge_id: 'CHG_1', encounter_no: 'ENC_1', item_code: '床位费', quantity: 1, amount_cents: 12345, status: 'ACTIVE' },
      ],
      settlements: [
        { settlement_id: 'STL_1', encounter_no: 'ENC_1', version: 1, status: 'SETTLED', total_charge_cents: 12345, paid_cents: 5000, refunded_cents: 0, net_due_cents: 0 },
        { settlement_id: 'STL_1', encounter_no: 'ENC_1', version: 2, status: 'SETTLED', total_charge_cents: 12345, paid_cents: 12345, refunded_cents: 0, net_due_cents: 0 },
      ],
      adjustments: [],
      orders: [],
    } as never)
    const wrapper = await mountPage()
    const text = wrapper.text()
    expect(text).toContain('¥123.45')
    expect(text).not.toContain('¥173.45')
    expect(text).toContain('已结算')
  })

  it('跨周期费用与结算不混入当前住院周期汇总', async () => {
    vi.mocked(api.getPatientInpatientBilling).mockResolvedValue({
      charges: [
        { charge_id: 'CHG_1', encounter_no: 'ENC_1', item_code: '床位费', quantity: 1, amount_cents: 10000, status: 'ACTIVE' },
        { charge_id: 'CHG_OLD', encounter_no: 'ENC_OLD', item_code: '旧周期费用', quantity: 1, amount_cents: 50000, status: 'ACTIVE' },
      ],
      settlements: [
        { settlement_id: 'STL_1', encounter_no: 'ENC_1', version: 1, status: 'PRE_SETTLED', total_charge_cents: 10000, paid_cents: 2000, refunded_cents: 0, net_due_cents: 8000 },
        { settlement_id: 'STL_OLD', encounter_no: 'ENC_OLD', version: 1, status: 'PRE_SETTLED', total_charge_cents: 50000, paid_cents: 0, refunded_cents: 0, net_due_cents: 50000 },
      ],
      adjustments: [],
      orders: [],
    } as never)
    const wrapper = await mountPage()
    const text = wrapper.text()
    expect(text).toContain('¥100.00')
    expect(text).toContain('¥20.00')
    expect(text).toContain('¥80.00')
    expect(text).not.toContain('¥500.00')
    expect(text).not.toContain('¥600.00')
  })

  it('有效费用合计纳入 ACTIVE 费用的 APPLIED 调整，忽略未生效与作废费用调整', async () => {
    vi.mocked(api.getPatientInpatientBilling).mockResolvedValue({
      charges: [
        { charge_id: 'CHG_1', encounter_no: 'ENC_1', item_code: '床位费', quantity: 1, amount_cents: 10000, status: 'ACTIVE' },
        { charge_id: 'CHG_VOID', encounter_no: 'ENC_1', item_code: '检查费', quantity: 1, amount_cents: 5000, status: 'VOIDED' },
      ],
      settlements: [],
      adjustments: [
        { adjustment_id: 'ADJ_1', encounter_no: 'ENC_1', charge_id: 'CHG_1', adjustment_cents: -2000, status: 'APPLIED' },
        { adjustment_id: 'ADJ_2', encounter_no: 'ENC_1', charge_id: 'CHG_1', adjustment_cents: 3000, status: 'PENDING' },
        { adjustment_id: 'ADJ_3', encounter_no: 'ENC_1', charge_id: 'CHG_VOID', adjustment_cents: -1000, status: 'APPLIED' },
      ],
      orders: [],
    } as never)
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('¥80.00')
    expect(wrapper.text()).not.toContain('¥110.00')
    expect(wrapper.text()).not.toContain('¥130.00')
  })

  it('确认/拒绝失败后修改原因或动作重试使用新的 requestId', async () => {
    vi.mocked(api.respondPatientInpatientRecord)
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockResolvedValueOnce({ record: { record_id: 'IREC_CONFIRM', resource_type: 'PATIENT_CONFIRMATION', status: 'REFUSED' } } as never)
    const wrapper = await mountPage()
    const buttons = wrapper.findAll('button').filter(item => item.text().trim() === '查看并确认 / 拒绝')
    await buttons[0].trigger('tap')
    await flushPromises()
    const reason = wrapper.find('textarea.reason-input')
    await reason.setValue('原因一')
    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    const first = vi.mocked(api.respondPatientInpatientRecord).mock.calls[0][1]
    expect(first.requestId).toBeTruthy()

    await reason.setValue('原因二')
    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    const second = vi.mocked(api.respondPatientInpatientRecord).mock.calls[1][1]
    expect(second.requestId).toBeTruthy()
    expect(second.requestId).not.toBe(first.requestId)

    await findButton(wrapper, '拒绝').trigger('tap')
    await findButton(wrapper, '确认拒绝').trigger('tap')
    await flushPromises()
    const third = vi.mocked(api.respondPatientInpatientRecord).mock.calls[2][1]
    expect(third.action).toBe('REFUSE')
    expect(third.requestId).toBeTruthy()
    expect(third.requestId).not.toBe(second.requestId)
    expect(third.requestId).not.toBe(first.requestId)
  })

  it('提交请求失败后相同载荷重试复用 requestId，任一字段变化后生成新 requestId，成功后重置', async () => {
    vi.mocked(api.submitPatientInpatientRequest)
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockRejectedValueOnce(new Error('网络异常'))
    const wrapper = await mountPage()
    const titleInput = wrapper.find('input.field')
    const detailInput = wrapper.find('textarea.detail-input')
    await titleInput.setValue('标题A')
    await detailInput.setValue('说明A')
    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    const calls = vi.mocked(api.submitPatientInpatientRequest).mock.calls
    expect(calls).toHaveLength(1)
    const firstId = calls[0][0].requestId
    expect(firstId).toBeTruthy()

    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    expect(calls).toHaveLength(2)
    expect(calls[1][0].requestId).toBe(firstId)

    await detailInput.setValue('说明B')
    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    expect(calls).toHaveLength(3)
    const detailChangedId = calls[2][0].requestId
    expect(detailChangedId).not.toBe(firstId)

    await titleInput.setValue('标题B')
    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    expect(calls).toHaveLength(4)
    const titleChangedId = calls[3][0].requestId
    expect(titleChangedId).not.toBe(detailChangedId)

    await findButton(wrapper, '满意度反馈').trigger('tap')
    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    expect(calls).toHaveLength(5)
    expect(calls[4][0].request_type).toBe('SATISFACTION')
    const typeChangedId = calls[4][0].requestId
    expect(typeChangedId).not.toBe(titleChangedId)

    await findButton(wrapper, 'ENC_1').trigger('tap')
    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    expect(calls).toHaveLength(6)
    expect(calls[5][0].encounter_no).toBe('ENC_1')
    const encounterChangedId = calls[5][0].requestId
    expect(encounterChangedId).not.toBe(typeChangedId)

    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    expect(calls).toHaveLength(7)
    expect(calls[6][0].requestId).toBe(encounterChangedId)
    expect(uni.showToast).toHaveBeenCalledWith({ title: '请求已提交', icon: 'none' })

    await wrapper.find('input.field').setValue('新请求')
    await wrapper.find('textarea.detail-input').setValue('新说明')
    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    expect(calls).toHaveLength(8)
    expect(calls[7][0].requestId).not.toBe(encounterChangedId)
  })

  it('无预入院登记时不提供 ADMISSION_INFO 选项并提示需先登记预入院', async () => {
    const wrapper = await mountPage()
    expect(wrapper.findAll('button').some(item => item.text().trim() === '入院资料补充')).toBe(false)
    expect(wrapper.text()).toContain('需先由医院登记预入院')
  })

  it('有预入院登记时可选择并提交 ADMISSION_INFO，预入院被清空后自动切回默认类型', async () => {
    const base = portalData().portal
    const preAdmission = {
      pre_admission_no: 'PRE_1',
      case_no: 'CASE_1',
      patient_id: 'P10001',
      status: 'WAITING',
    }
    vi.mocked(api.getInpatientPortal).mockResolvedValue({
      portal: { ...base, pre_admissions: [preAdmission] },
    } as never)
    const wrapper = await mountPage()
    const admissionButton = wrapper.findAll('button').find(item => item.text().trim() === '入院资料补充')
    expect(admissionButton).toBeTruthy()
    await admissionButton!.trigger('tap')
    await flushPromises()
    expect(wrapper.find('input.field').attributes('placeholder')).toBe('例如 补充既往用药与过敏信息')

    vi.mocked(api.getInpatientPortal).mockResolvedValue({
      portal: { ...base, pre_admissions: [] },
    } as never)
    await findButton(wrapper, '刷新').trigger('tap')
    await flushPromises()
    expect(wrapper.findAll('button').some(item => item.text().trim() === '入院资料补充')).toBe(false)
    expect(wrapper.find('input.field').attributes('placeholder')).toBe('例如 对病区服务的建议')

    vi.mocked(api.getInpatientPortal).mockResolvedValue({
      portal: { ...base, pre_admissions: [preAdmission] },
    } as never)
    await findButton(wrapper, '刷新').trigger('tap')
    await flushPromises()
    const restoredButton = wrapper.findAll('button').find(item => item.text().trim() === '入院资料补充')
    expect(restoredButton).toBeTruthy()
    await restoredButton!.trigger('tap')
    await wrapper.find('input.field').setValue('补充过敏史')
    await wrapper.find('textarea.detail-input').setValue('对青霉素过敏')
    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    expect(api.submitPatientInpatientRequest).toHaveBeenCalledWith(expect.objectContaining({
      request_type: 'ADMISSION_INFO',
      title: '补充过敏史',
      data_json: JSON.stringify({ detail: '对青霉素过敏' }),
    }))
  })

  it('住院门户超时将挂号超时文案映射为住院专用超时提示', async () => {
    vi.mocked(api.getInpatientPortal).mockRejectedValue(
      new Error('确认挂号请求超时，请点击“重试确认”查询预约结果。'),
    )
    const wrapper = await mountPage()
    const text = wrapper.text()
    expect(text).toContain('查询住院信息超时，请稍后重试')
    expect(text).not.toContain('确认挂号请求超时')
    expect(text).not.toContain('重试确认')
    expect(findButton(wrapper, '重新加载')).toBeTruthy()
  })

  it('费用加载超时展示住院超时文案而非挂号重试确认', async () => {
    vi.mocked(api.getPatientInpatientBilling).mockRejectedValue(
      new Error('确认挂号请求超时，请点击“重试确认”查询预约结果。'),
    )
    const wrapper = await mountPage()
    const text = wrapper.text()
    expect(text).toContain('查询住院信息超时，请稍后重试')
    expect(text).not.toContain('确认挂号请求超时')
    expect(text).not.toContain('重试确认')
  })

  it('确认/拒绝提交遇到 401 时清空旧数据并回到登录引导', async () => {
    vi.mocked(api.respondPatientInpatientRecord).mockRejectedValue(
      Object.assign(new Error('登录已过期，请重新登录'), { code: 401 }),
    )
    const wrapper = await mountPage()
    const buttons = wrapper.findAll('button').filter(item => item.text().trim() === '查看并确认 / 拒绝')
    await buttons[0].trigger('tap')
    await flushPromises()
    await findButton(wrapper, '确认提交').trigger('tap')
    await flushPromises()
    const text = wrapper.text()
    expect(text).toContain('请先登录患者账号')
    expect(text).toContain('登录已过期，请重新登录后查看住院信息')
    expect(text).toContain('前往登录')
    expect(text).not.toContain('当前住院')
    expect(text).not.toContain('ENC_1')
    expect(text).not.toContain('查看并确认 / 拒绝')
    expect(text).not.toContain('共 2 项')
    expect(uni.removeStorageSync).toHaveBeenCalled()
  })

  it('提交请求遇到 401 时清空旧数据并回到登录引导', async () => {
    vi.mocked(api.submitPatientInpatientRequest).mockRejectedValue(
      Object.assign(new Error('登录已过期，请重新登录'), { code: 401 }),
    )
    const wrapper = await mountPage()
    await wrapper.find('input.field').setValue('标题')
    await wrapper.find('textarea.detail-input').setValue('说明')
    await findButton(wrapper, '提交请求').trigger('tap')
    await flushPromises()
    const text = wrapper.text()
    expect(text).toContain('请先登录患者账号')
    expect(text).toContain('前往登录')
    expect(text).not.toContain('当前住院')
    expect(text).not.toContain('ENC_1')
    expect(text).not.toContain('提交服务请求')
  })

  it('费用加载遇到 401 时清空住院门户与费用并回到登录引导', async () => {
    vi.mocked(api.getPatientInpatientBilling).mockRejectedValue(
      Object.assign(new Error('登录已过期，请重新登录'), { code: 401 }),
    )
    const wrapper = await mountPage()
    const text = wrapper.text()
    expect(text).toContain('请先登录患者账号')
    expect(text).toContain('前往登录')
    expect(text).not.toContain('当前住院')
    expect(text).not.toContain('ENC_1')
    expect(text).not.toContain('住院费用')
  })

  it('归档加载遇到 401 时清空归档并回到登录引导', async () => {
    vi.mocked(api.listPatientMedicalRecordArchives).mockRejectedValue(
      Object.assign(new Error('登录已过期，请重新登录'), { code: 401 }),
    )
    const wrapper = await mountPage({ tab: 'archives' })
    const text = wrapper.text()
    expect(text).toContain('请先登录患者账号')
    expect(text).toContain('前往登录')
    expect(text).not.toContain('ARC_1')
    expect(text).not.toContain('归档清单')
  })

  it('加载更多失败时保留已有归档与重试入口，不显示已全部加载', async () => {
    vi.mocked(api.listPatientMedicalRecordArchives)
      .mockResolvedValueOnce({
        archives: Array.from({ length: 20 }, (_, index) => archiveItem(`ARC_${index}`)),
      } as never)
      .mockRejectedValueOnce(new Error('网络异常'))
      .mockResolvedValueOnce({ archives: [archiveItem('ARC_20')] } as never)
    const wrapper = await mountPage({ tab: 'archives' })
    expect(wrapper.text()).toContain('ARC_0')
    expect(wrapper.text()).not.toContain('已显示全部归档病案')
    await findButton(wrapper, '加载更多').trigger('tap')
    await flushPromises()
    expect(vi.mocked(api.listPatientMedicalRecordArchives)).toHaveBeenLastCalledWith({ limit: 20, offset: 20 })
    expect(wrapper.text()).toContain('网络异常')
    expect(wrapper.text()).toContain('ARC_0')
    expect(findButton(wrapper, '加载更多')).toBeTruthy()
    expect(wrapper.text()).not.toContain('已显示全部归档病案')

    await findButton(wrapper, '加载更多').trigger('tap')
    await flushPromises()
    expect(vi.mocked(api.listPatientMedicalRecordArchives)).toHaveBeenCalledTimes(3)
    expect(wrapper.text()).toContain('ARC_20')
    expect(wrapper.text()).toContain('已显示全部归档病案')
  })

  it('归档加载中调用 reload 会发起新请求并丢弃旧响应', async () => {
    const first = deferred<{ archives: ReturnType<typeof archiveItem>[] }>()
    const second = deferred<{ archives: ReturnType<typeof archiveItem>[] }>()
    vi.mocked(api.listPatientMedicalRecordArchives)
      .mockImplementationOnce(() => first.promise as never)
      .mockImplementationOnce(() => second.promise as never)
    const wrapper = mount(InpatientArchivePanel, { props: { active: true, token: 'token-A' } })
    await flushPromises()
    expect(api.listPatientMedicalRecordArchives).toHaveBeenCalledTimes(1)

    void (wrapper.vm as unknown as { reload: () => Promise<void> }).reload()
    await flushPromises()
    expect(api.listPatientMedicalRecordArchives).toHaveBeenCalledTimes(2)
    expect(api.listPatientMedicalRecordArchives).toHaveBeenLastCalledWith({ limit: 20, offset: 0 })

    second.resolve({ archives: [archiveItem('ARC_NEW')] })
    await flushPromises()
    expect(wrapper.text()).toContain('ARC_NEW')

    first.resolve({ archives: [archiveItem('ARC_STALE')] })
    await flushPromises()
    expect(wrapper.text()).toContain('ARC_NEW')
    expect(wrapper.text()).not.toContain('ARC_STALE')
  })

  it('归档面板 token 从 A 切换到 B 后丢弃 A 的延迟响应', async () => {
    const first = deferred<{ archives: ReturnType<typeof archiveItem>[] }>()
    const second = deferred<{ archives: ReturnType<typeof archiveItem>[] }>()
    vi.mocked(api.listPatientMedicalRecordArchives)
      .mockImplementationOnce(() => first.promise as never)
      .mockImplementationOnce(() => second.promise as never)
    const wrapper = mount(InpatientArchivePanel, { props: { active: true, token: 'token-A' } })
    await flushPromises()
    expect(api.listPatientMedicalRecordArchives).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ token: 'token-B' })
    await flushPromises()
    expect(api.listPatientMedicalRecordArchives).toHaveBeenCalledTimes(2)

    second.resolve({ archives: [archiveItem('ARC_B', 'ENC_B')] })
    await flushPromises()
    expect(wrapper.text()).toContain('ARC_B')
    expect(wrapper.text()).toContain('ENC_B')

    first.resolve({ archives: [archiveItem('ARC_A', 'ENC_A')] })
    await flushPromises()
    expect(wrapper.text()).toContain('ARC_B')
    expect(wrapper.text()).toContain('ENC_B')
    expect(wrapper.text()).not.toContain('ARC_A')
    expect(wrapper.text()).not.toContain('ENC_A')
  })

  it('页面切号后归档仅展示新账号数据，旧账号延迟响应不写入', async () => {
    const oldAccount = deferred<{ archives: ReturnType<typeof archiveItem>[] }>()
    vi.mocked(api.listPatientMedicalRecordArchives)
      .mockImplementationOnce(() => oldAccount.promise as never)
      .mockResolvedValueOnce({ archives: [archiveItem('ARC_B', 'ENC_B')] } as never)
    const wrapper = mount(Page)
    hooks.load?.({ tab: 'archives' })
    hooks.show?.()
    await flushPromises()
    expect(api.listPatientMedicalRecordArchives).toHaveBeenCalledTimes(1)

    vi.mocked(uni.getStorageSync).mockReturnValue('patient-token-B')
    hooks.show?.()
    await flushPromises()
    expect(api.listPatientMedicalRecordArchives).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('ARC_B')
    expect(wrapper.text()).toContain('ENC_B')

    oldAccount.resolve({ archives: [archiveItem('ARC_A', 'ENC_A')] })
    await flushPromises()
    expect(wrapper.text()).toContain('ARC_B')
    expect(wrapper.text()).not.toContain('ARC_A')
    expect(wrapper.text()).not.toContain('ENC_A')
  })
})
