import React from 'react'

export const ReviewsPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-white">Hệ thống ôn tập (Review System)</h1>
      <p className="text-sm text-slate-400">
        Lên lịch ôn tập ngắt quãng (spaced repetition), tự đánh giá điểm yếu và ghi chú phản tư.
      </p>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl text-slate-400 text-sm">
        Sẽ được kết nối dữ liệu Supabase trong <strong className="text-slate-200">Milestone 4</strong>.
      </div>
    </div>
  )
}
