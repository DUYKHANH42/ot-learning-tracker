import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle, Award, ClipboardCheck, FileCheck2, FlaskConical,
  Loader2, Pencil, Plus, Search, Target, Trash2,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useProfileSettings } from '../contexts/ProfileSettingsContext'
import { formatDateOnly, formatTimestamp, fromDateTimeLocal, toDateTimeLocal } from '../lib/dateTime'
import { getEvidenceList } from '../services/evidence'
import { getLabs } from '../services/labs'
import { getReviews } from '../services/reviews'
import { createSkill, deleteSkill, getSkills, updateSkill } from '../services/skills'
import type { Evidence, EvidenceLevel, Lab, Review, Skill } from '../types/database'

type SkillForm = {
  name: string
  category: string
  description: string
  current_level: EvidenceLevel
  target_level: EvidenceLevel
  assessment_note: string
  last_assessed_at: string
}

const LEVEL_LABELS: Record<EvidenceLevel, string> = {
  0: 'No evidence yet',
  1: 'Learning notes',
  2: 'Practical exercise',
  3: 'Verified and reproducible',
  4: 'Independently explained',
}
const LEVELS: EvidenceLevel[] = [0, 1, 2, 3, 4]
const emptyForm = (): SkillForm => ({
  name: '', category: '', description: '', current_level: 0, target_level: 3,
  assessment_note: '', last_assessed_at: '',
})
const messageFor = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

