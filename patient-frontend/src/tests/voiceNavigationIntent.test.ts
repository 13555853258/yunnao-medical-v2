import { describe, expect, it } from 'vitest'
import { parseVoiceNavigation } from '@/features/indoor-navigation/voice-navigation-intent'

describe('explicit voice origin and destination expressions', () => {
  it.each([
    ['我在一楼采血处，想去做彩超', '一楼采血处', '做彩超'],
    ['我现在在采血处，我想去CT室', '采血处', 'CT室'],
    ['从门诊大厅到二楼超声检查', '门诊大厅', '二楼超声检查'],
    ['从采血处出发去药房', '采血处', '药房'],
    ['当前位置是二楼CT室，去一楼药房', '二楼CT室', '一楼药房'],
  ])('splits %s without losing floor qualifiers', (text, origin, destination) => {
    expect(parseVoiceNavigation(text)).toEqual({ origin, destination })
  })
  it.each(['我在一楼采血处', '我目前在一楼采血处', '现在在一楼采血处', '起点是一楼采血处'])('accepts an origin-only statement: %s', text => {
    expect(parseVoiceNavigation(text)).toEqual({ origin: '一楼采血处' })
  })
  it('treats a bare place as an origin only when asking for the origin', () => {
    expect(parseVoiceNavigation('门诊大厅', true)).toEqual({ origin: '门诊大厅' })
    expect(parseVoiceNavigation('门诊大厅')).toEqual({ destination: '门诊大厅' })
    expect(parseVoiceNavigation('我要去药房', true)).toEqual({ destination: '我要去药房' })
  })
  it.each(['我在哪', '我不知道自己在哪里', '不清楚现在的位置'])('does not infer a physical position for %s', text => {
    expect(parseVoiceNavigation(text)).toEqual({ unknownOrigin: true })
  })
  it.each(['我不在采血处', '不是CT室', '先抽血再去药房', '我在大厅想去CT或者药房', '不要去CT'])('requires a simpler statement for %s', text => {
    expect(parseVoiceNavigation(text)).toEqual({ unsupported: true })
  })
})
