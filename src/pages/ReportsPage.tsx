import React, { useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertCircle, Award, BookOpen, ClipboardCheck, Download,
  FileCheck2, FlaskConical, Loader2, TrendingUp,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import {
  getDateKeyForReport, getReportWeekStart, loadReports,
} from '../services/reports'
import type { ReportRange, ReportsData } from '../services/reports'

type Granularity = 'weekly' | 'monthly'
type ChartPoint = { label: string; value: number; detail: string }

const rangeOptions: { value: ReportRange; label: string }[] = [
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'last_90_days', label: 'Last 90 days' },
  { value: 'custom', label: 'Custom range' },
]
const levelNames = ['Level 0', 'Level 1', 'Level 2', 'Level 3', 'Level 4']
const formatNumber = (value: number, decimals = 0) => new Intl.NumberFormat(undefined, { maximumFractionDigits: decimals }).format(value)
const formatDateKey = (value: string) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('vi-VN', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)))
}
const quoteCsv = (value: unknown) => {
  let text = String(value ?? '')
  if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

function makeBuckets(data: ReportsData, granularity: Granularity): Map<string, { label: string; detail: string }> {
  const buckets = new Map<string, { label: string; detail: string }>()
  const [year, month, day] = data.startDate.split('-').map(Number)
  const end = new Date(`${data.endDate}T00:00:00Z`)
  for (let dayIndex = new Date(Date.UTC(year, month - 1, day)); dayIndex <= end; dayIndex.setUTCDate(dayIndex.getUTCDate() + 1)) {
    const dateKey = `${dayIndex.getUTCFullYear()}-${String(dayIndex.getUTCMonth() + 1).padStart(2, '0')}-${String(dayIndex.getUTCDate()).padStart(2, '0')}`
    const key = granularity === 'weekly' ? getReportWeekStart(dateKey) : dateKey.slice(0, 7)
    if (!buckets.has(key)) {
      if (granularity === 'weekly') {
        buckets.set(key, { label: formatDateKey(key), detail: `Week of ${formatDateKey(key)}` })
      } else {
        const [bucketYear, bucketMonth] = key.split('-').map(Number)
        const label = new Intl.DateTimeFormat('vi-VN', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(bucketYear, bucketMonth - 1, 1)))
        buckets.set(key, { label, detail: label })
      }
    }
  }
  return buckets
}

function bucketKey(date: string, timeZone: string, granularity: Granularity): string {
  // PostgreSQL DATE values have no timezone; only convert timestamp columns.
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getDateKeyForReport(date, timeZone)
  return granularity === 'weekly' ? getReportWeekStart(dateKey) : dateKey.slice(0, 7)
}

function makeSeries<T>(
  data: ReportsData,
  rows: T[],
  granularity: Granularity,
  dateOf: (row: T) => string,
  valueOf: (row: T) => number
): ChartPoint[] {
  const buckets = makeBuckets(data, granularity)
  const totals = new Map<string, number>()
  for (const row of rows) {
    const key = bucketKey(dateOf(row), data.timezone, granularity)
    if (buckets.has(key)) totals.set(key, (totals.get(key) ?? 0) + valueOf(row))
  }
  return [...buckets.entries()].map(([key, bucket]) => ({
    label: bucket.label,
    detail: `${bucket.detail}: ${formatNumber(totals.get(key) ?? 0, 1)}`,
    value: totals.get(key) ?? 0,
  }))
}

