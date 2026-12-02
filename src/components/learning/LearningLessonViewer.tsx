import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArchiveRestore, BookOpen, CheckCircle2, ChevronLeft, ChevronRight, FileCode, Loader2, X } from 'lucide-react'
import type { LearningItem } from '../../types/database'
import type { MatchedCurriculumLesson } from '../../lib/curriculumContent'
import { getCurriculumReferences } from '../../lib/curriculumContent'
import { useAuth } from '../../contexts/AuthContext'
import { exportDocumentAsStandaloneHtml } from '../../lib/markdownRenderer'
import { createLibraryDocumentFromText, verifyLosslessMarkdownConversion } from '../../services/learningLibrary'
import { RichMarkdownContent } from './RichMarkdownContent'

interface Props {
  learningItem: LearningItem
  lesson: MatchedCurriculumLesson
  navigationLessons?: MatchedCurriculumLesson[]
  onClose: () => void
}

export function LearningLessonViewer({
  learningItem,
  lesson,
  navigationLessons = [],
  onClose,
}: Props) {
  const { user } = useAuth()
  const closeRef = useRef<HTMLButtonElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const [activeLessonKey, setActiveLessonKey] = useState(lesson.key)
  const [savingToLibrary, setSavingToLibrary] = useState(false)
  const [libraryNotice, setLibraryNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const lessons = navigationLessons.length ? navigationLessons : [lesson]
  const activeIndex = Math.max(0, lessons.findIndex((entry) => entry.key === activeLessonKey))
  const activeLesson = lessons[activeIndex] ?? lesson
  const isOriginalRecord = activeLesson.key === lesson.key
  const references = getCurriculumReferences(activeLesson.item.reference_ids)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [onClose])

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
    setLibraryNotice(null)
  }, [activeLesson.key])

  const buildCombinedMarkdown = () => {
    const parts = [
      `# ${activeLesson.item.title}`,
      '',
      `> **Legacy Learning Material** (${activeLesson.key}) — ${activeLesson.phase.title} · Month ${activeLesson.month.month_number} · ${activeLesson.week.title}`,
      '',
      '## Mục tiêu tuần học',
      activeLesson.week.objectives.map((o) => `- ${o}`).join('\n'),
      '',
      activeLesson.item.content_markdown,
      '',
      '## Đầu ra tuần & Tiêu chí hoàn thành',
      activeLesson.week.expected_weekly_output,
      '',
      activeLesson.week.completion_criteria.map((c) => `- ${c}`).join('\n'),
    ]
    return parts.join('\n')
  }

  const handleExportHtml = () => {
    const html = exportDocumentAsStandaloneHtml({
      title: activeLesson.item.title,
      subtitle: `${activeLesson.phase.title} · Month ${activeLesson.month.month_number} · ${activeLesson.week.title}`,
      topic: activeLesson.item.item_type,
      version: '1.0-legacy',
      isLegacy: true,
      markdown: buildCombinedMarkdown(),
      references,
    })
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${activeLesson.key}-${activeLesson.item.title.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60)}.html`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const handleSaveCopyToLibrary = async () => {
    if (!user || savingToLibrary) return
    setSavingToLibrary(true)
    setLibraryNotice(null)
    try {
      const combinedMarkdown = buildCombinedMarkdown()
      if (!verifyLosslessMarkdownConversion(activeLesson.item.content_markdown, combinedMarkdown)) {
        throw new Error('Kiểm tra toàn vẹn nội dung thất bại; không lưu bản sao để tránh mất dữ liệu.')
      }
      await createLibraryDocumentFromText({
        user_id: user.id,
        phase_id: null,
        week_id: isOriginalRecord ? learningItem.week_id : null,
        topic: activeLesson.phase.title,
        title: activeLesson.item.title,
        description: `Bản sao bảo toàn từ Legacy JSON (${activeLesson.key}) — ${activeLesson.week.title}`,
        document_type: 'legacy_lesson',
        file_format: 'md',
        content_text: combinedMarkdown,
        version: '1.0',
        is_legacy: true,
        legacy_source_key: activeLesson.key,
      })
      setLibraryNotice({
        kind: 'success',
        text: 'Đã lưu bản sao đã kiểm tra toàn vẹn vào Learning Library (dữ liệu JSON gốc vẫn được giữ nguyên).',
      })
    } catch (err) {
      setLibraryNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể lưu bản sao vào Learning Library.',
      })
    } finally {
      setSavingToLibrary(false)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-slate-950 text-slate-100" role="dialog" aria-modal="true" aria-labelledby="lesson-title">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-6">
        <BookOpen className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="truncate">{activeLesson.phase.title} · Month {activeLesson.month.month_number} · {activeLesson.week.title}</span>
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              Legacy Learning Material
            </span>
          </div>
          <h1 id="lesson-title" className="truncate text-sm font-semibold sm:text-base">{activeLesson.item.title}</h1>
        </div>
        <span className="hidden shrink-0 text-xs text-slate-400 sm:block">{activeLesson.item.estimated_minutes} min</span>
        <div className="flex shrink-0 items-center gap-2">
          {user && (
            <button
              type="button"
              onClick={() => void handleSaveCopyToLibrary()}
              disabled={savingToLibrary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              {savingToLibrary ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArchiveRestore className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">Lưu vào Library</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportHtml}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
          >
            <FileCode className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export HTML</span>
          </button>
          <button ref={closeRef} type="button" onClick={onClose} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500" aria-label="Close lesson">
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>
      <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto">
        {lessons.length > 1 && (
          <nav aria-label="Month 01 lesson navigation" className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/95 px-4 py-2 backdrop-blur sm:px-6">
            <button type="button" onClick={() => setActiveLessonKey(lessons[activeIndex - 1].key)} disabled={activeIndex === 0} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
            </button>
            <span className="text-center text-xs text-slate-300" aria-live="polite">Lesson {activeIndex + 1} of {lessons.length}</span>
            <button type="button" onClick={() => setActiveLessonKey(lessons[activeIndex + 1].key)} disabled={activeIndex === lessons.length - 1} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
              Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </nav>
        )}
        <article className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-8 sm:py-10">
          {libraryNotice && (
            <div className={`flex items-center gap-2 rounded-lg border p-3 text-xs ${libraryNotice.kind === 'success' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-red-500/30 bg-red-500/10 text-red-200'}`}>
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{libraryNotice.text}</span>
            </div>
          )}
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="mb-3 text-sm font-semibold text-emerald-300">{isOriginalRecord ? 'Linked Learning Item' : 'Curriculum definition'}</h2>
            {isOriginalRecord
              ? <p className="text-xs text-slate-400">Record ID: <code className="select-all">{learningItem.id}</code> · Key: <code>{activeLesson.key}</code></p>
              : <p className="text-xs text-slate-400">This read-only definition is not linked to a learner record in this reader. Key: <code>{activeLesson.key}</code></p>}
            <p className="mt-2 text-sm leading-6 text-slate-300">{activeLesson.week.objectives.join(' ')}</p>
          </section>
          <section>
            <h2 className="sr-only">Lesson content</h2>
            <RichMarkdownContent markdown={activeLesson.item.content_markdown} showInlineToc />
          </section>
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="mb-3 text-sm font-semibold text-emerald-300">Weekly output and completion criteria</h2>
            <p className="whitespace-pre-wrap text-sm leading-6 text-slate-300">{activeLesson.week.expected_weekly_output}</p>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
              {activeLesson.week.completion_criteria.map((criterion) => <li key={criterion}>{criterion}</li>)}
            </ul>
          </section>
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="mb-3 text-sm font-semibold text-emerald-300">References and access notes</h2>
            <ul className="space-y-3 text-sm">
              {references.map((reference) => (
                <li key={reference.id}>
                  <p className="font-medium text-slate-200">{reference.attribution}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{reference.use} {reference.access_note}</p>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    {reference.links.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="text-xs text-sky-300 underline hover:text-sky-200">{link.title}</a>)}
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <p className="border-t border-slate-800 pt-4 text-xs leading-5 text-slate-500">
            Curriculum definitions are read-only Legacy Learning Material and separate from progress records. Navigating lessons does not change completion status or create study evidence.
          </p>
        </article>
      </main>
    </div>,
    document.body,
  )
}
