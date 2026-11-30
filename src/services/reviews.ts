import { supabase } from '../lib/supabase'
import type { Review } from '../types/database'

type ReviewInsert = Omit<Review, 'id' | 'created_at' | 'updated_at'>
type ReviewUpdate = Partial<Omit<Review, 'id' | 'user_id' | 'created_at' | 'updated_at'>>

export async function getReviews(userId: string): Promise<Review[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('user_id', userId)
    .order('reviewed_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function createReview(review: ReviewInsert): Promise<Review> {
  const { data, error } = await supabase
    .from('reviews')
    .insert(review)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function updateReview(id: string, updates: ReviewUpdate): Promise<Review> {
  const { data, error } = await supabase
    .from('reviews')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deleteReview(id: string): Promise<void> {
  const { error } = await supabase.from('reviews').delete().eq('id', id)
  if (error) throw error
}
