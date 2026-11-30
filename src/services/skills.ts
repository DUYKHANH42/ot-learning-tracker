import { supabase } from '../lib/supabase'
import type { Skill } from '../types/database'

type SkillInsert = Omit<Skill, 'id' | 'created_at' | 'updated_at'>
type SkillUpdate = Partial<Omit<Skill, 'id' | 'user_id' | 'created_at' | 'updated_at'>>

export async function getSkills(userId: string): Promise<Skill[]> {
  const { data, error } = await supabase
    .from('skills')
    .select('*')
    .eq('user_id', userId)
    .order('category', { ascending: true })

  if (error) throw error
  return data ?? []
}

export async function createSkill(skill: SkillInsert): Promise<Skill> {
  const { data, error } = await supabase
    .from('skills')
    .insert(skill)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function updateSkill(id: string, updates: SkillUpdate): Promise<Skill> {
  const { data, error } = await supabase
    .from('skills')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deleteSkill(id: string): Promise<void> {
  const { error } = await supabase.from('skills').delete().eq('id', id)
  if (error) throw error
}
