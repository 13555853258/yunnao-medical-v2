import { describe, expect, it } from 'vitest'
import { doctorAvatarUrl, localDoctorAvatar } from '@/utils/doctor-avatar'

describe('doctor avatar mapping', () => {
  it('maps numeric and unified seeded IDs to a repeatable local portrait', () => {
    expect(localDoctorAvatar(1)).toBe('/static/teammate/doctor/d1.jpg')
    expect(localDoctorAvatar('DOC_001')).toBe('/static/teammate/doctor/d1.jpg')
    expect(localDoctorAvatar('DOC_DEMO_007')).toBe('/static/teammate/doctor/d7.jpg')
    expect(localDoctorAvatar('DOC_DEMO_008')).toBe('/static/teammate/doctor/d1.jpg')
  })

  it('maps other stable string IDs consistently', () => {
    expect(localDoctorAvatar('DOCTOR_ALPHA')).toBe(localDoctorAvatar('DOCTOR_ALPHA'))
    expect(localDoctorAvatar('DOCTOR_ALPHA')).toMatch(/^\/static\/teammate\/doctor\/d[1-7]\.jpg$/)
  })

  it('keeps a supplied avatar and resolves backend-relative avatar paths', () => {
    expect(doctorAvatarUrl('DOC_001', '/static/teammate/doctor/d1.jpg', 'https://api.example.test'))
      .toBe('/static/teammate/doctor/d1.jpg')
    expect(doctorAvatarUrl('DOC_001', 'https://example.test/doctor.jpg'))
      .toBe('https://example.test/doctor.jpg')
    expect(doctorAvatarUrl('DOC_001', '/files/doctor.jpg', 'https://api.example.test'))
      .toBe('https://api.example.test/files/doctor.jpg')
    expect(doctorAvatarUrl('DOC_001')).toBe('/static/teammate/doctor/d1.jpg')
  })
})
