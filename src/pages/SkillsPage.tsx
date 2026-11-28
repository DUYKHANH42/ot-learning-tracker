import React from 'react'

export const SkillsPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-white">Theo dõi kỹ năng (Skill Tracker)</h1>
      <p className="text-sm text-slate-400">
        Đánh giá kỹ năng từ Level 0 đến 4 dựa trên năng lực thực tiễn, không tự động tính theo giờ học.
      </p>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl text-slate-400 text-sm">
        Sẽ được kết nối dữ liệu Supabase trong <strong className="text-slate-200">Milestone 6</strong>.
      </div>
    </div>
  )
}
