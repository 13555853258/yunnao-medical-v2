vi.mock('@/utils/patient-api-config', () => ({ USE_UNIFIED_GATEWAY: true, PATIENT_TOKEN_KEY: 'yunnao_unified_patient_token' }))
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { getJourney, setJourneyAppointmentId } from '@/features/exam-journey/api'
const saved:Record<string,string>={}
beforeEach(()=>{
  vi.clearAllMocks(); vi.stubEnv('VITE_LEGACY_BACKEND_ENABLED','false'); setActivePinia(createPinia())
  Object.keys(saved).forEach(k=>delete saved[k])
  vi.mocked(uni.getStorageSync).mockImplementation(k=>saved[k])
  vi.mocked(uni.setStorageSync).mockImplementation((k,v)=>{saved[k]=String(v)})
  vi.mocked(uni.removeStorageSync).mockImplementation(k=>{delete saved[k]})
})
describe('original login form gateway integration',()=>{
  it('authenticates using the original store and server patient identity without legacy requests',async()=>{
    vi.mocked(uni.request).mockImplementation(options=>{
      const path=options.url
      const data=path.endsWith('/v1/auth/patient/login')?{patient_token:'signed-token',patient_id:'P10001',username:'patient_zhang',is_initialized:true}:path.endsWith('/v1/records/profile')?{profile:{patient_id:'P10001'}}:{status:'EMPTY',tasks:[]}
      options.success?.({statusCode:200,data:{code:0,msg:'ok',data},header:{},cookies:[]})
      return {} as ReturnType<typeof uni.request>
    })
    const auth=useAuthStore()
    await auth.loginToGateway('patient_zhang','documented-demo-password')
    expect(auth.gatewayProfile?.patient_id).toBe('P10001')
    await getJourney()
    setJourneyAppointmentId('APPT_NEW')
    await getJourney()
    expect(vi.mocked(uni.request).mock.calls.at(-1)?.[0].data).toEqual({ appointment_id: 'APPT_NEW' })
    setJourneyAppointmentId('')
    await getJourney()
    expect(vi.mocked(uni.request).mock.calls.at(-1)?.[0].data).toEqual({ appointment_id: '' })
    expect(auth.gatewayUsername).toBe('patient_zhang')
    expect(saved.yunnao_unified_patient_token).toBe('signed-token')
    expect(saved.patient_token).toBeUndefined()
    const requests=vi.mocked(uni.request).mock.calls.map(([options])=>options)
    expect(requests[0].url).toContain('/v1/auth/patient/login')
    expect(requests[0].data).toEqual({username:'patient_zhang',password:'documented-demo-password'})
    expect(requests.every(options=>!options.url.includes('/api/patient/'))).toBe(true)
    expect(requests[0].header?.Authorization).toBeUndefined()
    expect(requests.filter(options=>options.method==='GET').every(options=>options.header?.Authorization==='Bearer signed-token')).toBe(true)
  })
  it('shows authentication failure without requesting profiles',async()=>{
    vi.mocked(uni.request).mockImplementation(options=>{
      options.success?.({statusCode:401,data:{code:40101,msg:'账号或密码错误',data:null},header:{},cookies:[]});return {} as ReturnType<typeof uni.request>
    })
    const auth=useAuthStore()
    await expect(auth.loginToGateway('patient_zhang','wrong')).rejects.toThrow()
    expect(uni.request).toHaveBeenCalledTimes(1)
    expect(auth.isLoggedIn()).toBe(false)
  })
})
