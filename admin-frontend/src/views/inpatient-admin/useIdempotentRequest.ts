import { newAdminRequestId } from '@/api/medicalRecordAdmin'

function stableSerialize(value: unknown): string {
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : String(value)
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (value instanceof Date) return JSON.stringify(value.toISOString())
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`).join(',')}}`
  }
  return JSON.stringify(String(value))
}

export function payloadFingerprint(payload: unknown): string {
  try {
    return stableSerialize(payload)
  } catch {
    return String(payload)
  }
}

export interface IdempotentRequest {
  /** 按载荷（及作用域，例如当前令牌）取请求编号：载荷不变复用，变化则生成新编号。 */
  take(payload: unknown): string
  peek(): string
  reset(): void
}

/**
 * 幂等请求编号管理器：请求编号与提交载荷绑定，失败后用相同载荷重试复用同一编号；
 * 修改载荷、切换/清空令牌或请求成功后调用方应 reset（作用域变化也会自动换号）。
 */
export function useIdempotentRequest(scope?: () => string): IdempotentRequest {
  let requestId = ''
  let lastKey = ''
  const scopeKey = () => (scope ? String(scope() ?? '') : '')
  const keyOf = (payload: unknown) => `${scopeKey()}\u0000${payloadFingerprint(payload)}`

  return {
    take(payload: unknown) {
      const key = keyOf(payload)
      if (!requestId || lastKey !== key) {
        requestId = newAdminRequestId()
        lastKey = key
      }
      return requestId
    },
    peek() {
      return requestId
    },
    reset() {
      requestId = ''
      lastKey = ''
    }
  }
}
