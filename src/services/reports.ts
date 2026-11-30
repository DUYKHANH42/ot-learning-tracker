import { supabase } from '../lib/supabase'
import { getProfile } from './profiles'
import { getSkills } from './skills'
import type { EvidenceLevel, LearningStatus } from '../types/database'

export type ReportRange = 'this_week' | 'this_month' | 'last_30_days' | 'last_90_days' | 'custom'
export type ActivitySession = { title: string; studied_at: string; duration_minutes: number; evidence_level: EvidenceLevel }
export type ActivityLab = { title: string; lab_date: string; status: LearningStatus }
export type ActivityReview = { title: string; reviewed_at: string; score: number | null; max_score: number | null }
export type ActivityEvidence = { file_name: string; mime_type: string; file_size: number; created_at: string; skill_id: string | null; lab_id: string | null; review_id: string | null }
export type SkillEvidenceLink = { skill_id: string | null; lab_id: string | null }

export interface ReportsData {
  timezone: string
  startDate: string
  endDate: string
  sessions: ActivitySession[]
  labs: ActivityLab[]
  reviews: ActivityReview[]
  evidence: ActivityEvidence[]
  skills: Awaited<ReturnType<typeof getSkills>>
  skillEvidence: SkillEvidenceLink[]
}

const PAGE_SIZE = 500

async function fetchPages<T>(
  loadPage: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await loadPage(from, from + PAGE_SIZE - 1)
    if (error) throw error
    const page = data ?? []
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
  }
}

function dateKeyInZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function addDays(dateKey: string, count: number): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + count))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

function startOfWeek(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return addDays(dateKey, -((weekday + 6) % 7))
}

function midnightUtc(dateKey: string, timeZone: string): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const desired = Date.UTC(year, month - 1, day)
  let guess = desired
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  })

  // Resolve local midnight in the requested zone, including daylight-saving transitions.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = formatter.formatToParts(new Date(guess))
    const values = Object.fromEntries(parts.map(part => [part.type, Number(part.value)]))
    const renderedAsUtc = Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second)
    const adjustment = desired - renderedAsUtc
    if (adjustment === 0) break
    guess += adjustment
  }
  return new Date(guess).toISOString()
}

export async function loadReports(
  userId: string,
  range: ReportRange,
  customStart?: string,
  customEnd?: string
): Promise<ReportsData> {
  const profile = await getProfile(userId)
  let timeZone = profile?.timezone || 'Asia/Ho_Chi_Minh'
  try { new Intl.DateTimeFormat('en-US', { timeZone }).format() } catch { timeZone = 'Asia/Ho_Chi_Minh' }

  const today = dateKeyInZone(new Date(), timeZone)
  let startDate: string
  let endDate = today
  if (range === 'this_week') startDate = startOfWeek(today)
  else if (range === 'this_month') startDate = `${today.slice(0, 7)}-01`
  else if (range === 'last_90_days') startDate = addDays(today, -89)
  else if (range === 'custom') {
    if (!customStart || !customEnd || customStart > customEnd) throw new Error('Choose a valid custom start and end date.')
    startDate = customStart
    endDate = customEnd
  } else startDate = addDays(today, -29)

  const startUtc = midnightUtc(startDate, timeZone)
  const endUtc = midnightUtc(addDays(endDate, 1), timeZone)
  const [sessions, labs, reviews, evidence, skills, skillEvidence] = await Promise.all([
    fetchPages(async (from, to) => await supabase.from('study_sessions')
      .select('title, studied_at, duration_minutes, evidence_level')
      .eq('user_id', userId).gte('studied_at', startUtc).lt('studied_at', endUtc)
      .order('studied_at', { ascending: true }).range(from, to)),
    fetchPages(async (from, to) => await supabase.from('labs')
      .select('title, lab_date, status')
      .eq('user_id', userId).gte('lab_date', startDate).lte('lab_date', endDate)
      .order('lab_date', { ascending: true }).range(from, to)),
    fetchPages(async (from, to) => await supabase.from('reviews')
      .select('title, reviewed_at, score, max_score')
      .eq('user_id', userId).gte('reviewed_at', startUtc).lt('reviewed_at', endUtc)
      .order('reviewed_at', { ascending: true }).range(from, to)),
    fetchPages(async (from, to) => await supabase.from('evidence')
      .select('file_name, mime_type, file_size, created_at, skill_id, lab_id, review_id')
      .eq('user_id', userId).gte('created_at', startUtc).lt('created_at', endUtc)
      .order('created_at', { ascending: true }).range(from, to)),
    getSkills(userId),
    fetchPages(async (from, to) => await supabase.from('evidence')
      .select('id, skill_id, lab_id')
      .eq('user_id', userId).not('skill_id', 'is', null).order('id').range(from, to)),
  ])

  return { timezone: timeZone, startDate, endDate, sessions, labs, reviews, evidence, skills, skillEvidence }
}

export function getDateKeyForReport(value: string, timeZone: string): string {
  return dateKeyInZone(new Date(value), timeZone)
}

export function getReportWeekStart(dateKey: string): string {
  return startOfWeek(dateKey)
}
