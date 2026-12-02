import React, { useEffect, useState, useCallback } from 'react'
import {
  Map, Plus, Loader2, AlertCircle, ChevronDown, ChevronRight, Pencil, Trash2,
  Calendar, Save, GripVertical
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { formatDateOnly } from '../lib/dateTime'
import type { Roadmap, Phase, Week, LearningItem, LearningStatus } from '../types/database'
import { getRoadmaps, createRoadmap, updateRoadmap, deleteRoadmap } from '../services/roadmaps'
import { getPhasesByRoadmap, createPhase, updatePhase, deletePhase } from '../services/phases'
import { getWeeksByPhase, createWeek, updateWeek, deleteWeek } from '../services/weeks'
import { getLearningItemsByWeek, createLearningItem, updateLearningItem, deleteLearningItem } from '../services/learningItems'
import { getCurriculumDefinitionKey, loadCurriculumLesson, loadCurriculumLessonsForMonth, type MatchedCurriculumLesson } from '../lib/curriculumContent'
import { LearningLessonViewer } from '../components/learning/LearningLessonViewer'

const STATUS_OPTIONS: { value: LearningStatus; label: string; color: string }[] = [
  { value: 'planned', label: 'Kế hoạch', color: 'bg-slate-700 text-slate-300' },
  { value: 'in_progress', label: 'Đang thực hiện', color: 'bg-blue-500/20 text-blue-400' },
  { value: 'completed', label: 'Hoàn thành', color: 'bg-emerald-500/20 text-emerald-400' },
  { value: 'verified', label: 'Xác minh', color: 'bg-purple-500/20 text-purple-400' },
]

function StatusBadge({ status }: { status: LearningStatus }) {
  const opt = STATUS_OPTIONS.find(o => o.value === status) || STATUS_OPTIONS[0]
  return <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${opt.color}`}>{opt.label}</span>
}

// === LEARNING ITEMS ===
function LearningItemsSection({ weekId, userId }: { weekId: string; userId: string }) {
  const [items, setItems] = useState<LearningItem[]>([])
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState({ title: '', content_markdown: '', estimated_minutes: 0, status: 'planned' as LearningStatus })
  const [submitting, setSubmitting] = useState(false)
  const [openLessonItem, setOpenLessonItem] = useState<LearningItem | null>(null)
  const [openLesson, setOpenLesson] = useState<MatchedCurriculumLesson | null>(null)
  const [openLessonNavigation, setOpenLessonNavigation] = useState<MatchedCurriculumLesson[]>([])
  const [lessonLoadingItemId, setLessonLoadingItemId] = useState<string | null>(null)
  const [lessonError, setLessonError] = useState<{ itemId: string; message: string; retryable: boolean } | null>(null)

  const handleOpenLesson = async (item: LearningItem) => {
    setLessonError(null)
    const definitionKey = getCurriculumDefinitionKey(item.title, item.estimated_minutes)
    if (!definitionKey) {
      setLessonError({
        itemId: item.id,
        message: 'No curriculum lesson matches this Learning Item. The current compatibility match requires a unique exact title and the same estimated duration. Check those fields if this is a curriculum item.',
        retryable: false,
      })
      return
    }

    setLessonLoadingItemId(item.id)
    try {
      const definition = await loadCurriculumLesson(definitionKey)
      if (!definition) {
        throw new Error(`Curriculum definition ${definitionKey} was not found. Retry, and if the problem continues, check that the curriculum index matches the curriculum JSON.`)
      }
      if (definition.item.title !== item.title || definition.item.estimated_minutes !== item.estimated_minutes) {
        throw new Error(`Curriculum definition ${definitionKey} does not match this Learning Item's title and estimated duration.`)
      }
      const monthLessons = definition.month.month_number === 1
        ? await loadCurriculumLessonsForMonth(1)
        : []
      if (definition.month.month_number === 1 &&
        (monthLessons.length !== 12 || !monthLessons.some((lesson) => lesson.key === definitionKey))) {
        throw new Error('Month 01 lesson navigation is incomplete. Retry, and if the problem continues, check the curriculum data.')
      }
      setOpenLessonItem(item)
      setOpenLesson(definition)
      setOpenLessonNavigation(monthLessons)
    } catch (error) {
      setLessonError({
        itemId: item.id,
        message: error instanceof Error ? error.message : 'Unable to load this lesson.',
        retryable: true,
      })
    } finally {
      setLessonLoadingItemId(null)
    }
  }

  const closeLesson = useCallback(() => {
    setOpenLessonItem(null)
    setOpenLesson(null)
    setOpenLessonNavigation([])
  }, [])

  const load = useCallback(async () => {
    try {
      setItems(await getLearningItemsByWeek(weekId))
    } catch { /* ignore */ }
    setLoading(false)
  }, [weekId])

  useEffect(() => { load() }, [load])

  const resetForm = () => { setForm({ title: '', content_markdown: '', estimated_minutes: 0, status: 'planned' }); setShowAdd(false); setEditId(null) }

  const handleSave = async () => {
    if (!form.title.trim()) return
    setSubmitting(true)
    try {
      if (editId) {
        await updateLearningItem(editId, { title: form.title.trim(), content_markdown: form.content_markdown || null, estimated_minutes: form.estimated_minutes, status: form.status })
      } else {
        await createLearningItem({ user_id: userId, week_id: weekId, title: form.title.trim(), content_markdown: form.content_markdown || null, estimated_minutes: form.estimated_minutes, status: form.status })
      }
      resetForm()
      await load()
    } catch { /* ignore */ }
    setSubmitting(false)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Xóa mục học tập này?')) return
    try { await deleteLearningItem(id); await load() } catch { /* ignore */ }
  }

  if (loading) return <div className="pl-6 py-2 text-xs text-slate-500"><Loader2 className="w-3 h-3 animate-spin inline mr-1" />Đang tải...</div>

  return (
    <div className="pl-6 space-y-1">
      {items.map(item => (
        editId === item.id ? (
          <ItemForm key={item.id} form={form} setForm={setForm} onSave={handleSave} onCancel={resetForm} submitting={submitting} />
        ) : (
          <div key={item.id} className="flex items-center justify-between py-1.5 px-2 rounded hover:bg-slate-800/50 group text-xs">
            <div className="flex items-center space-x-2 min-w-0">
              <span className="text-slate-300 truncate">{item.title}</span>
              <button type="button" onClick={() => void handleOpenLesson(item)} disabled={lessonLoadingItemId !== null} className="shrink-0 rounded px-2 py-1 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/10 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50">
                {lessonLoadingItemId === item.id ? 'Loading lesson…' : 'Open lesson'}
              </button>
              <StatusBadge status={item.status} />
              {item.estimated_minutes > 0 && <span className="text-slate-500 shrink-0">{item.estimated_minutes} phút</span>}
            </div>
            <div className="flex items-center space-x-1 opacity-0 group-hover:opacity-100">
              <button onClick={() => { setEditId(item.id); setForm({ title: item.title, content_markdown: item.content_markdown || '', estimated_minutes: item.estimated_minutes, status: item.status }) }} className="p-1 text-slate-400 hover:text-white"><Pencil className="w-3 h-3" /></button>
              <button onClick={() => handleDelete(item.id)} className="p-1 text-slate-400 hover:text-red-400"><Trash2 className="w-3 h-3" /></button>
            </div>
          </div>
        )
      ))}
      {showAdd ? (
        <ItemForm form={form} setForm={setForm} onSave={handleSave} onCancel={resetForm} submitting={submitting} />
      ) : (
        <button onClick={() => setShowAdd(true)} className="flex items-center text-xs text-emerald-400 hover:text-emerald-300 py-1 px-2">
          <Plus className="w-3 h-3 mr-1" />Thêm mục học tập
        </button>
      )}
      {lessonLoadingItemId && !openLesson && <p role="status" className="mt-2 text-xs text-slate-400">Loading curriculum lesson…</p>}
      {lessonError && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-red-300">
          <span>{lessonError.message}</span>
          {lessonError.retryable && (
            <button type="button" onClick={() => {
              const item = items.find(candidate => candidate.id === lessonError.itemId)
              if (item) void handleOpenLesson(item)
            }} className="rounded px-2 py-1 font-medium text-red-200 underline hover:text-white">
              Retry
            </button>
          )}
        </div>
      )}
      {openLessonItem && openLesson && <LearningLessonViewer learningItem={openLessonItem} lesson={openLesson} navigationLessons={openLessonNavigation} onClose={closeLesson} />}
    </div>
  )
}

