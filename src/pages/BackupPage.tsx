import React from 'react'

export const BackupPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-white">Sao lưu & Phục hồi (Backup & Restore)</h1>
      <p className="text-sm text-slate-400">
        Bảo đảm tính sở hữu dữ liệu trọn đời: Xuất toàn bộ CSDL ra JSON, tải toàn bộ evidence và kiểm tra trước khi phục hồi.
      </p>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl text-slate-400 text-sm">
        Sẽ được hoàn thiện trong <strong className="text-slate-200">Milestone 7</strong>.
      </div>
    </div>
  )
}
