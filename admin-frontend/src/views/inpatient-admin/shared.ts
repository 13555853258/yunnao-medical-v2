export function toMs(value: Date | string | number | null | undefined): number {
  if (!value) return 0
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 0 : value.getTime()
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime()
}

export function formatTime(ms: number): string {
  if (!ms) return '—'
  return new Date(ms).toLocaleString('zh-CN', { hour12: false })
}

export function splitList(text: string): string[] {
  return Array.from(new Set(
    String(text || '')
      .split(/[\n,，、;；]+/)
      .map((item) => item.trim())
      .filter(Boolean)
  ))
}

export function prettyJson(raw: string): string {
  if (!raw) return '{}'
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

export function normalizeJsonObject(text: string, emptyValue: string | null = null): string | null {
  const raw = String(text || '').trim() || emptyValue
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return JSON.stringify(parsed)
  } catch {
    return null
  }
}

export function labelOf(map: Record<string, string>, value: string): string {
  return map[value] || value || '—'
}

// 列表接口不返回 total，请求时多取一条用于探测是否存在下一页。
export function slicePage<T>(list: T[] | null | undefined, limit: number): { items: T[]; hasMore: boolean } {
  const all = Array.isArray(list) ? list : []
  return { items: all.slice(0, limit), hasMore: all.length > limit }
}

export function hasTokenValue(token: string | null | undefined): boolean {
  return typeof token === 'string' && token.trim().length > 0
}

export const AUTH_REASON_LABELS: Record<string, string> = {
  credential_missing: '未找到人员资质档案',
  credential_found: '已找到人员资质档案',
  staff_kind_mismatch: '人员类别与资质不一致',
  credential_not_active: '资质当前不在岗或已停用',
  credential_outside_validity: '当前时间不在资质有效期内',
  action_not_permitted: '资质权限不包含该操作',
  doctor_ward_assignment: '已匹配医生-病区授权',
  temporary_coverage: '已匹配临时覆盖授权',
  ward_scope_missing: '缺少病区授权范围'
}

export function translateAuthReason(reason: string): string {
  const text = String(reason || '').trim()
  if (!text) return ''
  return AUTH_REASON_LABELS[text] || text
}

export function formatAuthReasons(reasons?: string[] | null): string[] {
  return (reasons || []).map(translateAuthReason).filter(Boolean)
}
