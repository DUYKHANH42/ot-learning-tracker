import React from 'react'

export const LabsPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-white">Thực hành Lab (Lab Records)</h1>
      <p className="text-sm text-slate-400">
        Ghi lại các bài thực hành Wireshark, Modbus, Packet Tracer, Firewall, v.v. Lưu lại cả những lần thất bại và giải pháp xử lý sự cố.
      </p>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl text-slate-400 text-sm">
        Sẽ được kết nối dữ liệu Supabase trong <strong className="text-slate-200">Milestone 4</strong>.
      </div>
    </div>
  )
}
