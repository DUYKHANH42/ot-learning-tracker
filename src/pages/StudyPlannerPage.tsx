import React from 'react'

export const StudyPlannerPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-white">Kế hoạch học tập (Study Planner)</h1>
      <p className="text-sm text-slate-400">
        Lên lịch học, đặt mục tiêu buổi học và theo dõi tiến độ tuần.
      </p>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl text-slate-400 text-sm">
        Sẽ được kết nối dữ liệu Supabase trong <strong className="text-slate-200">Milestone 3</strong>.
      </div>
    </div>
  )
}
