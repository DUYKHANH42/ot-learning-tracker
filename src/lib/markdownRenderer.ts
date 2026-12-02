export interface MarkdownTocItem {
  id: string
  level: number
  text: string
}

export type MarkdownBlock =
  | { type: 'heading'; id: string; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'code'; language: string; code: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'image'; alt: string; url: string }
  | { type: 'hr' }

export function slugifyHeading(text: string, seen: Map<string, number>): string {
  const base = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-') || 'section'
  const count = seen.get(base) ?? 0
  seen.set(base, count + 1)
  return count === 0 ? base : `${base}-${count}`
}

export function sanitizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed, 'https://example.invalid')
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return parsed.href
    }
    if (trimmed.startsWith('data:image/png;base64,') ||
      trimmed.startsWith('data:image/jpeg;base64,') ||
      trimmed.startsWith('data:image/webp;base64,')) {
      return trimmed
    }
    return null
  } catch {
    return null
  }
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((cell) => cell.trim())
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes('|')) return false
  const cells = splitTableCells(trimmed)
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell))
}

export function parseRichMarkdown(markdown: string): {
  blocks: MarkdownBlock[]
  toc: MarkdownTocItem[]
} {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  const toc: MarkdownTocItem[] = []
  const seenSlugs = new Map<string, number>()

  let paragraph: string[] = []
  let listItems: string[] = []
  let listOrdered = false
  let quoteLines: string[] = []

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
      paragraph = []
    }
  }
  const flushList = () => {
    if (listItems.length) {
      blocks.push({ type: 'list', ordered: listOrdered, items: listItems })
      listItems = []
    }
  }
  const flushQuote = () => {
    if (quoteLines.length) {
      blocks.push({ type: 'blockquote', lines: quoteLines })
      quoteLines = []
    }
  }
  const flushAll = () => {
    flushParagraph()
    flushList()
    flushQuote()
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]

    // Fenced code blocks (supports mermaid, ascii diagrams, bash, json, etc.)
    const fenceMatch = line.match(/^```([a-zA-Z0-9_-]*)\s*$/)
    if (fenceMatch) {
      flushAll()
      const language = fenceMatch[1] || 'text'
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i])
        i += 1
      }
      blocks.push({ type: 'code', language, code: codeLines.join('\n') })
      continue
    }

    // Horizontal rule
    if (/^\s*(?:---+|===+|\*\*\*+)\s*$/.test(line)) {
      flushAll()
      blocks.push({ type: 'hr' })
      continue
    }

    // Heading h1-h4
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/)
    if (headingMatch) {
      flushAll()
      const level = headingMatch[1].length
      const text = headingMatch[2].trim()
      const id = slugifyHeading(text, seenSlugs)
      blocks.push({ type: 'heading', id, level, text })
      toc.push({ id, level, text })
      continue
    }

    // Standalone image ![alt](url)
    const imageMatch = line.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (imageMatch) {
      const safeUrl = sanitizeExternalUrl(imageMatch[2])
      if (safeUrl) {
        flushAll()
        blocks.push({ type: 'image', alt: imageMatch[1], url: safeUrl })
        continue
      }
    }

    // Markdown table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flushAll()
      const headers = splitTableCells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitTableCells(lines[i]))
        i += 1
      }
      i -= 1
      blocks.push({ type: 'table', headers, rows })
      continue
    }

    // Blockquote
    const quoteMatch = line.match(/^\s*>\s?(.*)$/)
    if (quoteMatch) {
      flushParagraph()
      flushList()
      quoteLines.push(quoteMatch[1])
      continue
    }
    flushQuote()

    // Lists
    const unorderedMatch = line.match(/^\s*[-*]\s+(.+)$/)
    const orderedMatch = line.match(/^\s*\d+[.)]\s+(.+)$/)
    const listMatch = unorderedMatch ?? orderedMatch
    if (listMatch) {
      flushParagraph()
      const isOrdered = Boolean(orderedMatch)
      if (listItems.length && listOrdered !== isOrdered) flushList()
      listOrdered = isOrdered
      listItems.push(listMatch[1])
      continue
    }

    if (!line.trim()) {
      flushAll()
      continue
    }

    flushList()
    paragraph.push(line.trim())
  }

  flushAll()
  return { blocks, toc }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function inlineToHtml(text: string): string {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g)
  return parts
    .map((part) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return `<strong>${escapeHtml(part.slice(2, -2))}</strong>`
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`
      }
      const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (link) {
        const safeUrl = sanitizeExternalUrl(link[2])
        if (safeUrl) {
          return `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link[1])}</a>`
        }
      }
      return escapeHtml(part)
    })
    .join('')
}

