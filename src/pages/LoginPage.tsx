import React, { useState, useEffect } from 'react'
import { useNavigate, Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { ShieldCheck, Lock, Mail, AlertCircle, Loader2, ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react'

export const LoginPage: React.FC = () => {
  const { user, isConfigured, isPasswordRecovery, signInWithPassword, resetPasswordForEmail } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  // State quản lý chế độ hiển thị: đăng nhập thông thường hoặc quên mật khẩu
  const [mode, setMode] = useState<'login' | 'forgot_password'>('login')

  // State biểu mẫu đăng nhập
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // State biểu mẫu quên mật khẩu
  const [resetEmail, setResetEmail] = useState('')
  const [resetSent, setResetSent] = useState(false)

  // Thông báo phản hồi
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successBanner, setSuccessBanner] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Kiểm tra nếu người dùng vừa đặt lại mật khẩu thành công và được chuyển hướng về /login?reset=success
  useEffect(() => {
    if (searchParams.get('reset') === 'success') {
      setSuccessBanner('Mật khẩu của bạn đã được cập nhật thành công. Vui lòng đăng nhập với mật khẩu mới.')
    }
  }, [searchParams])

  // Nếu người dùng đang trong phiên khôi phục mật khẩu (từ link email), tự động chuyển hướng sang /reset-password
  if (isPasswordRecovery) {
    return <Navigate to="/reset-password" replace />
  }

  // Nếu người dùng đã đăng nhập bình thường, chuyển hướng về Dashboard
  if (user) {
    return <Navigate to="/" replace />
  }

  // Xử lý gửi biểu mẫu đăng nhập
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessBanner(null)

    if (!email.trim() || !password) {
      setErrorMessage('Vui lòng nhập đầy đủ Email và Mật khẩu.')
      return
    }

    setIsSubmitting(true)

    const { error } = await signInWithPassword(email.trim(), password)

    if (error) {
      setIsSubmitting(false)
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

  // Xử lý gửi email khôi phục mật khẩu
  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!resetEmail.trim()) {
      setErrorMessage('Vui lòng nhập địa chỉ Email của bạn.')
      return
    }

    setIsSubmitting(true)

    const { error } = await resetPasswordForEmail(resetEmail.trim())

    setIsSubmitting(false)

    if (error) {
      if (error.message.includes('rate limit')) {
        setErrorMessage('Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau ít phút.')
      } else {
        setErrorMessage('Không thể gửi liên kết khôi phục. Vui lòng kiểm tra lại email.')
      }
      return
    }

    setResetSent(true)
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
            {mode === 'login'
              ? 'Hệ thống quản lý bằng chứng học tập OT Cybersecurity'
              : 'Khôi phục quyền truy cập tài khoản'}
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

        {successBanner && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-300 text-xs flex items-center">
            <CheckCircle2 className="w-4 h-4 mr-2 shrink-0 text-emerald-400" />
            <span>{successBanner}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-300 text-xs flex items-center">
            <AlertCircle className="w-4 h-4 mr-2 shrink-0 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Chế độ 1: Biểu mẫu Đăng nhập */}
        {mode === 'login' && (
          <form className="mt-6 space-y-4" onSubmit={handleLogin}>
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
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-300">
                  Mật khẩu
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot_password')
                    setErrorMessage(null)
                    setResetSent(false)
                    setResetEmail(email)
                  }}
                  className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
                >
                  Quên mật khẩu?
                </button>
              </div>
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
        )}

        {/* Chế độ 2: Biểu mẫu Quên mật khẩu */}
        {mode === 'forgot_password' && (
          <div className="mt-6 space-y-4">
            {resetSent ? (
              <div className="space-y-4">
                <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-300 text-xs space-y-2">
                  <div className="font-semibold flex items-center">
                    <CheckCircle2 className="w-4 h-4 mr-1.5 shrink-0 text-emerald-400" />
                    Đã gửi liên kết khôi phục!
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    Một email chứa liên kết đặt lại mật khẩu đã được gửi đến <strong className="text-white">{resetEmail}</strong>. Vui lòng kiểm tra hộp thư của bạn (kể cả thư mục Spam/Junk).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMode('login')
                    setResetSent(false)
                    setErrorMessage(null)
                  }}
                  className="w-full flex items-center justify-center py-2.5 px-4 rounded-lg text-sm font-medium text-white bg-slate-800 hover:bg-slate-700 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Quay lại Đăng nhập
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <p className="text-xs text-slate-400 leading-relaxed">
                  Nhập địa chỉ email đã đăng ký. Chúng tôi sẽ gửi một liên kết an toàn giúp bạn đặt lại mật khẩu mới.
                </p>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Email của bạn
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="ten_ban@example.com"
                      disabled={isSubmitting || !isConfigured}
                      className="block w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !isConfigured}
                  className="w-full flex items-center justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Đang gửi liên kết...
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-4 h-4 mr-2" />
                      Gửi liên kết khôi phục
                    </>
                  )}
                </button>

                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login')
                      setErrorMessage(null)
                    }}
                    className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                    Quay lại Đăng nhập
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        <div className="text-center text-xs text-slate-500 font-mono">
          Chỉ dành cho tài khoản cá nhân của chủ sở hữu lộ trình.
        </div>
      </div>
    </div>
  )
}
