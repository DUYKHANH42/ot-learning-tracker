import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle, FlaskConical, Loader2, Pencil, Plus, Search, Trash2,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useProfileSettings } from '../contexts/ProfileSettingsContext'
import { dateKeyInTimeZone, formatDateOnly } from '../lib/dateTime'
import { supabase } from '../lib/supabase'
import { createLab, deleteLab, getLabs, updateLab } from '../services/labs'
import type { EvidenceLevel, Lab, LearningStatus } from '../types/database'

type PhaseOption = { id: string; title: string; phase_order: number }
type WeekOption = { id: string; phase_id: string; title: string; week_number: number }
type LabForm = {
  title: string; objective: string; lab_date: string; phase_id: string; week_id: string
  environment: string; tools: string; prerequisites: string; steps: string
  expected_result: string; actual_result: string; troubleshooting: string
  lessons_learned: string; status: LearningStatus; evidence_level: EvidenceLevel
}

const STATUSES: { value: LearningStatus; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'verified', label: 'Verified' },
]
const LEVELS: EvidenceLevel[] = [0, 1, 2, 3, 4]
const emptyForm = (timeZone: string): LabForm => ({
  title: '', objective: '', lab_date: dateKeyInTimeZone(new Date(), timeZone), phase_id: '', week_id: '', environment: '', tools: '',
  prerequisites: '', steps: '', expected_result: '', actual_result: '', troubleshooting: '',
  lessons_learned: '', status: 'planned', evidence_level: 0,
})
const messageFor = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