export interface StandaloneHtmlExportOptions {
  title: string
  subtitle?: string
  topic?: string
  version?: string
  isLegacy?: boolean
  markdown: string
  references?: Array<{ attribution: string; use: string; links: Array<{ title: string; url: string }> }>
}

export function exportDocumentAsStandaloneHtml(options: StandaloneHtmlExportOptions): string {
  const { blocks, toc } = parseRichMarkdown(options.markdown)

  const bodyHtml = blocks
    .map((block) => {
      switch (block.type) {
        case 'heading': {
          const tag = `h${Math.min(4, Math.max(1, block.level))}`
          return `<${tag} id="${escapeHtml(block.id)}">${inlineToHtml(block.text)}</${tag}>`
        }
        case 'paragraph':
          return `<p>${inlineToHtml(block.text)}</p>`
        case 'list': {
          const tag = block.ordered ? 'ol' : 'ul'
          return `<${tag}>${block.items.map((item) => `<li>${inlineToHtml(item)}</li>`).join('')}</${tag}>`
        }
        case 'code':
          return `<div class="code-wrap"><div class="code-lang">${escapeHtml(block.language)}</div><pre><code>${escapeHtml(block.code)}</code></pre></div>`
        case 'blockquote':
          return `<blockquote>${block.lines.map((l) => `<p>${inlineToHtml(l)}</p>`).join('')}</blockquote>`
        case 'image':
          return `<figure><img src="${escapeHtml(block.url)}" alt="${escapeHtml(block.alt)}" /><figcaption>${escapeHtml(block.alt)}</figcaption></figure>`
        case 'hr':
          return '<hr />'
        case 'table': {
          const head = block.headers.map((h) => `<th>${inlineToHtml(h)}</th>`).join('')
          const rows = block.rows
            .map((r) => `<tr>${r.map((c) => `<td>${inlineToHtml(c)}</td>`).join('')}</tr>`)
            .join('')
          return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`
        }
      }
    })
    .join('\n')

  const tocHtml = toc.length
    ? `<nav class="toc"><h2>Mục lục</h2><ul>${toc
        .map(
          (item) =>
            `<li class="toc-l${item.level}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`
        )
        .join('')}</ul></nav>`
    : ''

  const refsHtml = options.references?.length
    ? `<section class="refs"><h2>Tài liệu tham khảo</h2><ul>${options.references
        .map((r) => {
          const links = r.links
            .map((l) => {
              const safe = sanitizeExternalUrl(l.url)
              return safe ? `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.title)}</a>` : ''
            })
            .filter(Boolean)
            .join(' · ')
          return `<li><strong>${escapeHtml(r.attribution)}</strong> — ${escapeHtml(r.use)}${links ? `<div>${links}</div>` : ''}</li>`
        })
        .join('')}</ul></section>`
    : ''

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: http: data:;" />
  <title>${escapeHtml(options.title)} — OT Learning Tracker</title>
  <style>
    :root { color-scheme: dark; --bg: #020617; --panel: #0f172a; --border: #1e293b; --text: #e2e8f0; --muted: #94a3b8; --accent: #34d399; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--text); line-height: 1.7; }
    .container { max-width: 1120px; margin: 0 auto; padding: 24px 20px 64px; display: grid; grid-template-columns: 260px 1fr; gap: 28px; }
    @media (max-width: 860px) { .container { grid-template-columns: 1fr; } .toc { position: static !important; } }
    header { max-width: 1120px; margin: 0 auto; padding: 28px 20px 12px; border-bottom: 1px solid var(--border); }
    .meta { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; font-size: 12px; color: var(--muted); }
    .badge { background: #064e3b; color: #a7f3d0; padding: 2px 8px; border-radius: 999px; font-weight: 600; }
    .badge.legacy { background: #78350f; color: #fde68a; }
    h1 { margin: 0 0 6px; font-size: 1.75rem; color: #fff; }
    .subtitle { margin: 0; font-size: 0.9rem; color: var(--muted); }
    .toc { position: sticky; top: 20px; align-self: start; background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 16px; max-height: 80vh; overflow-y: auto; }
    .toc h2 { margin: 0 0 10px; font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--accent); }
    .toc ul { list-style: none; padding: 0; margin: 0; font-size: 0.85rem; }
    .toc li { margin: 5px 0; }
    .toc-l3, .toc-l4 { padding-left: 14px; font-size: 0.8rem; }
    .toc a { color: var(--muted); text-decoration: none; }
    .toc a:hover { color: var(--accent); }
    main { min-width: 0; background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 28px; }
    main h2 { margin-top: 28px; padding-top: 14px; border-top: 1px solid var(--border); color: var(--accent); font-size: 1.25rem; }
    main h3 { margin-top: 20px; color: #a7f3d0; font-size: 1.05rem; }
    code { background: #020617; color: #6ee7b7; padding: 2px 6px; border-radius: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.88em; }
    .code-wrap { margin: 16px 0; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; background: #020617; }
    .code-lang { padding: 4px 12px; font-size: 11px; color: var(--muted); background: #1e293b; text-transform: uppercase; }
    pre { margin: 0; padding: 14px; overflow-x: auto; font-size: 0.86rem; line-height: 1.5; }
    pre code { background: transparent; padding: 0; color: #e2e8f0; }
    .table-wrap { overflow-x: auto; margin: 16px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    th, td { border: 1px solid var(--border); padding: 8px 12px; text-align: left; }
    th { background: #1e293b; color: #fff; }
    blockquote { margin: 16px 0; padding: 10px 16px; border-left: 3px solid var(--accent); background: rgba(16, 185, 129, 0.08); border-radius: 0 8px 8px 0; }
    img { max-width: 100%; border-radius: 8px; border: 1px solid var(--border); }
    a { color: #38bdf8; }
    .refs { margin-top: 32px; padding-top: 16px; border-top: 1px solid var(--border); font-size: 0.9rem; }
    footer { max-width: 1120px; margin: 0 auto; padding: 16px 20px; font-size: 12px; color: var(--muted); text-align: center; }
  </style>
</head>
<body>
  <header>
    <div class="meta">
      ${options.isLegacy ? '<span class="badge legacy">Legacy Learning Material</span>' : '<span class="badge">Learning Library</span>'}
      ${options.topic ? `<span>Chủ đề: ${escapeHtml(options.topic)}</span>` : ''}
      ${options.version ? `<span>Phiên bản: ${escapeHtml(options.version)}</span>` : ''}
      <span>Xuất lúc: ${escapeHtml(new Date().toISOString())}</span>
    </div>
    <h1>${escapeHtml(options.title)}</h1>
    ${options.subtitle ? `<p class="subtitle">${escapeHtml(options.subtitle)}</p>` : ''}
  </header>
  <div class="container">
    ${tocHtml || '<div></div>'}
    <main>
      ${bodyHtml}
      ${refsHtml}
    </main>
  </div>
  <footer>OT Learning Tracker — Bản xuất HTML độc lập (chỉ đọc ngoại tuyến).</footer>
</body>
</html>`
}
