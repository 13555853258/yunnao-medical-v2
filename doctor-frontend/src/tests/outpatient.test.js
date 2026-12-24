import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { gateway } from '../api/online'
import { ElMessageBox } from 'element-plus'
import Queue from '../views/doctor/OutpatientQueue.vue'
import Visit from '../views/doctor/OutpatientVisit.vue'
import Workbench from '../views/doctor/WorkbenchUnified.vue'

const { route, push } = vi.hoisted(() => ({
  route: { path: '/outpatient', params: { id: 'ENC_1' }, query: {} },
  push: vi.fn(),
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push }),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}))
vi.mock('../api/online', () => ({ gateway: vi.fn() }))

const root = '/ai-triage/doctor'
const path = root + '/encounters/ENC_1'
const encounter = {
  patient_id: 'P1',
  encounter_id: 'ENC_1',
  version: 0,
  status: 'IN_PROGRESS',
  triage_summary: '来自导诊的摘要',
  doctor_name: '演示医生',
}
const chart = { record: { patient_id: 'P1', gender: '女', allergies: ['青霉素'] } }
let wrapper
async function render(page) {
  wrapper = mount(page, {
    global: {
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        ElButton: {
          props: ['nativeType'],
          template: '<button :type="nativeType || \'button\'"><slot /></button>',
        },
        ElAlert: { template: '<div><slot /></div>' },
        ElPagination: true,
      },
    },
  })
  await flushPromises()
}

beforeEach(() => {
  gateway.mockReset()
  push.mockReset()
  route.path = '/outpatient'
  route.query = {}
})
afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
})

it('keeps unavailable workbench metrics distinct from empty queues', async () => {
  gateway
    .mockResolvedValueOnce({ total: 0 })
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({
      sessions: [{ fsm_state: 'S_WAIT_DOCTOR' }, { fsm_state: 'S1_CONSULTING' }],
    })
  await render(Workbench)
  expect(wrapper.findAll('.metrics a').map((item) => item.text())).toEqual([
    '今日预约0 人次',
    '未结门诊（含往日）读取失败，请刷新',
    '在线待回复1 人次',
  ])
})

it('only starts checked-in appointments and reuses the request ID after a lost response', async () => {
  gateway
    .mockResolvedValueOnce({
      total: 2,
      appointments: [
        { appointment_id: 'APPT_1', status: 'BOOKED' },
        { appointment_id: 'APPT_2', status: 'BOOKED', checked_in_at_ms: 1000 },
      ],
    })
    .mockRejectedValueOnce(Error('timeout'))
    .mockResolvedValueOnce(encounter)
  await render(Queue)
  expect(wrapper.findAll('td button')).toHaveLength(1)
  await wrapper.get('td button').trigger('click')
  await flushPromises()
  expect(push).not.toHaveBeenCalled()
  await wrapper.get('td button').trigger('click')
  await flushPromises()
  expect(gateway.mock.calls[1]).toEqual([
    root + '/appointments/APPT_2/start',
    { method: 'POST', requestId: expect.any(String) },
  ])
  expect(gateway.mock.calls[2]).toEqual(gateway.mock.calls[1])
  expect(push).toHaveBeenCalledWith('/outpatient/ENC_1')
})

it('opens a previous encounter without starting a new appointment', async () => {
  route.query = { scope: 'active' }
  gateway.mockResolvedValueOnce({ total: 1, appointments: [encounter] })
  await render(Queue)
  await wrapper.get('td button').trigger('click')
  expect(gateway).toHaveBeenCalledExactlyOnceWith(root + '/appointments?scope=active&limit=20&offset=0')
  expect(push).toHaveBeenCalledWith('/outpatient/ENC_1')
})

it('submits all six fields at the saved version and locks signed records', async () => {
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
  gateway
    .mockResolvedValueOnce(encounter)
    .mockResolvedValueOnce(chart)
    .mockResolvedValueOnce({ ...encounter, chief_complaint: '主诉内容', version: 1 })
    .mockResolvedValueOnce({ ...encounter, status: 'COMPLETED', version: 2, treatment: '医嘱内容' })
  await render(Visit)
  expect(wrapper.text()).toContain('青霉素')
  expect(wrapper.text()).toContain('女')
  expect(wrapper.text()).toContain('来自导诊的摘要')
  await wrapper.get('footer button:last-child').trigger('click')
  expect(confirm).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('签署前请填写主诉、诊断、医嘱')
  await wrapper.get('[name=chief_complaint]').setValue('主诉内容')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  const draft = {
    version: 0,
    chief_complaint: '主诉内容',
    present_illness: '',
    past_history: '',
    physical_examination: '',
    diagnosis: '',
    treatment: '',
  }
  expect(gateway).toHaveBeenCalledWith(path + '/draft', {
    method: 'PUT',
    requestId: expect.any(String),
    data: draft,
  })
  await wrapper.get('[name=diagnosis]').setValue('诊断内容')
  await wrapper.get('[name=treatment]').setValue('医嘱内容')
  await wrapper.get('footer button:last-child').trigger('click')
  await flushPromises()
  expect(confirm).toHaveBeenCalledOnce()
  expect(gateway).toHaveBeenCalledWith(path + '/sign', {
    method: 'POST',
    requestId: expect.any(String),
    data: { ...draft, version: 1, diagnosis: '诊断内容', treatment: '医嘱内容' },
  })
  expect(wrapper.find('form').exists()).toBe(false)
  expect(wrapper.text()).toContain('已签署')
  expect(wrapper.text()).not.toContain('青霉素')
})

it('keeps conflicting input alongside the server version and distinguishes unavailable history', async () => {
  gateway
    .mockResolvedValueOnce(encounter)
    .mockRejectedValueOnce(Error('timeout'))
    .mockRejectedValueOnce(Object.assign(Error('conflict'), { code: 40901 }))
    .mockResolvedValueOnce({ ...encounter, version: 1, chief_complaint: '最新内容' })
  await render(Visit)
  expect(wrapper.text()).toContain('过敏史尚未核实')
  await wrapper.get('[name=chief_complaint]').setValue('本地内容')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(wrapper.get('[name=chief_complaint]').element.value).toBe('本地内容')
  expect(wrapper.text()).toContain('最新内容')
  expect(wrapper.get('fieldset').element.disabled).toBe(true)
})

it('never asks for a current chart when reviewing completed records', async () => {
  gateway.mockResolvedValueOnce({ ...encounter, status: 'COMPLETED' })
  await render(Visit)
  expect(gateway).toHaveBeenCalledExactlyOnceWith(path)
  expect(wrapper.find('form').exists()).toBe(false)
})
