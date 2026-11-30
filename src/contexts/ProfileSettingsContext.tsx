import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { getProfile } from '../services/profiles'
import type { Profile } from '../types/database'

interface ProfileSettingsValue {
  profile: Profile | null
  loading: boolean
  error: string | null
  reloadProfile: () => Promise<Profile | null>
  setProfile: (profile: Profile | null) => void
}

const ProfileSettingsContext = createContext<ProfileSettingsValue | undefined>(undefined)

export const ProfileSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef(0)

  const reloadProfile = useCallback(async () => {
    const requestId = ++requestRef.current
    if (!user) {
      setProfile(null)
      setError(null)
      setLoading(false)
      return null
    }
    setLoading(true)
    setError(null)
    setProfile(null)
    try {
      const result = await getProfile(user.id)
      if (requestId === requestRef.current) setProfile(result)
      return requestId === requestRef.current ? result : null
    } catch (caught) {
      if (requestId === requestRef.current) {
        setError(caught instanceof Error ? caught.message : 'Unable to load your profile settings.')
        setProfile(null)
      }
      return null
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [user])

  useEffect(() => { void reloadProfile() }, [reloadProfile])

  return (
    <ProfileSettingsContext.Provider value={{ profile, loading, error, reloadProfile, setProfile }}>
      {children}
    </ProfileSettingsContext.Provider>
  )
}

export function useProfileSettings(): ProfileSettingsValue {
  const value = useContext(ProfileSettingsContext)
  if (!value) throw new Error('useProfileSettings must be used within ProfileSettingsProvider')
  return value
}
