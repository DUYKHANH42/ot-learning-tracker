import React from 'react'

export const RoadmapPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-white">Lộ trình học tập (Roadmap)</h1>
      <p className="text-sm text-slate-400">
        Quản lý 6 giai đoạn trọng tâm của 24 tháng OT Cybersecurity (Phần cứng, Mạng, Hệ thống công nghiệp, IEC 62443, v.v.).
      </p>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl text-slate-400 text-sm">
        Sẽ được kết nối dữ liệu Supabase trong <strong className="text-slate-200">Milestone 2</strong>.
      </div>
    </div>
  )
}
