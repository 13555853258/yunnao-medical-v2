import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

const mockRoute = { path: '/case-assistant/cases', fullPath: '/case-assistant/cases', query: {} }
const mockRouter = { push: vi.fn(), replace: vi.fn() }
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => mockRouter,
  onBeforeRouteLeave: () => {},
  onBeforeRouteUpdate: () => {}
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
import * as inpatientApi from '@/api/inpatient'
import { doctorProfileKey, doctorProfileTokenKey, doctorTokenKey } from '@/api/caseAssistantGateway'
import CaseList from '@/views/case-assistant/CaseList.vue'
import CaseDetail from '@/views/case-assistant/CaseDetail.vue'
import EncounterWorkspace from '@/views/case-assistant/EncounterWorkspace.vue'
import DocumentWorkspace from '@/views/case-assistant/DocumentWorkspace.vue'
import ArchiveSearch from '@/views/case-assistant/ArchiveSearch.vue'
import StatisticsView from '@/views/case-assistant/StatisticsView.vue'
import CaseAssistantLayout from '@/views/case-assistant/CaseAssistantLayout.vue'
import EncounterDocuments from '@/views/case-assistant/components/EncounterDocuments.vue'
import EncounterDeadlines from '@/views/case-assistant/components/EncounterDeadlines.vue'
import EncounterQuality from '@/views/case-assistant/components/EncounterQuality.vue'
import EncounterHomepage from '@/views/case-assistant/components/EncounterHomepage.vue'
import EncounterNursing from '@/views/case-assistant/components/EncounterNursing.vue'
import EncounterArchive from '@/views/case-assistant/components/EncounterArchive.vue'
import EncounterTimeline from '@/views/case-assistant/components/EncounterTimeline.vue'
import CaseImportPanel from '@/views/case-assistant/components/CaseImportPanel.vue'

const caseData = {
  case_no: 'CASE_001',
  patient_id: 'P10001',
  profile: { display_name: '张明', gender: 'MALE', age: 45, allergies: [] },
  field_states: { allergies: 'NOT_PROVIDED' },
  version: 2,
  created_at_ms: 1700000000000,
  updated_at_ms: 1700000000000,
  demo: true
}

const encounterData = {
  encounter_no: 'ENC_001',
  case_no: 'CASE_001',
  patient_id: 'P10001',
  department: '呼吸内科',
  ward_id: 'WARD_001',
  bed_id: 'BED_001',
  attending_doctor_id: 'DOC_001',
  nursing_level: '二级护理',
  condition_level: '稳定',
  chief_complaint: '发热 2 天',
  admission_diagnosis: '发热待查',
  status: 'IN_HOSPITAL',
  admitted_at_ms: 1700000000000,
  version: 1,
  updated_at_ms: 1700000000000,
  demo: true
}

const documentData = {
  document_id: 'DOC_001',
  encounter_no: 'ENC_001',
  case_no: 'CASE_001',
  patient_id: 'P10001',
  doc_type: 'DAILY_PROGRESS_NOTE',
  title: '今日病程',
  template_id: 'TPL_001',
  template_version: 1,
  occurred_at_ms: 1700000000000,
  current_version: 1,
  status: 'DRAFT',
  current: {
    version_id: 'VER_001',
    document_id: 'DOC_001',
    version_no: 1,
    sections: { '主观资料': '发热 2 天', '客观检查': '体温 38.2℃' },
    narrative: '',
    source_type: 'MANUAL',
    author_id: 'DOC_001',
    signed: false,
    created_at_ms: 1700000000000
  }
}

function mountPage(component, { props, stubs } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(component, {
    props,
    global: {
      plugins: [pinia, ElementPlus],
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        RouterView: { template: '<div />' },
        ...(stubs || {})
      }
    }
  })
}

