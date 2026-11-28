import React, { useState } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { ShieldCheck, Lock, Mail, AlertCircle, Loader2 } from 'lucide-react'

export const LoginPage: React.FC = () => {
  const { user, isConfigured, signInWithPassword } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Nếu người dùng đã đăng nhập, tự động chuyển về trang chủ Dashboard
  if (user) {
    return <Navigate to="/" replace />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!email.trim() || !password) {
      setErrorMessage('Vui lòng nhập đầy đủ Email và Mật khẩu.')
      return
    }

    setIsSubmitting(true)

    const { error } = await signInWithPassword(email.trim(), password)

    if (error) {
      setIsSubmitting(false)
      // Dịch các thông báo lỗi thông dụng sang tiếng Việt dễ hiểu cho người học
      if (error.message.includes('Invalid login credentials')) {
        setErrorMessage('Email hoặc mật khẩu không chính xác.')
      } else if (error.message.includes('Email not confirmed')) {
        setErrorMessage('Email này chưa được xác nhận trong Supabase.')
      } else {
        setErrorMessage(error.message)
      }
      return
    }

    setIsSubmitting(false)
    navigate('/', { replace: true })
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-12">
      <div className="max-w-md w-full space-y-8 bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-xl">
        <div className="text-center">
          <div className="inline-flex p-3 bg-emerald-500/10 text-emerald-400 rounded-xl border border-emerald-500/20 mb-3">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white">
            OT Learning Tracker
          </h2>
          <p className="mt-1 text-xs text-slate-400 font-mono">
            Hệ thống quản lý bằng chứng học tập OT Cybersecurity
          </p>
        </div>

        {!isConfigured && (
          <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-300 text-xs space-y-1">
            <div className="font-semibold flex items-center">
              <AlertCircle className="w-4 h-4 mr-1 shrink-0" />
              Chưa thiết lập kết nối Supabase
            </div>
            <p className="text-slate-400">
              Vui lòng tạo tệp <code className="bg-slate-800 px-1 py-0.5 rounded text-slate-200">.env</code> từ <code className="bg-slate-800 px-1 py-0.5 rounded text-slate-200">.env.example</code> và điền <code className="text-slate-200">VITE_SUPABASE_URL</code> cùng <code className="text-slate-200">VITE_SUPABASE_ANON_KEY</code> từ Supabase Project của bạn.
            </p>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-300 text-xs flex items-center">
            <AlertCircle className="w-4 h-4 mr-2 shrink-0 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Email đăng nhập
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ten_ban@example.com"
                disabled={isSubmitting || !isConfigured}
                className="block w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Mật khẩu
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                disabled={isSubmitting || !isConfigured}
                className="block w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !isConfigured}
            className="w-full mt-2 flex items-center justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Đang xác thực...
              </>
            ) : (
              'Đăng nhập'
            )}
          </button>
        </form>

        <div className="text-center text-xs text-slate-500 font-mono">
          Chỉ dành cho tài khoản cá nhân của chủ sở hữu lộ trình.
        </div>
      </div>
    </div>
  )
}
