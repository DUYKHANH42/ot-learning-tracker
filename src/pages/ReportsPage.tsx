import React from 'react'

export const ReportsPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-white">Báo cáo tiến độ (Progress Reports)</h1>
      <p className="text-sm text-slate-400">
        Xuất báo cáo theo tuần, tháng hoặc từng giai đoạn dưới định dạng JSON & Markdown có thể in hoặc chia sẻ.
      </p>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl text-slate-400 text-sm">
        Sẽ được kết nối dữ liệu trong <strong className="text-slate-200">Milestone 7</strong>.
      </div>
    </div>
  )
}
