import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle, CalendarClock, ClipboardCheck, Loader2, Pencil, Plus, Search, Trash2,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useProfileSettings } from '../contexts/ProfileSettingsContext'
import { dateKeyInTimeZone, formatDateOnly, formatTimestamp, fromDateTimeLocal, toDateTimeLocal } from '../lib/dateTime'
import { supabase } from '../lib/supabase'
import { createReview, deleteReview, getReviews, updateReview } from '../services/reviews'
import type { Review } from '../types/database'

type PhaseOption = { id: string; title: string; phase_order: number }
type WeekOption = { id: string; phase_id: string; title: string; week_number: number }
type ReviewForm = {
  title: string; reviewed_at: string; phase_id: string; week_id: string
  score: string; max_score: string; weak_areas: string; reflection: string; next_review_at: string
}
type ReviewFilter = 'all' | 'due' | 'scheduled'

const emptyForm = (timeZone: string): ReviewForm => ({
  title: '', reviewed_at: toDateTimeLocal(new Date().toISOString(), timeZone), phase_id: '', week_id: '', score: '', max_score: '',
  weak_areas: '', reflection: '', next_review_at: '',
})
const messageFor = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

export const ReviewsPage: React.FC = () => {
  const { user } = useAuth()
  const { profile } = useProfileSettings()
  const timeZone = profile?.timezone || 'Asia/Ho_Chi_Minh'
  const [reviews, setReviews] = useState<Review[]>([])
  const [phases, setPhases] = useState<PhaseOption[]>([])
  const [weeks, setWeeks] = useState<WeekOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<ReviewFilter>('all')
  const [form, setForm] = useState<ReviewForm>(() => emptyForm(timeZone))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!user) {
      setError('Sign in to view your reviews.')
      setLoading(false)
      return
    }
    setError(null)
    try {
      const [reviewRows, phaseResult, weekResult] = await Promise.all([
        getReviews(user.id),
        supabase.from('phases').select('id, title, phase_order').eq('user_id', user.id).order('phase_order'),
        supabase.from('weeks').select('id, phase_id, title, week_number').eq('user_id', user.id).order('week_number'),
      ])
      if (phaseResult.error) throw phaseResult.error
      if (weekResult.error) throw weekResult.error
      setReviews(reviewRows)
      setPhases(phaseResult.data ?? [])
      setWeeks(weekResult.data ?? [])
    } catch (err) {
      setError(messageFor(err, 'Unable to load reviews.'))
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!showForm && !editingId) setForm(emptyForm(timeZone))
  }, [timeZone, showForm, editingId])

  const visibleReviews = useMemo(() => {
    const term = search.trim().toLowerCase()
    const today = dateKeyInTimeZone(new Date(), timeZone)
    return reviews.filter(review => {
      const matchesSearch = !term || [review.title, review.weak_areas, review.reflection]
        .some(value => value?.toLowerCase().includes(term))
      const isDue = Boolean(review.next_review_at && review.next_review_at <= today)
      return matchesSearch && (filter === 'all' || (filter === 'due' ? isDue : Boolean(review.next_review_at && !isDue)))
    })
  }, [reviews, search, filter, timeZone])

  const resetForm = () => {
    setForm(emptyForm(timeZone))
    setEditingId(null)
    setShowForm(false)
  }

  const beginEdit = (review: Review) => {
    setEditingId(review.id)
    setForm({
      title: review.title, reviewed_at: toDateTimeLocal(review.reviewed_at, timeZone),
      phase_id: review.phase_id ?? '', week_id: review.week_id ?? '',
      score: review.score == null ? '' : String(review.score),
      max_score: review.max_score == null ? '' : String(review.max_score),
      weak_areas: review.weak_areas ?? '', reflection: review.reflection ?? '',
      next_review_at: review.next_review_at ?? '',
    })
    setError(null)
    setSuccess(null)
    setShowForm(true)
  }

  const save = async () => {
    if (!user) return
    if (!form.title.trim()) { setError('A review title is required.'); return }
    let reviewedAt: string
    try { reviewedAt = fromDateTimeLocal(form.reviewed_at, timeZone) }
    catch (caught) { setError(messageFor(caught, 'Enter a valid review date and time.')); return }
    const score = form.score.trim() ? Number(form.score) : null
    const maxScore = form.max_score.trim() ? Number(form.max_score) : null
    if (score !== null && (!Number.isFinite(score) || score < 0)) { setError('Score must be zero or greater.'); return }
    if (maxScore !== null && (!Number.isFinite(maxScore) || maxScore <= 0)) { setError('Maximum score must be greater than zero.'); return }
    if (score !== null && maxScore !== null && score > maxScore) { setError('Score cannot exceed the maximum score.'); return }
    if (form.next_review_at && Number.isNaN(Date.parse(form.next_review_at))) { setError('Enter a valid next review date.'); return }
    if (form.week_id && !form.phase_id) { setError('Choose a phase before linking a week.'); return }
    if (form.week_id && !weeks.some(week => week.id === form.week_id && week.phase_id === form.phase_id)) {
      setError('The selected week does not belong to the selected phase.')
      return
    }
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    const payload = {
      title: form.title.trim(), reviewed_at: reviewedAt,
      phase_id: form.phase_id || null, week_id: form.week_id || null,
      score, max_score: maxScore, weak_areas: form.weak_areas.trim() || null,
      reflection: form.reflection.trim() || null, next_review_at: form.next_review_at || null,
    }
    try {
      if (editingId) await updateReview(editingId, payload)
      else await createReview({ ...payload, user_id: user.id })
      const wasEditing = Boolean(editingId)
      resetForm()
      await load()
      setSuccess(wasEditing ? 'Review updated.' : 'Review created.')
    } catch (err) {
      setError(messageFor(err, 'Unable to save the review.'))
    } finally {
      setSubmitting(false)
    }
  }

  const remove = async (review: Review) => {
    if (!confirm(`Delete “${review.title}”? This cannot be undone.`)) return
    setDeletingId(review.id)
    setError(null)
    setSuccess(null)
    try {
      await deleteReview(review.id)
      await load()
      setSuccess('Review deleted.')
    } catch (err) {
      setError(messageFor(err, 'Unable to delete the review.'))
    } finally {
      setDeletingId(null)
    }
  }

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400"><Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />Loading reviews…</div>

  const inputClass = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500'
  const labelClass = 'mb-1 block text-xs font-medium text-slate-400'
  const filteredWeeks = form.phase_id ? weeks.filter(week => week.phase_id === form.phase_id) : []

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-white">Learning Reviews</h1><p className="mt-1 text-sm text-slate-400">Track scores, weak areas, reflections, and the next review date.</p></div>
        <button onClick={() => { resetForm(); setError(null); setSuccess(null); setShowForm(true) }} className="flex items-center rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white hover:bg-emerald-500"><Plus className="mr-1.5 h-4 w-4" />New review</button>
      </div>

      {error && <div role="alert" className="flex items-center rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle className="mr-2 h-4 w-4 shrink-0" /><span className="flex-1">{error}</span><button onClick={() => { setLoading(true); void load() }} className="ml-3 underline">Retry</button></div>}
      {success && <div role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</div>}

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><input aria-label="Search reviews" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search titles, weak areas, reflections…" className={`${inputClass} pl-9`} /></label>
        <select aria-label="Filter reviews by schedule" value={filter} onChange={e => setFilter(e.target.value as ReviewFilter)} className={`${inputClass} sm:w-52`}><option value="all">All reviews</option><option value="due">Due or overdue</option><option value="scheduled">Scheduled for later</option></select>
      </div>

      {showForm && <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="font-semibold text-white">{editingId ? 'Edit review' : 'New review'}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Title *</span><input autoFocus value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} className={inputClass} maxLength={200} /></label>
          <label><span className={labelClass}>Reviewed at *</span><input type="datetime-local" value={form.reviewed_at} onChange={e => setForm(f => ({ ...f, reviewed_at: e.target.value }))} className={inputClass} /></label>
          <label><span className={labelClass}>Phase</span><select value={form.phase_id} onChange={e => setForm(f => ({ ...f, phase_id: e.target.value, week_id: '' }))} className={inputClass}><option value="">No phase</option>{phases.map(phase => <option key={phase.id} value={phase.id}>{phase.phase_order}. {phase.title}</option>)}</select></label>
          <label><span className={labelClass}>Week</span><select value={form.week_id} disabled={!form.phase_id} onChange={e => setForm(f => ({ ...f, week_id: e.target.value }))} className={inputClass}><option value="">No week</option>{filteredWeeks.map(week => <option key={week.id} value={week.id}>Week {week.week_number}: {week.title}</option>)}</select></label>
          <label><span className={labelClass}>Score</span><input type="number" min="0" step="any" value={form.score} onChange={e => setForm(f => ({ ...f, score: e.target.value }))} className={inputClass} /></label>
          <label><span className={labelClass}>Maximum score</span><input type="number" min="0.01" step="any" value={form.max_score} onChange={e => setForm(f => ({ ...f, max_score: e.target.value }))} className={inputClass} /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Next review date</span><input type="date" value={form.next_review_at} onChange={e => setForm(f => ({ ...f, next_review_at: e.target.value }))} className={inputClass} /></label>
        </div>
        <label className="block"><span className={labelClass}>Weak areas</span><textarea value={form.weak_areas} onChange={e => setForm(f => ({ ...f, weak_areas: e.target.value }))} rows={3} className={inputClass} /></label>
        <label className="block"><span className={labelClass}>Reflection</span><textarea value={form.reflection} onChange={e => setForm(f => ({ ...f, reflection: e.target.value }))} rows={4} className={inputClass} /></label>
        <div className="flex justify-end gap-2"><button onClick={resetForm} className="rounded-lg px-3 py-2 text-sm text-slate-400 hover:text-white">Cancel</button><button onClick={() => void save()} disabled={submitting || !form.title.trim()} className="flex min-w-24 items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white hover:bg-emerald-500 disabled:opacity-50">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? 'Save changes' : 'Create review'}</button></div>
      </section>}

      {!error && visibleReviews.length === 0 ? <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center"><ClipboardCheck className="mx-auto mb-3 h-10 w-10 text-slate-600" /><p className="text-sm text-slate-300">{reviews.length ? 'No reviews match your search or schedule filter.' : 'No reviews recorded yet.'}</p><p className="mt-1 text-xs text-slate-500">{reviews.length ? 'Try changing the filters.' : 'Create a review to record your assessment and weak areas.'}</p></div> : (
        <div className="space-y-3">{visibleReviews.map(review => <article key={review.id} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="font-semibold text-white">{review.title}</h2><p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500"><span>{formatTimestamp(review.reviewed_at, timeZone, true)}</span>{review.score !== null && <span>Score: {review.score}{review.max_score !== null ? ` / ${review.max_score}` : ''}</span>}{review.next_review_at && <span className="flex items-center"><CalendarClock className="mr-1 h-3 w-3" />Next: {formatDateOnly(review.next_review_at)}</span>}</p></div><div className="flex gap-1"><button aria-label={`Edit ${review.title}`} onClick={() => beginEdit(review)} className="rounded p-2 text-slate-400 hover:bg-slate-800 hover:text-white"><Pencil className="h-4 w-4" /></button><button aria-label={`Delete ${review.title}`} disabled={deletingId === review.id} onClick={() => void remove(review)} className="rounded p-2 text-slate-400 hover:bg-slate-800 hover:text-red-400 disabled:opacity-50">{deletingId === review.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}</button></div></div>
          {(review.weak_areas || review.reflection) && <div className="mt-3 grid gap-3 border-t border-slate-800 pt-3 sm:grid-cols-2">{review.weak_areas && <div><h3 className="text-xs font-medium text-amber-400">Weak areas</h3><p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{review.weak_areas}</p></div>}{review.reflection && <div><h3 className="text-xs font-medium text-slate-500">Reflection</h3><p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{review.reflection}</p></div>}</div>}
        </article>)}</div>
      )}
    </div>
  )
}
