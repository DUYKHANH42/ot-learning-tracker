import { supabase } from '../lib/supabase'
import type { Phase } from '../types/database'

type PhaseInsert = Omit<Phase, 'id' | 'created_at' | 'updated_at'>
type PhaseUpdate = Partial<Omit<Phase, 'id' | 'user_id' | 'roadmap_id' | 'created_at' | 'updated_at'>>

export async function getPhasesByRoadmap(roadmapId: string): Promise<Phase[]> {
  const { data, error } = await supabase
    .from('phases')
    .select('*')
    .eq('roadmap_id', roadmapId)
    .order('phase_order', { ascending: true })

  if (error) throw error
  return data ?? []
}

export async function createPhase(phase: PhaseInsert): Promise<Phase> {
  const { data, error } = await supabase
    .from('phases')
    .insert(phase)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function updatePhase(id: string, updates: PhaseUpdate): Promise<Phase> {
  const { data, error } = await supabase
    .from('phases')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deletePhase(id: string): Promise<void> {
  const { error } = await supabase.from('phases').delete().eq('id', id)
  if (error) throw error
}
