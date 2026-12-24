import axios from 'axios'
import { schedulingTokenKey } from './scheduling'

export const knowledgeCategories = {
  FIRST_VISIT: '初诊准备',
  SERVICE_HOURS: '服务时间',
  EXAM_PREPARATION: '检查准备',
  REPORT_PICKUP: '报告领取',
  LOCATION: '院内位置'
} as const

export interface KnowledgeEntry {
  category: keyof typeof knowledgeCategories
  question: string
  answer: string
  campus: string | null
  exam_name: string | null
  source_title: string
  source_url: string | null
  source_note: string | null
  navigation_location_id: string | null
}

export interface ManagedKnowledge extends KnowledgeEntry {
  id: string
  version: number
  status: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'PUBLISHED'
  published_version: number | null
  review_note: string | null
  updated_at_ms: number
}

interface Feedback {
  version: number
  helpful: boolean
  reason: string | null
  updated_at_ms: number
}

const path = '/v1/admin/knowledge'

async function knowledgeRequest<T>(method: string, url: string, data?: unknown): Promise<T> {
  try {
    const result = await axios.request<{code: number; msg: string; data: T}>({
      method, url, data, timeout: 8000,
      headers: { Authorization: `Bearer ${localStorage.getItem(schedulingTokenKey) || ''}` },
    })
    if (result.data.code !== 0) throw new Error(result.data.msg)
    return result.data.data
  } catch (error) {
    if (axios.isAxiosError(error)) {
      throw new Error(error.response?.data?.msg || '无法连接医院知识库，请重试')
    }
    throw error
  }
}

export const hospitalKnowledge = {
  list: () => knowledgeRequest<{ items: ManagedKnowledge[] }>('GET', path),
  create: (entry: KnowledgeEntry) => knowledgeRequest<ManagedKnowledge>('POST', path, entry),
  save: (id: string, version: number, entry: KnowledgeEntry) =>
    knowledgeRequest<ManagedKnowledge>('PUT', `${path}/${id}/draft`, { ...entry, version }),
  advance: (id: string, version: number, action: 'submit' | 'publish') =>
    knowledgeRequest<ManagedKnowledge>('POST', `${path}/${id}/${action}`, { version }),
  feedback: (id: string) => knowledgeRequest<{ items: Feedback[] }>('GET', `${path}/${id}/feedback`),
}
