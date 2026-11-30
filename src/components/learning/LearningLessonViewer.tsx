import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { LearningItem } from '../../types/database'
import type { MatchedCurriculumLesson } from '../../lib/curriculumContent'
import { getCurriculumReferences } from '../../lib/curriculumContent'

interface Props {
  learningItem: LearningItem
  lesson: MatchedCurriculumLesson
  navigationLessons?: MatchedCurriculumLesson[]
  onClose: () => void
}

interface ContentBlock {
  type: 'heading' | 'paragraph' | 'list'
  text?: string
  level?: number
  ordered?: boolean
  items?: string[]
}

function parseLessonContent(markdown: string): ContentBlock[] {
  const blocks: ContentBlock[] = []
  let paragraph: string[] = []
  let list: string[] = []
  let orderedList = false

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
    paragraph = []
  }
  const flushList = () => {
    if (list.length) blocks.push({ type: 'list', ordered: orderedList, items: list })
    list = []
  }

  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(/^(#{1,3})\s+(.+)$/)
    if (heading) {
      flushParagraph()
      flushList()
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] })
      continue
    }

    const unorderedItem = line.match(/^\s*[-*]\s+(.+)$/)
    const orderedItem = line.match(/^\s*\d+[.)]\s+(.+)$/)
    const listItem = unorderedItem ?? orderedItem
    if (listItem) {
      flushParagraph()
      const isOrdered = Boolean(orderedItem)
      if (list.length && orderedList !== isOrdered) flushList()
      orderedList = isOrdered
      list.push(listItem[1])
      continue
    }

    if (!line.trim()) {
      flushParagraph()
      flushList()
      continue
    }
    flushList()
    paragraph.push(line.trim())
  }

  flushParagraph()
  flushList()
  return blocks
}

function renderInline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index} className="font-semibold text-slate-100">{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={index} className="rounded bg-slate-950 px-1 py-0.5 font-mono text-emerald-200">{part.slice(1, -1)}</code>
    }
    return part
  })
}

function LessonContent({ markdown }: { markdown: string }) {
  return (
    <div className="space-y-4">
      {parseLessonContent(markdown).map((block, index) => {
        if (block.type === 'heading') {
          const Heading = block.level === 3 ? 'h3' : 'h2'
          return <Heading key={index} className={block.level === 3 ? 'pt-2 text-base font-semibold text-emerald-200' : 'border-t border-slate-800 pt-4 text-lg font-semibold text-emerald-300'}>{block.text}</Heading>
        }
        if (block.type === 'list') {
          const List = block.ordered ? 'ol' : 'ul'
          return <List key={index} className={`space-y-2 pl-6 text-sm leading-7 text-slate-300 ${block.ordered ? 'list-decimal' : 'list-disc'}`}>
            {block.items?.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}
          </List>
        }
        return <p key={index} className="text-sm leading-7 text-slate-300">{renderInline(block.text ?? '')}</p>
      })}
    </div>
  )
}

export function LearningLessonViewer({
  learningItem,
  lesson,
  navigationLessons = [],
  onClose,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const [activeLessonKey, setActiveLessonKey] = useState(lesson.key)
  const lessons = navigationLessons.length ? navigationLessons : [lesson]
  const activeIndex = Math.max(0, lessons.findIndex((entry) => entry.key === activeLessonKey))
  const activeLesson = lessons[activeIndex] ?? lesson
  const isOriginalRecord = activeLesson.key === lesson.key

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
  }, [activeLesson.key])

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-slate-950 text-slate-100" role="dialog" aria-modal="true" aria-labelledby="lesson-title">
      <header className="flex shrink-0 items-center gap-4 border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-6">
        <BookOpen className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-slate-400">{activeLesson.phase.title} · Month {activeLesson.month.month_number} · {activeLesson.week.title}</p>
          <h1 id="lesson-title" className="truncate text-sm font-semibold sm:text-base">{activeLesson.item.title}</h1>
        </div>
        <span className="hidden shrink-0 text-xs text-slate-400 sm:block">{activeLesson.item.estimated_minutes} min</span>
        <button ref={closeRef} type="button" onClick={onClose} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500" aria-label="Close lesson">
          <X className="h-5 w-5" />
        </button>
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
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="mb-3 text-sm font-semibold text-emerald-300">{isOriginalRecord ? 'Linked Learning Item' : 'Curriculum definition'}</h2>
            {isOriginalRecord
              ? <p className="text-xs text-slate-400">Record ID: <code className="select-all">{learningItem.id}</code></p>
              : <p className="text-xs text-slate-400">This read-only definition is not linked to a learner record in this reader.</p>}
            <p className="mt-2 text-sm leading-6 text-slate-300">{activeLesson.week.objectives.join(' ')}</p>
          </section>
          <section>
            <h2 className="sr-only">Lesson content</h2>
            <LessonContent markdown={activeLesson.item.content_markdown} />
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
              {getCurriculumReferences(activeLesson.item.reference_ids).map((reference) => (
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
            Curriculum definitions are read-only and separate from progress records. Navigating lessons does not change completion status or create study evidence.
          </p>
        </article>
      </main>
    </div>,
    document.body,
  )
}
