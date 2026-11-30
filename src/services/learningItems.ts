import { supabase } from '../lib/supabase'
import type { LearningItem } from '../types/database'

type LearningItemInsert = Omit<LearningItem, 'id' | 'created_at' | 'updated_at'>
type LearningItemUpdate = Partial<Omit<LearningItem, 'id' | 'user_id' | 'week_id' | 'created_at' | 'updated_at'>>

export async function getLearningItemsByWeek(weekId: string): Promise<LearningItem[]> {
  const { data, error } = await supabase
    .from('learning_items')
    .select('*')
    .eq('week_id', weekId)
    .order('created_at', { ascending: true })

  if (error) throw error
  return data ?? []
}

export async function getAllLearningItems(userId: string): Promise<LearningItem[]> {
  const { data, error } = await supabase
    .from('learning_items')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function createLearningItem(item: LearningItemInsert): Promise<LearningItem> {
  const { data, error } = await supabase
    .from('learning_items')
    .insert(item)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function updateLearningItem(id: string, updates: LearningItemUpdate): Promise<LearningItem> {
  const { data, error } = await supabase
    .from('learning_items')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deleteLearningItem(id: string): Promise<void> {
  const { error } = await supabase.from('learning_items').delete().eq('id', id)
  if (error) throw error
}
