import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus from 'element-plus'

vi.mock('@/api/inpatient', async (importOriginal) => {
  const actual = await importOriginal()
  const mocked = {}
  Object.keys(actual).forEach((key) => {
    mocked[key] = vi.fn()
  })
  return mocked
})

import * as api from '@/api/inpatient'
import ClinicalRiskScalePanel from '@/views/case-assistant/components/ClinicalRiskScalePanel.vue'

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
  const button = root.findAll('button').find((item) => item.text().trim() === text)
  if (!button) throw new Error(`找不到按钮：${text}`)
  return button
}

describe('住院风险量表评估', () => {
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
    api.listDoctorObservations.mockResolvedValue({
      observations: [
        {
          observation_id: 'OBS_RISK',
          category: 'SCREEN',
          code: 'RISK:BRADEN',
          numeric_value: 10,
          has_numeric_value: true,
          unit: 'score',
          measured_at_ms: 1700000000000,
          recorded_at_ms: 1700000001000,
          abnormal: false,
          risk_level: 'MODERATE',
          recorded_by: 'DOC_001',
          data_json: JSON.stringify({
            scale_type: 'BRADEN',
            scale_version: 'DEMO_CASE_V1',
            server_total_score: 10,
            risk_level: 'MODERATE',
            reassessment_due_at_ms: 1700007200000
          })
        },
        {
          observation_id: 'OBS_SCREEN',
          category: 'SCREEN',
          code: 'NRS2002',
          numeric_value: 1,
          has_numeric_value: true,
          unit: 'score',
          measured_at_ms: 1700000000000,
          recorded_at_ms: 1700000001000,
          abnormal: false,
          risk_level: 'LOW',
          recorded_by: 'DOC_001',
          data_json: '{}'
        }
      ]
    })
    api.calculateDoctorRiskScale.mockResolvedValue({
      observation: { observation_id: 'OBS_RISK_NEW' },
      total_score: '5',
      risk_level: 'HIGH',
      task_ids: ['NTASK_1', 'NTASK_2']
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('展示风险量表历史，校验条目并提交服务端评估结果', async () => {
    const wrapper = mountComponent(ClinicalRiskScalePanel, { encounter })
    await flushPromises()
    expect(api.listDoctorObservations).toHaveBeenCalledWith({
      encounter_no: 'ENC_1',
      category: 'SCREEN',
      limit: 100,
      offset: 0
    })
    expect(wrapper.text()).toContain('Braden 压疮风险')
    expect(wrapper.text()).toContain('中风险')
    expect(wrapper.text()).toContain('10 分')
    expect(wrapper.text()).not.toContain('NRS2002')
    expect(wrapper.text()).not.toContain('DEMO_CASE_V1')
    expect(wrapper.text()).not.toContain('量表规则版本')
    expect(wrapper.text()).toContain('量表版本（选填，默认使用系统内置版本）')

    await findButton(wrapper, '提交量表评估').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('第 1 项条目必须填写条目键')
    expect(api.calculateDoctorRiskScale).not.toHaveBeenCalled()

    const firstRow = wrapper.findAll('.rs-answer-row')[0]
    const firstInputs = firstRow.findAll('input')
    await firstInputs[0].setValue('sensory_perception')
    await firstInputs[1].setValue('2')
    await findButton(wrapper, '添加条目').trigger('click')
    await flushPromises()
    const rows = wrapper.findAll('.rs-answer-row')
    expect(rows).toHaveLength(2)
    const secondInputs = rows[1].findAll('input')
    await secondInputs[0].setValue('moisture')
    await secondInputs[1].setValue('3')

    await findButton(wrapper, '提交量表评估').trigger('click')
    await flushPromises()
    expect(api.calculateDoctorRiskScale).toHaveBeenCalledTimes(1)
    const payload = api.calculateDoctorRiskScale.mock.calls[0][0]
    expect(payload).toMatchObject({
      encounter_no: 'ENC_1',
      scale_type: 'BRADEN',
      scale_version: 'DEMO_CASE_V1',
      answers_json: JSON.stringify({ sensory_perception: 2, moisture: 3 })
    })
    expect(payload.measured_at_ms).toBeGreaterThan(0)
    expect(wrapper.text()).toContain('总分 5')
    expect(wrapper.text()).toContain('高风险')
    expect(wrapper.text()).toContain('自动生成护理任务 2 条')
    expect(wrapper.text()).toContain('NTASK_1')
    wrapper.unmount()
  })

  it('评估表单已移除无效的评估说明，answers_json 仅包含整数条目且无 note', async () => {
    const wrapper = mountComponent(ClinicalRiskScalePanel, { encounter })
    await flushPromises()
    expect(wrapper.text()).not.toContain('评估说明')
    expect(wrapper.find('textarea').exists()).toBe(false)
    const row = wrapper.findAll('.rs-answer-row')[0]
    const inputs = row.findAll('input')
    await inputs[0].setValue('sensory_perception')
    await inputs[1].setValue('4')
    await findButton(wrapper, '提交量表评估').trigger('click')
    await flushPromises()
    expect(api.calculateDoctorRiskScale).toHaveBeenCalledTimes(1)
    const payload = api.calculateDoctorRiskScale.mock.calls[0][0]
    const answers = JSON.parse(payload.answers_json)
    expect(answers).toEqual({ sensory_perception: 4 })
    expect(answers).not.toHaveProperty('note')
    expect(Object.keys(answers)).not.toContain('note')
    expect(Object.values(answers).every((value) => Number.isInteger(value))).toBe(true)
    wrapper.unmount()
  })

  it('非整数或负数条目分值不会提交；0 与非负整数可提交', async () => {
    const wrapper = mountComponent(ClinicalRiskScalePanel, { encounter })
    await flushPromises()
    const row = wrapper.findAll('.rs-answer-row')[0]
    const inputs = row.findAll('input')
    await inputs[0].setValue('score')
    await inputs[1].setValue('2.5')
    await findButton(wrapper, '提交量表评估').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('必须为非负整数')
    expect(api.calculateDoctorRiskScale).not.toHaveBeenCalled()

    await inputs[1].setValue('-1')
    await findButton(wrapper, '提交量表评估').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('必须为非负整数')
    expect(api.calculateDoctorRiskScale).not.toHaveBeenCalled()

    await inputs[1].setValue('0')
    await findButton(wrapper, '提交量表评估').trigger('click')
    await flushPromises()
    expect(api.calculateDoctorRiskScale).toHaveBeenCalledTimes(1)
    expect(JSON.parse(api.calculateDoctorRiskScale.mock.calls[0][0].answers_json)).toEqual({ score: 0 })
    wrapper.unmount()
  })
})