function ItemForm({ form, setForm, onSave, onCancel, submitting }: {
  form: { title: string; content_markdown: string; estimated_minutes: number; status: LearningStatus }
  setForm: React.Dispatch<React.SetStateAction<typeof form>>
  onSave: () => void; onCancel: () => void; submitting: boolean
}) {
  return (
    <div className="bg-slate-800/50 p-3 rounded-lg space-y-2">
      <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Tên mục học tập *" className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500" />
      <textarea value={form.content_markdown} onChange={e => setForm(f => ({ ...f, content_markdown: e.target.value }))} placeholder="Nội dung (Markdown)" rows={2} className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500" />
      <div className="flex gap-2">
        <input type="number" min={0} value={form.estimated_minutes} onChange={e => setForm(f => ({ ...f, estimated_minutes: parseInt(e.target.value) || 0 }))} placeholder="Phút" className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100" />
        <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as LearningStatus }))} className="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100">
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <div className="flex-1" />
        <button onClick={onCancel} className="px-2 py-1 text-xs text-slate-400 hover:text-white">Hủy</button>
        <button onClick={onSave} disabled={submitting || !form.title.trim()} className="px-3 py-1 bg-emerald-600 text-white text-xs rounded hover:bg-emerald-500 disabled:opacity-50">
          {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
        </button>
      </div>
    </div>
  )
}

