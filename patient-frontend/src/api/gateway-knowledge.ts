import { requestGateway } from '@/utils/request'

export type KnowledgeCategory = 'FIRST_VISIT' | 'SERVICE_HOURS' | 'EXAM_PREPARATION' | 'REPORT_PICKUP' | 'LOCATION'

export interface KnowledgeArticle {
  id: string
  version: number
  category: KnowledgeCategory
  question: string
  answer: string
  campus?: string | null
  exam_name?: string | null
  source_title: string
  source_url?: string | null
  source_note?: string | null
  navigation_location_id?: string | null
  updated_at_ms: number
  demo: boolean
}

const root = '/v1/ai-triage/knowledge'

export function searchKnowledge(query: string, category: KnowledgeCategory | '') {
  return requestGateway<{ items: KnowledgeArticle[] }>({
    url: root,
    data: { ...(query ? { q: query } : {}), ...(category ? { category } : {}) },
  })
}

export function sendKnowledgeFeedback(article: KnowledgeArticle, helpful: boolean, reason: string) {
  return requestGateway<{ recorded: boolean }>({
    url: `${root}/${encodeURIComponent(article.id)}/feedback`,
    method: 'POST',
    data: { version: article.version, helpful, ...(reason ? { reason } : {}) },
  })
}
