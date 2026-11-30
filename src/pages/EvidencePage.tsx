import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle, Archive, Download, Eye, File, FileText, Image, Loader2, Pencil, Plus, Search, Trash2, X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useProfileSettings } from '../contexts/ProfileSettingsContext'
import { formatDateOnly, formatTimestamp } from '../lib/dateTime'
import { ALLOWED_EVIDENCE_MIME_TYPES, downloadEvidenceFile, MAX_FILE_SIZE_BYTES } from '../lib/storage'
import { supabase } from '../lib/supabase'
import {
  createEvidenceWithFile,
  deleteEvidenceRecord,
  getEvidenceList,
  updateEvidenceMetadata,
} from '../services/evidence'
import type { Evidence } from '../types/database'

type RelationOption = { id: string; label: string }
type RelationOptions = {
  sessions: RelationOption[]; labs: RelationOption[]; reviews: RelationOption[]; skills: RelationOption[]
}
type EvidenceForm = {
  description: string; study_session_id: string; lab_id: string; review_id: string; skill_id: string
}
type RelationFilter = 'all' | 'unlinked' | 'study_session_id' | 'lab_id' | 'review_id' | 'skill_id'
type Preview = { record: Evidence; name: string; mimeType: string; url?: string; text?: string }
type ErrorSetter = React.Dispatch<React.SetStateAction<string | null>>

