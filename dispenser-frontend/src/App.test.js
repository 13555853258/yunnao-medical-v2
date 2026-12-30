import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App.vue'
import { normalizeCode } from './pickup'

const request = vi.fn()
const items = [{ drug_name: '演示药品', spec: '10 粒/盒', boxes: 2 }]
const response = data => new Response(JSON.stringify({ code: 0, data }))
const unauthorized = () => new Response(JSON.stringify({ code: 40101 }), { status: 401 })
let app

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', request.mockReset())
  app = mount(App)
})

afterEach(() => {
  app.unmount()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function enable() {
  request.mockResolvedValueOnce(response({ enabled: true }))
  await app.get('#credential').setValue('local-secret')
  await app.get('.activate').trigger('submit')
  await flushPromises()
  expect(request).toHaveBeenCalledWith('/v1/dispenser/status', expect.objectContaining({
    method: 'GET', headers: expect.objectContaining({ Authorization: 'Bearer local-secret' }),
  }))
  expect(app.text()).not.toContain('local-secret')
}

async function preview(status = 'PAID') {
  request.mockResolvedValueOnce(response({ status, items }))
  await app.get('#pickup').setValue('ab12xy')
  await app.get('.choices form').trigger('submit')
  await flushPromises()
  expect(request).toHaveBeenLastCalledWith('/v1/dispenser/preview', expect.objectContaining({
    method: 'POST', body: '{"pickup_code":"PICK-AB12XY"}',
  }))
}

it('only accepts a code or its six character suffix', () => {
  expect(normalizeCode(' PICK-ab12xy\r\n')).toBe('PICK-AB12XY')
  expect(normalizeCode('AB12XY')).toBe('PICK-AB12XY')
  for (const bad of ['PICK-123', 'PICK-@123AB', 'https://host/PICK-AB12XY', 'PICK-AB12XY/']) {
    expect(normalizeCode(bad)).toBe('')
  }
})

it('does not open the terminal with an invalid credential and locks if it is revoked', async () => {
  request.mockResolvedValueOnce(unauthorized())
  await app.get('#credential').setValue('wrong')
  await app.get('.activate').trigger('submit')
  await flushPromises()
  expect(app.find('#pickup').exists()).toBe(false)
  await enable()
  request.mockResolvedValueOnce(unauthorized())
  await app.get('#pickup').setValue('ABC123')
  await app.get('.choices form').trigger('submit')
  await flushPromises()
  expect(app.find('#credential').exists()).toBe(true)
  expect(app.text()).not.toContain('ABC123')
})

it('requires a confirmation for each pickup, prevents duplicate taps and clears the receipt', async () => {
  await enable()
  await preview()
  expect(app.text()).toContain('演示药品')
  expect(app.text()).toContain('2 盒')
  expect(request).toHaveBeenCalledTimes(2)
  let finish
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await app.get('.actions .primary').trigger('click')
  await app.get('.actions .primary').trigger('click')
  expect(request).toHaveBeenCalledTimes(3)
  expect(request).toHaveBeenLastCalledWith('/v1/dispenser/confirm', expect.objectContaining({
    body: '{"pickup_code":"PICK-AB12XY"}',
  }))
  finish(response({ status: 'PICKED_UP', items }))
  await flushPromises()
  expect(app.text()).toContain('模拟取药完成')
  await vi.advanceTimersByTimeAsync(12000)
  expect(app.get('#pickup').element.value).toBe('')
  expect(app.text()).not.toContain('演示药品')
})

it('does not offer a second dispense on repeated scans', async () => {
  await enable()
  await preview('PICKED_UP')
  expect(app.text()).toContain('此订单已取药')
  expect(app.find('.actions').exists()).toBe(false)
  expect(request).toHaveBeenCalledTimes(2)
})

it('expires a preview without committing a pickup', async () => {
  await enable()
  await preview()
  await vi.advanceTimersByTimeAsync(60000)
  expect(app.get('#pickup').element.value).toBe('')
  expect(app.text()).not.toContain('演示药品')
  expect(request).toHaveBeenCalledTimes(2)
})

it('rejects invalid QR contents locally and falls back to manual entry when the camera fails', async () => {
  await enable()
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
  try {
    await app.get('.scan button').trigger('click')
    await flushPromises()
    expect(app.text()).toContain('手动输入取药码')
    await app.get('#pickup').setValue('https://example.test/')
    await app.get('.choices form').trigger('submit')
    expect(request).toHaveBeenCalledTimes(1)
    expect(app.text()).toContain('末六位')
  } finally {
    delete navigator.mediaDevices
  }
})

it('clears the code and asks for a new scan after a lost confirmation response', async () => {
  await enable()
  await preview()
  request.mockRejectedValueOnce(new TypeError('offline'))
  await app.get('.actions .primary').trigger('click')
  await flushPromises()
  expect(app.text()).toContain('重新扫码核对状态')
  expect(app.get('#pickup').element.value).toBe('')
  expect(app.find('.actions').exists()).toBe(false)
  expect(request).toHaveBeenCalledTimes(3)
})
