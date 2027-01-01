import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

const route = vi.hoisted(() => ({ query: {} }))
const routerPush = vi.hoisted(() => vi.fn())
const routerReplace = vi.hoisted(() => vi.fn())

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: routerPush, replace: routerReplace })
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

import * as api from '@/api/caseAssistant'
import InpatientHomeView from '@/views/case-assistant/InpatientHomeView.vue'

const preAdmissions = [
  {
    pre_admission_no: 'PRE_ACTIVE',
    case_no: 'CASE_1',
    patient_id: 'P10001',
    status: 'RESERVED',
    priority: 'NORMAL',
    source: 'DIRECT',
    preferred_ward_id: 'WARD_1',
    preferred_bed_id: 'BED_1',
    reserved_bed_id: 'BED_1',
    department: '呼吸内科',
    admission_reason: '胸闷待查',
    preliminary_diagnosis: '冠心病？',
    version: 1,
    created_at_ms: 1700000000000
  },
  {
    pre_admission_no: 'PRE_CANCELLED',
    case_no: 'CASE_OLD',
    patient_id: 'P10002',
    status: 'CANCELLED',
    priority: 'NORMAL',
    source: 'DIRECT',
    preferred_ward_id: 'WARD_1',
    department: '呼吸内科',
    admission_reason: '已取消',
    version: 2,
    created_at_ms: 1700000000000
  }
]

const encounters = [
  {
    encounter_no: 'ENC_IN',
    case_no: 'CASE_1',
    patient_id: 'P10001',
    status: 'IN_HOSPITAL',
    department: '呼吸内科',
    ward_id: 'WARD_1',
    bed_id: 'BED_1',
    admitted_at_ms: 1700000000000
  },
  {
    encounter_no: 'ENC_DISCHARGED',
    case_no: 'CASE_2',
    patient_id: 'P10002',
    status: 'DISCHARGED',
    department: '心内科',
    ward_id: 'WARD_1',
    admitted_at_ms: 1700000000000,
    discharged_at_ms: 1700100000000
  },
  {
    encounter_no: 'ENC_ARCHIVED',
    case_no: 'CASE_3',
    patient_id: 'P10003',
    status: 'ARCHIVED',
    department: '消化内科',
    ward_id: 'WARD_1',
    admitted_at_ms: 1700000000000,
    discharged_at_ms: 1700200000000
  }
]

async function mountHub() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(InpatientHomeView, {
    global: { plugins: [pinia, ElementPlus] }
  })
  await flushPromises()
  return wrapper
}

function findDialog(wrapper, keyword) {
  const dialog = wrapper.findAll('.el-dialog').find((item) => item.text().includes(keyword))
  if (!dialog) throw new Error(`找不到弹窗：${keyword}`)
  return dialog
}

