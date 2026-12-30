import { documentSectionLabel } from '@/utils/documentLabels'

export const DEFAULT_SIGN_STATEMENT = '本人已核对文书内容，确认内容真实、准确，并同意签署。'

export function normalizeSectionInput(value) {
  return String(value ?? '')
}

export function snapshotFromDocument(doc, templateSections = []) {
  const current = doc?.current || {}
  const source = current.sections || {}
  const sourceKeys = Object.keys(source)
  const keys = sourceKeys.length > 0 ? sourceKeys : templateSections
  const sections = {}
  keys.forEach((key) => { sections[key] = source[key] ?? '' })
  return {
    version: doc?.current_version ?? 0,
    versionId: current.version_id || '',
    sections,
    narrative: current.narrative || ''
  }
}

// 与“编辑器基准快照”比较，而不是与最新服务端版本比较：
// 这样在服务端出现新版本后，未编辑过的草稿不会被误判为“有未保存修改”。
// 注意：即使文书状态变为不可编辑，只要本地仍有未保存草稿，dirty 仍应为 true，
// 以便页面保留/展示草稿并维持离开与关闭页面的保护。
export function isDraftDirty(baseline, sections, narrative) {
  if (!baseline) return false
  const keys = new Set([...Object.keys(baseline.sections || {}), ...Object.keys(sections || {})])
  for (const key of keys) {
    if (String(sections?.[key] ?? '') !== String(baseline.sections?.[key] ?? '')) return true
  }
  return String(narrative ?? '') !== String(baseline.narrative ?? '')
}

export function sectionKeysFor(sections, currentSections) {
  const keys = Object.keys(sections || {})
  if (keys.length > 0) return keys
  return Object.keys(currentSections || {})
}

export function prepareDraftPayload(sectionKeys, sections, narrative) {
  const payloadSections = {}
  let total = 0
  for (const key of sectionKeys) {
    const value = normalizeSectionInput(sections?.[key])
    if (value.length > 10000) {
      return { error: `“${documentSectionLabel(key)}”内容超过 10000 字限制` }
    }
    total += value.length
    payloadSections[key] = value
  }
  if (total > 50000) {
    return { error: '文书内容总长度超过 50000 字限制' }
  }
  if (String(narrative ?? '').length > 50000) {
    return { error: '补充叙述超过 50000 字限制' }
  }
  return {
    sections: payloadSections,
    narrative: normalizeSectionInput(narrative),
    error: ''
  }
}
