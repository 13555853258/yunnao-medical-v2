import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

vi.mock('@/api/caseAssistant', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/caseAssistant'
import { doctorProfileKey, doctorProfileTokenKey, doctorTokenKey } from '@/api/caseAssistantGateway'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import EncounterQuality from '@/views/case-assistant/components/EncounterQuality.vue'
import EncounterArchive from '@/views/case-assistant/components/EncounterArchive.vue'
import EncounterNursingTaskDialog from '@/views/case-assistant/components/EncounterNursingTaskDialog.vue'

const encounter = {
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  patient_id: 'P10001',
  status: 'IN_HOSPITAL',
  version: 1
}

const archive = {
  archive_id: 'ARC_1',
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  status: 'READY',
  snapshot_version: 1,
  snapshot_hash: 'hash-1',
  created_at_ms: 1700000000000,
  created_by: 'DOC_001'
}

const wrappers = []

async function mountWithSession(component, props) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useCaseAssistantStore()
  await store.restoreDoctor()
  const wrapper = mount(component, {
    props,
    global: { plugins: [pinia, ElementPlus] }
  })
  wrappers.push(wrapper)
  return wrapper
}

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

describe('质控与导出任务刷新后恢复', () => {
  const originalSetTimeout = globalThis.setTimeout
  let pollCallbacks = []
  let timerSpy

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
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem(doctorTokenKey, 'doctor-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-token')
    sessionStorage.setItem(
      doctorProfileKey,
      JSON.stringify({ doctor_id: 'DOC_001', name: '张文远', department: '呼吸内科' })
    )
    Object.values(api).forEach((fn) => fn?.mockReset?.())
    api.listQualityDefects.mockResolvedValue({ defects: [] })
    api.listStandardPackages.mockResolvedValue({ packages: [] })
    api.listDocumentDeadlines.mockResolvedValue({ deadlines: [] })
    api.getArchive.mockResolvedValue({ archive })
    pollCallbacks = []
    let nextId = 1
    timerSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation((fn, delay, ...args) => {
      if (delay === 2000) {
        pollCallbacks.push(fn)
        return 90000 + pollCallbacks.length
      }
      return originalSetTimeout(fn, delay, ...args)
    })
  })

  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => {
      try {
        wrapper.unmount()
      } catch {
        // ignore
      }
    })
    timerSpy?.mockRestore()
  })

  it('质控缺陷按页加载并支持翻页', async () => {
    const defects = Array.from({ length: 20 }, (_, index) => ({
      defect_id: `DEF_${index + 1}`,
      rule_code: 'R1',
      rule_version: 1,
      severity: 'MINOR',
      blocking: false,
      source: 'AI',
      message: `缺陷 ${index + 1}`,
      status: 'RESOLVED',
      created_at_ms: 1700000000000
    }))
    api.listQualityDefects.mockResolvedValue({ defects })
    const wrapper = await mountWithSession(EncounterQuality, { encounter })
    await flushPromises()
    expect(api.listQualityDefects).toHaveBeenLastCalledWith({
      encounter_no: 'ENC_1',
      status: undefined,
      limit: 20,
      offset: 0
    })

    await findButton(wrapper, '下一页').trigger('click')
    await flushPromises()
    expect(api.listQualityDefects).toHaveBeenLastCalledWith({
      encounter_no: 'ENC_1',
      status: undefined,
      limit: 20,
      offset: 20
    })
  })

  it('质控运行刷新后从本机恢复并继续轮询到完成，不持久化正文', async () => {
    const pendingRun = {
      run_id: 'RUN_P1',
      encounter_no: 'ENC_1',
      deterministic_status: 'FAIL',
      ai_status: 'PENDING',
      blocker_count: 1,
      defect_count: 2,
      created_at_ms: 1700000000000,
      sensitive_extra: '不应持久化'
    }
    api.createQualityRun.mockResolvedValue({ run: pendingRun })
    api.getQualityRun.mockResolvedValue({
      run: { ...pendingRun, ai_status: 'READY', deterministic_status: 'PASS', completed_at_ms: 1700000005000 }
    })

    const first = await mountWithSession(EncounterQuality, { encounter })
    await flushPromises()
    await findButton(first, '发起住院级质控').trigger('click')
    await flushPromises()
    expect(pollCallbacks.length).toBe(1)

    const storageKey = 'case_assistant_quality_runs_v1:DOC_001:ENC_1'
    const saved = JSON.parse(localStorage.getItem(storageKey))
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ run_id: 'RUN_P1', ai_status: 'PENDING', defect_count: 2 })
    expect(saved[0].sensitive_extra).toBeUndefined()
    first.unmount()

    const second = await mountWithSession(EncounterQuality, { encounter })
    await flushPromises()
    expect(second.text()).toContain('RUN_P1')
    expect(second.text()).toContain('AI 质控排队中')
    expect(pollCallbacks.length).toBe(2)

    await pollCallbacks[1]()
    await flushPromises()
    expect(api.getQualityRun).toHaveBeenCalledWith('RUN_P1')
    expect(second.text()).toContain('AI 质控已完成')
    expect(JSON.parse(localStorage.getItem(storageKey))[0]).toMatchObject({
      run_id: 'RUN_P1',
      ai_status: 'READY',
      deterministic_status: 'PASS'
    })
  })

  it('归档导出任务刷新后恢复列表并继续轮询，READY 后可下载', async () => {
    const pendingTask = {
      task_id: 'EXP_P1',
      archive_id: 'ARC_1',
      export_kind: 'PDF',
      status: 'PENDING',
      created_at_ms: 1700000000000,
      content_base64: '不应持久化'
    }
    const readyTask = {
      ...pendingTask,
      status: 'READY',
      file_name: 'record.pdf',
      content_type: 'application/pdf',
      content_size: 2048,
      content_hash: 'a'.repeat(64),
      completed_at_ms: 1700000003000
    }
    api.createExportTask.mockResolvedValue({ task: pendingTask })
    api.getExportTask.mockResolvedValue({ task: readyTask })

    const first = await mountWithSession(EncounterArchive, { encounter })
    await flushPromises()
    await findButton(first, '创建导出任务').trigger('click')
    await flushPromises()

    const storageKey = 'case_assistant_export_tasks_v1:DOC_001:ENC_1'
    const saved = JSON.parse(localStorage.getItem(storageKey))
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ task_id: 'EXP_P1', status: 'PENDING' })
    expect(saved[0].content_base64).toBeUndefined()
    first.unmount()

    pollCallbacks = []
    const second = await mountWithSession(EncounterArchive, { encounter })
    await flushPromises()
    expect(second.text()).toContain('EXP_P1')
    expect(second.text()).toContain('正在生成')
    expect(pollCallbacks.length).toBe(1)

    await pollCallbacks[0]()
    await flushPromises()
    expect(api.getExportTask).toHaveBeenCalledWith('EXP_P1')
    expect(second.text()).toContain('record.pdf')
    expect(findButton(second, '下载文件')).toBeTruthy()
    expect(JSON.parse(localStorage.getItem(storageKey))[0]).toMatchObject({
      task_id: 'EXP_P1',
      status: 'READY',
      file_name: 'record.pdf'
    })
  })

  it('医生身份未恢复时不恢复/写入 anonymous 键，也不启动轮询', async () => {
    sessionStorage.clear()
    const qualityKey = 'case_assistant_quality_runs_v1:anonymous:ENC_1'
    const exportKey = 'case_assistant_export_tasks_v1:anonymous:ENC_1'
    localStorage.setItem(
      qualityKey,
      JSON.stringify([
        {
          run_id: 'RUN_ANON',
          encounter_no: 'ENC_1',
          deterministic_status: 'PASS',
          ai_status: 'PENDING',
          created_at_ms: 1700000000000
        }
      ])
    )
    localStorage.setItem(
      exportKey,
      JSON.stringify([
        {
          task_id: 'EXP_ANON',
          archive_id: 'ARC_1',
          export_kind: 'PDF',
          status: 'PENDING',
          created_at_ms: 1700000000000
        }
      ])
    )
    const keysBefore = Object.keys(localStorage).sort()
    const qualityBefore = localStorage.getItem(qualityKey)
    const exportBefore = localStorage.getItem(exportKey)

    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useCaseAssistantStore()
    expect(store.doctorId).toBe('')
    const quality = mount(EncounterQuality, {
      props: { encounter },
      global: { plugins: [pinia, ElementPlus] }
    })
    const archive = mount(EncounterArchive, {
      props: { encounter },
      global: { plugins: [pinia, ElementPlus] }
    })
    wrappers.push(quality, archive)
    await flushPromises()

    expect(quality.text()).not.toContain('RUN_ANON')
    expect(archive.text()).not.toContain('EXP_ANON')
    expect(pollCallbacks.length).toBe(0)
    expect(localStorage.getItem(qualityKey)).toBe(qualityBefore)
    expect(localStorage.getItem(exportKey)).toBe(exportBefore)
    expect(Object.keys(localStorage).sort()).toEqual(keysBefore)
  })

  it('医生身份异步恢复为 DOC_A 后恢复 DOC_A 键任务并继续轮询', async () => {
    sessionStorage.clear()
    const qualityKey = 'case_assistant_quality_runs_v1:DOC_A:ENC_1'
    const exportKey = 'case_assistant_export_tasks_v1:DOC_A:ENC_1'
    localStorage.setItem(
      qualityKey,
      JSON.stringify([
        {
          run_id: 'RUN_A',
          encounter_no: 'ENC_1',
          deterministic_status: 'PASS',
          ai_status: 'PENDING',
          created_at_ms: 1700000000000
        }
      ])
    )
    localStorage.setItem(
      exportKey,
      JSON.stringify([
        {
          task_id: 'EXP_A',
          archive_id: 'ARC_1',
          export_kind: 'PDF',
          status: 'PENDING',
          created_at_ms: 1700000000000
        }
      ])
    )
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useCaseAssistantStore()
    const quality = mount(EncounterQuality, {
      props: { encounter },
      global: { plugins: [pinia, ElementPlus] }
    })
    const archive = mount(EncounterArchive, {
      props: { encounter },
      global: { plugins: [pinia, ElementPlus] }
    })
    wrappers.push(quality, archive)
    await flushPromises()
    expect(quality.text()).not.toContain('RUN_A')
    expect(archive.text()).not.toContain('EXP_A')
    expect(pollCallbacks.length).toBe(0)

    sessionStorage.setItem(doctorTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-a-token')
    sessionStorage.setItem(
      doctorProfileKey,
      JSON.stringify({ doctor_id: 'DOC_A', name: '医生甲', department: '呼吸内科' })
    )
    await store.restoreDoctor()
    await flushPromises()

    expect(store.doctorId).toBe('DOC_A')
    expect(quality.text()).toContain('RUN_A')
    expect(archive.text()).toContain('EXP_A')
    expect(pollCallbacks.length).toBe(2)
    expect(localStorage.getItem(qualityKey)).not.toBeNull()
    expect(localStorage.getItem(exportKey)).not.toBeNull()
  })

  it('切换医生时不串任务、清空旧任务且空列表不写 []，clearSession 清理旧医生与匿名键', async () => {
    localStorage.clear()
    const qualityKeyA = 'case_assistant_quality_runs_v1:DOC_A:ENC_1'
    const exportKeyA = 'case_assistant_export_tasks_v1:DOC_A:ENC_1'
    const qualityKeyB = 'case_assistant_quality_runs_v1:DOC_B:ENC_1'
    const exportKeyB = 'case_assistant_export_tasks_v1:DOC_B:ENC_1'
    const qualityAnon = 'case_assistant_quality_runs_v1:anonymous:ENC_1'
    const exportAnon = 'case_assistant_export_tasks_v1:anonymous:ENC_1'
    localStorage.setItem(
      qualityKeyA,
      JSON.stringify([
        {
          run_id: 'RUN_A',
          encounter_no: 'ENC_1',
          deterministic_status: 'PASS',
          ai_status: 'PENDING',
          created_at_ms: 1700000000000
        }
      ])
    )
    localStorage.setItem(
      exportKeyA,
      JSON.stringify([
        {
          task_id: 'EXP_A',
          archive_id: 'ARC_1',
          export_kind: 'PDF',
          status: 'PENDING',
          created_at_ms: 1700000000000
        }
      ])
    )
    localStorage.setItem(qualityKeyB, '[]')
    localStorage.setItem(exportKeyB, '[]')
    localStorage.setItem(qualityAnon, '[]')
    localStorage.setItem(exportAnon, '[]')
    localStorage.setItem('other_application_key', 'keep')

    sessionStorage.clear()
    sessionStorage.setItem(doctorTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-a-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_A', name: '医生甲' }))
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useCaseAssistantStore()
    await store.restoreDoctor()
    const quality = mount(EncounterQuality, {
      props: { encounter },
      global: { plugins: [pinia, ElementPlus] }
    })
    const archive = mount(EncounterArchive, {
      props: { encounter },
      global: { plugins: [pinia, ElementPlus] }
    })
    wrappers.push(quality, archive)
    await flushPromises()
    expect(store.doctorId).toBe('DOC_A')
    expect(quality.text()).toContain('RUN_A')
    expect(archive.text()).toContain('EXP_A')
    const qualityABefore = localStorage.getItem(qualityKeyA)
    const exportABefore = localStorage.getItem(exportKeyA)

    sessionStorage.setItem(doctorTokenKey, 'doctor-b-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-b-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_B', name: '医生乙' }))
    await store.restoreDoctor()
    await flushPromises()
    expect(store.doctorId).toBe('DOC_B')
    expect(quality.text()).not.toContain('RUN_A')
    expect(archive.text()).not.toContain('EXP_A')
    expect(localStorage.getItem(qualityKeyB)).toBeNull()
    expect(localStorage.getItem(exportKeyB)).toBeNull()
    expect(localStorage.getItem(qualityKeyA)).toBe(qualityABefore)
    expect(localStorage.getItem(exportKeyA)).toBe(exportABefore)

    store.clearSession()
    await flushPromises()
    expect(store.doctorId).toBe('')
    expect(quality.text()).not.toContain('RUN_A')
    expect(archive.text()).not.toContain('EXP_A')
    expect(localStorage.getItem(qualityKeyA)).toBeNull()
    expect(localStorage.getItem(exportKeyA)).toBeNull()
    expect(localStorage.getItem(qualityAnon)).toBeNull()
    expect(localStorage.getItem(exportAnon)).toBeNull()
    expect(localStorage.getItem('other_application_key')).toBe('keep')
  })

  it('clearSession 清理护士站旧无后缀键与按医生分键记忆，保留无关键', async () => {
    localStorage.clear()
    localStorage.setItem('case_assistant_nurse_station_id', 'NS_OLD')
    localStorage.setItem('case_assistant_nurse_station_id:DOC_001', 'NS_A')
    localStorage.setItem('case_assistant_nurse_station_id:DOC_002', 'NS_B')
    localStorage.setItem('other_application_key', 'keep')
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useCaseAssistantStore()
    store.clearSession()
    expect(localStorage.getItem('case_assistant_nurse_station_id')).toBeNull()
    expect(localStorage.getItem('case_assistant_nurse_station_id:DOC_001')).toBeNull()
    expect(localStorage.getItem('case_assistant_nurse_station_id:DOC_002')).toBeNull()
    expect(localStorage.getItem('other_application_key')).toBe('keep')
  })

  it('护士站 ID 按当前医生分键预填：切换医生不残留上一位，旧无后缀键不再读取', async () => {
    localStorage.clear()
    localStorage.setItem('case_assistant_nurse_station_id', 'NS_OLD')
    localStorage.setItem('case_assistant_nurse_station_id:DOC_001', 'NS_DOC_001')
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useCaseAssistantStore()
    await store.restoreDoctor()
    const wrapper = mount(EncounterNursingTaskDialog, {
      props: { modelValue: false, encounter, disabled: false },
      global: { plugins: [pinia, ElementPlus] }
    })
    wrappers.push(wrapper)
    await wrapper.setProps({ modelValue: true })
    await flushPromises()
    const stationInput = () => wrapper.find('input[placeholder="例如 NS_DEMO_01"]')
    expect(stationInput().element.value).toBe('NS_DOC_001')
    expect(stationInput().element.value).not.toBe('NS_OLD')

    await wrapper.setProps({ modelValue: false })
    await flushPromises()
    sessionStorage.setItem(doctorTokenKey, 'doctor-b-token')
    sessionStorage.setItem(doctorProfileTokenKey, 'doctor-b-token')
    sessionStorage.setItem(doctorProfileKey, JSON.stringify({ doctor_id: 'DOC_002', name: '医生乙' }))
    await store.restoreDoctor()
    await wrapper.setProps({ modelValue: true })
    await flushPromises()
    expect(stationInput().element.value).toBe('')
    wrapper.unmount()

    // 无医生身份时不读取旧无后缀键
    sessionStorage.clear()
    const anonPinia = createPinia()
    setActivePinia(anonPinia)
    useCaseAssistantStore()
    const anonWrapper = mount(EncounterNursingTaskDialog, {
      props: { modelValue: false, encounter, disabled: false },
      global: { plugins: [anonPinia, ElementPlus] }
    })
    wrappers.push(anonWrapper)
    await anonWrapper.setProps({ modelValue: true })
    await flushPromises()
    expect(anonWrapper.find('input[placeholder="例如 NS_DEMO_01"]').element.value).toBe('')
    anonWrapper.unmount()
  })
})