// === WEEKS ===
function WeeksSection({ phaseId, userId }: { phaseId: string; userId: string }) {
  const [weeks, setWeeks] = useState<Week[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [showAdd, setShowAdd] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState({ week_number: 1, title: '', objectives: '', deliverables: '', start_date: '', end_date: '', status: 'planned' as LearningStatus })
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    try { setWeeks(await getWeeksByPhase(phaseId)) } catch { /* ignore */ }
    setLoading(false)
  }, [phaseId])

  useEffect(() => { load() }, [load])

  const toggle = (id: string) => setExpanded(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const resetForm = () => { setForm({ week_number: (weeks.length + 1), title: '', objectives: '', deliverables: '', start_date: '', end_date: '', status: 'planned' }); setShowAdd(false); setEditId(null) }

  const handleSave = async () => {
    if (!form.title.trim()) return
    setSubmitting(true)
    try {
      const payload = {
        title: form.title.trim(),
        week_number: form.week_number,
        objectives: form.objectives || null,
        deliverables: form.deliverables || null,
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        status: form.status,
      }
      if (editId) {
        await updateWeek(editId, payload)
      } else {
        await createWeek({ ...payload, user_id: userId, phase_id: phaseId })
      }
      resetForm()
      await load()
    } catch { /* ignore */ }
    setSubmitting(false)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Xóa tuần này và toàn bộ mục học tập bên trong?')) return
    try { await deleteWeek(id); await load() } catch { /* ignore */ }
  }

  if (loading) return <div className="pl-4 py-2 text-xs text-slate-500"><Loader2 className="w-3 h-3 animate-spin inline mr-1" />Đang tải...</div>

  return (
    <div className="pl-4 space-y-1">
      {weeks.map(week => (
        <div key={week.id}>
          {editId === week.id ? (
            <WeekForm form={form} setForm={setForm} onSave={handleSave} onCancel={resetForm} submitting={submitting} />
          ) : (
            <div className="flex items-center justify-between py-1.5 px-2 rounded hover:bg-slate-800/50 group">
              <button onClick={() => toggle(week.id)} className="flex items-center space-x-2 text-xs min-w-0">
                {expanded.has(week.id) ? <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" /> : <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />}
                <span className="text-slate-200 truncate">Tuần {week.week_number}: {week.title}</span>
                <StatusBadge status={week.status} />
              </button>
              <div className="flex items-center space-x-1 opacity-0 group-hover:opacity-100">
                <button onClick={() => { setEditId(week.id); setForm({ week_number: week.week_number, title: week.title, objectives: week.objectives || '', deliverables: week.deliverables || '', start_date: week.start_date || '', end_date: week.end_date || '', status: week.status }) }} className="p-1 text-slate-400 hover:text-white"><Pencil className="w-3 h-3" /></button>
                <button onClick={() => handleDelete(week.id)} className="p-1 text-slate-400 hover:text-red-400"><Trash2 className="w-3 h-3" /></button>
              </div>
            </div>
          )}
          {expanded.has(week.id) && editId !== week.id && (
            <LearningItemsSection weekId={week.id} userId={userId} />
          )}
        </div>
      ))}
      {showAdd ? (
        <WeekForm form={form} setForm={setForm} onSave={handleSave} onCancel={resetForm} submitting={submitting} />
      ) : (
        <button onClick={() => { setForm(f => ({ ...f, week_number: weeks.length + 1 })); setShowAdd(true) }} className="flex items-center text-xs text-emerald-400 hover:text-emerald-300 py-1 px-2">
          <Plus className="w-3 h-3 mr-1" />Thêm tuần
        </button>
      )}
    </div>
  )
}

function WeekForm({ form, setForm, onSave, onCancel, submitting }: {
  form: { week_number: number; title: string; objectives: string; deliverables: string; start_date: string; end_date: string; status: LearningStatus }
  setForm: React.Dispatch<React.SetStateAction<typeof form>>
  onSave: () => void; onCancel: () => void; submitting: boolean
}) {
  return (
    <div className="bg-slate-800/50 p-3 rounded-lg space-y-2 ml-2">
      <div className="flex gap-2">
        <input type="number" min={1} value={form.week_number} onChange={e => setForm(f => ({ ...f, week_number: parseInt(e.target.value) || 1 }))} className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100" placeholder="#" />
        <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Tiêu đề tuần *" className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500" />
      </div>
      <textarea value={form.objectives} onChange={e => setForm(f => ({ ...f, objectives: e.target.value }))} placeholder="Mục tiêu" rows={2} className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500" />
      <div className="flex gap-2 flex-wrap">
        <input type="date" value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} className="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100" />
        <input type="date" value={form.end_date} onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))} className="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100" />
        <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as LearningStatus }))} className="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100">
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <div className="flex-1" />
        <button onClick={onCancel} className="px-2 py-1 text-xs text-slate-400 hover:text-white">Hủy</button>
        <button onClick={onSave} disabled={submitting || !form.title.trim()} className="px-3 py-1 bg-emerald-600 text-white text-xs rounded hover:bg-emerald-500 disabled:opacity-50">
          {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Lưu'}
        </button>
      </div>
    </div>
  )
}

