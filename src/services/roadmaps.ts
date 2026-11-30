import { supabase } from '../lib/supabase'
import type { Roadmap } from '../types/database'

type RoadmapInsert = Omit<Roadmap, 'id' | 'created_at' | 'updated_at'>
type RoadmapUpdate = Partial<Omit<Roadmap, 'id' | 'user_id' | 'created_at' | 'updated_at'>>

export async function getRoadmaps(userId: string): Promise<Roadmap[]> {
  const { data, error } = await supabase
    .from('roadmaps')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function getRoadmap(id: string): Promise<Roadmap | null> {
  const { data, error } = await supabase
    .from('roadmaps')
    .select('*')
    .eq('id', id)
    .single()

  if (error) {
    if (error.code === 'PGRST116') return null
    throw error
  }
  return data
}

export async function createRoadmap(roadmap: RoadmapInsert): Promise<Roadmap> {
  const { data, error } = await supabase
    .from('roadmaps')
    .insert(roadmap)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function updateRoadmap(id: string, updates: RoadmapUpdate): Promise<Roadmap> {
  const { data, error } = await supabase
    .from('roadmaps')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deleteRoadmap(id: string): Promise<void> {
  const { error } = await supabase.from('roadmaps').delete().eq('id', id)
  if (error) throw error
}
