import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle, ArchiveRestore, BookMarked, CheckCircle2, Download, Eye, FileCode,
  FolderTree, Layers, Loader2, Pencil, Plus, Search, Trash2, Upload, X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useProfileSettings } from '../contexts/ProfileSettingsContext'
import { formatTimestamp } from '../lib/dateTime'
import {
  ALLOWED_LIBRARY_MIME_TYPES,
  downloadLibraryFile,
  MAX_LIBRARY_FILE_SIZE_BYTES,
} from '../lib/libraryStorage'
import { exportDocumentAsStandaloneHtml } from '../lib/markdownRenderer'
import { supabase } from '../lib/supabase'
import {
  createLibraryDocumentFromText,
  createLibraryDocumentWithFile,
  deleteLibraryDocument,
  getLibraryDocuments,
  loadLibraryDocumentContent,
  updateLibraryDocument,
  verifyLosslessMarkdownConversion,
} from '../services/learningLibrary'
import { getCurriculumReferences } from '../lib/curriculumContent'
import { CURRICULUM_V2_TEMPLATES } from '../lib/curriculumV2LibraryTemplates'
import type {
  LearningLibraryDocument,
  LibraryDocumentType,
  LibraryFileFormat,
} from '../types/database'
import { DocumentReader } from '../components/learning/DocumentReader'

type PhaseOption = { id: string; title: string; phase_order: number }
type WeekOption = { id: string; phase_id: string; title: string; week_number: number }

interface LegacyCurriculumDoc {
  key: string
  phaseKey: string
  phaseTitle: string
  monthNumber: number
  weekKey: string
  weekTitle: string
  topic: string
  title: string
  estimatedMinutes: number
  markdown: string
  objectives: string[]
  expectedOutput: string
  completionCriteria: string[]
  referenceIds: string[]
}

const DOC_TYPES: { value: LibraryDocumentType; label: string }[] = [
  { value: 'theory', label: 'Lý thuyết (Theory)' },
  { value: 'lab_guide', label: 'Hướng dẫn Lab' },
  { value: 'reference', label: 'Tài liệu tham khảo' },
  { value: 'diagram', label: 'Sơ đồ / Kiến trúc' },
  { value: 'notes', label: 'Ghi chú học tập' },
  { value: 'legacy_lesson', label: 'Legacy Learning Material' },
]

const inputClass = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500'
const labelClass = 'mb-1 block text-xs font-medium text-slate-400'

