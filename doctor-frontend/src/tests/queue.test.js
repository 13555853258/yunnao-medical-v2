import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { gateway } from '../api/online'
import {
  callAppointment,
  callNextPatient,
  listCallQueue,
  requeueAppointment,
  skipAppointment,
} from '../api/outpatient'
import Queue from '../views/doctor/OutpatientQueue.vue'

const { route, push } = vi.hoisted(() => ({
  route: { path: '/outpatient', params: {}, query: {}, fullPath: '/outpatient' },
  push: vi.fn(),
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push }),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}))
vi.mock('../api/online', async (importOriginal) => ({
  ...(await importOriginal()),
  gateway: vi.fn(),
}))
vi.mock('@/api/caseAssistant', async (importOriginal) => ({
  ...(await importOriginal()),
  listPreAdmissions: vi.fn(),
}))
import { listPreAdmissions } from '@/api/caseAssistant'

const root = '/ai-triage/doctor'
const appointments = [
  {
    appointment_id: 'APPT_1',
    patient_id: 'P1',
    status: 'BOOKED',
    checked_in_at_ms: 1000,
    date: '2026-12-24',
    time_slot: 'AM',
    department: '呼吸内科',
  },
  {
    appointment_id: 'APPT_2',
    patient_id: 'P2',
    status: 'BOOKED',
    checked_in_at_ms: 2000,
    date: '2026-12-24',
    time_slot: 'AM',
    department: '呼吸内科',
  },
  {
    appointment_id: 'APPT_3',
    patient_id: 'P3',
    status: 'BOOKED',
    checked_in_at_ms: 3000,
    date: '2026-12-24',
    time_slot: 'AM',
    department: '呼吸内科',
  },
]
const queueItem = (appointment_id, queue_no, queue_status) => ({
  appointment_id,
  queue_no,
  current_no: queue_status === 'CALLED' ? queue_no : null,
  ahead_count: queue_status === 'WAITING' ? 2 : 0,
  estimated_minutes: queue_status === 'WAITING' ? 16 : 0,
  queue_status,
  called_at_ms: queue_status === 'CALLED' ? 4000 : null,
  location_id: 'demo-1-10',
  location_name: '呼吸内科诊室',
})
let wrapper

function buttonWithText(scope, label) {
  return scope.findAll('button').find((button) => button.text().trim() === label)
}
function rowFor(appointmentId) {
  return wrapper
    .findAll('tbody tr')
    .find((row) => row.text().includes(appointmentId))
}
async function render() {
  wrapper = mount(Queue, {
    global: {
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        ElButton: {
          props: ['disabled', 'loading', 'type', 'size'],
          template: '<button :disabled="disabled"><slot /></button>',
        },
        ElAlert: { props: ['title'], template: '<div role="alert">{{ title }}</div>' },
        ElPagination: true,
      },
    },
  })
  await flushPromises()
}

beforeEach(() => {
  gateway.mockReset()
  push.mockReset()
  listPreAdmissions.mockReset()
  listPreAdmissions.mockResolvedValue({ pre_admissions: [] })
  route.path = '/outpatient'
  route.query = {}
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.restoreAllMocks()
})

it('uses the agreed queue endpoints with empty bodies and a stable call-next request id', async () => {
  gateway
    .mockResolvedValueOnce({ items: [queueItem('APPT_1', 'q001', 'WAITING')] })
    .mockResolvedValueOnce({ appointment_id: 'APPT_1' })
    .mockResolvedValueOnce({ appointment_id: 'APPT_1' })
    .mockResolvedValueOnce({ appointment_id: 'APPT_1' })
    .mockResolvedValueOnce({ appointment_id: 'APPT_1' })
  await expect(listCallQueue()).resolves.toHaveLength(1)
  await callAppointment('APPT_1')
  await skipAppointment('APPT_1')
  await requeueAppointment('APPT_1')
  await callNextPatient('retry-id')
  expect(gateway.mock.calls).toEqual([
    [root + '/call-queue'],
    [root + '/appointments/APPT_1/call', { method: 'POST' }],
    [root + '/appointments/APPT_1/skip', { method: 'POST' }],
    [root + '/appointments/APPT_1/requeue', { method: 'POST' }],
    [root + '/call-next', { method: 'POST', requestId: 'retry-id' }],
  ])
})

