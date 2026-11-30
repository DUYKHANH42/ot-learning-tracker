import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Calendar, BookOpen, FlaskConical, Award, Loader2,
  AlertCircle, Map, ClipboardCheck, Archive, TrendingUp
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useProfileSettings } from '../contexts/ProfileSettingsContext'
import { formatTimestamp } from '../lib/dateTime'
import { supabase } from '../lib/supabase'

interface DashboardStats {
  activePhase: string | null
  totalSessions: number
  totalStudyMinutes: number
  totalLabs: number
  failedLabs: number
  totalReviews: number
  totalSkills: number
  totalEvidence: number
  recentSessions: Array<{ id: string; title: string; studied_at: string; duration_minutes: number }>
  recentLabs: Array<{ id: string; title: string; lab_date: string; status: string }>
}

export const DashboardPage: React.FC = () => {
  const { user } = useAuth()
  const { profile } = useProfileSettings()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    if (!user) {
      setLoading(false)
      setError('Không tìm thấy phiên đăng nhập. Vui lòng đăng nhập lại.')
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)

    async function loadStats() {
      try {
        // Load all stats in parallel
        const [
          phasesRes,
          sessionsRes,
          labsRes,
          reviewsRes,
          skillsRes,
          evidenceRes,
          recentSessionsRes,
          recentLabsRes,
        ] = await Promise.all([
          supabase.from('phases').select('title, status').eq('user_id', user!.id).eq('status', 'in_progress').limit(1),
          supabase.from('study_sessions').select('id, duration_minutes').eq('user_id', user!.id),
          supabase.from('labs').select('id, status').eq('user_id', user!.id),
          supabase.from('reviews').select('id').eq('user_id', user!.id),
          supabase.from('skills').select('id').eq('user_id', user!.id),
          supabase.from('evidence').select('id').eq('user_id', user!.id),
          supabase.from('study_sessions').select('id, title, studied_at, duration_minutes').eq('user_id', user!.id).order('studied_at', { ascending: false }).limit(5),
          supabase.from('labs').select('id, title, lab_date, status').eq('user_id', user!.id).order('lab_date', { ascending: false }).limit(5),
        ])

        if (cancelled) return

        const queryResults = [phasesRes, sessionsRes, labsRes, reviewsRes, skillsRes, evidenceRes, recentSessionsRes, recentLabsRes]
        const failedQuery = queryResults.find(result => result.error)
        if (failedQuery?.error) throw failedQuery.error

        const sessions = sessionsRes.data ?? []
        const labs = labsRes.data ?? []

        setStats({
          activePhase: phasesRes.data?.[0]?.title ?? null,
          totalSessions: sessions.length,
          totalStudyMinutes: sessions.reduce((sum, s) => sum + (s.duration_minutes || 0), 0),
          totalLabs: labs.length,
          // The current schema has no failed status. Do not classify planned or in-progress labs as failures.
          failedLabs: labs.filter(l => l.status === 'failed').length,
          totalReviews: reviewsRes.data?.length ?? 0,
          totalSkills: skillsRes.data?.length ?? 0,
          totalEvidence: evidenceRes.data?.length ?? 0,
          recentSessions: recentSessionsRes.data ?? [],
          recentLabs: recentLabsRes.data ?? [],
        })
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Lỗi tải dữ liệu dashboard')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadStats()
    return () => { cancelled = true }
  }, [user, retryCount])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-400 mr-2" />
        <span className="text-slate-400 text-sm">Đang tải Dashboard...</span>
      </div>
    )
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto p-6 bg-red-500/10 border border-red-500/20 rounded-xl text-red-300 text-sm flex items-center">
        <AlertCircle className="w-5 h-5 mr-2 shrink-0" />
        <span className="flex-1">{error}</span>
        <button onClick={() => setRetryCount(count => count + 1)} className="ml-3 underline">Thử tải lại</button>
      </div>
    )
  }

  const s = stats!
  const totalHours = Math.round(s.totalStudyMinutes / 60 * 10) / 10

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">OT Cybersecurity Learning Dashboard</h1>
        <p className="text-sm text-slate-400 mt-1">
          Hành trình 24 tháng: Không gamification ảo — Chỉ ghi nhận bằng chứng thực tế và năng lực xác thực.
        </p>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link to="/roadmap" className="bg-slate-900 border border-slate-800 p-4 rounded-xl hover:border-emerald-500/30 transition-colors">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Giai đoạn hiện tại</span>
            <Map className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">{s.activePhase || 'Chưa bắt đầu'}</div>
          <p className="text-xs text-slate-500 mt-1">{s.activePhase ? 'Đang hoạt động' : 'Tạo Roadmap để bắt đầu'}</p>
        </Link>

        <Link to="/journal" className="bg-slate-900 border border-slate-800 p-4 rounded-xl hover:border-blue-500/30 transition-colors">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Buổi học đã ghi</span>
            <BookOpen className="w-4 h-4 text-blue-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">{s.totalSessions} phiên</div>
          <p className="text-xs text-slate-500 mt-1">Tổng: {totalHours} giờ học</p>
        </Link>

        <Link to="/labs" className="bg-slate-900 border border-slate-800 p-4 rounded-xl hover:border-purple-500/30 transition-colors">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Bài Lab thực hành</span>
            <FlaskConical className="w-4 h-4 text-purple-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">{s.totalLabs} bài</div>
          <p className="text-xs text-slate-500 mt-1">{s.totalLabs > 0 ? `${s.failedLabs} thất bại` : 'Tạo bài Lab đầu tiên'}</p>
        </Link>

        <Link to="/skills" className="bg-slate-900 border border-slate-800 p-4 rounded-xl hover:border-amber-500/30 transition-colors">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Kỹ năng đánh giá</span>
            <Award className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">{s.totalSkills} kỹ năng</div>
          <p className="text-xs text-slate-500 mt-1">{s.totalSkills > 0 ? 'Đang theo dõi' : 'Thêm kỹ năng để theo dõi'}</p>
        </Link>
      </div>

      {/* Additional Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link to="/reviews" className="bg-slate-900 border border-slate-800 p-4 rounded-xl hover:border-cyan-500/30 transition-colors">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Ôn tập</span>
            <ClipboardCheck className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">{s.totalReviews}</div>
        </Link>

        <Link to="/evidence" className="bg-slate-900 border border-slate-800 p-4 rounded-xl hover:border-orange-500/30 transition-colors">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Bằng chứng</span>
            <Archive className="w-4 h-4 text-orange-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">{s.totalEvidence} tệp</div>
        </Link>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Tổng giờ học</span>
            <TrendingUp className="w-4 h-4 text-green-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">{totalHours}h</div>
        </div>
      </div>

      {/* Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Study Sessions */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-white mb-3 flex items-center">
            <BookOpen className="w-4 h-4 mr-2 text-blue-400" />
            Buổi học gần đây
          </h2>
          {s.recentSessions.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có buổi học nào. <Link to="/journal" className="text-emerald-400 hover:underline">Ghi nhận buổi học đầu tiên →</Link></p>
          ) : (
            <ul className="space-y-2">
              {s.recentSessions.map(session => (
                <li key={session.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-200 truncate mr-2">{session.title}</span>
                  <span className="text-slate-500 shrink-0">
                    {session.duration_minutes} phút · {formatTimestamp(session.studied_at, profile?.timezone || 'Asia/Ho_Chi_Minh')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Labs */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-white mb-3 flex items-center">
            <FlaskConical className="w-4 h-4 mr-2 text-purple-400" />
            Lab thực hành gần đây
          </h2>
          {s.recentLabs.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có bài Lab nào. <Link to="/labs" className="text-emerald-400 hover:underline">Tạo bài Lab đầu tiên →</Link></p>
          ) : (
            <ul className="space-y-2">
              {s.recentLabs.map(lab => (
                <li key={lab.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-200 truncate mr-2">{lab.title}</span>
                  <span className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium ${lab.status === 'completed' || lab.status === 'verified' ? 'bg-emerald-500/10 text-emerald-400' :
                      lab.status === 'in_progress' ? 'bg-blue-500/10 text-blue-400' :
                        'bg-slate-700 text-slate-400'
                    }`}>
                    {lab.status === 'planned' ? 'Kế hoạch' : lab.status === 'in_progress' ? 'Đang thực hiện' : lab.status === 'completed' ? 'Hoàn thành' : 'Xác minh'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Evidence Levels Reference */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h2 className="text-base font-semibold text-white mb-2 flex items-center">
          <Calendar className="w-4 h-4 mr-2 text-emerald-400" />
          Nguyên tắc bằng chứng học tập (Evidence Levels 0 - 4)
        </h2>
        <ul className="text-xs text-slate-400 space-y-2 font-mono">
          <li>• <span className="text-slate-300 font-semibold">Level 0:</span> Kế hoạch dự kiến, chưa có bằng chứng.</li>
          <li>• <span className="text-slate-300 font-semibold">Level 1:</span> Ghi chép bài học bằng ngôn từ tự diễn giải.</li>
          <li>• <span className="text-slate-300 font-semibold">Level 2:</span> Thực hành có lệnh, các bước hoặc ảnh chụp màn hình.</li>
          <li>• <span className="text-slate-300 font-semibold">Level 3:</span> Kết quả đã xác minh, có thể tái tạo độc lập.</li>
          <li>• <span className="text-slate-300 font-semibold">Level 4:</span> Tự giải thích quyết định kỹ thuật, giới hạn và xử lý sự cố (yêu cầu giải trình).</li>
        </ul>
      </div>
    </div>
  )
}
