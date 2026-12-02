import React, { useMemo, useState } from 'react'
import { Check, Copy, GitBranch, List } from 'lucide-react'
import { parseRichMarkdown, sanitizeExternalUrl, type MarkdownTocItem } from '../../lib/markdownRenderer'

function renderInline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index} className="font-semibold text-slate-100">{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={index} className="rounded bg-slate-950 px-1.5 py-0.5 font-mono text-xs text-emerald-200">{part.slice(1, -1)}</code>
    }
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (link) {
      const safeUrl = sanitizeExternalUrl(link[2])
      if (safeUrl) {
        return (
          <a key={index} href={safeUrl} target="_blank" rel="noopener noreferrer" className="text-sky-300 underline hover:text-sky-200">
            {link[1]}
          </a>
        )
      }
    }
    return part
  })
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const isDiagram = language === 'mermaid' || language === 'diagram' || language === 'ascii'

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className={`my-4 overflow-hidden rounded-lg border ${isDiagram ? 'border-emerald-500/30 bg-slate-950' : 'border-slate-800 bg-slate-950'}`}>
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-3 py-1.5 text-[11px] uppercase tracking-wide text-slate-400">
        <span className="flex items-center gap-1.5">
          {isDiagram && <GitBranch className="h-3.5 w-3.5 text-emerald-400" />}
          {isDiagram ? `Diagram (${language})` : language}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-xs leading-6 text-slate-200">
        <code>{code}</code>
      </pre>
    </div>
  )
}

export function TableOfContents({
  toc,
  onSelect,
}: {
  toc: MarkdownTocItem[]
  onSelect?: (id: string) => void
}) {
  if (!toc.length) return null
  return (
    <nav aria-label="Mục lục tài liệu" className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <h2 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
        <List className="h-3.5 w-3.5" />
        Mục lục
      </h2>
      <ul className="space-y-1.5 text-xs">
        {toc.map((item) => (
          <li key={item.id} style={{ paddingLeft: `${Math.max(0, item.level - 1) * 10}px` }}>
            <a
              href={`#${item.id}`}
              onClick={(event) => {
                if (!onSelect) return
                event.preventDefault()
                onSelect(item.id)
              }}
              className="block truncate text-slate-400 transition-colors hover:text-emerald-300"
              title={item.text}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function RichMarkdownContent({
  markdown,
  showInlineToc = false,
  onTocReady,
}: {
  markdown: string
  showInlineToc?: boolean
  onTocReady?: (toc: MarkdownTocItem[]) => void
}) {
  const { blocks, toc } = useMemo(() => parseRichMarkdown(markdown), [markdown])

  React.useEffect(() => {
    onTocReady?.(toc)
  }, [toc, onTocReady])

  const scrollToHeading = (id: string) => {
    const target = document.getElementById(id)
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="space-y-4">
      {showInlineToc && toc.length > 1 && <TableOfContents toc={toc} onSelect={scrollToHeading} />}
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'heading': {
            const Tag = block.level === 1 ? 'h1' : block.level === 2 ? 'h2' : block.level === 3 ? 'h3' : 'h4'
            const cls =
              block.level === 1
                ? 'pt-2 text-xl font-bold text-white'
                : block.level === 2
                  ? 'border-t border-slate-800 pt-5 text-lg font-semibold text-emerald-300'
                  : block.level === 3
                    ? 'pt-3 text-base font-semibold text-emerald-200'
                    : 'pt-2 text-sm font-semibold text-slate-200'
            return (
              <Tag key={index} id={block.id} className={cls}>
                {block.text}
              </Tag>
            )
          }
          case 'paragraph':
            return (
              <p key={index} className="text-sm leading-7 text-slate-300">
                {renderInline(block.text)}
              </p>
            )
          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul'
            return (
              <ListTag
                key={index}
                className={`space-y-2 pl-6 text-sm leading-7 text-slate-300 ${block.ordered ? 'list-decimal' : 'list-disc'}`}
              >
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx}>{renderInline(item)}</li>
                ))}
              </ListTag>
            )
          }
          case 'code':
            return <CodeBlock key={index} language={block.language} code={block.code} />
          case 'blockquote':
            return (
              <blockquote key={index} className="rounded-r-lg border-l-2 border-emerald-500 bg-emerald-500/5 px-4 py-2 text-sm text-slate-300">
                {block.lines.map((line, lineIdx) => (
                  <p key={lineIdx}>{renderInline(line)}</p>
                ))}
              </blockquote>
            )
          case 'image':
            return (
              <figure key={index} className="my-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
                <img src={block.url} alt={block.alt} className="mx-auto max-h-[480px] rounded object-contain" />
                {block.alt && <figcaption className="mt-2 text-center text-xs text-slate-400">{block.alt}</figcaption>}
              </figure>
            )
          case 'hr':
            return <hr key={index} className="border-slate-800" />
          case 'table':
            return (
              <div key={index} className="my-4 overflow-x-auto rounded-lg border border-slate-800">
                <table className="min-w-full divide-y divide-slate-800 text-left text-xs sm:text-sm">
                  <thead className="bg-slate-900 text-slate-200">
                    <tr>
                      {block.headers.map((header, hIdx) => (
                        <th key={hIdx} className="px-3 py-2 font-semibold">{renderInline(header)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 bg-slate-950/60 text-slate-300">
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-2 align-top">{renderInline(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
        }
      })}
    </div>
  )
}