it('shows queue numbers and prevents duplicate calls while reusing the request id after a timeout', async () => {
  const queue = [queueItem('APPT_1', 'q001', 'WAITING')]
  let rejectFirst
  const nextCalls = []
  gateway.mockImplementation((path, options = {}) => {
    if (path === root + '/appointments?scope=today&limit=20&offset=0')
      return Promise.resolve({ total: 1, appointments: [appointments[0]] })
    if (path === root + '/call-queue') return Promise.resolve({ items: queue.map((item) => ({ ...item })) })
    if (path === root + '/call-next') {
      nextCalls.push(options)
      if (nextCalls.length === 1)
        return new Promise((_resolve, reject) => {
          rejectFirst = reject
        })
      queue[0].queue_status = 'CALLED'
      queue[0].called_at_ms = 5000
      return Promise.resolve({ ...queue[0] })
    }
    throw Error('unexpected request ' + path)
  })
  await render()
  expect(wrapper.text()).toContain('q001')
  expect(wrapper.text()).toContain('候诊，前方 2 人，约 16 分钟')
  expect(wrapper.text()).toContain('接诊')

  let nextButton = buttonWithText(wrapper, '叫下一位')
  await nextButton.trigger('click')
  await wrapper.vm.$nextTick()
  expect(nextButton.element.disabled).toBe(true)
  await nextButton.trigger('click')
  expect(nextCalls).toHaveLength(1)
  rejectFirst(Error('timeout'))
  await flushPromises()
  expect(wrapper.text()).toContain('timeout')

  nextButton = buttonWithText(wrapper, '叫下一位')
  expect(nextButton.element.disabled).toBe(false)
  await nextButton.trigger('click')
  await flushPromises()
  expect(nextCalls).toHaveLength(2)
  expect(nextCalls[0]).toEqual(nextCalls[1])
  expect(nextCalls[1]).toEqual({
    method: 'POST',
    requestId: expect.any(String),
  })
  expect(wrapper.text()).toContain('当前叫号 q001')
  expect(wrapper.text()).toContain('已叫号 q001')
  expect(buttonWithText(rowFor('APPT_1'), '重呼')).toBeTruthy()
  expect(buttonWithText(rowFor('APPT_1'), '过号')).toBeTruthy()
})

it('calls, skips, requeues, and recalls an appointment while keeping the original consultation action', async () => {
  const queue = [
    queueItem('APPT_1', 'q001', 'CALLED'),
    queueItem('APPT_2', 'q002', 'SKIPPED'),
    queueItem('APPT_3', 'q003', 'WAITING'),
  ]
  gateway.mockImplementation((path, options = {}) => {
    if (path === root + '/appointments?scope=today&limit=20&offset=0')
      return Promise.resolve({ total: 3, appointments })
    if (path === root + '/call-queue')
      return Promise.resolve({ items: queue.map((item) => ({ ...item })) })
    const match = path.match(/^\/ai-triage\/doctor\/appointments\/([^/]+)\/(call|skip|requeue)$/)
    if (match && options.method === 'POST') {
      const item = queue.find((entry) => entry.appointment_id === match[1])
      if (match[2] === 'call') item.queue_status = 'CALLED'
      if (match[2] === 'skip') item.queue_status = 'SKIPPED'
      if (match[2] === 'requeue') item.queue_status = 'WAITING'
      item.current_no = item.queue_status === 'CALLED' ? item.queue_no : null
      return Promise.resolve({ ...item })
    }
    throw Error('unexpected request ' + path)
  })
  await render()

  await buttonWithText(rowFor('APPT_1'), '重呼').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledWith(root + '/appointments/APPT_1/call', { method: 'POST' })
  expect(wrapper.text()).toContain('已重呼 q001')

  await buttonWithText(rowFor('APPT_1'), '过号').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledWith(root + '/appointments/APPT_1/skip', { method: 'POST' })
  expect(buttonWithText(rowFor('APPT_1'), '重新排队')).toBeTruthy()

  await buttonWithText(rowFor('APPT_2'), '重新排队').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledWith(root + '/appointments/APPT_2/requeue', { method: 'POST' })
  expect(buttonWithText(rowFor('APPT_2'), '叫号')).toBeTruthy()

  await buttonWithText(rowFor('APPT_3'), '叫号').trigger('click')
  await flushPromises()
  expect(gateway).toHaveBeenCalledWith(root + '/appointments/APPT_3/call', { method: 'POST' })
  expect(buttonWithText(rowFor('APPT_3'), '重呼')).toBeTruthy()
  expect(buttonWithText(rowFor('APPT_3'), '接诊')).toBeTruthy()
})

it('shows a failed queue action and re-enables the action for retry', async () => {
  gateway.mockImplementation((path) => {
    if (path === root + '/appointments?scope=today&limit=20&offset=0')
      return Promise.resolve({ total: 1, appointments: [appointments[0]] })
    if (path === root + '/call-queue')
      return Promise.resolve({ items: [queueItem('APPT_1', 'q001', 'WAITING')] })
    if (path.endsWith('/call')) return Promise.reject(Error('当前医生已有叫号，请先过号或接诊'))
    throw Error('unexpected request ' + path)
  })
  await render()
  const callButton = buttonWithText(rowFor('APPT_1'), '叫号')
  await callButton.trigger('click')
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('当前医生已有叫号，请先过号或接诊')
  expect(buttonWithText(rowFor('APPT_1'), '叫号').element.disabled).toBe(false)
})

