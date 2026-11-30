import React, { useEffect, useState, useCallback } from 'react'
import {
  CalendarDays, Plus, Loader2, AlertCircle, Pencil, Trash2, Clock
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useProfileSettings } from '../contexts/ProfileSettingsContext'
import { dateKeyInTimeZone, formatDateOnly, formatTime, fromDateTimeLocal, toDateTimeLocal } from '../lib/dateTime'
import type { StudySession, Phase, Week, EvidenceLevel } from '../types/database'
import { getStudySessions, createStudySession, updateStudySession, deleteStudySession } from '../services/studySessions'
import { supabase } from '../lib/supabase'

const EVIDENCE_LEVELS: { value: EvidenceLevel; label: string }[] = [
  { value: 0, label: 'L0 — Kế hoạch' },
  { value: 1, label: 'L1 — Ghi chép' },
  { value: 2, label: 'L2 — Thực hành' },
  { value: 3, label: 'L3 — Xác minh' },
  { value: 4, label: 'L4 — Giải trình' },
]

export const StudyPlannerPage: React.FC = () => {
  const { user } = useAuth()
  const { profile } = useProfileSettings()
  const timeZone = profile?.timezone || 'Asia/Ho_Chi_Minh'
  const [sessions, setSessions] = useState<StudySession[]>([])
  const [phases, setPhases] = useState<Phase[]>([])
  const [weeks, setWeeks] = useState<Week[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [form, setForm] = useState({
    title: '', studied_at: toDateTimeLocal(new Date().toISOString(), timeZone), duration_minutes: 30,
    phase_id: '', week_id: '', learning_item_id: '',
    what_learned: '', blockers: '', next_action: '', evidence_level: 0 as EvidenceLevel,
  })

  const load = useCallback(async () => {
    if (!user) return
    setError(null)
    try {
      const [sessionsData, phasesData, weeksData] = await Promise.all([
        getStudySessions(user.id),
        supabase.from('phases').select('*').eq('user_id', user.id).order('phase_order'),
        supabase.from('weeks').select('*').eq('user_id', user.id).order('week_number'),
      ])
      if (phasesData.error) throw phasesData.error
      if (weeksData.error) throw weeksData.error
      setSessions(sessionsData)
      setPhases(phasesData.data ?? [])
      setWeeks(weeksData.data ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải dữ liệu')
    }
    setLoading(false)
  }, [user])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!showForm && !editId) setForm(current => ({ ...current, studied_at: toDateTimeLocal(new Date().toISOString(), timeZone) }))
  }, [timeZone, showForm, editId])

  const resetForm = () => {
    setForm({ title: '', studied_at: toDateTimeLocal(new Date().toISOString(), timeZone), duration_minutes: 30, phase_id: '', week_id: '', learning_item_id: '', what_learned: '', blockers: '', next_action: '', evidence_level: 0 })
    setShowForm(false); setEditId(null)
  }

  const handleSave = async () => {
    if (!user || !form.title.trim()) return
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      const payload = {
        title: form.title.trim(),
        studied_at: fromDateTimeLocal(form.studied_at, timeZone),
        duration_minutes: form.duration_minutes,
        phase_id: form.phase_id || null,
        week_id: form.week_id || null,
        learning_item_id: form.learning_item_id || null,
        what_learned: form.what_learned || null,
        blockers: form.blockers || null,
        next_action: form.next_action || null,
        evidence_level: form.evidence_level,
      }
      if (editId) {
        await updateStudySession(editId, payload)
      } else {
        await createStudySession({ ...payload, user_id: user.id })
      }
      resetForm()
      await load()
      setSuccess(editId ? 'Đã cập nhật buổi học.' : 'Đã lưu buổi học.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu buổi học. Vui lòng thử lại.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Xóa buổi học này?')) return
    setError(null)
    setSuccess(null)
    try {
      await deleteStudySession(id)
      await load()
      setSuccess('Đã xóa buổi học.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa buổi học. Vui lòng thử lại.')
    }
  }

  const startEdit = (s: StudySession) => {
    setEditId(s.id)
    setForm({
      title: s.title,
      studied_at: toDateTimeLocal(s.studied_at, timeZone),
      duration_minutes: s.duration_minutes,
      phase_id: s.phase_id || '',
      week_id: s.week_id || '',
      learning_item_id: s.learning_item_id || '',
      what_learned: s.what_learned || '',
      blockers: s.blockers || '',
      next_action: s.next_action || '',
      evidence_level: s.evidence_level,
    })
    setShowForm(true)
  }

  // Filter weeks by selected phase
  const filteredWeeks = form.phase_id ? weeks.filter(w => w.phase_id === form.phase_id) : weeks

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-emerald-400 mr-2" /><span className="text-slate-400 text-sm">Đang tải Study Planner...</span></div>

  // Group sessions by date
  const grouped = sessions.reduce<Record<string, StudySession[]>>((acc, s) => {
    const date = formatDateOnly(dateKeyInTimeZone(s.studied_at, timeZone))
    if (!acc[date]) acc[date] = []
    acc[date].push(s)
    return acc
  }, {})

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Kế hoạch học tập (Study Planner)</h1>
          <p className="text-sm text-slate-400 mt-1">Lên lịch học, đặt mục tiêu buổi học và theo dõi tiến độ tuần.</p>
        </div>
        <button onClick={() => { resetForm(); setShowForm(true) }} className="flex items-center px-3 py-2 bg-emerald-600 text-white text-sm rounded-lg hover:bg-emerald-500">
          <Plus className="w-4 h-4 mr-1.5" />Tạo buổi học
        </button>
      </div>

      {error && <div role="alert" className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-300 text-xs flex items-center"><AlertCircle className="w-4 h-4 mr-2 shrink-0" /><span className="flex-1">{error}</span><button onClick={() => { setLoading(true); void load() }} className="ml-3 underline">Thử tải lại</button></div>}
      {success && <div role="status" className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-300 text-xs">{success}</div>}

      {/* Session Form */}
      {showForm && (
        <div className="bg-slate-900 border border-slate-800 p-5 rounded-xl space-y-3">
          <h3 className="text-sm font-semibold text-white">{editId ? 'Chỉnh sửa buổi học' : 'Tạo buổi học mới'}</h3>
          <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Tiêu đề buổi học *" className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-slate-400">Thời gian học</label>
              <input type="datetime-local" value={form.studied_at} onChange={e => setForm(f => ({ ...f, studied_at: e.target.value }))} className="block w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100" />
            </div>
            <div>
              <label className="text-xs text-slate-400">Thời lượng (phút)</label>
              <input type="number" min={0} value={form.duration_minutes} onChange={e => setForm(f => ({ ...f, duration_minutes: parseInt(e.target.value) || 0 }))} className="block w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100" />
            </div>
            <div>
              <label className="text-xs text-slate-400">Mức bằng chứng</label>
              <select value={form.evidence_level} onChange={e => setForm(f => ({ ...f, evidence_level: parseInt(e.target.value) as EvidenceLevel }))} className="block w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100">
                {EVIDENCE_LEVELS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400">Giai đoạn (tùy chọn)</label>
              <select value={form.phase_id} onChange={e => setForm(f => ({ ...f, phase_id: e.target.value, week_id: '' }))} className="block w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100">
                <option value="">— Không chọn —</option>
                {phases.map(p => <option key={p.id} value={p.id}>{p.phase_order}. {p.title}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400">Tuần (tùy chọn)</label>
              <select value={form.week_id} onChange={e => setForm(f => ({ ...f, week_id: e.target.value }))} className="block w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100">
                <option value="">— Không chọn —</option>
                {filteredWeeks.map(w => <option key={w.id} value={w.id}>Tuần {w.week_number}: {w.title}</option>)}
              </select>
            </div>
          </div>
          <textarea value={form.what_learned} onChange={e => setForm(f => ({ ...f, what_learned: e.target.value }))} placeholder="Đã học được gì?" rows={2} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500" />
          <textarea value={form.blockers} onChange={e => setForm(f => ({ ...f, blockers: e.target.value }))} placeholder="Khó khăn / Blockers" rows={2} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500" />
          <textarea value={form.next_action} onChange={e => setForm(f => ({ ...f, next_action: e.target.value }))} placeholder="Hành động tiếp theo" rows={1} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500" />
          <div className="flex gap-2 justify-end">
            <button onClick={resetForm} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Hủy</button>
            <button onClick={handleSave} disabled={submitting || !form.title.trim()} className="px-4 py-1.5 bg-emerald-600 text-white text-xs rounded-lg hover:bg-emerald-500 disabled:opacity-50">
              {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Lưu'}
            </button>
          </div>
        </div>
      )}

      {/* Sessions List */}
      {sessions.length === 0 && !showForm && !error ? (
        <div className="bg-slate-900 border border-slate-800 p-8 rounded-xl text-center">
          <CalendarDays className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Chưa có buổi học nào.</p>
          <p className="text-xs text-slate-500 mt-1">Nhấn "Tạo buổi học" để bắt đầu ghi nhận.</p>
        </div>
      ) : (
        Object.entries(grouped).map(([date, dateSessions]) => (
          <div key={date}>
            <h3 className="text-xs font-semibold text-slate-500 mb-2">{date}</h3>
            <div className="space-y-2">
              {dateSessions.map(session => (
                <div key={session.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-colors group">
                  <div className="flex items-start justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <h4 className="text-sm font-medium text-white truncate">{session.title}</h4>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${session.evidence_level >= 3 ? 'bg-emerald-500/20 text-emerald-400' :
                          session.evidence_level >= 1 ? 'bg-blue-500/20 text-blue-400' :
                            'bg-slate-700 text-slate-400'
                          }`}>L{session.evidence_level}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-slate-500">
                        <span className="flex items-center"><Clock className="w-3 h-3 mr-1" />{session.duration_minutes} phút</span>
                        <span>{formatTime(session.studied_at, timeZone)}</span>
                      </div>
                      {session.what_learned && <p className="text-xs text-slate-400 mt-2 line-clamp-2">{session.what_learned}</p>}
                      {session.blockers && <p className="text-xs text-red-400/80 mt-1"><span className="font-medium">Blockers:</span> {session.blockers}</p>}
                      {session.next_action && <p className="text-xs text-emerald-400/80 mt-1"><span className="font-medium">Next:</span> {session.next_action}</p>}
                    </div>
                    <div className="flex items-center space-x-1 opacity-0 group-hover:opacity-100 ml-2">
                      <button onClick={() => startEdit(session)} className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded"><Pencil className="w-3.5 h-3.5" /></button>
                      <button onClick={() => handleDelete(session.id)} className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
