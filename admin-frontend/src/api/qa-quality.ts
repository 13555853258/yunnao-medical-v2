import axios from 'axios'
import { schedulingTokenKey } from './scheduling'

export interface QaPeriod {
  from: string
  to: string
}

export interface QaSummary {
  total_questions: number
  unresolved_questions: number
  unresolved_rate: number
  assistance_requests: number
  triage_recommendations: number
}

export interface QaQuestionItem {
  question: string
  count: number
  last_seen_at_ms: number
  source: string
}

export interface QaAssistanceTrendItem {
  date: string
  count: number
}

export interface QaDepartmentRecommendation {
  department: string
  recommendation_count: number
  booking_count: number
  completed_visit_count: number
  patient_feedback_count: number
  patient_suitable_rate: number | null
  doctor_feedback_count: number
  doctor_suitable_rate: number | null
}

export interface QaQualityOverview {
  period: QaPeriod
  summary: QaSummary
  common_questions: QaQuestionItem[]
  unresolved_questions: QaQuestionItem[]
  assistance_trend: QaAssistanceTrendItem[]
  department_recommendations: QaDepartmentRecommendation[]
}

interface ApiReply<T> {
  code: number
  msg: string
  data: T
}

const client = axios.create({ timeout: 15000 })

export async function getQaQualityOverview(from: string, to: string): Promise<QaQualityOverview> {
  try {
    const response = await client.get<ApiReply<QaQualityOverview>>('/v1/admin/qa-quality/overview', {
      headers: { Authorization: `Bearer ${localStorage.getItem(schedulingTokenKey) || ''}` },
      params: { from, to },
    })
    if (response.data.code !== 0) throw new Error(response.data.msg || '问答质量数据加载失败')
    return response.data.data
  } catch (error) {
    if (axios.isAxiosError<ApiReply<QaQualityOverview>>(error)) {
      throw new Error(error.response?.data?.msg || '无法连接问答质量服务，请稍后重试')
    }
    throw error
  }
}
