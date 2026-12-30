import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { requestGateway } from '@/utils/request'
import PrescriptionHistory from '@/components/PrescriptionHistory.vue'
import PrescriptionDetail from '@/pages/prescriptions/detail.vue'

vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'patient' }))
vi.mock('@/utils/request', () => ({ requestGateway: vi.fn() }))
vi.mock('@dcloudio/uni-app', () => ({
  onLoad: (load: (query: Record<string, string>) => void) => load({ orderNo: 'ORD_DEMO' }),
  onShow: (show: () => void) => show(),
}))

const rx = {
  prescription_id: 'RX_DEMO', status: 'ORDERED' as const, order_no: 'ORD_DEMO',
  total_amount_cents: 1500,
  items: [{ drug_id: 1, drug_name: '药品甲', spec: '示例', boxes: 1, unit_price_cents: 1500,
    dosage: '用量', duration: '疗程', frequency: '频次' }],
}

it('identifies withdrawn prescriptions without any payment or pickup actions', () => {
  const wrapper = mount(PrescriptionHistory, {
    props: { history: [{ prescription: rx, reason: '重新开方', withdrawn_at_ms: 1798070400000 }] },
  })
  expect(wrapper.text()).toContain('重新开方')
  expect(wrapper.text()).toContain('RX_DEMO')
  expect(wrapper.text()).toContain('药品甲')
  expect(wrapper.find('navigator,button').exists()).toBe(false)
  wrapper.unmount()
})

it.each(['REFUNDED', 'CANCELLED'])('labels %s drug orders inactive', async (status) => {
  vi.mocked(uni.getStorageSync).mockReturnValue('token')
  vi.mocked(requestGateway).mockResolvedValueOnce({ ...rx, status, source: 'OUTPATIENT', session_id: 'ENC_1' })
  const wrapper = mount(PrescriptionDetail, { global: { stubs: { 'scroll-view': { template: '<div><slot /></div>' } } } })
  await flushPromises()
  expect(wrapper.text()).toContain('此订单已失效')
  expect(wrapper.get('.primary').text()).toBe('查看药费订单')
  expect(wrapper.get('navigator[url*="medical-records"]').attributes('url')).toContain('ENC_1')
  wrapper.unmount()
})
