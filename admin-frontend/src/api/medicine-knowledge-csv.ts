import type { MedicineKnowledgeEntry } from './medicine-knowledge'

export interface CsvMedicineDraft {
  row: number
  entry: MedicineKnowledgeEntry
}

const columns = [
  'generic_name',
  'brand_names',
  'aliases',
  'ingredient',
  'strength',
  'dosage_form',
  'route',
  'common_uses',
  'directions',
  'pediatric_guidance',
  'contraindications',
  'precautions',
  'storage',
  'interaction_notes',
  'source_title',
  'source_url',
  'source_note',
] as const

type CsvColumn = typeof columns[number]

export const medicineKnowledgeCsvHeader = columns.join(',')

function parseRows(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]

    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (character === '"') {
        quoted = false
      } else {
        field += character
      }
      continue
    }

    if (character === '"' && field.length === 0) {
      quoted = true
    } else if (character === ',') {
      row.push(field)
      field = ''
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += character
    }
  }

  if (quoted) throw new Error('CSV 文件中有未闭合的双引号。')
  if (field.length || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

function parseList(value: string): string[] {
  return value.split('|').map(item => item.trim()).filter(Boolean)
}

function nullable(value: string): string | null {
  const normalized = value.trim()
  return normalized || null
}

export function parseMedicineKnowledgeCsv(source: string): CsvMedicineDraft[] {
  const rows = parseRows(source)
  const header = rows.shift()?.map(value => value.trim()) ?? []
  if (!header.length) throw new Error('CSV 文件没有表头。')

  const headerPosition = new Map<string, number>()
  header.forEach((name, index) => {
    if (headerPosition.has(name)) throw new Error(`CSV 表头重复：${name}`)
    headerPosition.set(name, index)
  })
  for (const required of ['generic_name', 'directions', 'source_title'] satisfies CsvColumn[]) {
    if (!headerPosition.has(required)) throw new Error(`CSV 缺少必需列 ${required}。`)
  }

  const get = (cells: string[], column: CsvColumn) => cells[headerPosition.get(column) ?? -1]?.trim() ?? ''
  const result: CsvMedicineDraft[] = []

  rows.forEach((cells, index) => {
    if (cells.every(value => !value.trim())) return
    if (cells.length > header.length) throw new Error(`第 ${index + 2} 行列数超过表头，请检查逗号和引号。`)
    const genericName = get(cells, 'generic_name')
    const directions = get(cells, 'directions')
    const sourceTitle = get(cells, 'source_title')
    if (!genericName) throw new Error(`第 ${index + 2} 行缺少药品通用名。`)
    if (!directions) throw new Error(`第 ${index + 2} 行缺少用法用量。`)
    if (!sourceTitle) throw new Error(`第 ${index + 2} 行缺少资料来源标题。`)

    result.push({
      row: index + 2,
      entry: {
        generic_name: genericName,
        brand_names: parseList(get(cells, 'brand_names')),
        aliases: parseList(get(cells, 'aliases')),
        ingredient: nullable(get(cells, 'ingredient')),
        strength: nullable(get(cells, 'strength')),
        dosage_form: nullable(get(cells, 'dosage_form')),
        route: nullable(get(cells, 'route')),
        common_uses: parseList(get(cells, 'common_uses')),
        directions,
        pediatric_guidance: nullable(get(cells, 'pediatric_guidance')),
        contraindications: nullable(get(cells, 'contraindications')),
        precautions: nullable(get(cells, 'precautions')),
        storage: nullable(get(cells, 'storage')),
        interaction_notes: nullable(get(cells, 'interaction_notes')),
        source_title: sourceTitle,
        source_url: nullable(get(cells, 'source_url')),
        source_note: nullable(get(cells, 'source_note')),
      },
    })
  })

  if (!result.length) throw new Error('CSV 文件没有可导入的药品数据行。')
  if (result.length > 500) throw new Error('单个 CSV 最多导入 500 条药品知识。')
  return result
}

export function downloadMedicineKnowledgeCsvTemplate() {
  const sample = [
    '药品通用名A',
    '商品名A|商品名B',
    '常用别名A|常用别名B',
    '有效成分说明',
    '规格示例',
    '片剂',
    '口服',
    '用途A|用途B',
    '请填写经核对的用法用量资料',
    '没有儿童资料时填写“未提供”，不要推算剂量',
    '禁忌资料',
    '注意事项',
    '储存要求',
    '已核对的相互作用说明；未知时说明未提供',
    '资料来源标题',
    'https://example.org/source',
    '来源版本或说明',
  ].map(value => `"${value.replaceAll('"', '""')}"`).join(',')
  const content = `\uFEFF${medicineKnowledgeCsvHeader}\r\n${sample}\r\n`
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'medicine-knowledge-template.csv'
  link.click()
  URL.revokeObjectURL(url)
}