function findButton(root, text) {
  const button = root.findAll('button').find((item) => item.text().trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
}

describe('住院管理首页（统一住院入口）', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn?.mockReset?.())
    route.query = {}
    routerPush.mockReset()
    routerReplace.mockReset()
    sessionStorage.clear()
    api.listWards.mockResolvedValue({
      wards: [{ ward_id: 'WARD_1', name: '呼吸内科病区', department: '呼吸内科', enabled: true }]
    })
    api.listBeds.mockResolvedValue({
      beds: [{ bed_id: 'BED_1', ward_id: 'WARD_1', room_no: '301', bed_no: '1', status: 'AVAILABLE', allowed_gender: 'ANY' }]
    })
    api.listPreAdmissions.mockResolvedValue({ pre_admissions: preAdmissions })
    api.listEncounters.mockResolvedValue({ encounters })
    api.listCases.mockResolvedValue({
      cases: [
        { patient_id: 'P10001', profile: { display_name: '张明' } },
        { patient_id: 'P10002', profile: { display_name: '李华' } },
        { patient_id: 'P10003', profile: { display_name: '王芳' } }
      ]
    })
    api.getCase.mockResolvedValue({
      inpatient_case: {
        case_no: 'CASE_1',
        patient_id: 'P10001',
        version: 1,
        profile: { display_name: '张明' }
      }
    })
    api.createCase.mockResolvedValue({
      inpatient_case: { case_no: 'CASE_NEW', patient_id: 'P10009', version: 1, profile: {} }
    })
  })

  it('以三个状态标签展示待入院、在院和已出院患者，并过滤掉已取消预入院', async () => {
    const wrapper = await mountHub()

    expect(wrapper.find('h1').text()).toBe('住院管理')
    expect(wrapper.text()).toContain('待入院（1）')
    expect(wrapper.text()).toContain('在院（1）')
    expect(wrapper.text()).toContain('已出院（2）')
    expect(wrapper.text()).toContain('PRE_ACTIVE')
    expect(wrapper.text()).not.toContain('PRE_CANCELLED')
    expect(wrapper.text()).toContain('ENC_IN')
    expect(wrapper.text()).toContain('ENC_DISCHARGED')
    expect(wrapper.text()).toContain('ENC_ARCHIVED')
    expect(wrapper.text()).toContain('张明（P10001）')
    expect(wrapper.text()).toContain('李华（P10002）')
    expect(wrapper.text()).toContain('王芳（P10003）')
    expect(api.listPreAdmissions).toHaveBeenCalled()
    expect(api.listEncounters).toHaveBeenCalledWith({ limit: 100, offset: 0 })
    wrapper.unmount()
  })

  it('从门诊转住院跳转进入时按患者编号筛选待入院列表', async () => {
    route.query = { tab: 'pending', patient_id: 'P10001' }
    const wrapper = await mountHub()

    expect(api.listPreAdmissions).toHaveBeenCalledWith(
      expect.objectContaining({ patient_id: 'P10001', status: undefined })
    )
    expect(wrapper.find('input[placeholder="按患者编号筛选"]').element.value).toBe('P10001')
    wrapper.unmount()
  })

  it('点击「新建住院」先建立或打开病案，再带着病案号进入预入院登记', async () => {
    const wrapper = await mountHub()

    await findButton(wrapper, '新建住院').trigger('click')
    const patientDialog = findDialog(wrapper, '第一步 选择患者')
    await patientDialog.find('input[placeholder="例如 P10001"]').setValue('P10009')
    await findButton(patientDialog, '下一步：登记预入院').trigger('click')
    await flushPromises()

    expect(api.createCase).toHaveBeenCalledWith({ patient_id: 'P10009', reason: '建立住院病案' })
    const admissionDialog = findDialog(wrapper, '新建预入院')
    const caseItem = admissionDialog
      .findAll('.el-form-item')
      .find((item) => item.text().includes('病案号'))
    expect(caseItem.find('input').element.value).toBe('CASE_NEW')
    wrapper.unmount()
  })

  it('从待入院列表可直接打开病案资料弹窗维护性别/过敏史等信息', async () => {
    const wrapper = await mountHub()

    await findButton(wrapper, '病案资料').trigger('click')
    await flushPromises()

    expect(api.getCase).toHaveBeenCalledWith('CASE_1')
    expect(findDialog(wrapper, '编辑病案资料').exists()).toBe(true)
    wrapper.unmount()
  })

  it('新建住院时病案创建失败在第一步弹窗内提示，不进入预入院登记', async () => {
    api.createCase.mockRejectedValueOnce(Object.assign(new Error('无权访问患者'), { code: 40401 }))
    const wrapper = await mountHub()

    await findButton(wrapper, '新建住院').trigger('click')
    const patientDialog = findDialog(wrapper, '第一步 选择患者')
    await patientDialog.find('input[placeholder="例如 P10001"]').setValue('P10009')
    await findButton(patientDialog, '下一步：登记预入院').trigger('click')
    await flushPromises()

    expect(patientDialog.text()).toContain('未找到该患者，或当前账号暂无该患者的病案管理权限')
    expect(wrapper.text()).not.toContain('新建预入院')
    wrapper.unmount()
  })

  it('待入院列表展示门诊来源回链，支持本地关键词筛选，并可直接导入门诊/健康档案资料', async () => {
    api.listPreAdmissions.mockResolvedValue({
      pre_admissions: [
        {
          ...preAdmissions[0],
          pre_admission_no: 'PRE_OUT',
          source: 'OUTPATIENT',
          source_encounter_id: 'ENC_VISIT_1',
        },
        { ...preAdmissions[0], pre_admission_no: 'PRE_DIRECT', case_no: 'CASE_2', patient_id: 'P10002', source: 'DIRECT', source_encounter_id: '' }
      ]
    })
    const wrapper = await mountHub()

    expect(wrapper.text()).toContain('门诊就诊号')
    expect(wrapper.text()).toContain('ENC_VISIT_1')
    expect(wrapper.text()).toContain('通知')
    await findButton(wrapper, '查看门诊病历').trigger('click')
    expect(routerPush).toHaveBeenCalledWith('/outpatient/ENC_VISIT_1')

    const keywordInput = wrapper.find('input[placeholder="筛选预入院号 / 病案号 / 姓名 / 门诊就诊号 / 科室"]')
    await keywordInput.setValue('李华')
    expect(wrapper.text()).not.toContain('PRE_OUT')
    expect(wrapper.text()).toContain('PRE_DIRECT')
    await keywordInput.setValue('ENC_VISIT_1')
    expect(wrapper.text()).toContain('PRE_OUT')
    expect(wrapper.text()).not.toContain('PRE_DIRECT')
    await keywordInput.setValue('')

    await findButton(wrapper, '导入资料').trigger('click')
    await flushPromises()
    expect(api.getCase).toHaveBeenCalledWith('CASE_1')
    expect(document.body.textContent).toContain('从健康档案导入')
    wrapper.unmount()
  })

  it('顶部「AI 助手」按钮跳转 AI 病历助手页', async () => {
    const wrapper = await mountHub()
    await findButton(wrapper, 'AI 助手').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ name: 'InpatientAgentTasks' })
    wrapper.unmount()
  })

  it('在页头行内展示 AI 助手状态小字，未就绪时给出中文原因与模板模式说明', async () => {
    api.getAssistantAiStatus.mockResolvedValue({
      document_generation: { enabled: false, ready: false, reason: 'MODEL_ENABLED_FALSE', provider: 'openai-compatible', model: '' },
      quality_ai: { enabled: true, ready: true, reason: 'READY', provider: 'openai-compatible-qc', model: 'qc-model' }
    })
    const wrapper = await mountHub()

    // 不再使用独立大卡片，改为页头标题区内的低干扰行内状态。
    expect(wrapper.find('.ca-card.ai-status-card').exists()).toBe(false)
    const statusRow = wrapper.find('.ca-page-head .home-ai-status')
    expect(statusRow.exists()).toBe(true)
    expect(statusRow.attributes('role')).toBe('status')
    expect(statusRow.find('.home-ai-status-label').text()).toBe('AI 助手状态')
    expect(statusRow.findAll('.home-ai-status-item')).toHaveLength(2)
    expect(statusRow.findAll('.el-tag')).toHaveLength(2)

    expect(wrapper.text()).toContain('AI 助手状态')
    expect(wrapper.text()).toContain('AI 生成文书')
    expect(wrapper.text()).toContain('未配置或未启用')
    expect(wrapper.text()).toContain('AI 检查文书')
    expect(wrapper.text()).toContain('已就绪')
    expect(wrapper.text()).toContain('AI 病历助手可用（未配置模型时使用固定模板/规则）')
    expect(wrapper.text()).toContain('AI 生成不可用')
    wrapper.unmount()
  })

  it('AI 状态的旧请求响应会被新请求与组件卸载忽略', async () => {
    let resolveFirst
    api.getAssistantAiStatus
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve }))
      .mockResolvedValueOnce({
        document_generation: { ready: true, reason: 'READY' },
        quality_ai: { ready: true, reason: 'READY' }
      })
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(InpatientHomeView, { global: { plugins: [pinia, ElementPlus] } })
    await flushPromises()
    expect(api.getAssistantAiStatus).toHaveBeenCalledTimes(1)

    // 刷新触发第二次状态请求并先返回已就绪；第一次旧请求迟到返回未配置，应被忽略。
    await findButton(wrapper, '刷新').trigger('click')
    await flushPromises()
    expect(api.getAssistantAiStatus).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('AI 助手状态')
    expect(wrapper.text()).toContain('已就绪')
    expect(wrapper.text()).not.toContain('未配置或未启用')

    resolveFirst({
      document_generation: { ready: false, reason: 'MODEL_ENABLED_FALSE' },
      quality_ai: { ready: false, reason: 'MODEL_ENABLED_FALSE' }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('已就绪')
    expect(wrapper.text()).not.toContain('未配置或未启用')
    wrapper.unmount()

    // 卸载后迟到的响应不再写入组件状态。
    let resolveAfterUnmount
    api.getAssistantAiStatus.mockReturnValueOnce(new Promise((resolve) => { resolveAfterUnmount = resolve }))
    const second = mount(InpatientHomeView, { global: { plugins: [pinia, ElementPlus] } })
    await flushPromises()
    second.unmount()
    resolveAfterUnmount({ document_generation: { ready: false, reason: 'MODEL_ENABLED_FALSE' } })
    await flushPromises()
    expect(document.body.textContent || '').not.toContain('AI 助手状态')
  })

  it('AI 状态接口失败时静默降级，不影响住院首页与列表', async () => {
    api.getAssistantAiStatus.mockRejectedValueOnce(new Error('status service unavailable'))
    const wrapper = await mountHub()

    expect(wrapper.find('h1').text()).toBe('住院管理')
    expect(wrapper.text()).toContain('待入院（1）')
    expect(wrapper.find('.home-ai-status').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('AI 助手状态')
    expect(wrapper.text()).not.toContain('status service unavailable')
    wrapper.unmount()
  })
})