function formatSize(bytes: number | null) {
  if (!bytes) return 'Inline'
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const LearningLibraryPage: React.FC = () => {
  const { user } = useAuth()
  const { profile } = useProfileSettings()
  const timeZone = profile?.timezone || 'Asia/Ho_Chi_Minh'

  const [activeTab, setActiveTab] = useState<'library' | 'legacy'>('library')
  const [viewMode, setViewMode] = useState<'hierarchy' | 'list'>('hierarchy')
  const [docs, setDocs] = useState<LearningLibraryDocument[]>([])
  const [phases, setPhases] = useState<PhaseOption[]>([])
  const [weeks, setWeeks] = useState<WeekOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // Filters
  const [search, setSearch] = useState('')
  const [phaseFilter, setPhaseFilter] = useState('')
  const [weekFilter, setWeekFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [originFilter, setOriginFilter] = useState<'all' | 'new' | 'legacy'>('all')

  // Create/Edit form
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<LearningLibraryDocument | null>(null)
  const [sourceMode, setSourceMode] = useState<'upload' | 'markdown'>('upload')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [form, setForm] = useState({
    title: '',
    description: '',
    topic: 'General',
    phase_id: '',
    week_id: '',
    document_type: 'theory' as LibraryDocumentType,
    file_format: 'md' as LibraryFileFormat,
    content_text: '',
    version: '1.0',
    is_legacy: false,
  })

  // Reader
  const [readingDoc, setReadingDoc] = useState<LearningLibraryDocument | null>(null)

  // Legacy curriculum JSON loader (non-destructive, read-only)
  const [legacyDocs, setLegacyDocs] = useState<LegacyCurriculumDoc[]>([])
  const [legacyLoading, setLegacyLoading] = useState(false)
  const [legacyPhaseFilter, setLegacyPhaseFilter] = useState('')
  const [convertingKey, setConvertingKey] = useState<string | null>(null)
  const [importingV2, setImportingV2] = useState(false)

  const load = useCallback(async () => {
    if (!user) {
      setError('Vui lòng đăng nhập để truy cập Learning Library.')
      setLoading(false)
      return
    }
    setError(null)
    try {
      const [docRows, phaseRes, weekRes] = await Promise.all([
        getLibraryDocuments(user.id),
        supabase.from('phases').select('id, title, phase_order').eq('user_id', user.id).order('phase_order'),
        supabase.from('weeks').select('id, phase_id, title, week_number').eq('user_id', user.id).order('week_number'),
      ])
      if (phaseRes.error) throw phaseRes.error
      if (weekRes.error) throw weekRes.error
      setDocs(docRows)
      setPhases(phaseRes.data ?? [])
      setWeeks(weekRes.data ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải Learning Library.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => { void load() }, [load])

  const loadLegacyCatalog = useCallback(async () => {
    if (legacyDocs.length || legacyLoading) return
    setLegacyLoading(true)
    try {
      const { default: curriculum } = await import('../../docs/curriculum/ot-cybersecurity-24-month-curriculum.json')
      const phaseByKey = new Map(curriculum.phases.map(p => [p.definition_key, p]))
      const monthByKey = new Map(curriculum.months.map(m => [m.definition_key, m]))
      const items: LegacyCurriculumDoc[] = []
      for (const week of curriculum.weeks) {
        const phase = phaseByKey.get(week.phase_key)
        const month = monthByKey.get(week.month_key)
        if (!phase || !month) continue
        for (const item of week.learning_items) {
          items.push({
            key: item.definition_key,
            phaseKey: phase.definition_key,
            phaseTitle: `${phase.phase_order}. ${phase.title}`,
            monthNumber: month.month_number,
            weekKey: week.definition_key,
            weekTitle: week.title,
            topic: `${phase.title} · ${item.item_type}`,
            title: item.title,
            estimatedMinutes: item.estimated_minutes,
            markdown: item.content_markdown,
            objectives: week.objectives,
            expectedOutput: week.expected_weekly_output,
            completionCriteria: week.completion_criteria,
            referenceIds: item.reference_ids,
          })
        }
      }
      setLegacyDocs(items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đọc tệp giáo trình JSON cũ.')
    } finally {
      setLegacyLoading(false)
    }
  }, [legacyDocs.length, legacyLoading])

  useEffect(() => {
    if (activeTab === 'legacy') void loadLegacyCatalog()
  }, [activeTab, loadLegacyCatalog])

  const phaseMap = useMemo(() => new Map(phases.map(p => [p.id, `${p.phase_order}. ${p.title}`])), [phases])
  const weekMap = useMemo(() => new Map(weeks.map(w => [w.id, `Tuần ${w.week_number}: ${w.title}`])), [weeks])
  const filteredWeeksForForm = useMemo(
    () => (form.phase_id ? weeks.filter(w => w.phase_id === form.phase_id) : weeks),
    [weeks, form.phase_id]
  )
  const filteredWeeksForFilter = useMemo(
    () => (phaseFilter ? weeks.filter(w => w.phase_id === phaseFilter) : weeks),
    [weeks, phaseFilter]
  )

  const visibleDocs = useMemo(() => {
    const term = search.trim().toLowerCase()
    return docs.filter(doc => {
      const pName = doc.phase_id ? (phaseMap.get(doc.phase_id) ?? '') : ''
      const wName = doc.week_id ? (weekMap.get(doc.week_id) ?? '') : ''
      const matchesSearch = !term || `${doc.title} ${doc.description ?? ''} ${doc.topic} ${pName} ${wName}`.toLowerCase().includes(term)
      const matchesPhase = !phaseFilter || doc.phase_id === phaseFilter
      const matchesWeek = !weekFilter || doc.week_id === weekFilter
      const matchesType = typeFilter === 'all' || doc.document_type === typeFilter
      const matchesOrigin = originFilter === 'all' || (originFilter === 'legacy' ? doc.is_legacy : !doc.is_legacy)
      return matchesSearch && matchesPhase && matchesWeek && matchesType && matchesOrigin
    })
  }, [docs, search, phaseFilter, weekFilter, typeFilter, originFilter, phaseMap, weekMap])

  // Organize hierarchy: Phase -> Week -> Topic -> Documents
  const hierarchy = useMemo(() => {
    const tree = new Map<string, Map<string, Map<string, LearningLibraryDocument[]>>>()
    for (const doc of visibleDocs) {
      const pLabel = doc.phase_id ? (phaseMap.get(doc.phase_id) ?? 'Phase khác') : 'Chưa gắn Phase'
      const wLabel = doc.week_id ? (weekMap.get(doc.week_id) ?? 'Week khác') : 'Chưa gắn Week'
      const tLabel = doc.topic || 'General'
      if (!tree.has(pLabel)) tree.set(pLabel, new Map())
      const weekBucket = tree.get(pLabel)!
      if (!weekBucket.has(wLabel)) weekBucket.set(wLabel, new Map())
      const topicBucket = weekBucket.get(wLabel)!
      if (!topicBucket.has(tLabel)) topicBucket.set(tLabel, [])
      topicBucket.get(tLabel)!.push(doc)
    }
    return tree
  }, [visibleDocs, phaseMap, weekMap])

  const resetForm = () => {
    setForm({
      title: '', description: '', topic: 'General', phase_id: '', week_id: '',
      document_type: 'theory', file_format: 'md', content_text: '', version: '1.0', is_legacy: false,
    })
    setFile(null)
    setEditing(null)
    setShowForm(false)
    setSourceMode('upload')
  }

  const beginEdit = (doc: LearningLibraryDocument) => {
    setEditing(doc)
    setSourceMode('markdown')
    setForm({
      title: doc.title,
      description: doc.description ?? '',
      topic: doc.topic,
      phase_id: doc.phase_id ?? '',
      week_id: doc.week_id ?? '',
      document_type: doc.document_type,
      file_format: doc.file_format,
      content_text: doc.content_text ?? '',
      version: doc.version,
      is_legacy: doc.is_legacy,
    })
    setShowForm(true)
    setError(null)
    setSuccess(null)
  }

  const handleSave = async () => {
    if (!user || busy) return
    if (!form.title.trim()) { setError('Tiêu đề tài liệu không được để trống.'); return }
    if (!form.topic.trim()) { setError('Chủ đề (Topic) không được để trống.'); return }
    if (form.week_id && form.phase_id && !weeks.some(w => w.id === form.week_id && w.phase_id === form.phase_id)) {
      setError('Tuần được chọn không thuộc giai đoạn đã chọn.'); return
    }
    setBusy(true)
    setError(null)
    setSuccess(null)

    try {
      if (editing) {
        await updateLibraryDocument(editing.id, user.id, {
          title: form.title.trim(),
          description: form.description.trim() || null,
          topic: form.topic.trim(),
          phase_id: form.phase_id || null,
          week_id: form.week_id || null,
          document_type: form.document_type,
          content_text: editing.storage_path ? editing.content_text : (form.content_text || editing.content_text),
          version: form.version.trim() || '1.0',
          is_legacy: form.is_legacy,
        })
        setSuccess('Đã cập nhật tài liệu trong Learning Library.')
      } else if (sourceMode === 'upload') {
        if (!file) { setError('Vui lòng chọn tệp để tải lên.'); setBusy(false); return }
        await createLibraryDocumentWithFile({
          user_id: user.id,
          phase_id: form.phase_id || null,
          week_id: form.week_id || null,
          topic: form.topic.trim(),
          title: form.title.trim(),
          description: form.description.trim() || null,
          document_type: form.document_type,
          version: form.version.trim() || '1.0',
          is_legacy: form.is_legacy,
        }, file)
        setSuccess('Đã tải tài liệu lên private Learning Library.')
      } else {
        if (!form.content_text.trim()) { setError('Vui lòng nhập nội dung tài liệu.'); setBusy(false); return }
        await createLibraryDocumentFromText({
          user_id: user.id,
          phase_id: form.phase_id || null,
          week_id: form.week_id || null,
          topic: form.topic.trim(),
          title: form.title.trim(),
          description: form.description.trim() || null,
          document_type: form.document_type,
          file_format: form.file_format === 'json' || form.file_format === 'txt' ? form.file_format : 'md',
          content_text: form.content_text,
          version: form.version.trim() || '1.0',
          is_legacy: form.is_legacy,
          legacy_source_key: null,
        })
        setSuccess('Đã tạo tài liệu mới trong Learning Library.')
      }
      resetForm()
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu tài liệu.')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (doc: LearningLibraryDocument) => {
    if (!confirm(`Xóa tài liệu "${doc.title}"? Thao tác này không thể hoàn tác.`)) return
    setDeletingId(doc.id)
    setError(null)
    setSuccess(null)
    try {
      await deleteLibraryDocument(doc)
      await load()
      setSuccess('Đã xóa tài liệu.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xóa tài liệu thất bại.')
    } finally {
      setDeletingId(null)
    }
  }

  const handleDownloadOriginal = async (doc: LearningLibraryDocument) => {
    setError(null)
    try {
      if (doc.storage_path) {
        const blob = await downloadLibraryFile(doc.storage_path)
        const name = doc.storage_path.split('/').pop() || `${doc.title}.${doc.file_format}`
        triggerFileDownload(blob, name)
      } else {
        const blob = new Blob([doc.content_text ?? ''], { type: doc.mime_type || 'text/markdown;charset=utf-8' })
        triggerFileDownload(blob, `${doc.title.replace(/[^a-zA-Z0-9._-]/g, '_')}.${doc.file_format}`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải file gốc.')
    }
  }

  const handleExportHtml = async (doc: LearningLibraryDocument) => {
    setError(null)
    try {
      const { text } = await loadLibraryDocumentContent(doc)
      const md = doc.file_format === 'md' || doc.file_format === 'txt'
        ? (text ?? '')
        : doc.file_format === 'json'
          ? `\`\`\`json\n${text ?? ''}\n\`\`\``
          : `${doc.description || doc.title}\n\n- Định dạng: \`${doc.file_format}\`\n- Phiên bản: \`${doc.version}\``
      const html = exportDocumentAsStandaloneHtml({
        title: doc.title,
        subtitle: [
          doc.phase_id ? phaseMap.get(doc.phase_id) : undefined,
          doc.week_id ? weekMap.get(doc.week_id) : undefined,
          doc.description ?? undefined,
        ].filter(Boolean).join(' · '),
        topic: doc.topic,
        version: doc.version,
        isLegacy: doc.is_legacy,
        markdown: md,
      })
      triggerFileDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${doc.title.replace(/[^a-zA-Z0-9._-]/g, '_')}-v${doc.version}.html`)
      setSuccess(`Đã xuất "${doc.title}" thành tệp HTML độc lập.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xuất HTML.')
    }
  }

  const buildVirtualLegacyDocument = (item: LegacyCurriculumDoc): LearningLibraryDocument => {
    const refs = getCurriculumReferences(item.referenceIds)
    const refsBlock = refs.length
      ? `\n\n## Tài liệu tham khảo\n${refs.map(r => `- **${r.attribution}** — ${r.use} ${r.links.map(l => `[${l.title}](${l.url})`).join(' · ')}`).join('\n')}`
      : ''
    const combined = [
      `# ${item.title}`,
      '',
      `> **Legacy Learning Material** (${item.key}) · ${item.phaseTitle} · Month ${item.monthNumber} · ${item.weekTitle}`,
      '',
      '## Mục tiêu tuần học',
      item.objectives.map(o => `- ${o}`).join('\n'),
      '',
      item.markdown,
      '',
      '## Đầu ra tuần & Tiêu chí hoàn thành',
      item.expectedOutput,
      '',
      item.completionCriteria.map(c => `- ${c}`).join('\n'),
      refsBlock,
    ].join('\n')

    return {
      id: `legacy-${item.key}`,
      user_id: user?.id ?? '',
      phase_id: null,
      week_id: null,
      topic: item.topic,
      title: item.title,
      description: `Legacy JSON (${item.key}) · Month ${item.monthNumber} · ${item.weekTitle}`,
      document_type: 'legacy_lesson',
      file_format: 'md',
      storage_path: null,
      mime_type: 'text/markdown',
      file_size: null,
      content_text: combined,
      version: '1.0-legacy',
      is_legacy: true,
      legacy_source_key: item.key,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
  }

  const handleConvertLegacyToLibrary = async (item: LegacyCurriculumDoc) => {
    if (!user || convertingKey) return
    setConvertingKey(item.key)
    setError(null)
    setSuccess(null)
    try {
      const virtual = buildVirtualLegacyDocument(item)
      const content = virtual.content_text ?? ''
      if (!verifyLosslessMarkdownConversion(item.markdown, content)) {
        throw new Error(`Kiểm tra toàn vẹn nội dung thất bại cho ${item.key}. Không tạo bản sao.`)
      }
      await createLibraryDocumentFromText({
        user_id: user.id,
        phase_id: null,
        week_id: null,
        topic: item.phaseTitle,
        title: item.title,
        description: `Chuyển đổi bảo toàn từ Legacy JSON (${item.key}) · ${item.weekTitle}`,
        document_type: 'legacy_lesson',
        file_format: 'md',
        content_text: content,
        version: '1.0',
        is_legacy: true,
        legacy_source_key: item.key,
      })
      await load()
      setSuccess(`Đã lưu bản sao xác minh cho "${item.key}" vào Learning Library. File JSON gốc vẫn nguyên vẹn.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chuyển đổi tài liệu thất bại.')
    } finally {
      setConvertingKey(null)
    }
  }

  const visibleLegacy = useMemo(() => {
    const term = search.trim().toLowerCase()
    return legacyDocs.filter(item => {
      const matchesPhase = !legacyPhaseFilter || item.phaseKey === legacyPhaseFilter
      const matchesSearch = !term || `${item.key} ${item.title} ${item.phaseTitle} ${item.weekTitle} ${item.markdown}`.toLowerCase().includes(term)
      return matchesPhase && matchesSearch
    })
  }, [legacyDocs, legacyPhaseFilter, search])

  const legacyPhaseOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of legacyDocs) map.set(item.phaseKey, item.phaseTitle)
    return [...map.entries()]
  }, [legacyDocs])

  const convertedKeys = useMemo(
    () => new Set(docs.map(d => d.legacy_source_key).filter((k): k is string => Boolean(k))),
    [docs]
  )

  const handleImportV2Starters = async () => {
    if (!user || importingV2) return
    setImportingV2(true)
    setError(null)
    setSuccess(null)
    try {
      let added = 0
      for (const tpl of CURRICULUM_V2_TEMPLATES) {
        if (convertedKeys.has(tpl.key)) continue
        const matchedWeek = weeks.find(w => w.week_number === tpl.suggestedWeekNumber)
        await createLibraryDocumentFromText({
          user_id: user.id,
          phase_id: matchedWeek?.phase_id ?? null,
          week_id: matchedWeek?.id ?? null,
          topic: tpl.topic,
          title: tpl.title,
          description: tpl.description,
          document_type: tpl.document_type,
          file_format: 'md',
          content_text: tpl.content_markdown,
          version: tpl.version,
          is_legacy: false,
          legacy_source_key: tpl.key,
        })
        added += 1
      }
      await load()
      setSuccess(
        added > 0
          ? `Đã nạp ${added} tài liệu giáo trình v2.0 (IT Foundation) độc lập vào Learning Library.`
          : 'Các tài liệu giáo trình v2.0 (IT Foundation) đều đã có trong thư viện của bạn.'
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể nạp tài liệu v2.0.')
    } finally {
      setImportingV2(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
        Đang tải Learning Library…
      </div>
    )
  }

  const renderDocCard = (doc: LearningLibraryDocument) => (
    <article key={doc.id} className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-4 hover:border-slate-700">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono uppercase text-slate-200">{doc.file_format}</span>
          <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300">v{doc.version}</span>
          {doc.is_legacy ? (
            <span className="rounded bg-amber-500/20 px-2 py-0.5 font-medium text-amber-300">Legacy Learning Material</span>
          ) : (
            <span className="rounded bg-sky-500/15 px-2 py-0.5 font-medium text-sky-300">New</span>
          )}
        </div>
        <h3 className="text-sm font-semibold text-white">{doc.title}</h3>
        {doc.description && <p className="line-clamp-2 text-xs text-slate-400">{doc.description}</p>}
        <p className="text-[11px] text-slate-500">
          Topic: <span className="text-slate-300">{doc.topic}</span> · {formatSize(doc.file_size)} · {formatTimestamp(doc.updated_at, timeZone)}
        </p>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
        <div className="flex flex-wrap gap-1">
          <button onClick={() => setReadingDoc(doc)} className="inline-flex items-center rounded px-2 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10">
            <Eye className="mr-1 h-3.5 w-3.5" />Đọc
          </button>
          <button onClick={() => void handleDownloadOriginal(doc)} className="inline-flex items-center rounded px-2 py-1 text-xs text-slate-300 hover:bg-slate-800">
            <Download className="mr-1 h-3.5 w-3.5" />File gốc
          </button>
          <button onClick={() => void handleExportHtml(doc)} className="inline-flex items-center rounded px-2 py-1 text-xs text-sky-300 hover:bg-sky-500/10">
            <FileCode className="mr-1 h-3.5 w-3.5" />HTML
          </button>
        </div>
        <div className="flex gap-1">
          <button onClick={() => beginEdit(doc)} aria-label={`Sửa ${doc.title}`} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"><Pencil className="h-3.5 w-3.5" /></button>
          <button onClick={() => void handleDelete(doc)} disabled={deletingId === doc.id} aria-label={`Xóa ${doc.title}`} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-red-400 disabled:opacity-50">
            {deletingId === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </article>
  )

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <BookMarked className="h-6 w-6 text-emerald-400" />
            Learning Library
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Thư viện tài liệu kỹ thuật đa định dạng (Markdown, HTML, PDF, JSON, hình ảnh/sơ đồ) tách biệt hoàn toàn khỏi Evidence Vault.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleImportV2Starters()}
            disabled={importingV2 || !user}
            className="inline-flex items-center rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            {importingV2 ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <ArchiveRestore className="mr-1.5 h-4 w-4 text-sky-400" />}
            Nạp mẫu v2.0 (IT Foundation)
          </button>
          <button
            type="button"
            onClick={() => { resetForm(); setShowForm(true); setActiveTab('library') }}
            className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500"
          >
            <Plus className="mr-1.5 h-4 w-4" />Thêm / Tải tài liệu
          </button>
        </div>
      </header>

      {/* Tabs: Library vs Legacy JSON */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${activeTab === 'library' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}
          >
            Thư viện tài liệu ({docs.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('legacy')}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${activeTab === 'legacy' ? 'bg-amber-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}
          >
            Legacy JSON Curriculum (288 bài)
          </button>
        </div>
        {activeTab === 'library' && (
          <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setViewMode('hierarchy')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs ${viewMode === 'hierarchy' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
            >
              <FolderTree className="h-3.5 w-3.5" />Phase → Week → Topic
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs ${viewMode === 'list' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
            >
              <Layers className="h-3.5 w-3.5" />Tất cả
            </button>
          </div>
        )}
      </div>

      {error && <div role="alert" className="flex items-center rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle className="mr-2 h-4 w-4 shrink-0" /><span>{error}</span></div>}
      {success && <div role="status" className="flex items-center rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300"><CheckCircle2 className="mr-2 h-4 w-4 shrink-0" /><span>{success}</span></div>}

      {/* Create / Edit Form */}
      {showForm && (
        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">{editing ? 'Chỉnh sửa tài liệu' : 'Thêm tài liệu vào Learning Library'}</h2>
            <button type="button" onClick={resetForm} className="rounded p-1 text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
          </div>

          {!editing && (
            <div className="flex gap-2">
              <button type="button" onClick={() => setSourceMode('upload')} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${sourceMode === 'upload' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'}`}>
                <Upload className="mr-1 inline h-3.5 w-3.5" />Tải file từ máy
              </button>
              <button type="button" onClick={() => setSourceMode('markdown')} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${sourceMode === 'markdown' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'}`}>
                Soạn thảo Markdown / Text / JSON
              </button>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className={labelClass}>Tiêu đề *</span><input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} className={inputClass} placeholder="VD: TCP/IP & Industrial Subnetting Notes" /></label>
            <label><span className={labelClass}>Topic *</span><input value={form.topic} onChange={e => setForm(f => ({ ...f, topic: e.target.value }))} className={inputClass} placeholder="VD: Networking Foundation" /></label>
            <label><span className={labelClass}>Phase (tùy chọn)</span>
              <select value={form.phase_id} onChange={e => setForm(f => ({ ...f, phase_id: e.target.value, week_id: '' }))} className={inputClass}>
                <option value="">— Chưa gắn Phase —</option>
                {phases.map(p => <option key={p.id} value={p.id}>{p.phase_order}. {p.title}</option>)}
              </select>
            </label>
            <label><span className={labelClass}>Week (tùy chọn)</span>
              <select value={form.week_id} onChange={e => setForm(f => ({ ...f, week_id: e.target.value }))} className={inputClass}>
                <option value="">— Chưa gắn Week —</option>
                {filteredWeeksForForm.map(w => <option key={w.id} value={w.id}>Tuần {w.week_number}: {w.title}</option>)}
              </select>
            </label>
            <label><span className={labelClass}>Loại tài liệu</span>
              <select value={form.document_type} onChange={e => setForm(f => ({ ...f, document_type: e.target.value as LibraryDocumentType }))} className={inputClass}>
                {DOC_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </label>
            <label><span className={labelClass}>Phiên bản</span><input value={form.version} onChange={e => setForm(f => ({ ...f, version: e.target.value }))} className={inputClass} placeholder="1.0" /></label>
          </div>

          <label className="block"><span className={labelClass}>Mô tả ngắn</span><textarea rows={2} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} className={inputClass} placeholder="Tóm tắt mục tiêu và phạm vi tài liệu" /></label>

          {!editing && sourceMode === 'upload' && (
            <label className="block">
              <span className={labelClass}>Tệp tài liệu * (tối đa 25 MiB: MD, HTML, PDF, JSON, PNG, JPEG, WebP, SVG, TXT)</span>
              <input
                type="file"
                accept={ALLOWED_LIBRARY_MIME_TYPES.join(',') + ',.md,.markdown'}
                onChange={e => {
                  const chosen = e.target.files?.[0] ?? null
                  setFile(chosen)
                  if (chosen && !form.title) {
                    setForm(f => ({ ...f, title: chosen.name.replace(/\.[^.]+$/, '') }))
                  }
                }}
                className={`${inputClass} file:mr-3 file:rounded file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:text-slate-200`}
              />
              {file && file.size > MAX_LIBRARY_FILE_SIZE_BYTES && <p className="mt-1 text-xs text-red-400">Tệp vượt quá 25 MiB.</p>}
            </label>
          )}

          {((!editing && sourceMode === 'markdown') || (editing && !editing.storage_path)) && (
            <>
              {!editing && (
                <label className="block max-w-xs"><span className={labelClass}>Định dạng</span>
                  <select value={form.file_format} onChange={e => setForm(f => ({ ...f, file_format: e.target.value as LibraryFileFormat }))} className={inputClass}>
                    <option value="md">Markdown (.md)</option>
                    <option value="txt">Plain Text (.txt)</option>
                    <option value="json">JSON (.json)</option>
                  </select>
                </label>
              )}
              <label className="block">
                <span className={labelClass}>Nội dung *</span>
                <textarea rows={8} value={form.content_text} onChange={e => setForm(f => ({ ...f, content_text: e.target.value }))} className={`${inputClass} font-mono text-xs`} placeholder="# Tiêu đề&#10;&#10;Nội dung Markdown có code block, bảng và sơ đồ..." />
              </label>
            </>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={resetForm} className="rounded-lg px-3 py-2 text-sm text-slate-400 hover:text-white">Hủy</button>
            <button type="button" disabled={busy} onClick={() => void handleSave()} className="inline-flex items-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {editing ? 'Lưu thay đổi' : 'Lưu vào Library'}
            </button>
          </div>
        </section>
      )}

      {/* Search & Filter Bar */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <label className="relative lg:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Tìm theo tên, topic, Phase, Week…" className={`${inputClass} pl-9`} />
        </label>
        {activeTab === 'library' ? (
          <>
            <select value={phaseFilter} onChange={e => { setPhaseFilter(e.target.value); setWeekFilter('') }} className={inputClass}>
              <option value="">Tất cả Phase</option>
              {phases.map(p => <option key={p.id} value={p.id}>{p.phase_order}. {p.title}</option>)}
            </select>
            <select value={weekFilter} onChange={e => setWeekFilter(e.target.value)} className={inputClass}>
              <option value="">Tất cả Week</option>
              {filteredWeeksForFilter.map(w => <option key={w.id} value={w.id}>Tuần {w.week_number}: {w.title}</option>)}
            </select>
            <div className="flex gap-2">
              <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className={inputClass}>
                <option value="all">Mọi loại</option>
                {DOC_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              <select value={originFilter} onChange={e => setOriginFilter(e.target.value as 'all' | 'new' | 'legacy')} className={inputClass}>
                <option value="all">New & Legacy</option>
                <option value="new">New</option>
                <option value="legacy">Legacy</option>
              </select>
            </div>
          </>
        ) : (
          <select value={legacyPhaseFilter} onChange={e => setLegacyPhaseFilter(e.target.value)} className={`${inputClass} lg:col-span-3`}>
            <option value="">Tất cả Phase (Giáo trình 24 tháng)</option>
            {legacyPhaseOptions.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select>
        )}
      </div>

      {/* Tab 1: Library Documents */}
      {activeTab === 'library' && (
        visibleDocs.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center">
            <BookMarked className="mx-auto mb-3 h-10 w-10 text-slate-600" />
            <p className="text-sm text-slate-300">{docs.length ? 'Không có tài liệu khớp bộ lọc.' : 'Chưa có tài liệu nào trong Learning Library.'}</p>
            <p className="mt-1 text-xs text-slate-500">Bạn có thể tải lên Markdown/HTML/PDF/JSON/ảnh mới hoặc mở tab Legacy JSON Curriculum để đọc và sao lưu các bài học cũ.</p>
          </div>
        ) : viewMode === 'list' ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{visibleDocs.map(renderDocCard)}</div>
        ) : (
          <div className="space-y-4">
            {[...hierarchy.entries()].map(([phaseName, weekBucket]) => (
              <section key={phaseName} className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
                <h2 className="text-sm font-semibold text-emerald-300">{phaseName}</h2>
                {[...weekBucket.entries()].map(([weekName, topicBucket]) => (
                  <div key={weekName} className="space-y-2 border-l border-slate-800 pl-4">
                    <h3 className="text-xs font-semibold text-slate-300">{weekName}</h3>
                    {[...topicBucket.entries()].map(([topicName, topicDocs]) => (
                      <div key={topicName} className="space-y-2">
                        <div className="text-xs text-slate-400">Topic: <span className="font-medium text-slate-200">{topicName}</span> ({topicDocs.length})</div>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{topicDocs.map(renderDocCard)}</div>
                      </div>
                    ))}
                  </div>
                ))}
              </section>
            ))}
          </div>
        )
      )}

      {/* Tab 2: Legacy JSON Curriculum */}
      {activeTab === 'legacy' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-200">
            Đây là kho tài liệu JSON gốc từ hệ thống cũ (chỉ đọc, được bảo toàn nguyên vẹn). Bạn có thể đọc định dạng đầy đủ, xuất HTML độc lập, hoặc lưu bản sao đã kiểm tra toàn vẹn vào Learning Library.
          </div>
          {legacyLoading ? (
            <div className="flex items-center justify-center py-12 text-sm text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" />Đang nạp giáo trình JSON…
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {visibleLegacy.map(item => {
                const isCopied = convertedKeys.has(item.key)
                return (
                  <article key={item.key} className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="rounded bg-amber-500/20 px-2 py-0.5 font-medium text-amber-300">Legacy Learning Material</span>
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-slate-300">{item.key}</span>
                        <span className="text-slate-500">Month {item.monthNumber} · {item.estimatedMinutes}m</span>
                        {isCopied && <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300">Đã lưu bản sao</span>}
                      </div>
                      <h3 className="mt-2 text-sm font-semibold text-white">{item.title}</h3>
                      <p className="mt-1 text-xs text-slate-400">{item.phaseTitle} · {item.weekTitle}</p>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800 pt-3">
                      <button
                        type="button"
                        onClick={() => setReadingDoc(buildVirtualLegacyDocument(item))}
                        className="inline-flex items-center rounded px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10"
                      >
                        <Eye className="mr-1 h-3.5 w-3.5" />Đọc tài liệu
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleConvertLegacyToLibrary(item)}
                        disabled={convertingKey === item.key}
                        className="inline-flex items-center rounded px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-500/10 disabled:opacity-50"
                      >
                        {convertingKey === item.key ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <ArchiveRestore className="mr-1 h-3.5 w-3.5" />}
                        Lưu bản sao vào Library
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      {readingDoc && (
        <DocumentReader
          documentItem={readingDoc}
          phaseLabel={readingDoc.phase_id ? phaseMap.get(readingDoc.phase_id) : undefined}
          weekLabel={readingDoc.week_id ? weekMap.get(readingDoc.week_id) : undefined}
          onClose={() => setReadingDoc(null)}
        />
      )}
    </div>
  )
}

function triggerFileDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
