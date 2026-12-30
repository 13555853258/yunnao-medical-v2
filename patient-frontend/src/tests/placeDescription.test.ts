import { describe, expect, it } from 'vitest'
import { placeDescription, placeKnowledge } from '@/features/indoor-navigation/place-description'
import type { KnowledgeArticle } from '@/api/gateway-knowledge'

const place = { id: 'blood', name: '采血处' }
function article(overrides: Partial<KnowledgeArticle>): KnowledgeArticle {
  return { id: 'hours', version: 1, category: 'SERVICE_HOURS', question: '开放时间', answer: '工作日 08:00—17:00',
    source_title: '医院公告', updated_at_ms: 10, demo: false, ...overrides }
}

describe('place information', () => {
  it('requires an explicit navigation ID and excludes unscoped or nearby-place hours', () => {
    const linked = article({ navigation_location_id: 'blood' })
    expect(placeKnowledge(place, [linked, article({ id: 'unscoped', question: '采血处附近几点开放？' }),
      article({ id: 'other', navigation_location_id: 'ct', answer: '采血处附近的CT室 09:00 开放' })])).toEqual([linked])
  })

  it('chooses the latest linked entry in each category', () => {
    const latest = article({ id: 'latest', navigation_location_id: 'blood', updated_at_ms: 20 })
    const location = article({ id: 'location', category: 'LOCATION', navigation_location_id: 'blood' })
    expect(placeKnowledge(place, [article({ navigation_location_id: 'blood' }), latest, location])).toEqual([latest, location])
  })

  it('provides a neutral description for an unknown place without inventing hours', () => {
    expect(placeDescription('新的服务地点')).toBe('具体服务内容请查看现场标识，或向工作人员咨询。')
    expect(placeDescription('采血处')).toContain('抽血采样')
  })
})
