import { describe, expect, it } from 'vitest'
import { matchVoiceDestination } from '@/features/indoor-navigation/voice-destination'
import type { NavigationLocation } from '@/features/indoor-navigation/api'

const catalog: NavigationLocation[] = [
  { id: 'blood', name: '采血处', floor: 1, x: 0, z: 0, aliases: ['抽血', '验血'], corrections: ['裁许处'] },
  { id: 'ct', name: 'CT检查', floor: 2, x: 0, z: 0, aliases: ['CT', 'CT室', 'CT检查室'] },
  { id: 'us', name: '超声检查', floor: 2, x: 0, z: 0, aliases: ['B超', '彩超'] },
  { id: 'wc1', name: '公共卫生间', floor: 1, x: 0, z: 0, aliases: ['厕所', '洗手间', '卫生间'] },
  { id: 'wc2', name: '公共卫生间', floor: 2, x: 0, z: 0, aliases: ['厕所', '洗手间', '卫生间'] },
  { id: 'accessible', name: '无障碍卫生间', floor: 1, x: 0, z: 0, aliases: ['厕所', '洗手间', '卫生间'] },
  { id: 'medicine', name: '内科诊室', floor: 3, x: 0, z: 0 },
]

describe('voice destination matching against the live directory', () => {
  it.each([
    ['我要去CT室', 'ct'], ['带我去ＣＴ检查室。', 'ct'], ['哪里抽血', 'blood'],
    ['想去做彩超', 'us'], ['B超在哪里', 'us'], ['带我去二楼卫生间', 'wc2'],
    ['去2F厕所', 'wc2'], ['我在一楼采血处，想去二楼CT室', 'ct'],
    ['我要去无障碍卫生间', 'accessible'], ['内科诊室在哪里', 'medicine'],
  ])('selects %s as %s', (text, id) => {
    const result = matchVoiceDestination(text, catalog)
    expect(result.kind).toBe('matched')
    expect(result.locations.map(location => location.id)).toEqual([id])
  })
  it('keeps all locations for a shared alias and never guesses a floor', () => {
    const result = matchVoiceDestination('我要去厕所', catalog)
    expect(result.kind).toBe('candidates')
    expect(result.locations.map(location => location.id)).toEqual(['wc1', 'wc2', 'accessible'])
  })
  it('requires confirmation even for a single partial-name candidate', () => {
    expect(matchVoiceDestination('我要去内科', catalog)).toMatchObject({ kind: 'candidates', locations: [{ id: 'medicine' }] })
  })
  it.each(['CT或核磁', 'CT和MRI', '先抽血后去未知地点', '我在CT室', '我不想做CT', '我不需要做CT', '别去CT', '我不去CT', '不要去CT室', 'CT还是彩超', '先抽血再去CT', '去CT然后去抽血', '去一楼或二楼厕所'])('does not automatically apply an uncertain utterance: %s', text => {
    expect(matchVoiceDestination(text, catalog).kind).not.toBe('matched')
  })
  it.each(['肚子疼该去哪', 'doctor', '去五楼CT室', '', '我要去不存在的检查室'])('does not invent a location for %s', text => {
    expect(matchVoiceDestination(text, catalog)).toEqual({ kind: 'unmatched', locations: [] })
  })
  it('works with old directories without aliases and with an empty directory', () => {
    expect(matchVoiceDestination('我要去CT检查', catalog.map(({ aliases, ...location }) => location)).kind).toBe('matched')
    expect(matchVoiceDestination('我要去CT室', []).kind).toBe('unmatched')
  })
  it('recalls a confirmed recognition error but always asks for confirmation', () => {
    expect(matchVoiceDestination('我要去裁许处', catalog)).toMatchObject({
      kind: 'candidates', confirmation: 'correction', locations: [{ id: 'blood', name: '采血处' }],
    })
  })
  it.each(['我要去菜学处', '去采许处', '采学处在哪里', '请带我去一楼菜学处', '我在二楼CT室，想去一楼菜学处'])('recalls a near pronunciation without automatically selecting: %s', text => {
    expect(matchVoiceDestination(text, catalog)).toMatchObject({
      kind: 'candidates', confirmation: 'phonetic', locations: [{ id: 'blood' }],
    })
  })
  it('recalls synonyms by pronunciation and keeps all homophone candidates', () => {
    expect(matchVoiceDestination('我要去验雪', catalog)).toMatchObject({ kind: 'candidates', confirmation: 'phonetic', locations: [{ id: 'blood' }] })
    const duplicate = { ...catalog[0], id: 'blood2', floor: 2 }
    expect(matchVoiceDestination('去菜学处', [...catalog, duplicate]).locations.map(location => location.id)).toEqual(['blood', 'blood2'])
    expect(matchVoiceDestination('去二楼菜学处', [...catalog, duplicate]).locations.map(location => location.id)).toEqual(['blood2'])
  })
  it('keeps exact catalog names ahead of correction and homophone suggestions', () => {
    const exact = { id: 'literal', name: '裁许处', floor: 1, x: 0, z: 0 }
    expect(matchVoiceDestination('去裁许处', [...catalog, exact])).toMatchObject({ kind: 'matched', locations: [{ id: 'literal' }] })
  })
  it.each(['去二楼裁许处', '去二楼菜学处', '不去裁许处', '先去菜学处再去厕所', '菜学处或CT', '肚子疼', '裁许', 'C丁', 'MRI', '去301', '不存在的检查室'])('does not guess for a floor conflict, negative, symptom, or unrelated input: %s', text => {
    const result = matchVoiceDestination(text, catalog)
    expect(result.kind).not.toBe('matched')
    expect(result.confirmation).toBeUndefined()
  })
  it('does not use missing locations or too many tied phonetic matches', () => {
    expect(matchVoiceDestination('裁许处', catalog.filter(location => location.id !== 'blood')).kind).toBe('unmatched')
    const crowded = Array.from({ length: 4 }, (_, index) => ({ ...catalog[0], id: 'blood' + index }))
    expect(matchVoiceDestination('去菜学处', crowded)).toEqual({ kind: 'unmatched', locations: [] })
  })
})