export const SkillsPage: React.FC = () => {
  const { user } = useAuth()
  const { profile } = useProfileSettings()
  const timeZone = profile?.timezone || 'Asia/Ho_Chi_Minh'
  const [skills, setSkills] = useState<Skill[]>([])
  const [evidence, setEvidence] = useState<Evidence[]>([])
  const [labs, setLabs] = useState<Lab[]>([])
  const [reviews, setReviews] = useState<Review[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [form, setForm] = useState<SkillForm>(emptyForm)
  const [editing, setEditing] = useState<Skill | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    if (!user) {
      setError('Sign in to view your skills.')
      setLoading(false)
      return
    }
    setError(null)
    try {
      const [skillRows, evidenceRows, labRows, reviewRows] = await Promise.all([
        getSkills(user.id), getEvidenceList(user.id), getLabs(user.id), getReviews(user.id),
      ])
      setSkills(skillRows)
      setEvidence(evidenceRows)
      setLabs(labRows)
      setReviews(reviewRows)
    } catch (err) {
      setError(messageFor(err, 'Unable to load skills and supporting records.'))
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => { void load() }, [load])

  const categories = useMemo(() => [...new Set(skills.map(skill => skill.category.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [skills])
  const visibleSkills = useMemo(() => {
    const term = search.trim().toLowerCase()
    return skills.filter(skill => {
      const matchesSearch = !term || `${skill.name} ${skill.category} ${skill.description ?? ''} ${skill.assessment_note ?? ''}`.toLowerCase().includes(term)
      return matchesSearch && (categoryFilter === 'all' || skill.category === categoryFilter)
    })
  }, [skills, search, categoryFilter])

  const evidenceFor = (skillId: string) => evidence.filter(item => item.skill_id === skillId)
  const hasLabEvidence = (skillId: string) => evidence.some(item => item.skill_id === skillId && item.lab_id !== null)

  const resetForm = () => {
    setForm(emptyForm())
    setEditing(null)
    setShowForm(false)
    setFormError(null)
  }

  const beginEdit = (skill: Skill) => {
    setEditing(skill)
    setForm({
      name: skill.name,
      category: skill.category,
      description: skill.description ?? '',
      current_level: skill.current_level,
      target_level: skill.target_level,
      assessment_note: skill.assessment_note ?? '',
      last_assessed_at: skill.last_assessed_at ? toDateTimeLocal(skill.last_assessed_at, timeZone) : '',
    })
    setFormError(null)
    setError(null)
    setSuccess(null)
    setShowForm(true)
  }

  const save = async () => {
    if (!user) return
    if (!form.name.trim()) { setFormError('Skill name is required.'); return }
    if (!form.category.trim()) { setFormError('Category is required. Use the category names already relevant to your skills.'); return }
    if (!LEVELS.includes(form.current_level) || !LEVELS.includes(form.target_level)) {
      setFormError('Levels must be between 0 and 4.')
      return
    }
    if (form.current_level === 4 && !form.assessment_note.trim()) {
      setFormError('Level 4 requires a written justification of your independent explanation and troubleshooting.')
      return
    }
    let assessedAt: string | null = null
    if (form.last_assessed_at) {
      try { assessedAt = fromDateTimeLocal(form.last_assessed_at, timeZone) }
      catch (caught) { setFormError(caught instanceof Error ? caught.message : 'Enter a valid assessment date.'); return }
    }

    setFormError(null)
    setError(null)
    setSuccess(null)
    setSubmitting(true)
    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      description: form.description.trim() || null,
      current_level: form.current_level,
      target_level: form.target_level,
      assessment_note: form.assessment_note.trim() || null,
      last_assessed_at: assessedAt,
    }
    try {
      if (editing) await updateSkill(editing.id, payload)
      else await createSkill({ ...payload, user_id: user.id })
      const wasEditing = Boolean(editing)
      resetForm()
      await load()
      setSuccess(wasEditing ? 'Skill updated.' : 'Skill created.')
    } catch (err) {
      setError(messageFor(err, 'Unable to save the skill.'))
    } finally {
      setSubmitting(false)
    }
  }

  const remove = async (skill: Skill) => {
    const linkedCount = evidenceFor(skill.id).length
    const detail = linkedCount
      ? ` ${linkedCount} linked evidence record(s) will remain, but the database will clear their skill link.`
      : ''
    if (!confirm(`Delete “${skill.name}”?${detail} This cannot be undone.`)) return
    setDeletingId(skill.id)
    setError(null)
    setSuccess(null)
    try {
      await deleteSkill(skill.id)
      await load()
      setSuccess(linkedCount ? 'Skill deleted. Its evidence records were kept without the skill link.' : 'Skill deleted.')
    } catch (err) {
      const deleteError = messageFor(err, 'Unable to delete the skill.')
      await load()
      setError(current => current ? `${deleteError} Refresh also failed: ${current}` : deleteError)
    } finally {
      setDeletingId(null)
    }
  }

  const toggleExpanded = (id: string) => setExpanded(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400"><Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />Loading skills and evidence…</div>

  const inputClass = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500'
  const labelClass = 'mb-1 block text-xs font-medium text-slate-400'
  const evidenceCount = (skill: Skill) => evidenceFor(skill.id).length
  const withoutEvidence = skills.filter(skill => evidenceCount(skill) === 0).length
  const belowTarget = skills.filter(skill => skill.current_level < skill.target_level).length
  const withLabSupport = skills.filter(skill => hasLabEvidence(skill.id)).length

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Skill Tracker</h1>
          <p className="mt-1 text-sm text-slate-400">Self-assess capability and review its linked practical evidence.</p>
        </div>
        <button onClick={() => { resetForm(); setError(null); setSuccess(null); setShowForm(true) }} className="flex items-center rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white hover:bg-emerald-500"><Plus className="mr-1.5 h-4 w-4" />Add skill</button>
      </header>

      {error && <div role="alert" className="flex items-center rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle className="mr-2 h-4 w-4 shrink-0" /><span className="flex-1">{error}</span><button onClick={() => { setLoading(true); void load() }} className="ml-3 underline">Retry</button></div>}
      {success && <div role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</div>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Summary icon={<Award className="h-4 w-4 text-amber-400" />} label="Skills tracked" value={skills.length} />
        <Summary icon={<FileCheck2 className="h-4 w-4 text-blue-400" />} label="Without linked evidence" value={withoutEvidence} />
        <Summary icon={<FlaskConical className="h-4 w-4 text-purple-400" />} label="With lab-linked evidence" value={withLabSupport} />
        <Summary icon={<Target className="h-4 w-4 text-emerald-400" />} label="Below self-set target" value={belowTarget} />
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-400">
        Levels 0–4 are self-assessments, not verified mastery. Supporting evidence is counted separately. Lab or review context is shown only when an Evidence record links both that record and the skill.
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><input aria-label="Search skills" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search skills, categories, notes…" className={`${inputClass} pl-9`} /></label>
        <select aria-label="Filter skills by category" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)} className={`${inputClass} sm:w-56`}><option value="all">All categories</option>{categories.map(category => <option key={category} value={category}>{category}</option>)}</select>
      </div>

      {showForm && <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-center justify-between"><h2 className="font-semibold text-white">{editing ? 'Edit skill' : 'New skill'}</h2><button aria-label="Close form" onClick={resetForm} className="rounded p-1 text-slate-400 hover:text-white">×</button></div>
        {formError && <div role="alert" className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-200">{formError}</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Skill name *</span><input autoFocus maxLength={160} value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} className={inputClass} placeholder="e.g. Modbus TCP traffic analysis" /></label>
          <label><span className={labelClass}>Category *</span><input maxLength={100} list="skill-category-options" value={form.category} onChange={event => setForm(current => ({ ...current, category: event.target.value }))} className={inputClass} placeholder="Use or enter a category" /><datalist id="skill-category-options">{categories.map(category => <option key={category} value={category} />)}</datalist></label>
          <label><span className={labelClass}>Self-assessed current level</span><select value={form.current_level} onChange={event => setForm(current => ({ ...current, current_level: Number(event.target.value) as EvidenceLevel }))} className={inputClass}>{LEVELS.map(level => <option key={level} value={level}>Level {level} — {LEVEL_LABELS[level]}</option>)}</select></label>
          <label><span className={labelClass}>Target level</span><select value={form.target_level} onChange={event => setForm(current => ({ ...current, target_level: Number(event.target.value) as EvidenceLevel }))} className={inputClass}>{LEVELS.map(level => <option key={level} value={level}>Level {level} — {LEVEL_LABELS[level]}</option>)}</select></label>
          <label><span className={labelClass}>Assessment date</span><input type="datetime-local" value={form.last_assessed_at} onChange={event => setForm(current => ({ ...current, last_assessed_at: event.target.value }))} className={inputClass} /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Description</span><textarea maxLength={2000} rows={2} value={form.description} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} className={inputClass} /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Assessment note{form.current_level === 4 ? ' * (required for Level 4)' : ''}</span><textarea maxLength={4000} rows={3} value={form.assessment_note} onChange={event => setForm(current => ({ ...current, assessment_note: event.target.value }))} className={inputClass} placeholder="Describe what you can currently do and the basis for this self-assessment." /></label>
        </div>
        <p className="text-xs text-slate-500">Level 4 means you can independently explain technical decisions, limitations, and troubleshooting. Supporting evidence remains separate from this self-assessment.</p>
        <div className="flex justify-end gap-2"><button disabled={submitting} onClick={resetForm} className="rounded-lg px-3 py-2 text-sm text-slate-400 hover:text-white disabled:opacity-50">Cancel</button><button disabled={submitting || !form.name.trim() || !form.category.trim()} onClick={() => void save()} className="flex min-w-28 items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white hover:bg-emerald-500 disabled:opacity-50">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? 'Save changes' : 'Create skill'}</button></div>
      </section>}

      {!error && visibleSkills.length === 0 ? <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center"><Award className="mx-auto mb-3 h-10 w-10 text-slate-600" /><p className="text-sm text-slate-300">{skills.length ? 'No skills match your search or category.' : 'No skills recorded yet.'}</p><p className="mt-1 text-xs text-slate-500">{skills.length ? 'Try adjusting your filters.' : 'Add a skill to begin tracking your capability and evidence.'}</p></div> : (
        <div className="space-y-3">{visibleSkills.map(skill => {
          const linkedEvidence = evidenceFor(skill.id)
          const linkedLabs = [...new Set(linkedEvidence.map(item => item.lab_id).filter((id): id is string => Boolean(id)))]
            .map(id => labs.find(lab => lab.id === id)).filter((lab): lab is Lab => Boolean(lab))
          const linkedReviews = [...new Set(linkedEvidence.map(item => item.review_id).filter((id): id is string => Boolean(id)))]
            .map(id => reviews.find(review => review.id === id)).filter((review): review is Review => Boolean(review))
          const isExpanded = expanded.has(skill.id)
          return <article key={skill.id} className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold text-white">{skill.name}</h2><span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{skill.category}</span>{skill.current_level < skill.target_level && <span className="rounded bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">Below target</span>}</div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400"><span>Self-assessed: Level {skill.current_level} / 4 — {LEVEL_LABELS[skill.current_level]}</span><span>Target: Level {skill.target_level} / 4</span><span>Last assessed: {skill.last_assessed_at ? formatTimestamp(skill.last_assessed_at, timeZone) : 'Not recorded'}</span><span>Updated: {formatTimestamp(skill.updated_at, timeZone)}</span></div>
                {skill.description && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{skill.description}</p>}
                <div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="inline-flex items-center rounded bg-slate-800 px-2 py-1 text-slate-300"><FileCheck2 className="mr-1.5 h-3.5 w-3.5" />{linkedEvidence.length} linked evidence</span><span className={`inline-flex items-center rounded px-2 py-1 ${linkedLabs.length ? 'bg-purple-500/10 text-purple-300' : 'bg-slate-800 text-slate-400'}`}><FlaskConical className="mr-1.5 h-3.5 w-3.5" />{linkedLabs.length} lab-linked</span><span className="inline-flex items-center rounded bg-slate-800 px-2 py-1 text-slate-300"><ClipboardCheck className="mr-1.5 h-3.5 w-3.5" />{linkedReviews.length} review-linked</span>{!linkedLabs.length && <span className="text-amber-300">No practical evidence linked through a lab.</span>}</div>
              </div>
              <div className="flex shrink-0 gap-1"><button aria-label={`Edit ${skill.name}`} onClick={() => beginEdit(skill)} className="rounded p-2 text-slate-400 hover:bg-slate-800 hover:text-white"><Pencil className="h-4 w-4" /></button><button aria-label={`Delete ${skill.name}`} disabled={deletingId === skill.id} onClick={() => void remove(skill)} className="rounded p-2 text-slate-400 hover:bg-slate-800 hover:text-red-400 disabled:opacity-50">{deletingId === skill.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}</button></div>
            </div>
            {(skill.assessment_note || linkedEvidence.length > 0) && <button aria-expanded={isExpanded} onClick={() => toggleExpanded(skill.id)} className="mt-3 text-xs text-emerald-400 hover:text-emerald-300">{isExpanded ? 'Hide assessment and supporting records' : 'View assessment and supporting records'}</button>}
            {isExpanded && <div className="mt-3 grid gap-4 border-t border-slate-800 pt-3 sm:grid-cols-2">
              {skill.assessment_note && <div className="sm:col-span-2"><h3 className="text-xs font-medium text-slate-400">Self-assessment note</h3><p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{skill.assessment_note}</p></div>}
              <div><h3 className="text-xs font-medium text-slate-400">Evidence linked to this skill</h3>{linkedEvidence.length ? <ul className="mt-2 space-y-1">{linkedEvidence.map(item => <li key={item.id} className="text-sm"><Link to="/evidence" className="text-emerald-400 hover:underline">{item.file_name}</Link><span className="ml-2 text-xs text-slate-500">{formatTimestamp(item.created_at, timeZone)}</span></li>)}</ul> : <p className="mt-1 text-sm text-amber-300">No supporting evidence linked.</p>}</div>
              <div className="space-y-3"><div><h3 className="text-xs font-medium text-slate-400">Labs linked through evidence</h3>{linkedLabs.length ? <ul className="mt-2 space-y-1">{linkedLabs.map(lab => <li key={lab.id} className="text-sm"><Link to="/labs" className="text-purple-300 hover:underline">{lab.title}</Link><span className="ml-2 text-xs text-slate-500">{formatDateOnly(lab.lab_date)}</span></li>)}</ul> : <p className="mt-1 text-sm text-slate-500">No lab-linked evidence for this skill.</p>}</div><div><h3 className="text-xs font-medium text-slate-400">Reviews linked through evidence</h3>{linkedReviews.length ? <ul className="mt-2 space-y-1">{linkedReviews.map(review => <li key={review.id} className="text-sm"><Link to="/reviews" className="text-cyan-300 hover:underline">{review.title}</Link><span className="ml-2 text-xs text-slate-500">{formatTimestamp(review.reviewed_at, timeZone)}</span></li>)}</ul> : <p className="mt-1 text-sm text-slate-500">No review-linked evidence for this skill.</p>}</div></div>
            </div>}
          </article>
        })}</div>
      )}
    </div>
  )
}

function Summary({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return <div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center justify-between text-xs font-medium text-slate-400"><span>{label}</span>{icon}</div><div className="mt-2 text-xl font-semibold text-white">{value}</div></div>
}