describe('病历助手页面冒烟渲染', () => {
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
    sessionStorage.clear()
    localStorage.clear()
    Object.values(api).forEach((fn) => {
      if (typeof fn?.mockReset === 'function') fn.mockReset()
    })
    Object.values(inpatientApi).forEach((fn) => {
      if (typeof fn?.mockReset === 'function') fn.mockReset()
    })
    mockRouter.push.mockReset()
    mockRouter.replace.mockReset()
    api.listCases.mockResolvedValue({ cases: [caseData] })
    api.listEncounters.mockResolvedValue({ encounters: [encounterData] })
    api.listWards.mockResolvedValue({ wards: [] })
    api.listBeds.mockResolvedValue({ beds: [] })
    api.getCase.mockResolvedValue({ inpatient_case: caseData })
    api.getEncounter.mockResolvedValue({ encounter: encounterData })
    inpatientApi.listDoctorRecords.mockResolvedValue({ records: [] })
    inpatientApi.listDoctorNursingTasks.mockResolvedValue({ tasks: [] })
    api.getDocument.mockResolvedValue({ document: documentData })
    api.listDocumentVersions.mockResolvedValue({
      versions: [{ version_id: 'VER_001', version_no: 1, source_type: 'MANUAL', sections: {}, created_at_ms: 1700000000000 }]
    })
    api.listQualityDefects.mockResolvedValue({ defects: [] })
    api.listDocumentTemplates.mockResolvedValue({ templates: [] })
    api.listDocuments.mockResolvedValue({ documents: [] })
    api.getHomepage.mockResolvedValue({ homepage: { encounter_no: 'ENC_001', version: 1, status: 'DRAFT', fields: {}, field_states: {}, diagnoses: [] } })
    api.listDocumentDeadlines.mockResolvedValue({ deadlines: [] })
    api.listStandardPackages.mockResolvedValue({ packages: [] })
    api.listCareSources.mockResolvedValue({ sources: [] })
    api.listCareTasks.mockResolvedValue({ tasks: [] })
    api.getArchive.mockResolvedValue({})
    api.listEncounterEvents.mockResolvedValue({ events: [] })
    api.searchArchives.mockResolvedValue({ results: [] })
    api.getStatistics.mockResolvedValue({ rows: [], generated_at_ms: 1700000000000 })
  })

  it('病案列表渲染病案与字段状态', async () => {
    const wrapper = mountPage(CaseList)
    await flushPromises()
    expect(api.listCases).toHaveBeenCalled()
    expect(wrapper.text()).toContain('CASE_001')
    expect(wrapper.text()).toContain('张明')
    expect(wrapper.text()).toContain('来源未提供')
    expect(wrapper.text()).toContain('演示数据')
  })

  it('病案详情渲染资料、导入区和住院周期', async () => {
    const wrapper = mountPage(CaseDetail, { props: { caseNo: 'CASE_001' } })
    await flushPromises()
    expect(api.getCase).toHaveBeenCalledWith('CASE_001')
    expect(wrapper.text()).toContain('患者病案资料')
    expect(wrapper.text()).toContain('张明')
    expect(wrapper.text()).toContain('从健康档案导入')
    expect(wrapper.text()).toContain('ENC_001')
  })

  it('住院工作台渲染摘要与文书页签', async () => {
    const wrapper = mountPage(EncounterWorkspace, { props: { encounterNo: 'ENC_001' } })
    await flushPromises()
    expect(api.getEncounter).toHaveBeenCalledWith('ENC_001')
    expect(wrapper.text()).toContain('住院 ENC_001')
    expect(wrapper.text()).toContain('发热 2 天')
    expect(wrapper.text()).toContain('医疗文书')
    expect(wrapper.text()).toContain('住院临床')
    expect(wrapper.text()).toContain('出院归档与导出')
  })

  it('文书工作区渲染编辑器与版本信息', async () => {
    const wrapper = mountPage(DocumentWorkspace, { props: { encounterNo: 'ENC_001', documentId: 'DOC_001' } })
    await flushPromises()
    expect(api.getDocument).toHaveBeenCalledWith('DOC_001')
    expect(wrapper.text()).toContain('今日病程')
    expect(wrapper.text()).toContain('主观资料')
    expect(wrapper.text()).toContain('版本历史')
  })

  it('归档检索页可渲染空结果', async () => {
    const wrapper = mountPage(ArchiveSearch)
    await flushPromises()
    expect(api.searchArchives).toHaveBeenCalled()
    expect(wrapper.text()).toContain('归档检索')
    expect(wrapper.text()).toContain('未检索到授权范围内的归档病案')
  })

  it('统计页常规数据直接展示，仅演示数据单独注明', async () => {
    api.getStatistics.mockResolvedValue({
      rows: [
        { dataset: 'REAL', grouping: 'workload', dimension: 'discharges', metric: 'count', value: 3 },
        { dataset: 'DEMO', grouping: 'workload', dimension: 'discharges', metric: 'count', value: 2 }
      ],
      generated_at_ms: 1700000000000
    })
    const wrapper = mountPage(StatisticsView)
    await flushPromises()
    expect(wrapper.text()).toContain('统计明细')
    expect(wrapper.text()).not.toContain('真实数据（REAL）')
    expect(wrapper.text()).not.toContain('真实数据')
    expect(wrapper.text()).toContain('演示数据（DEMO）')
    expect(wrapper.text()).toContain('不计入上方统计')
    expect(wrapper.text()).toContain('discharges')
  })

  it('统计页没有演示数据时不显示演示数据提示', async () => {
    api.getStatistics.mockResolvedValue({
      rows: [
        { dataset: 'REAL', grouping: 'workload', dimension: 'discharges', metric: 'count', value: 3 }
      ],
      generated_at_ms: 1700000000000
    })
    const wrapper = mountPage(StatisticsView)
    await flushPromises()
    expect(wrapper.text()).toContain('统计明细')
    expect(wrapper.text()).not.toContain('演示数据')
    expect(wrapper.text()).not.toContain('DEMO')
    expect(wrapper.text()).not.toContain('REAL')
  })

  it('嵌入统一工作台时不渲染病历助手独立顶栏与返回工作站入口', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_001', name: '张文远', department: '全科/呼吸内科' }))
    const wrapper = mountPage(CaseAssistantLayout, { props: { embedded: true } })
    await flushPromises()
    expect(wrapper.find('.ca-shell-embedded').exists()).toBe(true)
    expect(wrapper.find('.ca-header').exists()).toBe(false)
    expect(wrapper.find('.ca-strip').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('返回医生工作站')
    expect(wrapper.text()).not.toContain('退出登录')
  })

  it('独立布局渲染医生信息与导航', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_001', name: '张文远', department: '全科/呼吸内科' }))
    const wrapper = mountPage(CaseAssistantLayout)
    await flushPromises()
    expect(wrapper.text()).toContain('住院病案')
    expect(wrapper.text()).toContain('归档检索')
    expect(wrapper.text()).toContain('张文远')
  })

  it('切换医生后进入病历助手会按新令牌刷新身份，不沿用上一位医生资料', async () => {
    sessionStorage.setItem(doctorTokenKey, 'doctor-b-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_A', name: '医生甲', department: '呼吸内科' }))
    api.getDoctorMe.mockResolvedValue({
      doctor: { doctor_id: 'DOC_B', name: '医生乙', department: '消化内科' }
    })
    const wrapper = mountPage(CaseAssistantLayout)
    await flushPromises()
    expect(api.getDoctorMe).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('医生乙')
    expect(wrapper.text()).not.toContain('医生甲')
    expect(sessionStorage.getItem(doctorProfileTokenKey)).toBe('doctor-b-token')
    expect(JSON.parse(sessionStorage.getItem(doctorProfileKey)).doctor_id).toBe('DOC_B')
  })

  it('住院工作台各标签页组件可正常渲染', async () => {
    const documents = mountPage(EncounterDocuments, { props: { encounter: encounterData } })
    await flushPromises()
    expect(documents.text()).toContain('新建人工文书草稿')
    expect(documents.text()).toContain('该住院周期暂无文书')

    const deadlines = mountPage(EncounterDeadlines, { props: { encounter: encounterData } })
    await flushPromises()
    expect(deadlines.text()).toContain('文书时限由服务端在入院时生成并维护')
    expect(deadlines.text()).toContain('暂无文书时限记录')

    const quality = mountPage(EncounterQuality, { props: { encounter: encounterData } })
    await flushPromises()
    expect(quality.text()).toContain('发起住院级质控')
    expect(quality.text()).toContain('暂无质控缺陷')

    const homepage = mountPage(EncounterHomepage, { props: { encounter: encounterData } })
    await flushPromises()
    expect(homepage.text()).toContain('首页状态')
    expect(homepage.text()).toContain('ICD-10 编码映射')
    expect(homepage.text()).toContain('未确认主要诊断')

    const nursing = mountPage(EncounterNursing, { props: { encounter: encounterData } })
    await flushPromises()
    expect(nursing.text()).toContain('真实护士站执行队列')
    expect(nursing.text()).toContain('暂无真实护理任务')

    const archive = mountPage(EncounterArchive, { props: { encounter: encounterData } })
    await flushPromises()
    expect(archive.text()).toContain('该住院周期尚未归档')
    expect(archive.text()).toContain('执行受控归档')

    const timeline = mountPage(EncounterTimeline, { props: { encounter: encounterData } })
    await flushPromises()
    expect(timeline.text()).toContain('暂无住院事件')
  }, 30000)

  it('导入候选面板初始状态可正常渲染', () => {
    const wrapper = mount(CaseImportPanel, {
      props: { caseData },
      global: {
        plugins: [ElementPlus],
        stubs: { RouterLink: { template: '<a><slot /></a>' } }
      }
    })
    expect(wrapper.text()).toContain('从健康档案导入')
    expect(wrapper.text()).toContain('尚未发起导入')
  })

  it('病案、住院、文书、首页、护理、归档等关键对话框可正常打开', async () => {
    const clickExact = async (wrapper, text) => {
      const button = wrapper.findAll('button').find((item) => item.text().trim() === text)
      expect(button, `找不到按钮：${text}`).toBeTruthy()
      await button.trigger('click')
      await flushPromises()
    }

    api.listEncounters.mockResolvedValue({ encounters: [] })
    const detail = mountPage(CaseDetail, { props: { caseNo: 'CASE_001' } })
    await flushPromises()
    await clickExact(detail, '编辑病案资料')
    expect(detail.text()).toContain('保存病案资料')
    await clickExact(detail, '办理入院')
    expect(mockRouter.push).toHaveBeenCalledWith({
      name: 'CaseAssistantAdmissions',
      query: { case_no: 'CASE_001', patient_id: 'P10001' }
    })
    await clickExact(detail, '病区与床位管理')
    expect(detail.text()).toContain('新建病区')
    expect(detail.text()).toContain('新建床位')
    detail.unmount()

    const workspace = mountPage(EncounterWorkspace, { props: { encounterNo: 'ENC_001' } })
    await flushPromises()
    await clickExact(workspace, '编辑住院信息')
    expect(workspace.text()).toContain('保存住院信息')
    await clickExact(workspace, '转床')
    expect(workspace.text()).toContain('确认转床')
    await clickExact(workspace, '办理出院')
    expect(workspace.text()).toContain('新建出院申请')
    expect(workspace.text()).toContain('创建出院申请')
    workspace.unmount()

    const docPage = mountPage(DocumentWorkspace, { props: { encounterNo: 'ENC_001', documentId: 'DOC_001' } })
    await flushPromises()
    await clickExact(docPage, '提交文书')
    expect(docPage.text()).toContain('确认提交')
    await clickExact(docPage, 'AI 生成草稿')
    expect(docPage.text()).toContain('创建生成任务')
    docPage.unmount()

    const homepage = mountPage(EncounterHomepage, { props: { encounter: encounterData } })
    await flushPromises()
    await clickExact(homepage, '编辑首页字段')
    expect(homepage.text()).toContain('保存首页修订')
    await clickExact(homepage, '确认主要诊断与出院诊断')
    expect(homepage.text()).toContain('确认诊断')
    await clickExact(homepage, '从已确认住院数据刷新首页')
    expect(homepage.text()).toContain('确认刷新')
    homepage.unmount()

    const nursing = mountPage(EncounterNursing, { props: { encounter: encounterData } })
    await flushPromises()
    await clickExact(nursing, '新建护理任务')
    expect(nursing.text()).toContain('派发任务')
    expect(nursing.text()).toContain('护士站 ID（必填）')
    nursing.unmount()

    const archive = mountPage(EncounterArchive, { props: { encounter: encounterData } })
    await flushPromises()
    await clickExact(archive, '执行受控归档')
    expect(archive.text()).toContain('确认归档')
    archive.unmount()
  }, 30000)
})
