import { supabase } from '../lib/supabase'
import type { Profile } from '../types/database'

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single()

  if (error) {
    // profiles.id is a primary key, so the filtered query cannot return multiple rows.
    // PostgREST's single-object response reports PGRST116 when it returns no visible row.
    if (error.code === 'PGRST116') return null
    throw error
  }
  return data
}

export async function recoverMissingProfile(expectedUserId: string): Promise<{ profile: Profile; created: boolean }> {
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData.user) {
    throw new Error('Your authenticated session could not be verified. Sign in again before creating a profile.')
  }
  const user = authData.user
  if (user.id !== expectedUserId) {
    throw new Error('The signed-in account changed. Reload Settings and retry; no profile was created.')
  }

  // Recheck immediately before INSERT so a profile created since page load is never overwritten.
  const currentProfile = await getProfile(user.id)
  if (currentProfile) return { profile: currentProfile, created: false }

  const emailName = user.email?.split('@')[0]?.trim()
  const { data, error } = await supabase
    .from('profiles')
    .insert({
      id: user.id,
      display_name: emailName || null,
      timezone: 'Asia/Ho_Chi_Minh',
    })
    .select('*')
    .single()

  if (!error && data) return { profile: data, created: true }

  if (error?.code === '23505') {
    const existingProfile = await getProfile(user.id)
    if (existingProfile) return { profile: existingProfile, created: false }
    throw new Error('A profile ID conflict occurred, but the existing profile is not visible to this account. No existing row was changed.')
  }

  if (error) throw error
  throw new Error('The profile insert completed without returning a profile row. Reload Settings and check again.')
}

export async function updateProfile(
  userId: string,
  updates: { display_name?: string | null; timezone?: string }
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select()
    .single()

  if (error) throw error
  return data
}
