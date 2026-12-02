import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle, BookOpen, Code2, Download, FileCode, Loader2, ShieldAlert, X,
} from 'lucide-react'
import type { LearningLibraryDocument } from '../../types/database'
import { loadLibraryDocumentContent } from '../../services/learningLibrary'
import { downloadLibraryFile } from '../../lib/libraryStorage'
import { exportDocumentAsStandaloneHtml, parseRichMarkdown } from '../../lib/markdownRenderer'
import { RichMarkdownContent, TableOfContents } from './RichMarkdownContent'

interface Props {
  documentItem: LearningLibraryDocument
  phaseLabel?: string
  weekLabel?: string
  onClose: () => void
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function StructuredJsonViewer({ rawJson }: { rawJson: string }) {
  const [showRaw, setShowRaw] = useState(false)
  const parsed = useMemo(() => {
    try {
      return { ok: true as const, value: JSON.parse(rawJson) as unknown }
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'JSON không hợp lệ' }
    }
  }, [rawJson])

  if (!parsed.ok) {
    return (
      <div className="space-y-3">
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          Không thể phân tích JSON: {parsed.error}
        </div>
        <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200">{rawJson}</pre>
      </div>
    )
  }

  const obj = parsed.value && typeof parsed.value === 'object' && !Array.isArray(parsed.value)
    ? (parsed.value as Record<string, unknown>)
    : null

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-emerald-300">Chế độ đọc JSON có cấu trúc</span>
        <button
          type="button"
          onClick={() => setShowRaw(v => !v)}
          className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
        >
          <Code2 className="h-3.5 w-3.5" />
          {showRaw ? 'Ẩn JSON gốc' : 'Xem JSON gốc'}
        </button>
      </div>

      {obj && typeof obj.content_markdown === 'string' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <RichMarkdownContent markdown={obj.content_markdown} showInlineToc />
        </div>
      )}

      {obj && (
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.entries(obj)
            .filter(([key]) => key !== 'content_markdown')
            .map(([key, value]) => (
              <div key={key} className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">{key}</div>
                <div className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-200">
                  {typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
                    ? String(value)
                    : JSON.stringify(value, null, 2)}
                </div>
              </div>
            ))}
        </div>
      )}

      {(showRaw || !obj) && (
        <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-6 text-slate-200">
          {JSON.stringify(parsed.value, null, 2)}
        </pre>
      )}
    </div>
  )
}