// === MAIN ROADMAP PAGE ===
export const RoadmapPage: React.FC = () => {
  const { user } = useAuth()
  const [roadmaps, setRoadmaps] = useState<Roadmap[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedRoadmap, setSelectedRoadmap] = useState<Roadmap | null>(null)
  const [phases, setPhases] = useState<Phase[]>([])
  const [phasesLoading, setPhasesLoading] = useState(false)
  const [expandedPhases, setExpandedPhases] = useState<Set<string>>(new Set())

  // Roadmap form
  const [showRoadmapForm, setShowRoadmapForm] = useState(false)
  const [editingRoadmap, setEditingRoadmap] = useState<Roadmap | null>(null)
  const [roadmapForm, setRoadmapForm] = useState({ title: '', description: '', start_date: '', target_end_date: '', is_active: true })
  const [submitting, setSubmitting] = useState(false)

  // Phase form
  const [showPhaseForm, setShowPhaseForm] = useState(false)
  const [editingPhase, setEditingPhase] = useState<Phase | null>(null)
  const [phaseForm, setPhaseForm] = useState({ title: '', phase_order: 1, description: '', start_month: '', end_month: '', status: 'planned' as LearningStatus })
  const [phaseSubmitting, setPhaseSubmitting] = useState(false)

  const loadRoadmaps = useCallback(async () => {
    if (!user) return
    try {
      const data = await getRoadmaps(user.id)
      setRoadmaps(data)
      if (data.length > 0 && !selectedRoadmap) {
        setSelectedRoadmap(data[0])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải roadmaps')
    }
    setLoading(false)
  }, [user, selectedRoadmap])

  const loadPhases = useCallback(async (roadmapId: string) => {
    setPhasesLoading(true)
    try {
      setPhases(await getPhasesByRoadmap(roadmapId))
    } catch { /* ignore */ }
    setPhasesLoading(false)
  }, [])

  useEffect(() => { loadRoadmaps() }, [loadRoadmaps])
  useEffect(() => { if (selectedRoadmap) loadPhases(selectedRoadmap.id) }, [selectedRoadmap, loadPhases])

  const togglePhase = (id: string) => setExpandedPhases(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  // Roadmap CRUD
  const resetRoadmapForm = () => { setRoadmapForm({ title: '', description: '', start_date: '', target_end_date: '', is_active: true }); setShowRoadmapForm(false); setEditingRoadmap(null) }

  const handleSaveRoadmap = async () => {
    if (!user || !roadmapForm.title.trim()) return
    setSubmitting(true)
    try {
      if (editingRoadmap) {
        const updated = await updateRoadmap(editingRoadmap.id, {
          title: roadmapForm.title.trim(),
          description: roadmapForm.description || null,
          start_date: roadmapForm.start_date || null,
          target_end_date: roadmapForm.target_end_date || null,
          is_active: roadmapForm.is_active,
        })
        setSelectedRoadmap(updated)
      } else {
        const created = await createRoadmap({
          user_id: user.id,
          title: roadmapForm.title.trim(),
          description: roadmapForm.description || null,
          start_date: roadmapForm.start_date || null,
          target_end_date: roadmapForm.target_end_date || null,
          is_active: roadmapForm.is_active,
        })
        setSelectedRoadmap(created)
      }
      resetRoadmapForm()
      await loadRoadmaps()
    } catch { /* ignore */ }
    setSubmitting(false)
  }

  const handleDeleteRoadmap = async (r: Roadmap) => {
    if (!confirm(`Xóa roadmap "${r.title}" và toàn bộ giai đoạn, tuần, mục học tập bên trong?`)) return
    try {
      await deleteRoadmap(r.id)
      if (selectedRoadmap?.id === r.id) setSelectedRoadmap(null)
      await loadRoadmaps()
    } catch { /* ignore */ }
  }

  // Phase CRUD
  const resetPhaseForm = () => { setPhaseForm({ title: '', phase_order: phases.length + 1, description: '', start_month: '', end_month: '', status: 'planned' }); setShowPhaseForm(false); setEditingPhase(null) }

  const handleSavePhase = async () => {
    if (!user || !selectedRoadmap || !phaseForm.title.trim()) return
    setPhaseSubmitting(true)
    try {
      const payload = {
        title: phaseForm.title.trim(),
        phase_order: phaseForm.phase_order,
        description: phaseForm.description || null,
        start_month: phaseForm.start_month ? parseInt(phaseForm.start_month) : null,
        end_month: phaseForm.end_month ? parseInt(phaseForm.end_month) : null,
        status: phaseForm.status,
      }
      if (editingPhase) {
        await updatePhase(editingPhase.id, payload)
      } else {
        await createPhase({ ...payload, user_id: user.id, roadmap_id: selectedRoadmap.id })
      }
      resetPhaseForm()
      await loadPhases(selectedRoadmap.id)
    } catch { /* ignore */ }
    setPhaseSubmitting(false)
  }

  const handleDeletePhase = async (p: Phase) => {
    if (!confirm(`Xóa giai đoạn "${p.title}" và toàn bộ tuần bên trong?`)) return
    try {
      await deletePhase(p.id)
      if (selectedRoadmap) await loadPhases(selectedRoadmap.id)
    } catch { /* ignore */ }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-emerald-400 mr-2" /><span className="text-slate-400 text-sm">Đang tải Roadmap...</span></div>
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Lộ trình học tập (Roadmap)</h1>
          <p className="text-sm text-slate-400 mt-1">Quản lý giai đoạn trọng tâm của 24 tháng OT Cybersecurity.</p>
        </div>
        <button onClick={() => { resetRoadmapForm(); setShowRoadmapForm(true) }} className="flex items-center px-3 py-2 bg-emerald-600 text-white text-sm rounded-lg hover:bg-emerald-500">
          <Plus className="w-4 h-4 mr-1.5" />Tạo Roadmap
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-300 text-xs flex items-center">
          <AlertCircle className="w-4 h-4 mr-2" />{error}
        </div>
      )}

      {/* Roadmap Form */}
      {showRoadmapForm && (
        <div className="bg-slate-900 border border-slate-800 p-5 rounded-xl space-y-3">
          <h3 className="text-sm font-semibold text-white">{editingRoadmap ? 'Chỉnh sửa Roadmap' : 'Tạo Roadmap mới'}</h3>
          <input value={roadmapForm.title} onChange={e => setRoadmapForm(f => ({ ...f, title: e.target.value }))} placeholder="Tiêu đề Roadmap *" className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500" />
          <textarea value={roadmapForm.description} onChange={e => setRoadmapForm(f => ({ ...f, description: e.target.value }))} placeholder="Mô tả" rows={2} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500" />
          <div className="flex gap-3 flex-wrap items-center">
            <div>
              <label className="text-xs text-slate-400">Ngày bắt đầu</label>
              <input type="date" value={roadmapForm.start_date} onChange={e => setRoadmapForm(f => ({ ...f, start_date: e.target.value }))} className="block bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100" />
            </div>
            <div>
              <label className="text-xs text-slate-400">Ngày kết thúc</label>
              <input type="date" value={roadmapForm.target_end_date} onChange={e => setRoadmapForm(f => ({ ...f, target_end_date: e.target.value }))} className="block bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100" />
            </div>
            <label className="flex items-center space-x-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox" checked={roadmapForm.is_active} onChange={e => setRoadmapForm(f => ({ ...f, is_active: e.target.checked }))} className="rounded border-slate-600" />
              <span>Đang hoạt động</span>
            </label>
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={resetRoadmapForm} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Hủy</button>
            <button onClick={handleSaveRoadmap} disabled={submitting || !roadmapForm.title.trim()} className="px-4 py-1.5 bg-emerald-600 text-white text-xs rounded-lg hover:bg-emerald-500 disabled:opacity-50">
              {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Lưu'}
            </button>
          </div>
        </div>
      )}

      {/* Roadmap List */}
      {roadmaps.length === 0 && !showRoadmapForm ? (
        <div className="bg-slate-900 border border-slate-800 p-8 rounded-xl text-center">
          <Map className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Chưa có lộ trình nào.</p>
          <p className="text-xs text-slate-500 mt-1">Nhấn "Tạo Roadmap" để bắt đầu hành trình 24 tháng.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {/* Roadmap selector tabs */}
          {roadmaps.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              {roadmaps.map(r => (
                <button key={r.id} onClick={() => setSelectedRoadmap(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${selectedRoadmap?.id === r.id ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                  {r.title} {r.is_active && <span className="text-emerald-300 ml-1">●</span>}
                </button>
              ))}
            </div>
          )}

          {/* Selected roadmap details */}
          {selectedRoadmap && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-white">{selectedRoadmap.title}</h2>
                  {selectedRoadmap.description && <p className="text-xs text-slate-400 mt-0.5">{selectedRoadmap.description}</p>}
                  <div className="flex gap-3 mt-1 text-xs text-slate-500">
                    {selectedRoadmap.start_date && <span><Calendar className="w-3 h-3 inline mr-1" />Bắt đầu: {formatDateOnly(selectedRoadmap.start_date)}</span>}
                    {selectedRoadmap.target_end_date && <span>Kết thúc: {formatDateOnly(selectedRoadmap.target_end_date)}</span>}
                  </div>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => { setEditingRoadmap(selectedRoadmap); setRoadmapForm({ title: selectedRoadmap.title, description: selectedRoadmap.description || '', start_date: selectedRoadmap.start_date || '', target_end_date: selectedRoadmap.target_end_date || '', is_active: selectedRoadmap.is_active }); setShowRoadmapForm(true) }} className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => handleDeleteRoadmap(selectedRoadmap)} className="p-2 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>

              {/* Phases */}
              <div className="p-4 space-y-2">
                {phasesLoading ? (
                  <div className="py-4 text-center"><Loader2 className="w-4 h-4 animate-spin text-emerald-400 inline mr-2" /><span className="text-xs text-slate-400">Đang tải giai đoạn...</span></div>
                ) : phases.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">Chưa có giai đoạn nào.</p>
                ) : (
                  phases.map(phase => (
                    editingPhase?.id === phase.id ? (
                      <PhaseForm key={phase.id} form={phaseForm} setForm={setPhaseForm} onSave={handleSavePhase} onCancel={resetPhaseForm} submitting={phaseSubmitting} />
                    ) : (
                      <div key={phase.id} className="border border-slate-800 rounded-lg">
                        <div className="flex items-center justify-between p-3 hover:bg-slate-800/50 group">
                          <button onClick={() => togglePhase(phase.id)} className="flex items-center space-x-2 text-sm min-w-0 flex-1">
                            {expandedPhases.has(phase.id) ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                            <GripVertical className="w-3 h-3 text-slate-600 shrink-0" />
                            <span className="text-slate-500 text-xs shrink-0">{phase.phase_order}.</span>
                            <span className="text-slate-200 truncate">{phase.title}</span>
                            <StatusBadge status={phase.status} />
                            {phase.start_month != null && <span className="text-xs text-slate-500 shrink-0">T{phase.start_month}–T{phase.end_month}</span>}
                          </button>
                          <div className="flex items-center space-x-1 opacity-0 group-hover:opacity-100">
                            <button onClick={() => { setEditingPhase(phase); setPhaseForm({ title: phase.title, phase_order: phase.phase_order, description: phase.description || '', start_month: phase.start_month?.toString() || '', end_month: phase.end_month?.toString() || '', status: phase.status }) }} className="p-1.5 text-slate-400 hover:text-white"><Pencil className="w-3.5 h-3.5" /></button>
                            <button onClick={() => handleDeletePhase(phase)} className="p-1.5 text-slate-400 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        </div>
                        {expandedPhases.has(phase.id) && (
                          <div className="border-t border-slate-800 p-2">
                            {phase.description && <p className="text-xs text-slate-400 mb-2 px-2">{phase.description}</p>}
                            <WeeksSection phaseId={phase.id} userId={user!.id} />
                          </div>
                        )}
                      </div>
                    )
                  ))
                )}

                {/* Phase form or add button */}
                {showPhaseForm && !editingPhase ? (
                  <PhaseForm form={phaseForm} setForm={setPhaseForm} onSave={handleSavePhase} onCancel={resetPhaseForm} submitting={phaseSubmitting} />
                ) : (
                  !editingPhase && (
                    <button onClick={() => { setPhaseForm(f => ({ ...f, phase_order: phases.length + 1 })); setShowPhaseForm(true) }} className="flex items-center text-sm text-emerald-400 hover:text-emerald-300 py-2">
                      <Plus className="w-4 h-4 mr-1.5" />Thêm giai đoạn
                    </button>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function PhaseForm({ form, setForm, onSave, onCancel, submitting }: {
  form: { title: string; phase_order: number; description: string; start_month: string; end_month: string; status: LearningStatus }
  setForm: React.Dispatch<React.SetStateAction<typeof form>>
  onSave: () => void; onCancel: () => void; submitting: boolean
}) {
  return (
    <div className="bg-slate-800/50 p-4 rounded-lg space-y-2">
      <div className="flex gap-2">
        <input type="number" min={1} value={form.phase_order} onChange={e => setForm(f => ({ ...f, phase_order: parseInt(e.target.value) || 1 }))} className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-100" placeholder="#" />
        <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Tên giai đoạn *" className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-100 placeholder-slate-500" />
      </div>
      <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Mô tả" rows={2} className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500" />
      <div className="flex gap-2 flex-wrap">
        <input type="number" min={1} max={24} value={form.start_month} onChange={e => setForm(f => ({ ...f, start_month: e.target.value }))} placeholder="Tháng bắt đầu" className="w-28 bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500" />
        <input type="number" min={1} max={24} value={form.end_month} onChange={e => setForm(f => ({ ...f, end_month: e.target.value }))} placeholder="Tháng kết thúc" className="w-28 bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500" />
        <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as LearningStatus }))} className="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100">
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <div className="flex-1" />
        <button onClick={onCancel} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Hủy</button>
        <button onClick={onSave} disabled={submitting || !form.title.trim()} className="px-4 py-1.5 bg-emerald-600 text-white text-xs rounded-lg hover:bg-emerald-500 disabled:opacity-50">
          {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Lưu'}
        </button>
      </div>
    </div>
  )
}
