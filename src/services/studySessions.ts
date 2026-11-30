import { supabase } from '../lib/supabase'
import type { StudySession } from '../types/database'

type StudySessionInsert = Omit<StudySession, 'id' | 'created_at' | 'updated_at'>
type StudySessionUpdate = Partial<Omit<StudySession, 'id' | 'user_id' | 'created_at' | 'updated_at'>>

export async function getStudySessions(userId: string): Promise<StudySession[]> {
  const { data, error } = await supabase
    .from('study_sessions')
    .select('*')
    .eq('user_id', userId)
    .order('studied_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function createStudySession(session: StudySessionInsert): Promise<StudySession> {
  const { data, error } = await supabase
    .from('study_sessions')
    .insert(session)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function updateStudySession(id: string, updates: StudySessionUpdate): Promise<StudySession> {
  const { data, error } = await supabase
    .from('study_sessions')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deleteStudySession(id: string): Promise<void> {
  const { error } = await supabase.from('study_sessions').delete().eq('id', id)
  if (error) throw error
}
