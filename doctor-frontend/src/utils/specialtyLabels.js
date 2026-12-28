// 专科与 CPOE 面板的展示标签（避免直接向医生暴露后端枚举值与内部编码）。

export const ROUTE_OPTIONS = [
  { value: 'PO', label: '口服' },
  { value: 'IV', label: '静脉注射' },
  { value: 'IM', label: '肌内注射' },
  { value: 'SC', label: '皮下注射' },
  { value: 'IH', label: '吸入' },
  { value: 'INHALED', label: '雾化吸入' },
  { value: 'TOPICAL', label: '外用' },
  { value: 'RECTAL', label: '直肠给药' },
  { value: 'SL', label: '舌下含服' },
  { value: 'OTHER', label: '其他' }
]

export const BLOOD_PRODUCT_TYPE_LABELS = {
  RBC: '悬浮红细胞',
  WASHED_RBC: '洗涤红细胞',
  PLASMA: '血浆',
  PLATELETS: '血小板',
  CRYOPRECIPITATE: '冷沉淀',
  WHOLE_BLOOD: '全血'
}

export const SURGERY_SIDE_LABELS = {
  LEFT: '左侧',
  RIGHT: '右侧',
  BILATERAL: '双侧',
  MIDLINE: '正中'
}

export const SURGERY_SLOT_KIND_LABELS = {
  NORMAL: '正常排期',
  ADD_ON: '加台',
  EMERGENCY_INSERT: '紧急加台'
}

const ROUTE_LABELS = Object.fromEntries(ROUTE_OPTIONS.map((item) => [item.value, item.label]))
const CJK_PATTERN = /[\u3400-\u9fff]/

function mappedLabel(map, value, fallback) {
  const raw = String(value ?? '').trim()
  if (!raw) return fallback
  const mapped = map[raw.toUpperCase()]
  if (mapped) return mapped
  return CJK_PATTERN.test(raw) ? raw : fallback
}

export function routeLabel(value, fallback = '—') {
  return mappedLabel(ROUTE_LABELS, value, fallback)
}

export function bloodProductTypeLabel(value, fallback = '血液制品') {
  return mappedLabel(BLOOD_PRODUCT_TYPE_LABELS, value, fallback)
}

export function surgerySideLabel(value, fallback = '未填写') {
  return mappedLabel(SURGERY_SIDE_LABELS, value, fallback)
}

const VITAL_SIGN_LABELS = {
  hr: '心率',
  pulse: '脉搏',
  bp: '血压',
  sbp: '收缩压',
  dbp: '舒张压',
  spo2: '血氧饱和度',
  temp: '体温',
  temperature: '体温',
  rr: '呼吸',
  resp: '呼吸'
}

// 将输血过程记录里的生命体征对象转成医生易读的中文摘要，避免直接展示原始 JSON。
export function vitalSignsText(value) {
  let data = value
  if (typeof value === 'string') {
    try {
      data = JSON.parse(value || '{}')
    } catch {
      return String(value || '').trim()
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ''
  return Object.entries(data)
    .map(([key, val]) => {
      const label = VITAL_SIGN_LABELS[String(key).toLowerCase()] || '其他指标'
      const text = val && typeof val === 'object' ? '' : String(val ?? '—')
      return text ? `${label} ${text}` : label
    })
    .filter(Boolean)
    .join(' · ')
}
