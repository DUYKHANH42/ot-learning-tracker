import React from 'react'
import { ShieldCheck, Calendar, BookOpen, FlaskConical, Award } from 'lucide-react'

export const DashboardPage: React.FC = () => {
  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">OT Cybersecurity Learning Dashboard</h1>
        <p className="text-sm text-slate-400 mt-1">
          Hành trình 24 tháng: Không gamification ảo — Chỉ ghi nhận bằng chứng thực tế và năng lực xác thực.
        </p>
      </div>

      {/* Overview Cards (Sẽ liên kết dữ liệu thực tế tại các milestone kế tiếp) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Giai đoạn hiện tại</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">Chưa bắt đầu</div>
          <p className="text-xs text-slate-500 mt-1">Khởi tạo ở Milestone 2 (Roadmap)</p>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Buổi học đã ghi</span>
            <BookOpen className="w-4 h-4 text-blue-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">0 phiên</div>
          <p className="text-xs text-slate-500 mt-1">Khởi tạo ở Milestone 3 (Journal)</p>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Bài Lab thực hành</span>
            <FlaskConical className="w-4 h-4 text-purple-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">0 bài (0 lỗi)</div>
          <p className="text-xs text-slate-500 mt-1">Khởi tạo ở Milestone 4 (Labs)</p>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs uppercase font-semibold">Kỹ năng đánh giá</span>
            <Award className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 text-lg font-bold text-white">0 kỹ năng</div>
          <p className="text-xs text-slate-500 mt-1">Khởi tạo ở Milestone 6 (Skills)</p>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h2 className="text-base font-semibold text-white mb-2 flex items-center">
          <Calendar className="w-4 h-4 mr-2 text-emerald-400" />
          Nguyên tắc bằng chứng học tập (Evidence Levels 0 - 4)
        </h2>
        <ul className="text-xs text-slate-400 space-y-2 font-mono">
          <li>• <span className="text-slate-300 font-semibold">Level 0:</span> Kế hoạch dự kiến, chưa có bằng chứng.</li>
          <li>• <span className="text-slate-300 font-semibold">Level 1:</span> Ghi chép bài học bằng ngôn từ tự diễn giải.</li>
          <li>• <span className="text-slate-300 font-semibold">Level 2:</span> Thực hành có lệnh, các bước hoặc ảnh chụp màn hình.</li>
          <li>• <span className="text-slate-300 font-semibold">Level 3:</span> Kết quả đã xác minh, có thể tái tạo độc lập.</li>
          <li>• <span className="text-slate-300 font-semibold">Level 4:</span> Tự giải thích quyết định kỹ thuật, giới hạn và xử lý sự cố (yêu cầu giải trình).</li>
        </ul>
      </div>
    </div>
  )
}
