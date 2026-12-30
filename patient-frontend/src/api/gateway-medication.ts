import { requestGateway } from '@/utils/request'
import { API_BASE_URL } from '@/utils/request'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'

export interface PublishedMedicineKnowledge {
  id: string
  version: number
  generic_name: string
  brand_names?: string[]
  aliases?: string[]
  ingredient?: string | null
  strength?: string | null
  dosage_form?: string | null
  route?: string | null
  common_uses?: string[]
  directions: string
  pediatric_guidance?: string | null
  contraindications?: string | null
  adverse_reactions?: string | null
  precautions?: string | null
  storage?: string | null
  interaction_notes?: string | null
  source_title: string
  source_url?: string | null
  source_note?: string | null
  interactions?: Array<{
    related_medicine_id: string
    related_generic_name: string
    level: string
    description: string
    source_title: string
  }>
  updated_at_ms: number
  demo: boolean
}

export interface MedicineQuestionSource {
  medicine_id: string
  version: number
  generic_name: string
  title: string
  url: string | null
  note: string | null
}

export interface MedicineQuestionReply {
  answer: string
  answer_status: 'ANSWERED' | 'INSUFFICIENT_EVIDENCE'
  sources: MedicineQuestionSource[]
}

export interface MedicineRecognitionReply {
  status: 'CANDIDATES' | 'NO_MATCH'
  message: string
  candidates: Array<Pick<PublishedMedicineKnowledge, 'id' | 'generic_name' | 'brand_names' | 'strength' | 'dosage_form'>>
}

const root = '/v1/ai-triage/medicines'

export function searchPublishedMedicines(query: string) {
  return requestGateway<{ items: PublishedMedicineKnowledge[] }>({
    url: root,
    data: query.trim() ? { q: query.trim() } : {},
  })
}

export function getPublishedMedicine(id: string) {
  return requestGateway<PublishedMedicineKnowledge>({
    url: `${root}/${encodeURIComponent(id)}`,
  })
}

export function askMedicineQuestion(medicineIds: string[], question: string) {
  return requestGateway<MedicineQuestionReply>({
    url: `${root}/questions`,
    method: 'POST',
    data: { medicine_ids: medicineIds, question: question.trim() },
  })
}

export function recognizeMedicinePhoto(filePath: string): Promise<MedicineRecognitionReply> {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY) as string
  if (!token) return Promise.reject(new Error('请登录后再识别药盒照片。'))
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: `${API_BASE_URL}${root}/recognitions`,
      timeout: 55_000,
      filePath,
      name: 'file',
      header: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      success: ({ statusCode, data }) => {
        let result: { code?: number; msg?: string; data?: MedicineRecognitionReply } | null
        try { result = JSON.parse(data) } catch { result = null }
        if (statusCode === 401 || result?.code === 40101) {
          if (uni.getStorageSync(PATIENT_TOKEN_KEY) === token) uni.removeStorageSync(PATIENT_TOKEN_KEY)
          reject(new Error('登录已过期，请重新登录。'))
          return
        }
        if (statusCode >= 200 && statusCode < 300 && result?.code === 0 && result.data) {
          resolve(result.data)
          return
        }
        reject(new Error(result?.msg || '药盒照片识别失败，请直接输入药品名称搜索。'))
      },
      fail: error => reject(new Error(error.errMsg?.toLowerCase().includes('timeout')
        ? '药盒识别超时，请重试或直接输入药品名称。' : '无法上传药盒照片，请检查网络或直接输入药品名称搜索。')),
    })
  })
}
