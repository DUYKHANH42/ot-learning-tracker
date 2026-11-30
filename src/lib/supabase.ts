import { createClient } from '@supabase/supabase-js'

// Lấy biến môi trường từ Vite (.env)
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || ''
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || ''

// Kiểm tra xem đã cấu hình Supabase hợp lệ hay chưa
export const isSupabaseConfigured = Boolean(
  supabaseUrl && 
  supabaseAnonKey && 
  supabaseUrl !== 'https://your-project-id.supabase.co'
)

// Khởi tạo Supabase client dùng chung
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder'
)

export function getSupabaseProjectRef(): string | null {
  try {
    const hostname = new URL(supabaseUrl).hostname
    const suffix = '.supabase.co'
    if (!hostname.endsWith(suffix)) return null
    const projectRef = hostname.slice(0, -suffix.length)
    return projectRef && !projectRef.includes('.') ? projectRef : null
  } catch {
    return null
  }
}
