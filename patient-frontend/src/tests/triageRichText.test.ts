import { describe, expect, it } from 'vitest'
import { renderTriageRichText } from '@/utils/triage-rich-text'

describe('triage rich text formatter', () => {
  it('formats bold markers and paragraphs', () => {
    const html = renderTriageRichText('请确认：**全口牙齿都疼**。\n\n需要继续追问。')
    expect(html).toContain('<strong class="triage-bold">全口牙齿都疼</strong>')
    expect(html).toContain('class="triage-paragraph">请确认：')
    expect(html).toContain('class="triage-paragraph">需要继续追问。</p>')
    expect(html).not.toContain('**全口牙齿都疼**')
  })

  it('formats unordered and ordered lists and escapes markup', () => {
    const html = renderTriageRichText('- 第一项\n- **第二项**\n1. 第三项 <script>')
    expect(html).toContain('<ul class="triage-list">')
    expect(html).toContain('<strong class="triage-bold">第二项</strong>')
    expect(html).toContain('第三项')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>')
  })
})