export const DocumentReader: React.FC<Props> = ({ documentItem, phaseLabel, weekLabel, onClose }) => {
  const closeRef = useRef<HTMLButtonElement>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [textContent, setTextContent] = useState<string | null>(null)
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [zoom, setZoom] = useState(100)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    let active = true
    let createdUrl: string | null = null
    setLoading(true)
    setError(null)
    setTextContent(null)
    setBlobUrl(null)

    loadLibraryDocumentContent(documentItem)
      .then((res) => {
        if (!active) return
        if (res.text !== undefined) {
          setTextContent(res.text)
        } else if (res.blob) {
          createdUrl = URL.createObjectURL(res.blob)
          setBlobUrl(createdUrl)
        }
      })
      .catch((err) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Không thể tải nội dung tài liệu.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [documentItem])

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose])

  const toc = useMemo(() => {
    if (documentItem.file_format === 'md' && textContent) {
      return parseRichMarkdown(textContent).toc
    }
    return []
  }, [documentItem.file_format, textContent])

  const handleDownloadOriginal = async () => {
    setDownloading(true)
    setError(null)
    try {
      if (documentItem.storage_path) {
        const blob = await downloadLibraryFile(documentItem.storage_path)
        const baseName = documentItem.storage_path.split('/').pop() || `${documentItem.title}.${documentItem.file_format}`
        triggerDownload(blob, baseName)
      } else {
        const mime = documentItem.mime_type || 'text/markdown;charset=utf-8'
        const blob = new Blob([textContent ?? documentItem.content_text ?? ''], { type: mime })
        const safeName = documentItem.title.replace(/[^a-zA-Z0-9._-]/g, '_')
        triggerDownload(blob, `${safeName}.${documentItem.file_format}`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tải file gốc thất bại.')
    } finally {
      setDownloading(false)
    }
  }

  const handleExportHtml = () => {
    const safeName = documentItem.title.replace(/[^a-zA-Z0-9._-]/g, '_') || 'document'
    let markdownForExport = ''
    if (documentItem.file_format === 'md' || documentItem.file_format === 'txt') {
      markdownForExport = textContent ?? documentItem.content_text ?? ''
    } else if (documentItem.file_format === 'json') {
      const raw = textContent ?? documentItem.content_text ?? '{}'
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>
        if (typeof parsed.content_markdown === 'string') {
          markdownForExport = parsed.content_markdown
        } else {
          markdownForExport = `\`\`\`json\n${JSON.stringify(parsed, null, 2)}\n\`\`\``
        }
      } catch {
        markdownForExport = `\`\`\`json\n${raw}\n\`\`\``
      }
    } else if (documentItem.file_format === 'html') {
      // Never embed untrusted raw HTML into standalone export unescaped; wrap safely as preformatted or export note
      markdownForExport = documentItem.description
        ? `${documentItem.description}\n\n\`\`\`html\n${textContent ?? ''}\n\`\`\``
        : `\`\`\`html\n${textContent ?? ''}\n\`\`\``
    } else {
      markdownForExport = `${documentItem.description || 'Tài liệu nhị phân đính kèm trong Learning Library.'}\n\n- Định dạng gốc: \`${documentItem.file_format.toUpperCase()}\`\n- Phiên bản: \`${documentItem.version}\``
    }

    const html = exportDocumentAsStandaloneHtml({
      title: documentItem.title,
      subtitle: [phaseLabel, weekLabel, documentItem.description].filter(Boolean).join(' · '),
      topic: documentItem.topic,
      version: documentItem.version,
      isLegacy: documentItem.is_legacy,
      markdown: markdownForExport,
    })
    triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${safeName}-v${documentItem.version}.html`)
  }

  const isImage = ['png', 'jpeg', 'webp', 'svg'].includes(documentItem.file_format)

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-slate-950 text-slate-100" role="dialog" aria-modal="true" aria-labelledby="doc-reader-title">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <BookOpen className="h-5 w-5 shrink-0 text-emerald-400" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{phaseLabel || 'Chưa gắn Phase'}</span>
              {weekLabel && <span>· {weekLabel}</span>}
              <span>· {documentItem.topic}</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">v{documentItem.version}</span>
              {documentItem.is_legacy && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                  Legacy Learning Material
                </span>
              )}
            </div>
            <h1 id="doc-reader-title" className="truncate text-sm font-semibold text-white sm:text-base">{documentItem.title}</h1>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadOriginal()}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Tải file gốc
          </button>
          <button
            type="button"
            onClick={handleExportHtml}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
          >
            <FileCode className="h-3.5 w-3.5" />
            Export HTML
          </button>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
            aria-label="Đóng trình đọc"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
            Đang tải nội dung tài liệu…
          </div>
        ) : error ? (
          <div className="mx-auto mt-8 max-w-2xl rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : documentItem.file_format === 'html' && textContent !== null ? (
          <div className="mx-auto flex h-full max-w-6xl flex-col gap-3 p-4">
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              HTML được hiển thị trong chế độ Sandbox cô lập (tắt script và same-origin để bảo vệ phiên đăng nhập).
            </div>
            <iframe
              title={documentItem.title}
              sandbox=""
              srcDoc={textContent}
              className="min-h-[75vh] w-full flex-1 rounded-xl border border-slate-800 bg-white"
            />
          </div>
        ) : documentItem.file_format === 'pdf' && blobUrl ? (
          <iframe title={documentItem.title} src={blobUrl} className="h-full min-h-[82vh] w-full border-0 bg-white" />
        ) : isImage && blobUrl ? (
          <div className="flex flex-col items-center p-4">
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5">
              <button type="button" onClick={() => setZoom(z => Math.max(50, z - 25))} className="px-2 text-slate-300 hover:text-white">−</button>
              <span className="text-xs text-slate-400">{zoom}%</span>
              <button type="button" onClick={() => setZoom(z => Math.min(300, z + 25))} className="px-2 text-slate-300 hover:text-white">+</button>
              <button type="button" onClick={() => setZoom(100)} className="text-xs text-emerald-400 hover:underline">Fit</button>
            </div>
            <img
              src={blobUrl}
              alt={documentItem.title}
              style={{ width: zoom === 100 ? 'auto' : `${zoom}%`, maxWidth: zoom === 100 ? '100%' : 'none' }}
              className="rounded-lg border border-slate-800 bg-slate-900 object-contain"
            />
          </div>
        ) : documentItem.file_format === 'json' && textContent !== null ? (
          <div className="mx-auto max-w-4xl p-4 sm:p-8">
            <StructuredJsonViewer rawJson={textContent} />
          </div>
        ) : (
          <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8 lg:grid-cols-[260px_1fr]">
            <aside className="lg:sticky lg:top-6 lg:self-start">
              <TableOfContents
                toc={toc}
                onSelect={(id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              />
              {!toc.length && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-400">
                  <p className="font-semibold text-slate-200">Thông tin tài liệu</p>
                  <p className="mt-1">Định dạng: {documentItem.file_format.toUpperCase()}</p>
                  <p className="mt-1">Phiên bản: v{documentItem.version}</p>
                </div>
              )}
            </aside>
            <article className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-5 sm:p-8">
              {documentItem.description && (
                <p className="mb-5 border-b border-slate-800 pb-4 text-sm text-slate-400">{documentItem.description}</p>
              )}
              {documentItem.file_format === 'md' ? (
                <RichMarkdownContent markdown={textContent ?? ''} />
              ) : (
                <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-6 text-slate-200">{textContent ?? ''}</pre>
              )}
            </article>
          </div>
        )}
      </main>
    </div>,
    document.body
  )
}
