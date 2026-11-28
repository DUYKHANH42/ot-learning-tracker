import React from 'react'

export const LoginPage: React.FC = () => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 space-y-6">
        <h2 className="text-xl font-bold text-center text-white">Đăng nhập OT Learning Tracker</h2>
        <p className="text-sm text-slate-400 text-center">
          Trang đăng nhập sẽ được cấu hình kết nối với Supabase Auth ở <strong className="text-slate-200">Milestone 1</strong>.
        </p>
      </div>
    </div>
  )
}
