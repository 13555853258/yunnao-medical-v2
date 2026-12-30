import type { NavigationLocation } from './api'
import { pinyin } from 'pinyin-pro'

export interface DestinationMatch {
  kind: 'matched' | 'candidates' | 'unmatched'
  locations: NavigationLocation[]
  confirmation?: 'correction' | 'phonetic'
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[\s，。！？、,.!?：:；;]/g, '')
}

function floorNumber(text: string) {
  if (/^-?\d+$/.test(text)) return Number(text)
  const digits: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  if (text.includes('十')) {
    const [tens, units] = text.split('十')
    return (tens ? digits[tens] : 1) * 10 + (units ? digits[units] : 0)
  }
  return digits[text]
}

function editDistance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1]
    for (let j = 0; j < b.length; j++) {
      next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (a[i] === b[j] ? 0 : 1)))
    }
    row = next
  }
  return row[b.length]
}

// No abbreviation expansion or numeric fuzzing: CT/MRI, room numbers and floors stay exact.
function phoneticScore(query: string, term: string) {
  if (!/^[\u4e00-\u9fff]{2,12}$/.test(query) || !/^[\u4e00-\u9fff]{2,12}$/.test(term) || query.length !== term.length) return Infinity
  const a = pinyin(query, { toneType: 'none', type: 'array' })
  const b = pinyin(term, { toneType: 'none', type: 'array' })
  let distance = 0
  for (let i = 0; i < a.length; i++) distance += editDistance(a[i], b[i])
  // Two-character places require identical pronunciation; longer names allow one letter error.
  return distance <= (query.length >= 3 ? 1 : 0) ? distance : Infinity
}

/** Only catalog names and explicit aliases can produce an automatic selection. */
export function matchVoiceDestination(transcript: string, catalog: NavigationLocation[]): DestinationMatch {
  const original = normalize(transcript)
  const originOnly = /我在|现在在|位于/.test(original) && !/想去|要去|带我去|前往|去/.test(original)
  const uncertain = originOnly || /(?:不|别)(?:想|要|用|需要)?(?:去|做|抽|到)|不要|不用|不是|或者|或|还是|和|以及|先.+(?:再|后)|然后|接着|再去/.test(original)
  const destination = original.match(/(?:想去|要去|带我去|前往|去)(.+)/)?.[1] || original
  const floorPattern = /(-?\d+|[零一二两三四五六七八九十]+)(?:楼|层|f)/g
  const requestedFloors = [...destination.matchAll(floorPattern)].map(match => floorNumber(match[1]))
  const floors = [...new Set(requestedFloors)]
  const eligible = catalog.filter(location => floors.length !== 1 || location.floor === floors[0])
  const mentions: { location: NavigationLocation; start: number; end: number }[] = []
  for (const location of eligible) {
    for (const term of new Set([location.name, ...(location.aliases || [])].map(normalize).filter(Boolean))) {
      let index = destination.indexOf(term)
      while (index !== -1) {
        // Do not recognize CT inside unrelated Latin words.
        const before = destination[index - 1] || ''
        const after = destination[index + term.length] || ''
        if (!(/^[a-z]/.test(term) && /[a-z]/.test(before)) && !(/[a-z]$/.test(term) && /[a-z]/.test(after))) {
          mentions.push({ location, start: index, end: index + term.length })
        }
        index = destination.indexOf(term, index + 1)
      }
    }
  }
  // A specific name such as 无障碍卫生间 takes precedence over the nested 卫生间 alias.
  const specific = mentions.filter(mention => !mentions.some(other => other.start <= mention.start && other.end >= mention.end && other.end - other.start > mention.end - mention.start))
  const ids = new Set(specific.map(mention => mention.location.id))
  let locations = eligible.filter(location => ids.has(location.id))
  if (locations.length) {
    return { kind: locations.length === 1 && !uncertain && floors.length <= 1 ? 'matched' : 'candidates', locations }
  }
  const query = destination.replace(floorPattern, '')
    .replace(/^(?:请问|请|我|想|要|到|去|做|带|哪里)+/, '')
    .replace(/(?:在哪里|在哪儿|在哪|怎么走|哪里|一下|谢谢|好吗|吧|呢|啊)+$/, '')
  if (query.length >= 2) {
    locations = eligible.filter(location => [location.name, ...(location.aliases || [])].some(term => normalize(term).includes(query)))
  }
  if (locations.length) return { kind: 'candidates', locations }
  if (uncertain || floors.length > 1 || query.length < 2 || query.length > 12) return { kind: 'unmatched', locations: [] }
  const corrected = eligible.filter(location => (location.corrections || []).some(word => normalize(word) === query))
  if (corrected.length) return { kind: 'candidates', locations: corrected, confirmation: 'correction' }
  const ranked = eligible.map(location => ({
    location,
    score: Math.min(...[location.name, ...(location.aliases || [])].map(term => phoneticScore(query, normalize(term)))),
  })).filter(item => Number.isFinite(item.score)).sort((a, b) => a.score - b.score)
  // Show at most three suggestions; if the best tier itself is crowded, ask for a clearer name.
  if (!ranked.length || ranked.filter(item => item.score === ranked[0].score).length > 3) return { kind: 'unmatched', locations: [] }
  return { kind: 'candidates', locations: ranked.slice(0, 3).map(item => item.location), confirmation: 'phonetic' }
}
