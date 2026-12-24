export interface DispenseOrder {
  order_no: string
  source: 'ONLINE' | 'OUTPATIENT'
  paid_at_ms: number
  items: Array<{
    drug_id: number
    drug_name: string
    spec: string
    boxes: number
    dosage: string
    frequency: string
    duration: string
  }>
}

export class CredentialError extends Error {}
export const codeFormat = /^PICK-[A-Z0-9]{6}$/

async function request<T>(token: string, path: string, payload?: object): Promise<T> {
  const response = await fetch('/v1/pharmacy/' + path, {
    method: payload ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(payload && { 'Content-Type': 'application/json' }),
    },
    body: payload && JSON.stringify(payload),
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  })
  if (response.status === 401 || response.status === 403)
    throw new CredentialError('药房凭据无效，请重新登录。')
  const result = await response.json().catch(() => null)
  if (result?.code === 40901 || response.status === 409)
    throw Error('该订单已处理或正在处理中，请核对发药记录，切勿重复发药。')
  if (result?.code === 40401 || result?.code === 40001)
    throw Error('取药码与订单不匹配，或订单已失效。请重新核对。')
  if (!response.ok || result?.code !== 0 || !result.data) throw Error('药房服务暂时不可用。')
  return result.data as T
}

export function fetchQueue(token: string, limit: number, offset: number) {
  return request<{ items: DispenseOrder[]; total: number }>(
    token,
    'queue?limit=' + limit + '&offset=' + offset,
  )
}

export async function confirmPickup(token: string, orderNo: string, code: string) {
  const pickup_code = code.trim().toUpperCase()
  if (!codeFormat.test(pickup_code)) throw Error('取药码格式错误。')
  const receipt = await request<{ status: string }>(token, 'confirm', { order_no: orderNo, pickup_code })
  if (receipt.status !== 'PICKED_UP') throw Error('未能确认核销结果。')
}
