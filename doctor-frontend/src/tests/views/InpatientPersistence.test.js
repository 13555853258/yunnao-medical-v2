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

const encounter = {
  encounter_no: 'ENC_1',
  case_no: 'CASE_1',
  patient_id: 'P10001',
  status: 'DISCHARGED',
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
})
