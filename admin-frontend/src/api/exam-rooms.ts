import axios from 'axios'
import { schedulingTokenKey } from './scheduling'

export interface ExamRoom {
  id: string
  name: string
  status: 'OPEN' | 'CLOSED' | 'SUSPENDED'
  waiting_count: number
}

export async function getExamRooms() {
  const { data } = await axios.get<{ code: number, data: ExamRoom[] }>('/v1/admin/exam-rooms', {
    headers: { Authorization: `Bearer ${localStorage.getItem(schedulingTokenKey) || ''}` },
    timeout: 10000,
  })
  if (data.code !== 0 || !Array.isArray(data.data)) throw Error('检查室数据不可用')
  return data.data
}
