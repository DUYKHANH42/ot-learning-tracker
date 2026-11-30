import { supabase } from '../lib/supabase'
import type { Lab } from '../types/database'

type LabInsert = Omit<Lab, 'id' | 'created_at' | 'updated_at'>
type LabUpdate = Partial<Omit<Lab, 'id' | 'user_id' | 'created_at' | 'updated_at'>>

export async function getLabs(userId: string): Promise<Lab[]> {
  const { data, error } = await supabase
    .from('labs')
    .select('*')
    .eq('user_id', userId)
    .order('lab_date', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function createLab(lab: LabInsert): Promise<Lab> {
  const { data, error } = await supabase
    .from('labs')
    .insert(lab)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function updateLab(id: string, updates: LabUpdate): Promise<Lab> {
  const { data, error } = await supabase
    .from('labs')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deleteLab(id: string): Promise<void> {
  const { error } = await supabase.from('labs').delete().eq('id', id)
  if (error) throw error
}
