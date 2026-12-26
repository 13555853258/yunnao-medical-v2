import axios from 'axios'
import { schedulingTokenKey } from './scheduling'

export interface MedicineKnowledgeEntry {
  generic_name: string
  brand_names: string[]
  aliases: string[]
  ingredient: string | null
  strength: string | null
  dosage_form: string | null
  route: string | null
  common_uses: string[]
  directions: string | null
  pediatric_guidance: string | null
  contraindications: string | null
  adverse_reactions?: string | null
  precautions: string | null
  storage: string | null
  interaction_notes: string | null
  source_title: string
  source_url: string | null
  source_note: string | null
}

export interface ManagedMedicineKnowledge extends MedicineKnowledgeEntry {
  id: string
  version: number
  status: 'DRAFT' | 'PUBLISHED'
  published_version: number | null
  updated_at_ms: number
}

interface MedicineKnowledgeList {
  items: ManagedMedicineKnowledge[]
}

export interface MedicineKnowledgeImportResult {
  imported: number
  failed: number
  errors: string[]
}

interface ApiReply<T> {
  code: number
  msg: string
  data: T
}

const path = '/v1/admin/medicine-knowledge'
const client = axios.create({ timeout: 8000 })

async function request<T>(method: string, url: string, data?: unknown): Promise<T> {
  try {
    const result = await client.request<ApiReply<T>>({
      method,
      url,
      data,
      headers: { Authorization: `Bearer ${localStorage.getItem(schedulingTokenKey) || ''}` },
    })
    if (result.data.code !== 0) throw new Error(result.data.msg || '药品知识库操作失败')
    return result.data.data
  } catch (error) {
    if (axios.isAxiosError<ApiReply<T>>(error)) {
      throw new Error(error.response?.data?.msg || '无法连接药品知识库，请重试')
    }
    throw error
  }
}

export const medicineKnowledge = {
  list: () => request<MedicineKnowledgeList>('GET', path),
  create: (entry: MedicineKnowledgeEntry) => request<ManagedMedicineKnowledge>('POST', path, entry),
  save: (id: string, version: number, entry: MedicineKnowledgeEntry) =>
    request<ManagedMedicineKnowledge>('PUT', `${path}/${id}/draft`, { ...entry, version }),
  publish: (id: string, version: number) =>
    request<ManagedMedicineKnowledge>('POST', `${path}/${id}/publish`, { version }),
  importCsv: (file: File) => {
    const data = new FormData()
    data.append('file', file)
    return request<MedicineKnowledgeImportResult>('POST', `${path}/import`, data)
  },
}
