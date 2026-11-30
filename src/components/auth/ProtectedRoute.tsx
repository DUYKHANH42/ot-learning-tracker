import React from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { Loader2 } from 'lucide-react'

export const ProtectedRoute: React.FC = () => {
  const { user, loading, isPasswordRecovery } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-slate-300">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-400 mb-3" />
        <p className="text-sm font-mono">Đang kiểm tra phiên đăng nhập...</p>
      </div>
    )
  }

  // Nếu người dùng đang trong phiên khôi phục mật khẩu, bắt buộc chuyển đến trang đặt lại mật khẩu
  if (isPasswordRecovery) {
    return <Navigate to="/reset-password" replace />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}