export const ReportsPage: React.FC = () => {
  const { user } = useAuth()
  const [range, setRange] = useState<ReportRange>('last_30_days')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [granularity, setGranularity] = useState<Granularity>('weekly')
  const [data, setData] = useState<ReportsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    if (!user) {
      setError('Sign in to view your reports.')
      setLoading(false)
      return
    }
    if (range === 'custom' && (!customStart || !customEnd || customStart > customEnd)) {
      setData(null)
      setError(customStart && customEnd ? 'The start date must be on or before the end date.' : 'Choose both dates for the custom range.')
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError(null)
    setSuccess(null)
    loadReports(user.id, range, customStart, customEnd)
      .then(result => { if (active) setData(result) })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Unable to load report data.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [user, range, customStart, customEnd, retryKey])

  const summary = useMemo(() => {
    if (!data) return null
    const minutes = data.sessions.reduce((sum, session) => sum + Math.max(0, session.duration_minutes), 0)
    const zeroDuration = data.sessions.filter(session => session.duration_minutes === 0).length
    const completedLabs = data.labs.filter(lab => lab.status === 'completed' || lab.status === 'verified').length
    const incompleteLabs = data.labs.length - completedLabs
    const scoredReviews = data.reviews.filter(review => review.score !== null && review.max_score !== null && review.max_score > 0 && review.score >= 0)
    const scoreTotal = scoredReviews.reduce((sum, review) => sum + (review.score ?? 0), 0)
    const maxTotal = scoredReviews.reduce((sum, review) => sum + (review.max_score ?? 0), 0)
    const skillEvidenceCounts = new Map<string, number>()
    const skillLabCounts = new Map<string, number>()
    for (const link of data.skillEvidence) {
      if (!link.skill_id) continue
      skillEvidenceCounts.set(link.skill_id, (skillEvidenceCounts.get(link.skill_id) ?? 0) + 1)
      if (link.lab_id) skillLabCounts.set(link.skill_id, (skillLabCounts.get(link.skill_id) ?? 0) + 1)
    }
    const withEvidence = data.skills.filter(skill => (skillEvidenceCounts.get(skill.id) ?? 0) > 0).length
    const levels = [0, 1, 2, 3, 4].map(level => data.skills.filter(skill => skill.current_level === level).length)
    const belowTarget = data.skills.filter(skill => skill.current_level < skill.target_level).length
    const coverage = data.skills.map(skill => ({
      id: skill.id,
      name: skill.name,
      category: skill.category,
      current: skill.current_level,
      target: skill.target_level,
      evidenceCount: skillEvidenceCounts.get(skill.id) ?? 0,
      labEvidenceCount: skillLabCounts.get(skill.id) ?? 0,
    })).sort((a, b) => a.evidenceCount - b.evidenceCount || a.name.localeCompare(b.name))
    const averageScore = maxTotal > 0 ? (scoreTotal / maxTotal) * 100 : null
    return { minutes, zeroDuration, completedLabs, incompleteLabs, scoredReviews, averageScore, withEvidence, levels, belowTarget, coverage }
  }, [data])

  const timeSeries = useMemo(() => data ? makeSeries(data, data.sessions, granularity, row => row.studied_at, row => Math.max(0, row.duration_minutes) / 60) : [], [data, granularity])
  const sessionSeries = useMemo(() => data ? makeSeries(data, data.sessions, granularity, row => row.studied_at, () => 1) : [], [data, granularity])
  const labSeries = useMemo(() => data ? makeSeries(data, data.labs, granularity, row => row.lab_date, () => 1) : [], [data, granularity])
  const reviewSeries = useMemo(() => data ? makeSeries(data, data.reviews, granularity, row => row.reviewed_at, () => 1) : [], [data, granularity])
  const weekdaySeries = useMemo(() => {
    if (!data) return []
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const counts = names.map(() => 0)
    for (const session of data.sessions) {
      const [year, month, day] = getDateKeyForReport(session.studied_at, data.timezone).split('-').map(Number)
      counts[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] += 1
    }
    return names.map((label, index) => ({ label, value: counts[index], detail: `${label}: ${counts[index]} session(s)` }))
  }, [data])

  const exportCsv = () => {
    if (!data || !summary) return
    const rows: unknown[][] = [
      ['OT Learning Tracker — Reports & Analytics'],
      ['Date range', data.startDate, data.endDate],
      ['Timezone', data.timezone],
      ['Skill rows are a current snapshot and are not date-filtered.'],
      [],
      ['Record type', 'Title / file', 'Recorded date', 'Status', 'Duration minutes', 'Score', 'Maximum score', 'MIME type', 'File size bytes', 'Skill category', 'Self-assessed level', 'Target level', 'Linked evidence records'],
      ...data.sessions.map(row => ['Study session', row.title, row.studied_at, '', row.duration_minutes, '', '', '', '', '', row.evidence_level, '', '']),
      ...data.labs.map(row => ['Lab', row.title, row.lab_date, row.status, '', '', '', '', '', '', '', '', '']),
      ...data.reviews.map(row => ['Review', row.title, row.reviewed_at, '', '', row.score, row.max_score, '', '', '', '', '', '']),
      ...data.evidence.map(row => ['Evidence', row.file_name, row.created_at, '', '', '', '', row.mime_type, row.file_size, '', '', '', '']),
      ...summary.coverage.map(row => ['Skill snapshot', row.name, '', '', '', '', '', '', '', row.category, row.current, row.target, row.evidenceCount]),
    ]
    const csv = `\uFEFF${rows.map(row => row.map(quoteCsv).join(',')).join('\r\n')}`
    const objectUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = `ot-learning-report-${data.startDate}-to-${data.endDate}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    setSuccess('Filtered report exported as CSV. Skill rows represent the current snapshot.')
    setError(null)
  }

  if (loading) return <div className="flex items-center justify-center py-20 text-slate-400"><Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />Loading reports…</div>

  const inputClass = 'rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100'
  const recordedRange = data ? `${data.startDate} – ${data.endDate} (${data.timezone})` : ''

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-white">Reports & Analytics</h1><p className="mt-1 text-sm text-slate-400">A factual view of recorded learning, practical work, and supporting evidence.</p></div>
        <button onClick={exportCsv} disabled={!data || !summary} className="flex items-center rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50"><Download className="mr-2 h-4 w-4" />Export CSV</button>
      </header>

      <section className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <label className="flex flex-col gap-1 text-xs text-slate-400">Date range<select value={range} onChange={event => setRange(event.target.value as ReportRange)} className={inputClass}>{rangeOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        {range === 'custom' && <><label className="flex flex-col gap-1 text-xs text-slate-400">Start date<input type="date" value={customStart} onChange={event => setCustomStart(event.target.value)} className={inputClass} /></label><label className="flex flex-col gap-1 text-xs text-slate-400">End date<input type="date" value={customEnd} onChange={event => setCustomEnd(event.target.value)} className={inputClass} /></label></>}
        <label className="flex flex-col gap-1 text-xs text-slate-400">Activity buckets<select value={granularity} onChange={event => setGranularity(event.target.value as Granularity)} className={inputClass}><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
        {data && <span className="pb-2 text-xs text-slate-500">Showing {recordedRange}</span>}
      </section>

      {error && <div role="alert" className="flex items-center rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle className="mr-2 h-4 w-4 shrink-0" /><span className="flex-1">{error}</span><button onClick={() => setRetryKey(key => key + 1)} className="ml-3 underline">Retry</button></div>}
      {success && <div role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</div>}

      {data && summary && <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard icon={<TrendingUp className="h-4 w-4 text-emerald-400" />} label="Recorded study time" value={`${formatNumber(summary.minutes / 60, 1)} h`} detail={`Sum of ${data.sessions.length} sessions in range`} />
          <MetricCard icon={<BookOpen className="h-4 w-4 text-blue-400" />} label="Journal sessions" value={formatNumber(data.sessions.length)} detail={`${summary.zeroDuration} session(s) have 0 recorded minutes`} />
          <MetricCard icon={<FlaskConical className="h-4 w-4 text-purple-400" />} label="Completed labs" value={formatNumber(summary.completedLabs)} detail={`${summary.incompleteLabs} planned or in-progress`} />
          <MetricCard icon={<ClipboardCheck className="h-4 w-4 text-cyan-400" />} label="Reviews" value={formatNumber(data.reviews.length)} detail={summary.averageScore === null ? 'No valid score/max pairs in range' : `${formatNumber(summary.averageScore, 1)}% weighted score for ${summary.scoredReviews.length} scored review(s)`} />
          <MetricCard icon={<FileCheck2 className="h-4 w-4 text-orange-400" />} label="Evidence records" value={formatNumber(data.evidence.length)} detail={`${data.evidence.filter(item => item.lab_id !== null).length} linked to labs in range`} />
          <MetricCard icon={<Award className="h-4 w-4 text-amber-400" />} label="Skills tracked" value={formatNumber(data.skills.length)} detail="Current snapshot; not date-filtered" />
          <MetricCard icon={<FileCheck2 className="h-4 w-4 text-blue-400" />} label="Skills with evidence" value={`${summary.withEvidence} / ${data.skills.length}`} detail={`${data.skills.length - summary.withEvidence} have no linked evidence`} />
          <MetricCard icon={<Activity className="h-4 w-4 text-amber-400" />} label="Self-assessed skills below target" value={formatNumber(summary.belowTarget)} detail="Current self-assessment compared with each saved target" />
        </div>

        <section className="grid gap-4 lg:grid-cols-2">
          <ChartPanel title="Recorded study time over time" subtitle={`Hours from study_sessions.duration_minutes · ${granularity}`}>
            <BarChart points={timeSeries} color="bg-emerald-500" emptyText={data.sessions.length ? 'Sessions are recorded, but no non-zero duration is stored for this range.' : 'No study sessions in this date range.'} />
          </ChartPanel>
          <ChartPanel title="Journal activity over time" subtitle={`Study-session records by studied_at · ${granularity}`}>
            <BarChart points={sessionSeries} color="bg-blue-500" emptyText="No study sessions in this date range." />
          </ChartPanel>
          <ChartPanel title="Journal sessions by weekday" subtitle={`Based on studied_at in ${data.timezone}`}>
            <BarChart points={weekdaySeries} color="bg-blue-500" emptyText="No study sessions in this date range." />
          </ChartPanel>
          <ChartPanel title="Lab activity over time" subtitle={`Lab records by lab_date · ${granularity}`}>
            <BarChart points={labSeries} color="bg-purple-500" emptyText="No labs in this date range." />
            <p className="mt-2 text-xs text-slate-500">Completed includes the schema statuses completed and verified. Incomplete includes planned and in_progress.</p>
          </ChartPanel>
          <ChartPanel title="Review activity over time" subtitle={`Review records by reviewed_at · ${granularity}`}>
            <BarChart points={reviewSeries} color="bg-cyan-500" emptyText="No reviews in this date range." />
            <p className="mt-2 text-xs text-slate-500">Score summary uses reviews with a non-negative score and a positive max_score; it is a weighted recorded score ratio.</p>
          </ChartPanel>
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <ChartPanel title="Current self-assessed skill levels" subtitle="Snapshot of skills.current_level; not independently verified">
            <BarChart points={summary.levels.map((value, index) => ({ label: `L${index}`, value, detail: `${levelNames[index]}: ${value} skill(s)` }))} color="bg-amber-500" emptyText="No skills recorded." />
          </ChartPanel>
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
            <h2 className="font-semibold text-white">Evidence coverage by skill</h2><p className="mt-1 text-xs text-slate-500">All-time Evidence rows directly linked through evidence.skill_id.</p>
            {summary.coverage.length === 0 ? <p className="mt-6 text-center text-sm text-slate-500">No skills to report.</p> : <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">{summary.coverage.map(skill => <div key={skill.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2 text-sm"><div className="min-w-0"><p className="truncate font-medium text-slate-200">{skill.name}</p><p className="text-xs text-slate-500">{skill.category} · self-assessed L{skill.current} / target L{skill.target}</p></div><div className="shrink-0 text-right text-xs"><p className={skill.evidenceCount ? 'text-emerald-300' : 'text-amber-300'}>{skill.evidenceCount} evidence</p><p className="text-slate-500">{skill.labEvidenceCount} lab-linked</p></div></div>)}</div>}
          </section>
        </section>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs leading-relaxed text-slate-400">
          Metrics count each source record once within its own category; linked records are not added together as a single total. Study time sums stored duration values only. A zero-minute session may reflect the schema default or a deliberately recorded zero, so it is reported separately and is not treated as proof of no learning. Skills are a current snapshot; the schema has no skill-level history.
        </div>
      </>}
    </div>
  )
}

function MetricCard({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return <article className="rounded-xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center justify-between gap-2"><h2 className="text-xs font-medium text-slate-400">{label}</h2>{icon}</div><p className="mt-2 text-2xl font-semibold text-white">{value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></article>
}

function ChartPanel({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5"><h2 className="font-semibold text-white">{title}</h2><p className="mt-1 text-xs text-slate-500">{subtitle}</p><div className="mt-4">{children}</div></section>
}

function BarChart({ points, color, emptyText }: { points: ChartPoint[]; color: string; emptyText: string }) {
  if (!points.length || points.every(point => point.value === 0)) return <div className="flex h-40 items-center justify-center rounded-lg bg-slate-950/60 text-center text-sm text-slate-500">{emptyText}</div>
  const maximum = Math.max(...points.map(point => point.value), 1)
  return <div className="overflow-x-auto"><div className="grid min-w-max grid-flow-col auto-cols-[minmax(3.25rem,1fr)] items-end gap-2">
    {points.map(point => <div key={`${point.label}-${point.detail}`} title={point.detail} className="flex h-40 flex-col items-center justify-end gap-1">
      <span className="text-[10px] tabular-nums text-slate-400">{point.value ? formatNumber(point.value, point.value < 10 ? 1 : 0) : ''}</span>
      <div className="flex h-28 w-full items-end rounded-t bg-slate-950"><div className={`w-full rounded-t ${color}`} style={{ height: point.value ? `${Math.max(3, (point.value / maximum) * 100)}%` : '0%' }} /></div>
      <span className="max-w-full truncate text-[10px] text-slate-500">{point.label}</span>
    </div>)}
  </div></div>
}