const emptyForm = (): EvidenceForm => ({ description: '', study_session_id: '', lab_id: '', review_id: '', skill_id: '' })
const formatSize = (bytes: number) => bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`
const messageFor = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback
const previewable = (mime: string) => mime.startsWith('image/') || mime === 'application/pdf' || mime.startsWith('text/') || mime === 'application/json'
const relationColumns = ['study_session_id', 'lab_id', 'review_id', 'skill_id'] as const

export const EvidencePage: React.FC = () => {
  const { user } = useAuth()
  const { profile } = useProfileSettings()
  const timeZone = profile?.timezone || 'Asia/Ho_Chi_Minh'
  const [records, setRecords] = useState<Evidence[]>([])
  const [relations, setRelations] = useState<RelationOptions>({ sessions: [], labs: [], reviews: [], skills: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [relationFilter, setRelationFilter] = useState<RelationFilter>('all')
  const [file, setFile] = useState<File | null>(null)
  const [form, setForm] = useState<EvidenceForm>(emptyForm)
  const [editing, setEditing] = useState<Evidence | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploadStage, setUploadStage] = useState<'uploading' | 'saving' | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [imageZoom, setImageZoom] = useState(100)
  const closePreviewButton = useRef<HTMLButtonElement>(null)
  const previewDialog = useRef<HTMLElement>(null)

  const load = useCallback(async () => {
    if (!user) {
      setError('Sign in to access your private evidence vault.')
      setLoading(false)
      return
    }
    setError(null)
    try {
      const [evidenceRows, sessionResult, labResult, reviewResult, skillResult] = await Promise.all([
        getEvidenceList(user.id),
        supabase.from('study_sessions').select('id, title, studied_at').eq('user_id', user.id).order('studied_at', { ascending: false }),
        supabase.from('labs').select('id, title, lab_date').eq('user_id', user.id).order('lab_date', { ascending: false }),
        supabase.from('reviews').select('id, title, reviewed_at').eq('user_id', user.id).order('reviewed_at', { ascending: false }),
        supabase.from('skills').select('id, name, category').eq('user_id', user.id).order('name'),
      ])
      const relationResults = [sessionResult, labResult, reviewResult, skillResult]
      const failed = relationResults.find(result => result.error)
      if (failed?.error) throw failed.error
      setRecords(evidenceRows)
      setRelations({
        sessions: (sessionResult.data ?? []).map(row => ({ id: row.id, label: `${row.title} · ${formatTimestamp(row.studied_at, timeZone)}` })),
        labs: (labResult.data ?? []).map(row => ({ id: row.id, label: `${row.title} · ${formatDateOnly(row.lab_date)}` })),
        reviews: (reviewResult.data ?? []).map(row => ({ id: row.id, label: `${row.title} · ${formatTimestamp(row.reviewed_at, timeZone)}` })),
        skills: (skillResult.data ?? []).map(row => ({ id: row.id, label: `${row.name} · ${row.category}` })),
      })
    } catch (err) {
      setError(messageFor(err, 'Unable to load the evidence vault.'))
    } finally {
      setLoading(false)
    }
  }, [user, timeZone])

  useEffect(() => { void load() }, [load])
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url) }, [preview?.url])
  useEffect(() => {
    if (!preview) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closePreviewButton.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setPreview(null)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = previewDialog.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], iframe, [tabindex]:not([tabindex="-1"])'
      )
      if (!focusable?.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [preview])

  const visibleRecords = useMemo(() => {
    const term = search.trim().toLowerCase()
    return records.filter(record => {
      const matchesSearch = !term || `${record.file_name} ${record.description ?? ''} ${record.mime_type}`.toLowerCase().includes(term)
      const isLinked = relationColumns.some(column => record[column] !== null)
      const matchesRelation = relationFilter === 'all' || (relationFilter === 'unlinked' ? !isLinked : record[relationFilter] !== null)
      return matchesSearch && matchesRelation
    })
  }, [records, search, relationFilter])

  const resetForm = () => {
    setForm(emptyForm())
    setFile(null)
    setEditing(null)
    setShowForm(false)
  }

  const beginEdit = (record: Evidence) => {
    setEditing(record)
    setForm({
      description: record.description ?? '', study_session_id: record.study_session_id ?? '',
      lab_id: record.lab_id ?? '', review_id: record.review_id ?? '', skill_id: record.skill_id ?? '',
    })
    setError(null)
    setSuccess(null)
    setShowForm(true)
  }

  const validateFile = (selected: File): string | null => {
    if (selected.size <= 0) return 'Choose a non-empty file.'
    if (selected.size > MAX_FILE_SIZE_BYTES) return `File exceeds the ${formatSize(MAX_FILE_SIZE_BYTES)} limit.`
    const mimeType = selected.type || 'application/octet-stream'
    if (!(ALLOWED_EVIDENCE_MIME_TYPES as readonly string[]).includes(mimeType)) {
      return `File type “${mimeType}” is not allowed by the Evidence Vault.`
    }
    return null
  }

  const save = async () => {
    if (!user) return
    if (!editing && !file) { setError('Choose a file to upload.'); return }
    if (file) {
      const validationError = validateFile(file)
      if (validationError) { setError(validationError); return }
    }
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      const metadata = {
        description: form.description.trim() || null,
        study_session_id: form.study_session_id || null,
        lab_id: form.lab_id || null,
        review_id: form.review_id || null,
        skill_id: form.skill_id || null,
      }
      if (editing) {
        await updateEvidenceMetadata(editing.id, user.id, metadata)
        resetForm()
        await load()
        setSuccess('Evidence details updated.')
      } else if (file) {
        await createEvidenceWithFile({ user_id: user.id, ...metadata }, file, setUploadStage)
        resetForm()
        await load()
        setSuccess('Evidence uploaded and saved.')
      }
    } catch (err) {
      setError(messageFor(err, 'Unable to save evidence.'))
    } finally {
      setBusy(false)
      setUploadStage(null)
    }
  }

  const remove = async (record: Evidence) => {
    if (!confirm(`Delete “${record.file_name}” and its stored file? This cannot be undone.`)) return
    setDeletingId(record.id)
    setError(null)
    setSuccess(null)
    try {
      await deleteEvidenceRecord(record)
      await load()
      setSuccess('Evidence record and stored file deleted.')
    } catch (err) {
      const deleteMessage = messageFor(err, 'Unable to delete evidence.')
      // A failed Storage removal causes the service to restore the database row.
      await load()
      setError(current => current ? `${deleteMessage} Refresh also failed: ${current}` : deleteMessage)
    } finally {
      setDeletingId(null)
    }
  }

  const download = async (record: Evidence, reportError: ErrorSetter = setError) => {
    reportError(null)
    try {
      const blob = await downloadEvidenceFile(record.storage_path)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = record.file_name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      reportError(messageFor(err, 'Unable to download this private file.'))
    }
  }

  const openPreview = async (record: Evidence) => {
    if (!previewable(record.mime_type)) return
    setPreviewLoadingId(record.id)
    setError(null)
    setPreviewError(null)
    setImageZoom(100)
    try {
      const blob = await downloadEvidenceFile(record.storage_path)
      if (record.mime_type.startsWith('text/') || record.mime_type === 'application/json') {
        setPreview({ record, name: record.file_name, mimeType: record.mime_type, text: await blob.text() })
      } else {
        setPreview({ record, name: record.file_name, mimeType: record.mime_type, url: URL.createObjectURL(blob) })
      }
    } catch (err) {
      setError(messageFor(err, 'Unable to preview this private file.'))
    } finally {
      setPreviewLoadingId(null)
    }
  }

  if (preview) return createPortal(<>
    <style>{`#evidence-preview-workspace { height: 100vh; } @supports (height: 100dvh) { #evidence-preview-workspace { height: 100dvh; } }`}</style>
    <div id="evidence-preview-workspace" style={{ position: 'fixed', inset: 0, zIndex: 2147483647, width: '100vw', backgroundColor: '#020617' }}>
      <section ref={previewDialog} role="dialog" aria-modal="true" aria-label={`Preview ${preview.name}`} tabIndex={-1} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none', margin: 0, padding: 0 }} className="flex flex-col overflow-hidden bg-slate-950">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-3 sm:px-5">
          <div className="min-w-0"><h2 className="truncate text-sm font-semibold text-white" title={preview.name}>{preview.name}</h2><p className="text-xs text-slate-500">{preview.mimeType} · {formatSize(preview.record.file_size)}</p></div>
          <div className="flex shrink-0 items-center gap-2">
            <button onClick={() => void download(preview.record, setPreviewError)} className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"><Download className="h-4 w-4" /><span className="hidden sm:inline">Download</span></button>
            <button ref={closePreviewButton} aria-label="Close preview" onClick={() => setPreview(null)} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white"><X className="h-5 w-5" /></button>
          </div>
        </header>
        {previewError && <div role="alert" className="shrink-0 border-b border-red-500/20 bg-red-500/10 px-4 py-2 text-sm text-red-300">{previewError}</div>}
        {preview.mimeType.startsWith('image/') && <div className="flex h-10 shrink-0 items-center justify-center gap-2 border-b border-slate-800 bg-slate-900">
          <button aria-label="Zoom out" onClick={() => setImageZoom(zoom => Math.max(50, zoom - 25))} disabled={imageZoom <= 50} className="rounded px-2 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40">−</button>
          <span className="min-w-12 text-center text-xs tabular-nums text-slate-400">{imageZoom}%</span>
          <button aria-label="Zoom in" onClick={() => setImageZoom(zoom => Math.min(300, zoom + 25))} disabled={imageZoom >= 300} className="rounded px-2 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40">+</button>
          <button onClick={() => setImageZoom(100)} className="ml-1 rounded px-2 py-1 text-xs text-slate-300 hover:bg-slate-800">Fit</button>
        </div>}
        <div className="flex min-h-0 flex-1 overflow-auto bg-slate-950">
          {preview.text !== undefined ? <pre className="m-0 h-full min-h-0 w-full min-w-0 overflow-auto whitespace-pre p-4 font-mono text-sm leading-relaxed text-slate-100">{preview.text}</pre>
            : preview.mimeType === 'application/pdf' ? <iframe title={preview.name} src={preview.url} style={{ flex: '1 1 auto', width: '100%', height: '100%', border: 0 }} className="block min-h-0 min-w-0 bg-white" />
              : <div className="flex min-h-full min-w-full items-center justify-center overflow-auto p-4"><img src={preview.url} alt={preview.name} draggable={false} className="shrink-0 object-contain" style={{ width: imageZoom === 100 ? '100%' : `${imageZoom}%`, height: 'auto', maxWidth: imageZoom === 100 ? '100%' : 'none', maxHeight: imageZoom === 100 ? '100%' : 'none' }} /></div>}
        </div>
      </section>
    </div>
  </>, document.body)

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400"><Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />Loading private evidence…</div>

  const inputClass = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500'
  const labelClass = 'mb-1 block text-xs font-medium text-slate-400'
  const relationFields: { column: keyof EvidenceForm; label: string; options: RelationOption[] }[] = [
    { column: 'study_session_id', label: 'Journal session', options: relations.sessions },
    { column: 'lab_id', label: 'Lab', options: relations.labs },
    { column: 'review_id', label: 'Review', options: relations.reviews },
    { column: 'skill_id', label: 'Skill', options: relations.skills },
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-white">Evidence Vault</h1><p className="mt-1 text-sm text-slate-400">Private files linked to your learning records.</p></div>
        <button onClick={() => { resetForm(); setError(null); setSuccess(null); setShowForm(true) }} className="flex items-center rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white hover:bg-emerald-500"><Plus className="mr-1.5 h-4 w-4" />Upload evidence</button>
      </div>

      {error && <div role="alert" className="flex items-center rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle className="mr-2 h-4 w-4 shrink-0" /><span className="flex-1">{error}</span><button onClick={() => { setLoading(true); void load() }} className="ml-3 underline">Retry</button></div>}
      {success && <div role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</div>}

      <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-400">Private bucket · maximum {formatSize(MAX_FILE_SIZE_BYTES)} · allowed types: PNG, JPEG, WebP, SVG, PDF, plain text, Markdown, JSON, PCAP, and PCAPNG. Roadmap phases/weeks have no direct evidence relationship in the current schema; attach evidence to a related journal session, lab, review, or skill.</div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><input aria-label="Search evidence" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search file name, description, or type…" className={`${inputClass} pl-9`} /></label>
        <select aria-label="Filter evidence by relationship" value={relationFilter} onChange={e => setRelationFilter(e.target.value as RelationFilter)} className={`${inputClass} sm:w-56`}><option value="all">All evidence</option><option value="unlinked">Unlinked</option><option value="study_session_id">Linked to journal</option><option value="lab_id">Linked to lab</option><option value="review_id">Linked to review</option><option value="skill_id">Linked to skill</option></select>
      </div>

      {showForm && <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-center justify-between"><h2 className="font-semibold text-white">{editing ? 'Edit evidence details' : 'Upload evidence'}</h2><button aria-label="Close form" onClick={resetForm} className="rounded p-1 text-slate-400 hover:text-white"><X className="h-4 w-4" /></button></div>
        {!editing && <label className="block"><span className={labelClass}>File * (maximum {formatSize(MAX_FILE_SIZE_BYTES)})</span><input type="file" onChange={e => { const selected = e.target.files?.[0] ?? null; setFile(selected); setError(selected ? validateFile(selected) : null) }} accept={ALLOWED_EVIDENCE_MIME_TYPES.join(',')} className={`${inputClass} file:mr-3 file:rounded file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:text-slate-200`} />{file && <span className="mt-1 block text-xs text-slate-500">{file.name} · {formatSize(file.size)} · {file.type || 'application/octet-stream'}</span>}</label>}
        <label className="block"><span className={labelClass}>Description</span><textarea value={form.description} maxLength={2000} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} className={inputClass} placeholder="What does this file demonstrate?" /></label>
        <div className="grid gap-3 sm:grid-cols-2">{relationFields.map(field => <label key={field.column}><span className={labelClass}>{field.label}</span><select value={form[field.column]} onChange={e => setForm(f => ({ ...f, [field.column]: e.target.value }))} className={inputClass}><option value="">No link</option>{field.options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>)}</div>
        {busy && <div role="status" className="rounded-lg border border-blue-500/20 bg-blue-500/10 p-3 text-sm text-blue-200"><div className="flex items-center"><Loader2 className="mr-2 h-4 w-4 animate-spin" />{uploadStage === 'uploading' ? 'Uploading file to private Storage…' : uploadStage === 'saving' ? 'Saving evidence record…' : 'Saving metadata…'}</div><div className="mt-2 h-1.5 overflow-hidden rounded bg-blue-950"><div className="h-full w-2/5 animate-pulse rounded bg-blue-400" /></div></div>}
        <div className="flex justify-end gap-2"><button disabled={busy} onClick={resetForm} className="rounded-lg px-3 py-2 text-sm text-slate-400 hover:text-white disabled:opacity-50">Cancel</button><button disabled={busy || (!editing && !file)} onClick={() => void save()} className="flex min-w-28 items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white hover:bg-emerald-500 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? 'Save details' : 'Upload file'}</button></div>
      </section>}

      {!error && visibleRecords.length === 0 ? <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center"><Archive className="mx-auto mb-3 h-10 w-10 text-slate-600" /><p className="text-sm text-slate-300">{records.length ? 'No evidence matches your search or filter.' : 'No evidence uploaded yet.'}</p><p className="mt-1 text-xs text-slate-500">{records.length ? 'Try changing the filters.' : 'Upload a file to keep private, verifiable learning evidence.'}</p></div> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{visibleRecords.map(record => {
          const isImage = record.mime_type.startsWith('image/')
          const linkedLabels = [
            record.study_session_id && `Journal: ${relations.sessions.find(item => item.id === record.study_session_id)?.label ?? 'linked record'}`,
            record.lab_id && `Lab: ${relations.labs.find(item => item.id === record.lab_id)?.label ?? 'linked record'}`,
            record.review_id && `Review: ${relations.reviews.find(item => item.id === record.review_id)?.label ?? 'linked record'}`,
            record.skill_id && `Skill: ${relations.skills.find(item => item.id === record.skill_id)?.label ?? 'linked record'}`,
          ].filter(Boolean)
          return <article key={record.id} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            {isImage ? <button onClick={() => void openPreview(record)} className="flex h-36 w-full items-center justify-center bg-slate-950 text-slate-600" aria-label={`Preview ${record.file_name}`}><Image className="h-10 w-10" /></button> : <div className="flex h-36 items-center justify-center bg-slate-950 text-slate-600">{record.mime_type === 'application/pdf' ? <FileText className="h-10 w-10" /> : <File className="h-10 w-10" />}</div>}
            <div className="space-y-3 p-4"><div className="min-w-0"><h2 className="truncate text-sm font-semibold text-white" title={record.file_name}>{record.file_name}</h2><p className="mt-1 text-xs text-slate-500">{record.mime_type} · {formatSize(record.file_size)} · {formatTimestamp(record.created_at, timeZone)}</p>{record.description && <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm text-slate-300">{record.description}</p>}{linkedLabels.length > 0 && <p className="mt-2 line-clamp-2 text-xs text-emerald-400">{linkedLabels.join(' · ')}</p>}</div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3"><div className="flex gap-1">{previewable(record.mime_type) && <button disabled={previewLoadingId === record.id} onClick={() => void openPreview(record)} className="flex items-center rounded px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50">{previewLoadingId === record.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Eye className="mr-1 h-3.5 w-3.5" />}Preview</button>}<button onClick={() => void download(record)} className="flex items-center rounded px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"><Download className="mr-1 h-3.5 w-3.5" />Download</button></div><div className="flex gap-1"><button aria-label={`Edit metadata for ${record.file_name}`} onClick={() => beginEdit(record)} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"><Pencil className="h-4 w-4" /></button><button aria-label={`Delete ${record.file_name}`} disabled={deletingId === record.id} onClick={() => void remove(record)} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-red-400 disabled:opacity-50">{deletingId === record.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}</button></div></div>
            </div>
          </article>
        })}</div>
      )}

    </div>
  )
}
