function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function inlineMarkdown(value: string) {
  let html = escapeHtml(value)
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong class="triage-bold">$1</strong>')
  html = html.replace(/__(.+?)__/g, '<strong class="triage-bold">$1</strong>')
  return html
}

export function renderTriageRichText(value?: string) {
  const lines = String(value || '').replace(/\r\n/g, '\n').split('\n')
  const blocks: string[] = []
  let list: string[] = []
  const flushList = () => {
    if (!list.length) return
    blocks.push(`<ul class="triage-list">${list.map(item => `<li class="triage-list-item">${inlineMarkdown(item)}</li>`).join('')}</ul>`)
    list = []
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushList()
      continue
    }
    const item = line.match(/^(?:[-*]|\d+[.)])\s+(.+)$/)
    if (item) {
      list.push(item[1])
      continue
    }
    flushList()
    blocks.push(`<p class="triage-paragraph">${inlineMarkdown(line)}</p>`)
  }
  flushList()
  return blocks.join('') || '<p class="triage-paragraph"></p>'
}
