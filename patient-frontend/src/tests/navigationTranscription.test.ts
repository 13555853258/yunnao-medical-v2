import { beforeEach, describe, expect, it, vi } from 'vitest'
import { transcribeNavigationAudio } from '@/features/indoor-navigation/transcription'

function respond(statusCode: number, body: unknown) {
  vi.mocked(uni.uploadFile).mockImplementationOnce(options => {
    options.success?.({ statusCode, data: typeof body === 'string' ? body : JSON.stringify(body) })
    return {} as UniApp.UploadTask
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(uni.getStorageSync).mockReturnValue('patient-session')
})

describe('navigation transcription deployment errors', () => {
  it('uploads authenticated MP3 to the existing endpoint', async () => {
    respond(200, { code: 0, data: { text: '我要去采血处' } })
    await expect(transcribeNavigationAudio('wxfile://voice.mp3')).resolves.toBe('我要去采血处')
    expect(uni.uploadFile).toHaveBeenCalledWith(expect.objectContaining({
      url: expect.stringMatching(/\/v1\/ai-triage\/navigation\/transcriptions$/), name: 'file',
      filePath: 'wxfile://voice.mp3', timeout: 38_000,
      header: { Accept: 'application/json', Authorization: 'Bearer patient-session' },
    }))
  })
  it('keeps navigation speech on its dedicated endpoint', async () => {
    respond(200, { code: 0, data: { text: '采血处' } })
    await transcribeNavigationAudio('voice.mp3')
    expect(uni.uploadFile).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringMatching(/\/navigation\/transcriptions$/) }))
  })
  it.each([{ code: 40401, msg: 'not found' }, '404 page not found'])('explains a missing route instead of displaying raw not found', async body => {
    respond(404, body)
    await expect(transcribeNavigationAudio('voice.mp3')).rejects.toThrow('语音识别接口尚未部署')
  })
  it('distinguishes a timeout from a service configuration failure', async () => {
    respond(504, { code: 50401, msg: 'timeout' })
    await expect(transcribeNavigationAudio('voice.mp3')).rejects.toThrow('语音识别超时')
  })
  it.each([502, 503])('explains an unavailable or unconfigured provider (%s)', async status => {
    respond(status, { code: 50301, msg: 'upstream unavailable' })
    await expect(transcribeNavigationAudio('voice.mp3')).rejects.toThrow('语音识别服务尚未配置或暂不可用')
  })
  it('preserves the format rejection from the server', async () => {
    respond(400, { code: 40001, msg: '录音格式无效，请重新录制或继续打字' })
    await expect(transcribeNavigationAudio('voice.mp3')).rejects.toThrow('录音格式无效')
  })
  it('clears only the expired session', async () => {
    respond(401, { code: 40101 })
    await expect(transcribeNavigationAudio('voice.mp3')).rejects.toThrow('登录已过期')
    expect(uni.removeStorageSync).toHaveBeenCalled()
  })
  it('discards a response after the patient session changes', async () => {
    vi.mocked(uni.uploadFile).mockImplementationOnce(options => {
      vi.mocked(uni.getStorageSync).mockReturnValue('other-patient')
      options.success?.({ statusCode: 200, data: JSON.stringify({ code: 0, data: { text: 'CT室' } }) })
      return {} as UniApp.UploadTask
    })
    await expect(transcribeNavigationAudio('voice.mp3')).rejects.toThrow('登录状态已变化')
    expect(uni.removeStorageSync).not.toHaveBeenCalled()
  })
})
