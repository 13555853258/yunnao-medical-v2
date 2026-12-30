import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

// Copy only the published graph, never credentials or runtime database contents.
const seed = process.argv[2]
if (!seed) throw new Error('Usage: node scripts/sync-navigation-mock.mjs <navigation-demo-data.sql>')
const sql = readFileSync(resolve(seed), 'utf8')
function rows(table) {
  const result = []
  const blocks = sql.matchAll(new RegExp(`INSERT INTO ai_triage_navigation_${table} \\([^;]+?\\) VALUES([\\s\\S]*?)AS incoming`, 'g'))
  for (const [, block] of blocks) {
    for (const line of block.trim().split(/\r?\n/)) {
      const fields = line.trim().replace(/^\(/, '').replace(/\),?$/, '')
      result.push([...fields.matchAll(/'((?:''|[^'])*)'|([^,\s]+)/g)].map(match => match[1] ?? match[2]))
    }
  }
  if (!result.length) throw new Error(`Missing navigation ${table}`)
  return result
}
const nodes = rows('nodes').map(([id, floor, x, , z]) => [id, Number(floor), Number(x), Number(z)])
const kinds = { WALK: 'walk', ELEVATOR: 'elevator', STAIRS: 'stairs' }
const edges = rows('edges').filter(row => row[6] === '1').map(([, from, to, , , kind]) => {
  if (!kinds[kind]) throw new Error(`Unknown edge kind: ${kind}`)
  return [from, to, kinds[kind]]
})
const ids = new Set(nodes.map(([id]) => id))
if (edges.some(([from, to]) => !ids.has(from) || !ids.has(to))) throw new Error('Missing edge endpoint')
const locations = Object.fromEntries(rows('locations').map(([id, , , , , , node]) => [id, node]))
if (Object.values(locations).some(node => !ids.has(node))) throw new Error('Missing location endpoint')
const target = fileURLToPath(new URL('../patient-frontend/src/features/indoor-navigation/mock/navigation-graph.json', import.meta.url))
writeFileSync(target, JSON.stringify({ nodes, edges, locations }) + '\n')
console.log(`Saved ${nodes.length} nodes and ${edges.length} enabled edges`)
