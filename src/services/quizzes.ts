import { supabase } from '../lib/supabase'
import type { ImportedQuizQuestion } from '../lib/quizImport'
import type { Quiz, QuizAnswerLetter, QuizAttempt, QuizQuestion } from '../types/database'

export async function getQuizzes(userId: string): Promise<Quiz[]> {
  const { data, error } = await supabase
    .from('quizzes')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })

  if (error) throw error
  return data ?? []
}

/**
 * Fetches questions for taking/viewing a quiz.
 * Security: quiz_questions table does NOT contain correct_answer or explanation.
 */
export async function getQuizQuestions(quizId: string): Promise<QuizQuestion[]> {
  const { data, error } = await supabase
    .from('quiz_questions')
    .select('*')
    .eq('quiz_id', quizId)
    .order('question_number', { ascending: true })

  if (error) throw error
  return data ?? []
}

export async function getQuizAttempts(userId: string): Promise<QuizAttempt[]> {
  const { data, error } = await supabase
    .from('quiz_attempts')
    .select('*')
    .eq('user_id', userId)
    .order('submitted_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function createPlaceholderQuiz(payload: {
  user_id: string
  phase_id: string | null
  week_id: string | null
  title: string
  description: string | null
  topic: string
  question_count_target: number
}): Promise<Quiz> {
  const { data, error } = await supabase
    .from('quizzes')
    .insert({
      ...payload,
      source_format: 'placeholder',
      has_source_questions: false,
    })
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function updateQuizMeta(
  quizId: string,
  userId: string,
  updates: Partial<Pick<Quiz, 'title' | 'description' | 'topic' | 'phase_id' | 'week_id' | 'question_count_target'>>
): Promise<Quiz> {
  const { data, error } = await supabase
    .from('quizzes')
    .update(updates)
    .eq('id', quizId)
    .eq('user_id', userId)
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function deleteQuiz(quizId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('quizzes')
    .delete()
    .eq('id', quizId)
    .eq('user_id', userId)

  if (error) throw error
}

export async function importQuizWithQuestionsRpc(params: {
  title: string
  description: string | null
  topic: string
  phase_id: string | null
  week_id: string | null
  question_count_target: number
  source_format: 'json' | 'xlsx' | 'manual'
  questions: ImportedQuizQuestion[]
  replaceQuizId?: string | null
}): Promise<string> {
  const { data, error } = await supabase.rpc('import_quiz_with_questions', {
    p_quiz: {
      title: params.title.trim(),
      description: params.description?.trim() || null,
      topic: params.topic.trim() || 'OT Fundamentals',
      phase_id: params.phase_id || null,
      week_id: params.week_id || null,
      question_count_target: params.question_count_target,
      source_format: params.source_format,
    },
    p_questions: params.questions,
    p_replace_quiz_id: params.replaceQuizId || null,
  })

  if (error) throw error
  return String(data)
}

export async function submitQuizAttemptRpc(params: {
  quizId: string
  answers: Record<string, QuizAnswerLetter>
  startedAt: string
}): Promise<QuizAttempt> {
  const { data, error } = await supabase.rpc('submit_quiz_attempt', {
    p_quiz_id: params.quizId,
    p_answers: params.answers,
    p_started_at: params.startedAt,
  })

  if (error) throw error
  return data as QuizAttempt
}
