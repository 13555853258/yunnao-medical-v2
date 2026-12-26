import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MAX_LINES = 500
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ignoredDirectories = new Set([
  '.cache',
  '.git',
  '.nuxt',
  '.output',
  '.svelte-kit',
  '.vite',
  'build',
  'coverage',
  'dist',
  'node_modules',
  'out'
])

function isIgnored(name) {
  return ignoredDirectories.has(name.toLowerCase())
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function findSourceRoots(directory) {
  const roots = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || isIgnored(entry.name)) continue
    const path = join(directory, entry.name)
    if (entry.name.endsWith('-frontend') && isDirectory(join(path, 'src'))) {
      roots.push(join(path, 'src'))
    }
    roots.push(...findSourceRoots(path))
  }
  return roots
}

function findVueFiles(directory) {
  const files = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (!isIgnored(entry.name)) files.push(...findVueFiles(path))
    } else if (entry.isFile() && extname(entry.name).toLowerCase() === '.vue') {
      files.push(path)
    }
  }
  return files
}

function countLines(path) {
  const lines = readFileSync(path, 'utf8').split(/\r\n|\r|\n/)
  return lines.length - (lines.at(-1) === '' ? 1 : 0)
}

function fail(message) {
  console.error(`错误：${message}`)
  process.exit(1)
}

const sourceRoots = findSourceRoots(root)
if (sourceRoots.length === 0) fail('未找到任何 *-frontend/src 目录')

const vueFiles = [...new Set(sourceRoots.flatMap(findVueFiles))].sort()
if (vueFiles.length === 0) fail('未在 *-frontend/src 目录中找到 Vue 组件')

const results = vueFiles.map(filePath => ({ filePath, lineCount: countLines(filePath) }))
const oversized = results.filter(({ lineCount }) => lineCount > MAX_LINES)
const largest = results.reduce((current, result) =>
  result.lineCount > current.lineCount ? result : current
)

for (const { filePath, lineCount } of oversized) {
  console.log(`${filePath.slice(root.length + 1)}: ${lineCount} 行（上限 ${MAX_LINES} 行）`)
}
if (oversized.length > 0) console.log('')
console.log(`已检查 ${results.length} 个 Vue 组件文件`)
console.log(`最大行数: ${largest.lineCount} (${largest.filePath.slice(root.length + 1)})`)
if (oversized.length > 0) process.exitCode = 1
