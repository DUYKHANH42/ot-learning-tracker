import React, { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { ShieldCheck, Lock, AlertCircle, CheckCircle2, Loader2, ArrowLeft, Eye, EyeOff, LayoutDashboard, LogOut } from 'lucide-react'

export const ResetPasswordPage: React.FC = () => {
  const { session, loading, isPasswordRecovery, setIsPasswordRecovery, clearRecoveryFlow, updatePassword, signOut, isConfigured } = useAuth()
  const navigate = useNavigate()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)

  useEffect(() => {
    // 1. Kiểm tra tham số lỗi từ Supabase trên URL hash (ví dụ: liên kết hết hạn, token không hợp lệ)
    const hash = window.location.hash
    if (hash) {
      try {
        const params = new URLSearchParams(hash.substring(1))
        const error = params.get('error')
        const errorDescription = params.get('error_description')
        const errorCode = params.get('error_code')

        if (error || errorDescription || errorCode) {
          clearRecoveryFlow()
          if (errorCode === 'otp_expired' || errorDescription?.includes('expired') || errorDescription?.includes('invalid')) {
            setLinkError('Liên kết khôi phục mật khẩu đã hết hạn hoặc không hợp lệ. Vui lòng yêu cầu liên kết mới từ trang Đăng nhập.')
          } else {
            setLinkError(errorDescription || 'Không thể xác thực liên kết khôi phục. Vui lòng thử lại.')
          }
          // Xóa hash chứa lỗi để làm sạch thanh URL
          window.history.replaceState(null, '', window.location.pathname)
          return
        }

        // Nếu hash chứa access_token khôi phục và type=recovery, kích hoạt cờ recovery
        if (hash.includes('access_token') && hash.includes('type=recovery')) {
          setIsPasswordRecovery(true)
        }
      } catch {
        // Bỏ qua lỗi phân tích URL
      }
    }
  }, [setIsPasswordRecovery, clearRecoveryFlow])

  // Khi phiên và Supabase Auth đã khởi tạo xong và nhận diện được recovery session, làm sạch URL hash
  useEffect(() => {
    if (!loading && session && isPasswordRecovery) {
      if (window.location.hash && window.location.hash.includes('access_token')) {
        window.history.replaceState(null, '', window.location.pathname)
      }
    }
  }, [loading, session, isPasswordRecovery])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return

    setErrorMessage(null)
    setSuccessMessage(null)

    // Xác thực phiên hợp lệ
    if (!session || !isPasswordRecovery) {
      setErrorMessage('Phiên khôi phục không còn hiệu lực. Vui lòng yêu cầu liên kết mới.')
      return
    }

    if (!password || !confirmPassword) {
      setErrorMessage('Vui lòng nhập đầy đủ mật khẩu mới và xác nhận mật khẩu.')
      return
    }

    if (password.length < 6) {
      setErrorMessage('Mật khẩu mới phải có độ dài tối thiểu từ 6 ký tự.')
      return
    }

    if (password !== confirmPassword) {
      setErrorMessage('Mật khẩu xác nhận không khớp. Vui lòng kiểm tra lại.')
      return
    }

    setIsSubmitting(true)

    const { error: updateError } = await updatePassword(password)

    if (updateError) {
      setIsSubmitting(false)
      if (updateError.message.includes('same_password')) {
        setErrorMessage('Mật khẩu mới không được trùng với mật khẩu cũ.')
      } else {
        setErrorMessage(updateError.message || 'Không thể cập nhật mật khẩu. Phiên khôi phục có thể đã hết hạn.')
      }
      return
    }

    setSuccessMessage('Mật khẩu của bạn đã được cập nhật thành công!')

    // Đăng xuất phiên tạm và chuyển về trang đăng nhập sau khi hoàn thành
    setTimeout(async () => {
      const { error: signOutError } = await signOut()
      if (signOutError) {
        // Đảm bảo cờ recovery đã được dọn dẹp
        clearRecoveryFlow()
      }
      navigate('/login?reset=success', { replace: true })
    }, 1500)
  }

  // 1. Trạng thái đang tải dữ liệu auth từ Supabase (loại bỏ hoàn toàn timeout 500ms giả định)
  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-slate-300">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-400 mb-3" />
        <p className="text-sm font-mono">Đang xác thực phiên khôi phục mật khẩu...</p>
      </div>
    )
  }

  // 2. Trạng thái liên kết bị lỗi hoặc hết hạn
  if (linkError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-12">
        <div className="max-w-md w-full space-y-6 bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-xl text-center">
          <div className="inline-flex p-3 bg-red-500/10 text-red-400 rounded-xl border border-red-500/20">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white">
            Liên kết khôi phục không hợp lệ
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            {linkError}
          </p>
          <div className="pt-2">
            <Link
              to="/login"
              className="inline-flex items-center justify-center py-2.5 px-4 rounded-lg text-sm font-medium text-white bg-slate-800 hover:bg-slate-700 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Quay lại Đăng nhập
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // 3. Phân biệt phiên đăng nhập bình thường với phiên recovery:
  // Nếu có session nhưng KHÔNG phải recovery flow
  if (session && !isPasswordRecovery) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-12">
        <div className="max-w-md w-full space-y-6 bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-xl text-center">
          <div className="inline-flex p-3 bg-blue-500/10 text-blue-400 rounded-xl border border-blue-500/20">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white">
            Đang đăng nhập phiên thông thường
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Bạn hiện đang đăng nhập với tài khoản <strong className="text-slate-200">{session.user.email}</strong>. Đây không phải là luồng khôi phục mật khẩu. Để đổi mật khẩu, vui lòng sử dụng mục Cài đặt hoặc đăng xuất nếu muốn khôi phục tài khoản khác.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              to="/"
              className="inline-flex items-center justify-center py-2.5 px-4 rounded-lg text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-500 transition-colors"
            >
              <LayoutDashboard className="w-4 h-4 mr-2" />
              Về Bảng điều khiển
            </Link>
            <button
              onClick={async () => {
                await signOut()
                navigate('/login')
              }}
              className="inline-flex items-center justify-center py-2.5 px-4 rounded-lg text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
            >
              <LogOut className="w-4 h-4 mr-2" />
              Đăng xuất
            </button>
          </div>
        </div>
      </div>
    )
  }

  // 4. Nếu không có session hợp lệ
  if (!session || !isPasswordRecovery) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-12">
        <div className="max-w-md w-full space-y-6 bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-xl text-center">
          <div className="inline-flex p-3 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white">
            Không tìm thấy phiên khôi phục
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Phiên khôi phục mật khẩu không tồn tại hoặc đã hết hạn. Vui lòng quay lại trang Đăng nhập để gửi lại yêu cầu mới.
          </p>
          <div className="pt-2">
            <Link
              to="/login"
              className="inline-flex items-center justify-center py-2.5 px-4 rounded-lg text-sm font-medium text-white bg-slate-800 hover:bg-slate-700 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Quay lại Đăng nhập
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // 5. Phiên khôi phục hoàn toàn hợp lệ -> Hiển thị form đặt lại mật khẩu
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-12">
      <div className="max-w-md w-full space-y-8 bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-xl">
        <div className="text-center">
          <div className="inline-flex p-3 bg-emerald-500/10 text-emerald-400 rounded-xl border border-emerald-500/20 mb-3">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white">
            Đặt lại mật khẩu
          </h2>
          <p className="mt-1 text-xs text-slate-400 font-mono">
            Nhập mật khẩu mới cho tài khoản OT Learning Tracker của bạn
          </p>
        </div>

        {errorMessage && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-300 text-xs flex items-center">
            <AlertCircle className="w-4 h-4 mr-2 shrink-0 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-300 text-xs flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
            <div>
              <p className="font-semibold">{successMessage}</p>
              <p className="text-slate-400 mt-0.5">Đang chuyển hướng về trang Đăng nhập...</p>
            </div>
          </div>
        )}

        {!successMessage && (
          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Mật khẩu mới
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  disabled={isSubmitting || !isConfigured}
                  className="block w-full pl-9 pr-10 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-300"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Xác nhận mật khẩu mới
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  disabled={isSubmitting || !isConfigured}
                  className="block w-full pl-9 pr-10 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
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
                  Đang cập nhật...
                </>
              ) : (
                'Cập nhật mật khẩu'
              )}
            </button>
          </form>
        )}

        <div className="text-center pt-2">
          <Link
            to="/login"
            className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Quay lại Đăng nhập
          </Link>
        </div>
      </div>
    </div>
  )
}
