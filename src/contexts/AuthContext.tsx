import React, { createContext, useContext, useEffect, useState } from 'react'
import type { User, Session, AuthError } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured } from '../lib/supabase'

const RECOVERY_MARKER_KEY = 'ot_recovery_flow_active'

interface AuthContextType {
  user: User | null
  session: Session | null
  loading: boolean
  isConfigured: boolean
  isPasswordRecovery: boolean
  setIsPasswordRecovery: (val: boolean) => void
  clearRecoveryFlow: () => void
  signInWithPassword: (email: string, password: string) => Promise<{ error: AuthError | null }>
  resetPasswordForEmail: (email: string) => Promise<{ error: AuthError | null }>
  updatePassword: (newPassword: string) => Promise<{ error: AuthError | null }>
  signOut: () => Promise<{ error: Error | null }>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  
  // Khởi tạo trạng thái recovery: kiểm tra sessionStorage (hỗ trợ F5 refresh mà không lưu token)
  // hoặc URL hash ban đầu chứa type=recovery
  const [isPasswordRecovery, setIsPasswordRecoveryState] = useState<boolean>(() => {
    try {
      const hasMarker = sessionStorage.getItem(RECOVERY_MARKER_KEY) === 'true'
      const hasHash = typeof window !== 'undefined' && Boolean(window.location.hash?.includes('type=recovery'))
      return hasMarker || hasHash
    } catch {
      return false
    }
  })

  const setIsPasswordRecovery = (val: boolean) => {
    setIsPasswordRecoveryState(val)
    try {
      if (val) {
        sessionStorage.setItem(RECOVERY_MARKER_KEY, 'true')
      } else {
        sessionStorage.removeItem(RECOVERY_MARKER_KEY)
      }
    } catch {
      // Bỏ qua lỗi truy cập sessionStorage nếu ở chế độ restricted browser
    }
  }

  const clearRecoveryFlow = () => {
    setIsPasswordRecovery(false)
    try {
      sessionStorage.removeItem(RECOVERY_MARKER_KEY)
    } catch {
      // Bỏ qua lỗi
    }
  }

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    // 1. Kiểm tra session hiện tại khi ứng dụng khởi động
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      
      // Nếu không có session hợp lệ, hủy cờ recovery marker
      if (!session) {
        clearRecoveryFlow()
      }
      setLoading(false)
    }).catch(() => {
      clearRecoveryFlow()
      setLoading(false)
    })

    // 2. Đăng ký theo dõi sự kiện authentication từ Supabase
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true)
      } else if (event === 'SIGNED_OUT') {
        clearRecoveryFlow()
      }

      setSession(session)
      setUser(session?.user ?? null)

      // Nếu session bị xóa, xóa cờ recovery
      if (!session && event !== 'PASSWORD_RECOVERY') {
        clearRecoveryFlow()
      }

      setLoading(false)
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [])

  const signInWithPassword = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return {
        error: {
          name: 'ConfigurationError',
          message: 'Chưa cấu hình Supabase URL và Anon Key trong tệp .env.',
          status: 400,
        } as AuthError,
      }
    }

    const result = await supabase.auth.signInWithPassword({ email, password })
    return { error: result.error }
  }

  const resetPasswordForEmail = async (email: string) => {
    if (!isSupabaseConfigured) {
      return {
        error: {
          name: 'ConfigurationError',
          message: 'Chưa cấu hình Supabase URL và Anon Key trong tệp .env.',
          status: 400,
        } as AuthError,
      }
    }

    // Yêu cầu chuyển hướng trực tiếp tới trang /reset-password
    const result = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    return { error: result.error }
  }

  const updatePassword = async (newPassword: string) => {
    if (!isSupabaseConfigured) {
      return {
        error: {
          name: 'ConfigurationError',
          message: 'Chưa cấu hình Supabase URL và Anon Key trong tệp .env.',
          status: 400,
        } as AuthError,
      }
    }

    const result = await supabase.auth.updateUser({ password: newPassword })
    return { error: result.error }
  }

  const signOut = async (): Promise<{ error: Error | null }> => {
    clearRecoveryFlow()
    setSession(null)
    setUser(null)

    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase.auth.signOut()
        if (error) {
          return { error }
        }
      } catch (err) {
        return { error: err as Error }
      }
    }
    return { error: null }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        isConfigured: isSupabaseConfigured,
        isPasswordRecovery,
        setIsPasswordRecovery,
        clearRecoveryFlow,
        signInWithPassword,
        resetPasswordForEmail,
        updatePassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
