import axios from 'axios'
import { schedulingTokenKey } from './scheduling'

export interface NavigationPlace {
  id: string
  name: string
  floor: number
  description: string
  version: number
}
async function request<T>(method: string, data?: unknown): Promise<T> {
  try {
    const result = await axios.request<{ code: number; msg: string; data: T }>({
      url: '/v1/admin/navigation-places', method, data, timeout: 8000,
      headers: { Authorization: `Bearer ${localStorage.getItem(schedulingTokenKey) || ''}` },
    })
    if (result.data.code !== 0) throw Error(result.data.msg)
    return result.data.data
  } catch (error) {
    if (axios.isAxiosError(error)) throw Error(error.response?.data?.msg || '地点资料暂不可用，请重试')
    throw error
  }
}
export const listNavigationPlaces = () => request<{ items: NavigationPlace[] }>('GET')
export const saveNavigationPlace = (place: Pick<NavigationPlace, 'id' | 'description' | 'version'>) =>
  request<{ updated: boolean }>('PUT', place)