export const LabsPage: React.FC = () => {
  const { user } = useAuth()
  const { profile } = useProfileSettings()
  const timeZone = profile?.timezone || 'Asia/Ho_Chi_Minh'
  const [labs, setLabs] = useState<Lab[]>([])
  const [phases, setPhases] = useState<PhaseOption[]>([])
  const [weeks, setWeeks] = useState<WeekOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<LearningStatus | 'all'>('all')
  const [form, setForm] = useState<LabForm>(() => emptyForm(timeZone))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!user) {
      setError('Sign in to view your lab records.')
      setLoading(false)
      return
    }
    setError(null)
    try {
      const [labRows, phaseResult, weekResult] = await Promise.all([
        getLabs(user.id),
        supabase.from('phases').select('id, title, phase_order').eq('user_id', user.id).order('phase_order'),
        supabase.from('weeks').select('id, phase_id, title, week_number').eq('user_id', user.id).order('week_number'),
      ])
      if (phaseResult.error) throw phaseResult.error
      if (weekResult.error) throw weekResult.error
      setLabs(labRows)
      setPhases(phaseResult.data ?? [])
      setWeeks(weekResult.data ?? [])
    } catch (err) {
      setError(messageFor(err, 'Unable to load lab records.'))
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => { void load() }, [load])

  const visibleLabs = useMemo(() => {
    const term = search.trim().toLowerCase()
    return labs.filter(lab => {
      const matchesSearch = !term || [lab.title, lab.objective, lab.tools, lab.actual_result, lab.lessons_learned]
        .some(value => value?.toLowerCase().includes(term))
      return matchesSearch && (statusFilter === 'all' || lab.status === statusFilter)
    })
  }, [labs, search, statusFilter])

  const resetForm = () => {
    setForm(emptyForm(timeZone))
    setEditingId(null)
    setShowForm(false)
  }

  const beginEdit = (lab: Lab) => {
    setEditingId(lab.id)
    setForm({
      title: lab.title, objective: lab.objective ?? '', lab_date: lab.lab_date,
      phase_id: lab.phase_id ?? '', week_id: lab.week_id ?? '', environment: lab.environment ?? '',
      tools: lab.tools ?? '', prerequisites: lab.prerequisites ?? '', steps: lab.steps ?? '',
      expected_result: lab.expected_result ?? '', actual_result: lab.actual_result ?? '',
      troubleshooting: lab.troubleshooting ?? '', lessons_learned: lab.lessons_learned ?? '',
      status: lab.status, evidence_level: lab.evidence_level,
    })
    setError(null)
    setSuccess(null)
    setShowForm(true)
  }

  const save = async () => {
    if (!user) return
    if (!form.title.trim()) { setError('A lab title is required.'); return }
    if (!form.lab_date || Number.isNaN(Date.parse(form.lab_date))) { setError('Enter a valid lab date.'); return }
    if (form.week_id && !form.phase_id) { setError('Choose a phase before linking a week.'); return }
    if (form.week_id && !weeks.some(week => week.id === form.week_id && week.phase_id === form.phase_id)) {
      setError('The selected week does not belong to the selected phase.')
      return
    }
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    const payload = {
      title: form.title.trim(), objective: form.objective.trim() || null, lab_date: form.lab_date,
      phase_id: form.phase_id || null, week_id: form.week_id || null,
      environment: form.environment.trim() || null, tools: form.tools.trim() || null,
      prerequisites: form.prerequisites.trim() || null, steps: form.steps.trim() || null,
      expected_result: form.expected_result.trim() || null, actual_result: form.actual_result.trim() || null,
      troubleshooting: form.troubleshooting.trim() || null, lessons_learned: form.lessons_learned.trim() || null,
      status: form.status, evidence_level: form.evidence_level,
    }
    try {
      if (editingId) await updateLab(editingId, payload)
      else await createLab({ ...payload, user_id: user.id })
      const wasEditing = Boolean(editingId)
      resetForm()
      await load()
      setSuccess(wasEditing ? 'Lab record updated.' : 'Lab record created.')
    } catch (err) {
      setError(messageFor(err, 'Unable to save the lab record.'))
    } finally {
      setSubmitting(false)
    }
  }

  const remove = async (lab: Lab) => {
    if (!confirm(`Delete “${lab.title}”? This cannot be undone.`)) return
    setDeletingId(lab.id)
    setError(null)
    setSuccess(null)
    try {
      await deleteLab(lab.id)
      await load()
      setSuccess('Lab record deleted.')
    } catch (err) {
      setError(messageFor(err, 'Unable to delete the lab record.'))
    } finally {
      setDeletingId(null)
    }
  }

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400"><Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />Loading lab records…</div>

  const inputClass = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500'
  const labelClass = 'mb-1 block text-xs font-medium text-slate-400'
  const filteredWeeks = form.phase_id ? weeks.filter(week => week.phase_id === form.phase_id) : []

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Lab Records</h1>
          <p className="mt-1 text-sm text-slate-400">Record steps, actual results, failures, and troubleshooting.</p>
        </div>
        <button onClick={() => { resetForm(); setError(null); setSuccess(null); setShowForm(true) }} className="flex items-center rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white hover:bg-emerald-500"><Plus className="mr-1.5 h-4 w-4" />New lab</button>
      </div>

      {error && <div role="alert" className="flex items-center rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle className="mr-2 h-4 w-4 shrink-0" /><span className="flex-1">{error}</span><button onClick={() => { setLoading(true); void load() }} className="ml-3 underline">Retry</button></div>}
      {success && <div role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</div>}

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><input aria-label="Search lab records" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search title, tools, results…" className={`${inputClass} pl-9`} /></label>
        <select aria-label="Filter labs by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value as LearningStatus | 'all')} className={`${inputClass} sm:w-48`}>
          <option value="all">All statuses</option>{STATUSES.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}
        </select>
      </div>

      {showForm && <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="font-semibold text-white">{editingId ? 'Edit lab record' : 'New lab record'}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Title *</span><input autoFocus value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} className={inputClass} maxLength={200} /></label>
          <label><span className={labelClass}>Lab date *</span><input type="date" value={form.lab_date} onChange={e => setForm(f => ({ ...f, lab_date: e.target.value }))} className={inputClass} /></label>
          <label><span className={labelClass}>Phase</span><select value={form.phase_id} onChange={e => setForm(f => ({ ...f, phase_id: e.target.value, week_id: '' }))} className={inputClass}><option value="">No phase</option>{phases.map(phase => <option key={phase.id} value={phase.id}>{phase.phase_order}. {phase.title}</option>)}</select></label>
          <label><span className={labelClass}>Week</span><select value={form.week_id} disabled={!form.phase_id} onChange={e => setForm(f => ({ ...f, week_id: e.target.value }))} className={inputClass}><option value="">No week</option>{filteredWeeks.map(week => <option key={week.id} value={week.id}>Week {week.week_number}: {week.title}</option>)}</select></label>
          <label><span className={labelClass}>Status</span><select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as LearningStatus }))} className={inputClass}>{STATUSES.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>
          <label><span className={labelClass}>Evidence level</span><select value={form.evidence_level} onChange={e => setForm(f => ({ ...f, evidence_level: Number(e.target.value) as EvidenceLevel }))} className={inputClass}>{LEVELS.map(level => <option key={level} value={level}>Level {level}</option>)}</select></label>
          <label><span className={labelClass}>Environment</span><input value={form.environment} onChange={e => setForm(f => ({ ...f, environment: e.target.value }))} className={inputClass} /></label>
          <label><span className={labelClass}>Tools</span><input value={form.tools} onChange={e => setForm(f => ({ ...f, tools: e.target.value }))} className={inputClass} /></label>
        </div>
        <label className="block"><span className={labelClass}>Objective</span><textarea value={form.objective} onChange={e => setForm(f => ({ ...f, objective: e.target.value }))} rows={2} className={inputClass} /></label>
        <label className="block"><span className={labelClass}>Prerequisites</span><textarea value={form.prerequisites} onChange={e => setForm(f => ({ ...f, prerequisites: e.target.value }))} rows={2} className={inputClass} /></label>
        <label className="block"><span className={labelClass}>Steps</span><textarea value={form.steps} onChange={e => setForm(f => ({ ...f, steps: e.target.value }))} rows={3} className={inputClass} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Expected result</span><textarea value={form.expected_result} onChange={e => setForm(f => ({ ...f, expected_result: e.target.value }))} rows={3} className={inputClass} /></label>
          <label><span className={labelClass}>Actual result</span><textarea value={form.actual_result} onChange={e => setForm(f => ({ ...f, actual_result: e.target.value }))} rows={3} className={inputClass} /></label>
          <label><span className={labelClass}>Troubleshooting</span><textarea value={form.troubleshooting} onChange={e => setForm(f => ({ ...f, troubleshooting: e.target.value }))} rows={3} className={inputClass} /></label>
          <label><span className={labelClass}>Lessons learned</span><textarea value={form.lessons_learned} onChange={e => setForm(f => ({ ...f, lessons_learned: e.target.value }))} rows={3} className={inputClass} /></label>
        </div>
        <div className="flex justify-end gap-2"><button onClick={resetForm} className="rounded-lg px-3 py-2 text-sm text-slate-400 hover:text-white">Cancel</button><button onClick={() => void save()} disabled={submitting || !form.title.trim()} className="flex min-w-24 items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white hover:bg-emerald-500 disabled:opacity-50">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? 'Save changes' : 'Create lab'}</button></div>
      </section>}

      {!error && visibleLabs.length === 0 ? <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center"><FlaskConical className="mx-auto mb-3 h-10 w-10 text-slate-600" /><p className="text-sm text-slate-300">{labs.length ? 'No labs match your search or status filter.' : 'No lab records yet.'}</p><p className="mt-1 text-xs text-slate-500">{labs.length ? 'Try changing the filters.' : 'Create a lab to record your practical work.'}</p></div> : (
        <div className="space-y-3">{visibleLabs.map(lab => <article key={lab.id} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-white">{lab.title}</h2><span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{STATUSES.find(s => s.value === lab.status)?.label}</span><span className="text-xs text-slate-500">Level {lab.evidence_level}</span></div><p className="mt-1 text-xs text-slate-500">{formatDateOnly(lab.lab_date)}{lab.environment ? ` · ${lab.environment}` : ''}{lab.tools ? ` · ${lab.tools}` : ''}</p>{lab.objective && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{lab.objective}</p>}</div><div className="flex gap-1"><button aria-label={`Edit ${lab.title}`} onClick={() => beginEdit(lab)} className="rounded p-2 text-slate-400 hover:bg-slate-800 hover:text-white"><Pencil className="h-4 w-4" /></button><button aria-label={`Delete ${lab.title}`} disabled={deletingId === lab.id} onClick={() => void remove(lab)} className="rounded p-2 text-slate-400 hover:text-red-400 hover:bg-slate-800 disabled:opacity-50">{deletingId === lab.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}</button></div></div>
          <details className="mt-3 border-t border-slate-800 pt-3"><summary className="cursor-pointer text-xs text-emerald-400">View lab details</summary><div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">{([
            ['Prerequisites', lab.prerequisites], ['Steps', lab.steps], ['Expected result', lab.expected_result], ['Actual result', lab.actual_result], ['Troubleshooting', lab.troubleshooting], ['Lessons learned', lab.lessons_learned],
          ] as const).map(([label, value]) => <div key={label}><h3 className="text-xs font-medium text-slate-500">{label}</h3><p className="mt-1 whitespace-pre-wrap text-slate-300">{value || '—'}</p></div>)}</div></details>
        </article>)}</div>
      )}
    </div>
  )
}
