import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle, AlertTriangle, CheckCircle2, Clock, Download, FileSpreadsheet,
  FileJson, HelpCircle, History, Loader2, Play, Plus, RotateCcw, ShieldCheck,
  Trash2, Upload, X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useProfileSettings } from '../contexts/ProfileSettingsContext'
import { formatTimestamp } from '../lib/dateTime'
import {
  createSampleQuizExcelBlob,
  createSampleQuizJsonText,
  parseAndValidateQuizJson,
  parseAndValidateQuizXlsx,
  type QuizImportValidationResult,
} from '../lib/quizImport'
import { supabase } from '../lib/supabase'
import {
  createPlaceholderQuiz,
  deleteQuiz,
  getQuizAttempts,
  getQuizQuestions,
  getQuizzes,
  importQuizWithQuestionsRpc,
  submitQuizAttemptRpc,
} from '../services/quizzes'
import type { Quiz, QuizAnswerLetter, QuizAttempt, QuizQuestion } from '../types/database'

type PhaseOption = { id: string; title: string; phase_order: number }
type WeekOption = { id: string; phase_id: string; title: string; week_number: number }

const inputClass = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500'
const labelClass = 'mb-1 block text-xs font-medium text-slate-400'

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const QuizBankPage: React.FC = () => {
  const { user } = useAuth()
  const { profile } = useProfileSettings()
  const timeZone = profile?.timezone || 'Asia/Ho_Chi_Minh'

  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [attempts, setAttempts] = useState<QuizAttempt[]>([])
  const [phases, setPhases] = useState<PhaseOption[]>([])
  const [weeks, setWeeks] = useState<WeekOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Tabs: list | import | history
  const [view, setView] = useState<'list' | 'import' | 'history'>('list')

  // Placeholder create form
  const [showNewForm, setShowNewForm] = useState(false)
  const [newForm, setNewForm] = useState({
    title: '', description: '', topic: 'OT Fundamentals', phase_id: '', week_id: '', question_count_target: 20,
  })

  // Import state
  const [importTargetId, setImportTargetId] = useState<string>('') // '' = create new
  const [importTitle, setImportTitle] = useState('')
  const [importDescription, setImportDescription] = useState('')
  const [importTopic, setImportTopic] = useState('OT Fundamentals')
  const [importPhaseId, setImportPhaseId] = useState('')
  const [importWeekId, setImportWeekId] = useState('')
  const [importTargetCount, setImportTargetCount] = useState(20)
  const [importFileName, setImportFileName] = useState('')
  const [validation, setValidation] = useState<QuizImportValidationResult | null>(null)
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)

  // Active quiz-taking mode
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null)
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>([])
  const [startedAt, setStartedAt] = useState<string>('')
  const [answers, setAnswers] = useState<Record<string, QuizAnswerLetter>>({})
  const [submittingAttempt, setSubmittingAttempt] = useState(false)
  const [reviewedAttempt, setReviewedAttempt] = useState<QuizAttempt | null>(null)

  const load = useCallback(async () => {
    if (!user) {
      setError('Vui lòng đăng nhập để truy cập Quiz Bank.')
      setLoading(false)
      return
    }
    setError(null)
    try {
      const [quizRows, attemptRows, phaseRes, weekRes] = await Promise.all([
        getQuizzes(user.id),
        getQuizAttempts(user.id),
        supabase.from('phases').select('id, title, phase_order').eq('user_id', user.id).order('phase_order'),
        supabase.from('weeks').select('id, phase_id, title, week_number').eq('user_id', user.id).order('week_number'),
      ])
      if (phaseRes.error) throw phaseRes.error
      if (weekRes.error) throw weekRes.error
      setQuizzes(quizRows)
      setAttempts(attemptRows)
      setPhases(phaseRes.data ?? [])
      setWeeks(weekRes.data ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải Quiz Bank.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => { void load() }, [load])

  const phaseMap = useMemo(() => new Map(phases.map(p => [p.id, `${p.phase_order}. ${p.title}`])), [phases])
  const weekMap = useMemo(() => new Map(weeks.map(w => [w.id, `Tuần ${w.week_number}: ${w.title}`])), [weeks])
  const quizMap = useMemo(() => new Map(quizzes.map(q => [q.id, q])), [quizzes])

  const attemptsByQuiz = useMemo(() => {
    const map = new Map<string, QuizAttempt[]>()
    for (const att of attempts) {
      const list = map.get(att.quiz_id) ?? []
      list.push(att)
      map.set(att.quiz_id, list)
    }
    return map
  }, [attempts])

  const aggregatedWeakTopics = useMemo(() => {
    const counts = new Map<string, { incorrect: number; total: number }>()
    for (const att of attempts) {
      for (const wt of att.weak_topics ?? []) {
        const prev = counts.get(wt.topic) ?? { incorrect: 0, total: 0 }
        counts.set(wt.topic, {
          incorrect: prev.incorrect + wt.incorrect_count,
          total: prev.total + wt.total_count,
        })
      }
    }
    return [...counts.entries()]
      .map(([topic, stat]) => ({ topic, ...stat }))
      .sort((a, b) => b.incorrect - a.incorrect)
  }, [attempts])

  const handleInitAgreedQuizzes = async () => {
    if (!user || busy) return
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      const agreed = [
        {
          title: 'Quiz 01 — Introduction to OT Cybersecurity',
          topic: 'OT Fundamentals',
          description: 'Khung Quiz 01 (20 câu). Kết quả tham chiếu trước đây: 18/20. Đang chờ import ngân hàng câu hỏi gốc từ Excel/JSON.',
          question_count_target: 20,
        },
        {
          title: 'Quiz 02 — Virtualization & Safe Lab Setup',
          topic: 'Virtualization & Safe Lab Setup',
          description: 'Khung Quiz 02 (20 câu). Kết quả tham chiếu trước đây: 17/20. Đang chờ import ngân hàng câu hỏi gốc từ Excel/JSON.',
          question_count_target: 20,
        },
      ]
      const existingTitles = new Set(quizzes.map(q => q.title.trim().toLowerCase()))
      let created = 0
      for (const q of agreed) {
        if (existingTitles.has(q.title.toLowerCase())) continue
        await createPlaceholderQuiz({
          user_id: user.id,
          phase_id: phases[0]?.id ?? null,
          week_id: weeks[0]?.id ?? null,
          title: q.title,
          description: q.description,
          topic: q.topic,
          question_count_target: q.question_count_target,
        })
        created += 1
      }
      await load()
      setSuccess(
        created > 0
          ? `Đã khởi tạo ${created} khung Quiz chuẩn (trạng thái chờ import câu hỏi gốc, không tạo câu hỏi giả).`
          : 'Cả hai khung Quiz 01 & Quiz 02 đã tồn tại.'
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể khởi tạo khung Quiz.')
    } finally {
      setBusy(false)
    }
  }

  const handleCreatePlaceholder = async () => {
    if (!user || busy) return
    if (!newForm.title.trim()) { setError('Vui lòng nhập tiêu đề Quiz.'); return }
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      await createPlaceholderQuiz({
        user_id: user.id,
        phase_id: newForm.phase_id || null,
        week_id: newForm.week_id || null,
        title: newForm.title.trim(),
        description: newForm.description.trim() || null,
        topic: newForm.topic.trim() || 'OT Fundamentals',
        question_count_target: Math.max(1, newForm.question_count_target),
      })
      setShowNewForm(false)
      setNewForm({ title: '', description: '', topic: 'OT Fundamentals', phase_id: '', week_id: '', question_count_target: 20 })
      await load()
      setSuccess('Đã tạo khung Quiz mới (trạng thái chờ import câu hỏi).')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo Quiz.')
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteQuiz = async (quiz: Quiz) => {
    if (!user) return
    if (!confirm(`Xóa "${quiz.title}" và toàn bộ câu hỏi + lịch sử làm bài của Quiz này?`)) return
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      await deleteQuiz(quiz.id, user.id)
      await load()
      setSuccess('Đã xóa Quiz.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xóa Quiz thất bại.')
    } finally {
      setBusy(false)
    }
  }

  const handleStartQuiz = async (quiz: Quiz) => {
    setError(null)
    setSuccess(null)
    setReviewedAttempt(null)
    setBusy(true)
    try {
      // Fetches ONLY quiz_questions (no correct_answer or explanation columns exist on this table)
      const questions = await getQuizQuestions(quiz.id)
      if (!questions.length) {
        setError('Quiz này chưa có dữ liệu câu hỏi gốc. Vui lòng import từ Excel hoặc JSON trước.')
        setBusy(false)
        return
      }
      setActiveQuiz(quiz)
      setActiveQuestions(questions)
      setAnswers({})
      setStartedAt(new Date().toISOString())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách câu hỏi.')
    } finally {
      setBusy(false)
    }
  }

  const handleSubmitAttempt = async () => {
    if (!activeQuiz || submittingAttempt) return
    const unanswered = activeQuestions.filter(q => !answers[q.id]).length
    if (unanswered > 0 && !confirm(`Còn ${unanswered} câu chưa chọn đáp án. Bạn vẫn muốn nộp bài?`)) {
      return
    }
    setSubmittingAttempt(true)
    setError(null)
    try {
      const graded = await submitQuizAttemptRpc({
        quizId: activeQuiz.id,
        answers,
        startedAt,
      })
      setReviewedAttempt(graded)
      setActiveQuiz(null)
      setActiveQuestions([])
      await load()
      setSuccess(`Đã chấm bài: ${graded.correct_count}/${graded.total_questions} câu đúng (${graded.score}%).`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nộp bài hoặc chấm điểm thất bại.')
    } finally {
      setSubmittingAttempt(false)
    }
  }

  const handleImportFileChange = async (file?: File) => {
    setValidation(null)
    setConfirmOverwrite(false)
    setError(null)
    setImportFileName(file?.name || '')
    if (!file) return

    try {
      const lower = file.name.toLowerCase()
      let res: QuizImportValidationResult
      if (lower.endsWith('.xlsx')) {
        const bytes = new Uint8Array(await file.arrayBuffer())
        res = parseAndValidateQuizXlsx(bytes, importTargetCount)
      } else if (lower.endsWith('.json')) {
        const text = await file.text()
        res = parseAndValidateQuizJson(text, importTargetCount)
      } else {
        setError('Chỉ hỗ trợ định dạng Excel (.xlsx) hoặc JSON (.json).')
        return
      }

      const targetQuiz = importTargetId ? quizzes.find(q => q.id === importTargetId) : undefined
      if (res.suggestedTitle && !importTitle && !targetQuiz) {
        setImportTitle(res.suggestedTitle)
      }
      if (!importTitle && !targetQuiz && !res.suggestedTitle) {
        setImportTitle(file.name.replace(/\.[^.]+$/, ''))
      }
      if (res.valid && !targetQuiz && quizzes.some(q => q.title.trim().toLowerCase() === (importTitle || res.suggestedTitle || '').trim().toLowerCase())) {
        res.warnings.push('Tên Quiz này đã tồn tại. Kiểm tra kỹ để tránh import trùng ngoài ý muốn.')
      }
      setValidation(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đọc tệp import.')
    }
  }

  const selectedTargetQuiz = importTargetId ? quizzes.find(q => q.id === importTargetId) : undefined
  const requiresOverwriteConfirmation = Boolean(selectedTargetQuiz?.has_source_questions)

  const handleConfirmImport = async () => {
    if (!user || !validation || !validation.valid || busy) return
    const effectiveTitle = (selectedTargetQuiz ? selectedTargetQuiz.title : importTitle).trim()
    if (!effectiveTitle) { setError('Vui lòng nhập tiêu đề Quiz trước khi lưu.'); return }
    if (requiresOverwriteConfirmation && !confirmOverwrite) {
      setError('Vui lòng tích xác nhận thay thế bộ câu hỏi hiện tại.')
      return
    }
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      await importQuizWithQuestionsRpc({
        title: effectiveTitle,
        description: (selectedTargetQuiz ? selectedTargetQuiz.description : importDescription) || null,
        topic: (selectedTargetQuiz ? selectedTargetQuiz.topic : importTopic) || 'OT Fundamentals',
        phase_id: (selectedTargetQuiz ? selectedTargetQuiz.phase_id : importPhaseId) || null,
        week_id: (selectedTargetQuiz ? selectedTargetQuiz.week_id : importWeekId) || null,
        question_count_target: selectedTargetQuiz ? selectedTargetQuiz.question_count_target : importTargetCount,
        source_format: validation.sourceFormat,
        questions: validation.questions,
        replaceQuizId: selectedTargetQuiz?.id ?? null,
      })
      setValidation(null)
      setImportFileName('')
      setConfirmOverwrite(false)
      setView('list')
      await load()
      setSuccess(`Đã import thành công ${validation.questions.length} câu hỏi vào "${effectiveTitle}".`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import Quiz thất bại.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
        Đang tải Quiz Bank…
      </div>
    )
  }

  // Active Quiz-Taking Screen
  if (activeQuiz) {
    const answeredCount = activeQuestions.filter(q => Boolean(answers[q.id])).length
    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div>
            <h1 className="text-lg font-bold text-white">{activeQuiz.title}</h1>
            <p className="text-xs text-slate-400">
              Đã chọn {answeredCount}/{activeQuestions.length} câu · Đáp án được chấm trực tiếp ở database sau khi nộp.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (confirm('Thoát khỏi bài làm hiện tại? Các lựa chọn chưa nộp sẽ không được lưu.')) {
                setActiveQuiz(null); setActiveQuestions([])
              }
            }}
            className="inline-flex items-center rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            <X className="mr-1 h-3.5 w-3.5" />Hủy làm bài
          </button>
        </div>

        {error && <div role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}

        <div className="space-y-4">
          {activeQuestions.map(q => {
            const opts: Array<{ key: QuizAnswerLetter; text: string }> = [
              { key: 'A', text: q.option_a },
              { key: 'B', text: q.option_b },
              { key: 'C', text: q.option_c },
              { key: 'D', text: q.option_d },
            ]
            return (
              <section key={q.id} className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="font-semibold text-emerald-400">Câu {q.question_number}</span>
                  <span>{q.topic} · {q.difficulty}</span>
                </div>
                <p className="text-sm font-medium leading-relaxed text-white">{q.question}</p>
                <div className="grid gap-2">
                  {opts.map(opt => {
                    const selected = answers[q.id] === opt.key
                    return (
                      <label
                        key={opt.key}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors ${
                          selected
                            ? 'border-emerald-500 bg-emerald-500/10 text-white'
                            : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          value={opt.key}
                          checked={selected}
                          onChange={() => setAnswers(prev => ({ ...prev, [q.id]: opt.key }))}
                          className="mt-0.5 accent-emerald-500"
                        />
                        <span><strong className="mr-1.5 text-emerald-300">{opt.key}.</strong>{opt.text}</span>
                      </label>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>

        <div className="flex justify-end gap-3 pb-8">
          <button
            type="button"
            disabled={submittingAttempt}
            onClick={() => void handleSubmitAttempt()}
            className="inline-flex items-center rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {submittingAttempt ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
            Nộp bài & Chấm điểm
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <HelpCircle className="h-6 w-6 text-emerald-400" />
            Quiz Bank
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Ngân hàng câu hỏi độc lập với Learning Journal. Chấm điểm tại database và lưu lịch sử từng lần làm bài.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleInitAgreedQuizzes()}
            disabled={busy || !user}
            className="inline-flex items-center rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5 text-amber-400" />Khởi tạo khung Quiz 01 & 02
          </button>
          <button
            type="button"
            onClick={() => setView('import')}
            className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500"
          >
            <Upload className="mr-1.5 h-4 w-4" />Import Excel / JSON
          </button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        <button type="button" onClick={() => setView('list')} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${view === 'list' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}>
          Danh sách Quiz ({quizzes.length})
        </button>
        <button type="button" onClick={() => setView('import')} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${view === 'import' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}>
          Import Excel / JSON
        </button>
        <button type="button" onClick={() => setView('history')} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${view === 'history' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}>
          Lịch sử làm bài ({attempts.length})
        </button>
      </div>

      {error && <div role="alert" className="flex items-center rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle className="mr-2 h-4 w-4 shrink-0" /><span>{error}</span></div>}
      {success && <div role="status" className="flex items-center rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300"><CheckCircle2 className="mr-2 h-4 w-4 shrink-0" /><span>{success}</span></div>}

      {/* Graded Attempt Review Banner / Detail */}
      {reviewedAttempt && (
        <section className="space-y-4 rounded-xl border border-emerald-500/30 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Kết quả: {quizMap.get(reviewedAttempt.quiz_id)?.title ?? 'Quiz'} — {reviewedAttempt.correct_count}/{reviewedAttempt.total_questions} ({reviewedAttempt.score}%)
              </h2>
              <p className="text-xs text-slate-400">Nộp lúc: {formatTimestamp(reviewedAttempt.submitted_at, timeZone)}</p>
            </div>
            <button type="button" onClick={() => setReviewedAttempt(null)} className="rounded p-1 text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
          </div>

          {reviewedAttempt.weak_topics.length > 0 && (
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-200">
              <strong>Chủ đề cần ôn lại:</strong>{' '}
              {reviewedAttempt.weak_topics.map(w => `${w.topic} (sai ${w.incorrect_count}/${w.total_count})`).join(' · ')}
            </div>
          )}

          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            {reviewedAttempt.question_results.map(r => (
              <div key={r.question_id} className={`rounded-lg border p-3 text-xs ${r.is_correct ? 'border-emerald-500/20 bg-emerald-950/20' : 'border-red-500/20 bg-red-950/20'}`}>
                <div className="flex items-center justify-between font-semibold">
                  <span className="text-white">Câu {r.question_number}: {r.question}</span>
                  <span className={r.is_correct ? 'text-emerald-400 shrink-0 ml-2' : 'text-red-400 shrink-0 ml-2'}>
                    {r.is_correct ? 'Đúng' : 'Sai'}
                  </span>
                </div>
                <p className="mt-1 text-slate-300">
                  Bạn chọn: <strong>{r.selected_answer || 'Chưa chọn'}</strong> · Đáp án đúng: <strong className="text-emerald-300">{r.correct_answer}</strong>
                </p>
                <p className="mt-1 text-slate-400"><strong className="text-slate-300">Giải thích:</strong> {r.explanation}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* VIEW 1: QUIZ LIST */}
      {view === 'list' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setShowNewForm(v => !v)} className="inline-flex items-center text-xs text-emerald-400 hover:underline">
              <Plus className="mr-1 h-3.5 w-3.5" />Tạo khung Quiz mới thủ công
            </button>
          </div>

          {showNewForm && (
            <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-white">Tạo khung Quiz mới (Chờ import câu hỏi)</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label><span className={labelClass}>Tiêu đề *</span><input value={newForm.title} onChange={e => setNewForm(f => ({ ...f, title: e.target.value }))} className={inputClass} placeholder="VD: Quiz 03 — TCP/IP & Subnetting" /></label>
                <label><span className={labelClass}>Chủ đề</span><input value={newForm.topic} onChange={e => setNewForm(f => ({ ...f, topic: e.target.value }))} className={inputClass} /></label>
                <label><span className={labelClass}>Phase</span>
                  <select value={newForm.phase_id} onChange={e => setNewForm(f => ({ ...f, phase_id: e.target.value, week_id: '' }))} className={inputClass}>
                    <option value="">— Không chọn —</option>
                    {phases.map(p => <option key={p.id} value={p.id}>{p.phase_order}. {p.title}</option>)}
                  </select>
                </label>
                <label><span className={labelClass}>Week</span>
                  <select value={newForm.week_id} onChange={e => setNewForm(f => ({ ...f, week_id: e.target.value }))} className={inputClass}>
                    <option value="">— Không chọn —</option>
                    {weeks.filter(w => !newForm.phase_id || w.phase_id === newForm.phase_id).map(w => (
                      <option key={w.id} value={w.id}>Tuần {w.week_number}: {w.title}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block"><span className={labelClass}>Mô tả</span><textarea rows={2} value={newForm.description} onChange={e => setNewForm(f => ({ ...f, description: e.target.value }))} className={inputClass} /></label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewForm(false)} className="px-3 py-1.5 text-xs text-slate-400">Hủy</button>
                <button type="button" disabled={busy} onClick={() => void handleCreatePlaceholder()} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500">Tạo khung Quiz</button>
              </div>
            </section>
          )}

          {quizzes.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center">
              <HelpCircle className="mx-auto mb-3 h-10 w-10 text-slate-600" />
              <p className="text-sm text-slate-300">Chưa có Quiz nào trong Quiz Bank.</p>
              <p className="mt-1 text-xs text-slate-500">Nhấn "Khởi tạo khung Quiz 01 & 02" hoặc "Import Excel / JSON" để bắt đầu.</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {quizzes.map(quiz => {
                const quizAttempts = attemptsByQuiz.get(quiz.id) ?? []
                const latest = quizAttempts[0]
                return (
                  <article key={quiz.id} className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-5">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-[10px]">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">{quiz.topic}</span>
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-slate-300">{quiz.question_count_target} câu mục tiêu</span>
                        {quiz.has_source_questions ? (
                          <span className="inline-flex items-center rounded bg-emerald-500/20 px-2 py-0.5 font-medium text-emerald-300">
                            <ShieldCheck className="mr-1 h-3 w-3" />Đã nạp câu hỏi ({quiz.source_format.toUpperCase()})
                          </span>
                        ) : (
                          <span className="rounded bg-amber-500/20 px-2 py-0.5 font-medium text-amber-300">
                            Chưa có dữ liệu câu hỏi gốc
                          </span>
                        )}
                      </div>
                      <h2 className="text-base font-semibold text-white">{quiz.title}</h2>
                      {quiz.description && <p className="text-xs text-slate-400">{quiz.description}</p>}
                      <p className="text-xs text-slate-500">
                        {quiz.phase_id ? phaseMap.get(quiz.phase_id) : 'Chưa gắn Phase'}
                        {quiz.week_id ? ` · ${weekMap.get(quiz.week_id)}` : ''}
                      </p>
                      {latest && (
                        <p className="text-xs text-emerald-300">
                          Lần gần nhất: {latest.correct_count}/{latest.total_questions} ({latest.score}%) · Tổng {quizAttempts.length} lần làm
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      <div className="flex gap-2">
                        {quiz.has_source_questions ? (
                          <button
                            type="button"
                            onClick={() => void handleStartQuiz(quiz)}
                            disabled={busy}
                            className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                          >
                            {quizAttempts.length ? <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
                            {quizAttempts.length ? 'Làm lại' : 'Bắt đầu làm bài'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setImportTargetId(quiz.id)
                              setImportTargetCount(quiz.question_count_target)
                              setView('import')
                            }}
                            className="inline-flex items-center rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500"
                          >
                            <Upload className="mr-1.5 h-3.5 w-3.5" />Import câu hỏi gốc
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteQuiz(quiz)}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-red-400"
                        aria-label={`Xóa ${quiz.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: IMPORT EXCEL & JSON */}
      {view === 'import' && (
        <section className="space-y-5 rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">Import Quiz từ Excel (.xlsx) hoặc JSON (.json)</h2>
              <p className="mt-1 text-xs text-slate-400">
                Kiểm tra toàn bộ lỗi theo từng dòng, xem trước câu hỏi và chỉ ghi vào database khi bạn xác nhận.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => triggerDownload(createSampleQuizExcelBlob(), 'ot-quiz-template.xlsx')}
                className="inline-flex items-center rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5 text-emerald-400" />
                <Download className="mr-1 h-3 w-3" />Tải Excel Template (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => triggerDownload(new Blob([createSampleQuizJsonText()], { type: 'application/json' }), 'ot-quiz-template.json')}
                className="inline-flex items-center rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <FileJson className="mr-1.5 h-3.5 w-3.5 text-sky-400" />
                <Download className="mr-1 h-3 w-3" />Tải JSON Template
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-400">
            Cột Excel bắt buộc (dòng 1): <code className="text-slate-200">question_number, question, option_A, option_B, option_C, option_D, correct_answer, explanation, topic, difficulty</code>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={labelClass}>Đích đến</span>
              <select
                value={importTargetId}
                onChange={e => { setImportTargetId(e.target.value); setConfirmOverwrite(false) }}
                className={inputClass}
              >
                <option value="">Tạo Quiz mới</option>
                {quizzes.map(q => (
                  <option key={q.id} value={q.id}>
                    Nạp vào: {q.title} ({q.has_source_questions ? 'Đã có câu hỏi' : 'Chờ import'})
                  </option>
                ))}
              </select>
            </label>
            {!selectedTargetQuiz && (
              <label>
                <span className={labelClass}>Tiêu đề Quiz *</span>
                <input value={importTitle} onChange={e => setImportTitle(e.target.value)} className={inputClass} placeholder="VD: Quiz 01 — Introduction to OT Cybersecurity" />
              </label>
            )}
          </div>

          {!selectedTargetQuiz && (
            <div className="grid gap-3 sm:grid-cols-4">
              <label><span className={labelClass}>Chủ đề chính</span><input value={importTopic} onChange={e => setImportTopic(e.target.value)} className={inputClass} /></label>
              <label><span className={labelClass}>Số câu mục tiêu</span><input type="number" min={1} value={importTargetCount} onChange={e => setImportTargetCount(Math.max(1, parseInt(e.target.value) || 20))} className={inputClass} /></label>
              <label><span className={labelClass}>Phase</span>
                <select value={importPhaseId} onChange={e => { setImportPhaseId(e.target.value); setImportWeekId('') }} className={inputClass}>
                  <option value="">— Không chọn —</option>
                  {phases.map(p => <option key={p.id} value={p.id}>{p.phase_order}. {p.title}</option>)}
                </select>
              </label>
              <label><span className={labelClass}>Week</span>
                <select value={importWeekId} onChange={e => setImportWeekId(e.target.value)} className={inputClass}>
                  <option value="">— Không chọn —</option>
                  {weeks.filter(w => !importPhaseId || w.phase_id === importPhaseId).map(w => <option key={w.id} value={w.id}>Tuần {w.week_number}: {w.title}</option>)}
                </select>
              </label>
            </div>
          )}

          {!selectedTargetQuiz && (
            <label className="block"><span className={labelClass}>Mô tả</span><input value={importDescription} onChange={e => setImportDescription(e.target.value)} className={inputClass} placeholder="Ghi chú nguồn đề / phạm vi kiến thức" /></label>
          )}

          <label className="block">
            <span className={labelClass}>Chọn file Excel (.xlsx) hoặc JSON (.json) để kiểm tra trước khi lưu</span>
            <input
              type="file"
              accept=".xlsx,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/json"
              onChange={e => void handleImportFileChange(e.target.files?.[0])}
              className={`${inputClass} file:mr-3 file:rounded file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:text-slate-200`}
            />
            {importFileName && <span className="mt-1 block text-xs text-slate-400">Đã chọn: {importFileName}</span>}
          </label>

          {validation && (
            <div className="space-y-4">
              {validation.errors.length > 0 && (
                <div className="rounded-lg border border-red-500/30 bg-red-950/30 p-4 text-xs text-red-200">
                  <div className="font-semibold">Phát hiện {validation.errors.length} lỗi cần sửa trước khi import:</div>
                  <ul className="mt-2 max-h-48 list-inside list-disc space-y-1 overflow-y-auto">
                    {validation.errors.map((err, idx) => <li key={idx}>{err}</li>)}
                  </ul>
                </div>
              )}

              {validation.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" />Lưu ý kiểm tra:</div>
                  <ul className="mt-1 list-inside list-disc space-y-1">
                    {validation.warnings.map((w, idx) => <li key={idx}>{w}</li>)}
                  </ul>
                </div>
              )}

              {validation.valid && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200">
                    Kiểm tra hợp lệ: {validation.questions.length} câu hỏi sẵn sàng import ({validation.sourceFormat.toUpperCase()}). Xem trước bên dưới trước khi xác nhận lưu.
                  </div>

                  <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-800">
                    <table className="min-w-full divide-y divide-slate-800 text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Câu hỏi</th>
                          <th className="px-3 py-2">Topic</th>
                          <th className="px-3 py-2">Độ khó</th>
                          <th className="px-3 py-2">Đáp án</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800 text-slate-300">
                        {validation.questions.map(q => (
                          <tr key={q.question_number}>
                            <td className="px-3 py-2 font-mono">{q.question_number}</td>
                            <td className="px-3 py-2 max-w-md truncate">{q.question}</td>
                            <td className="px-3 py-2">{q.topic}</td>
                            <td className="px-3 py-2">{q.difficulty}</td>
                            <td className="px-3 py-2 font-semibold text-emerald-300">{q.correct_answer}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {requiresOverwriteConfirmation && (
                    <label className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
                      <input type="checkbox" checked={confirmOverwrite} onChange={e => setConfirmOverwrite(e.target.checked)} className="mt-0.5 accent-amber-500" />
                      <span>Quiz "{selectedTargetQuiz?.title}" đã có câu hỏi. Tôi xác nhận muốn thay thế bộ câu hỏi hiện tại (lịch sử các lần nộp bài trước vẫn được giữ nguyên trong quiz_attempts; chọn "Tạo Quiz mới" nếu muốn giữ riêng cả hai bộ câu hỏi).</span>
                    </label>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy || (requiresOverwriteConfirmation && !confirmOverwrite)}
                      onClick={() => void handleConfirmImport()}
                      className="inline-flex items-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                      Xác nhận Import {validation.questions.length} câu hỏi
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* VIEW 3: HISTORY & WEAK TOPICS */}
      {view === 'history' && (
        <div className="space-y-4">
          {aggregatedWeakTopics.length > 0 && (
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <h2 className="text-sm font-semibold text-amber-300">Thống kê chủ đề cần củng cố (từ các lần nộp bài)</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {aggregatedWeakTopics.map(wt => (
                  <span key={wt.topic} className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200">
                    {wt.topic}: sai {wt.incorrect}/{wt.total} lượt
                  </span>
                ))}
              </div>
            </section>
          )}

          {attempts.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center">
              <History className="mx-auto mb-3 h-10 w-10 text-slate-600" />
              <p className="text-sm text-slate-300">Chưa có lần làm bài nào được ghi nhận.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {attempts.map(att => {
                const quizTitle = quizMap.get(att.quiz_id)?.title ?? 'Quiz'
                const durationSec = Math.max(0, Math.round((Date.parse(att.submitted_at) - Date.parse(att.started_at)) / 1000))
                return (
                  <div key={att.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-xs">
                    <div>
                      <h3 className="text-sm font-semibold text-white">{quizTitle}</h3>
                      <p className="mt-1 flex flex-wrap items-center gap-3 text-slate-400">
                        <span>Nộp lúc: {formatTimestamp(att.submitted_at, timeZone)}</span>
                        <span className="inline-flex items-center"><Clock className="mr-1 h-3 w-3" />{durationSec}s</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-lg bg-emerald-500/15 px-3 py-1 text-sm font-bold text-emerald-300">
                        {att.correct_count}/{att.total_questions} ({att.score}%)
                      </span>
                      <button
                        type="button"
                        onClick={() => setReviewedAttempt(att)}
                        className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                      >
                        Xem đáp án & giải thích
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