it('shows queue status on the row while keeping appointment states and unchecked-in patients', async () => {
  const rows = [
    { ...appointments[0], appointment_id: 'APPT_CALLED', patient_id: 'P003' },
    { ...appointments[1], appointment_id: 'APPT_SKIPPED', patient_id: 'P004' },
    { ...appointments[2], appointment_id: 'APPT_WAITING', patient_id: 'P005' },
    {
      ...appointments[0],
      appointment_id: 'APPT_UNREGISTERED',
      patient_id: 'P006',
      checked_in_at_ms: null,
    },
    {
      ...appointments[0],
      appointment_id: 'APPT_IN_PROGRESS',
      patient_id: 'P007',
      status: 'IN_PROGRESS',
    },
  ]
  const queue = [
    queueItem('APPT_CALLED', 'P003', 'CALLED'),
    queueItem('APPT_SKIPPED', 'P004', 'SKIPPED'),
    queueItem('APPT_WAITING', 'P005', 'WAITING'),
    queueItem('APPT_UNREGISTERED', 'P006', 'WAITING'),
    queueItem('APPT_IN_PROGRESS', 'P007', 'CALLED'),
  ]
  gateway.mockImplementation((path) => {
    if (path === root + '/appointments?scope=today&limit=20&offset=0')
      return Promise.resolve({ total: rows.length, appointments: rows })
    if (path === root + '/call-queue') return Promise.resolve({ items: queue })
    throw Error('unexpected request ' + path)
  })
  await render()

  const statusCell = (id) => rowFor(id).findAll('td')[7].text()
  expect(statusCell('APPT_CALLED')).toBe('已叫号')
  expect(buttonWithText(rowFor('APPT_CALLED'), '接诊')).toBeTruthy()

  expect(statusCell('APPT_SKIPPED')).toBe('已过号')
  expect(buttonWithText(rowFor('APPT_SKIPPED'), '接诊')).toBeUndefined()
  expect(buttonWithText(rowFor('APPT_SKIPPED'), '重新排队')).toBeTruthy()

  expect(statusCell('APPT_WAITING')).toBe('候诊中')
  expect(rowFor('APPT_WAITING').text()).toContain('候诊，前方 2 人，约 16 分钟')
  expect(rowFor('APPT_WAITING').text()).not.toContain('·')

  expect(statusCell('APPT_UNREGISTERED')).toBe('未报到')
  expect(buttonWithText(rowFor('APPT_UNREGISTERED'), '接诊')).toBeUndefined()

  expect(statusCell('APPT_IN_PROGRESS')).toBe('接诊中')
})

it('shows transferred tag for completed visits and offers transfer or inpatient entry', async () => {
  const rows = [
    {
      ...appointments[0],
      appointment_id: 'APPT_DONE',
      patient_id: 'P1',
      status: 'COMPLETED',
      encounter_id: 'ENC_DONE',
    },
    {
      ...appointments[1],
      appointment_id: 'APPT_DONE2',
      patient_id: 'P2',
      status: 'COMPLETED',
      encounter_id: 'ENC_DONE2',
    },
  ]
  gateway.mockImplementation((path) => {
    if (path === root + '/appointments?scope=today&limit=20&offset=0')
      return Promise.resolve({ total: rows.length, appointments: rows })
    if (path === root + '/call-queue') return Promise.resolve({ items: [] })
    throw Error('unexpected request ' + path)
  })
  listPreAdmissions.mockImplementation(async ({ patient_id }) => ({
    pre_admissions:
      patient_id === 'P1'
        ? [
            {
              pre_admission_no: 'PRE_1',
              status: 'RESERVED',
              source: 'OUTPATIENT',
              source_encounter_id: 'ENC_DONE',
              patient_id: 'P1',
            },
          ]
        : [],
  }))
  await render()
  await flushPromises()

  expect(rowFor('APPT_DONE').text()).toContain('已转住院')
  expect(rowFor('APPT_DONE').text()).toContain('已预留床位')
  await buttonWithText(rowFor('APPT_DONE'), '查看住院').trigger('click')
  expect(push).toHaveBeenCalledWith({
    path: '/inpatient',
    query: { tab: 'pending', patient_id: 'P1' },
  })

  expect(rowFor('APPT_DONE2').text()).not.toContain('已转住院')
  await buttonWithText(rowFor('APPT_DONE2'), '转住院').trigger('click')
  expect(push).toHaveBeenCalledWith({
    path: '/outpatient/ENC_DONE2',
    query: { transfer: '1' },
  })
})
