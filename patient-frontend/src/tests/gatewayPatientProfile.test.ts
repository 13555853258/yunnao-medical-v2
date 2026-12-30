import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth'

const gatewayRequest = vi.hoisted(() => vi.fn())
vi.mock('@/utils/patient-api-config', () => ({
  USE_UNIFIED_GATEWAY: true,
  PATIENT_TOKEN_KEY: 'yunnao_unified_patient_token',
}))
vi.mock('@/utils/request', () => ({ API_BASE_URL: 'http://localhost:8080', requestGateway: gatewayRequest }))

const account = {
  patient_id: 'P20',
  username: 'patient20',
  is_initialized: false,
  patient_token: 'gateway-test-token',
}
const profile = {
  patient_id: account.patient_id,
  is_initialized: false,
  age: 0,
  gender: '',
  allergies: null,
  chronic_diseases: null,
  updated_at_ms: 0,
}
const storage = new Map<string, unknown>()

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  gatewayRequest.mockReset()
  storage.clear()
  vi.mocked(uni.getStorageSync).mockImplementation(key => storage.get(key))
  vi.mocked(uni.setStorageSync).mockImplementation((key, value) => { storage.set(key, value) })
  vi.mocked(uni.removeStorageSync).mockImplementation(key => { storage.delete(key) })
})

describe('gateway patient session and profile', () => {
  it('logs in and restores the account after reloading the profile', async () => {
    gatewayRequest.mockResolvedValueOnce(account)
      .mockResolvedValueOnce({ profile })
      .mockResolvedValueOnce({ profile })

    const auth = useAuthStore()
    await auth.loginToGateway('patient20', 'demo-password')

    expect(gatewayRequest).toHaveBeenNthCalledWith(1, {
      url: '/v1/auth/patient/login',
      method: 'POST',
      data: { username: 'patient20', password: 'demo-password' },
      auth: false,
    })
    expect(gatewayRequest).toHaveBeenNthCalledWith(2, { url: '/v1/records/profile' })
    expect(storage.get('yunnao_unified_patient_token')).toBe(account.patient_token)
    expect(storage.has('patient_token')).toBe(false)

    setActivePinia(createPinia())
    const restored = useAuthStore()
    await restored.loadProfile()
    expect(restored.gatewayUsername).toBe(account.username)
    expect(restored.gatewayProfile).toEqual(profile)
    expect(restored.patient).toBeNull()

    storage.set('patient_token', 'legacy-session')
    restored.logout()
    expect(restored.isLoggedIn()).toBe(false)
    expect(restored.gatewayProfile).toBeNull()
    expect(restored.gatewayUsername).toBe('')
    expect(storage.get('patient_token')).toBe('legacy-session')
  })

  it('saves only the gateway health fields and displays the returned profile', async () => {
    storage.set('yunnao_unified_patient_token', account.patient_token)
    const changes = {
      age: 35,
      gender: '女',
      allergies: ['花粉'],
      chronic_diseases: [],
    }
    const savedProfile = { ...profile, ...changes, is_initialized: true, updated_at_ms: 10000 }
    gatewayRequest.mockResolvedValueOnce({ profile: savedProfile })

    const auth = useAuthStore()
    await auth.saveGatewayProfile(changes)

    expect(gatewayRequest).toHaveBeenCalledWith({ url: '/v1/records/profile', method: 'PUT', data: changes })
    expect(auth.gatewayProfile).toEqual(savedProfile)
    expect(uni.setStorageSync).not.toHaveBeenCalled()
  })

  it('keeps the linked WeChat account on the same gateway patient identity', async () => {
    vi.mocked(uni.login).mockImplementationOnce(options => {
      options?.success?.({ code: 'temporary-code', authResult: '', errMsg: 'login:ok' })
    })
    gatewayRequest.mockResolvedValueOnce({ ...account, username: '' }).mockResolvedValueOnce({ profile })

    const auth = useAuthStore()
    await auth.loginWithGatewayWechat()

    expect(gatewayRequest).toHaveBeenNthCalledWith(1, {
      url: '/v1/auth/patient/wechat',
      method: 'POST',
      data: { code: 'temporary-code' },
      auth: false,
    })
    expect(auth.gatewayProfile?.patient_id).toBe(account.patient_id)
    expect([...storage.values()]).not.toContain('temporary-code')
  })

  it('registers via the shared gateway before pulling the new profile', async () => {
    gatewayRequest.mockResolvedValueOnce(account).mockResolvedValueOnce({ profile })
    const auth = useAuthStore()
    await auth.registerWithGateway('patient20', 'demo-password')

    expect(gatewayRequest).toHaveBeenNthCalledWith(1, {
      url: '/v1/auth/patient/register',
      method: 'POST',
      data: { username: 'patient20', password: 'demo-password' },
      auth: false,
    })
    expect(auth.gatewayProfile?.patient_id).toBe(account.patient_id)
  })

  it('keeps supplemental contact details independent of the shared medical profile', async () => {
    storage.set('yunnao_unified_patient_token', account.patient_token)
    const contact = { display_name: '张三', phone: '010 12345678', avatar_media_id: '' }
    gatewayRequest.mockResolvedValueOnce({ profile: contact }).mockResolvedValueOnce({ profile: contact })

    const auth = useAuthStore()
    await auth.saveGatewayContact(contact)
    await auth.loadGatewayContact()

    expect(gatewayRequest).toHaveBeenNthCalledWith(1, { url: '/v1/ai-triage/profile', method: 'PUT', data: contact })
    expect(gatewayRequest).toHaveBeenNthCalledWith(2, { url: '/v1/ai-triage/profile' })
    expect(auth.gatewayContact).toEqual(contact)
    expect(auth.gatewayProfile).toBeNull()
    expect([...storage.values()]).not.toContain(contact.phone)
  })
})
