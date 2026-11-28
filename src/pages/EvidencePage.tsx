import React from 'react'

export const EvidencePage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-white">Kho lưu trữ bằng chứng (Evidence Vault)</h1>
      <p className="text-sm text-slate-400">
        Lưu trữ an toàn các tệp tin bài lab, file capture PCAP, ảnh cấu hình mạng. Quyền truy cập private.
      </p>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl text-slate-400 text-sm">
        Sẽ được kết nối lưu trữ Supabase Storage trong <strong className="text-slate-200">Milestone 5</strong>.
      </div>
    </div>
  )
}
