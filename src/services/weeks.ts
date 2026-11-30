import { supabase } from '../lib/supabase'
import type { Week } from '../types/database'

type WeekInsert = Omit<Week, 'id' | 'created_at' | 'updated_at'>
type WeekUpdate = Partial<Omit<Week, 'id' | 'user_id' | 'phase_id' | 'created_at' | 'updated_at'>>

export async function getWeeksByPhase(phaseId: string): Promise<Week[]> {
  const { data, error } = await supabase
    .from('weeks')
    .select('*')
    .eq('phase_id', phaseId)
    .order('week_number', { ascending: true })

  if (error) throw error
  return data ?? []
}

export async function getAllWeeks(userId: string): Promise<Week[]> {
  const { data, error } = await supabase
    .from('weeks')
    .select('*')
    .eq('user_id', userId)
    .order('week_number', { ascending: true })

  if (error) throw error
  return data ?? []
}

export async function createWeek(week: WeekInsert): Promise<Week> {
  const { data, error } = await supabase
    .from('weeks')
    .insert(week)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function updateWeek(id: string, updates: WeekUpdate): Promise<Week> {
  const { data, error } = await supabase
    .from('weeks')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deleteWeek(id: string): Promise<void> {
  const { error } = await supabase.from('weeks').delete().eq('id', id)
  if (error) throw error
}
