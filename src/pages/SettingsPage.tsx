import React from 'react'

export const SettingsPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-white">Cài đặt ứng dụng (Settings)</h1>
      <p className="text-sm text-slate-400">
        Cấu hình múi giờ (mặc định Asia/Ho_Chi_Minh), quản lý tài khoản và thông tin lưu trữ.
      </p>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl text-slate-400 text-sm">
        Sẽ kết nối thông tin người dùng trong các Milestone tiếp theo.
      </div>
    </div>
  )
}
