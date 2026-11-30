import referenceCatalog from '../../docs/curriculum/reference-catalog.json'
import itemIndex from '../../docs/curriculum/curriculum-item-index.json'

type Curriculum = typeof import('../../docs/curriculum/ot-cybersecurity-24-month-curriculum.json')
type CurriculumItem = Curriculum['weeks'][number]['learning_items'][number]
type CurriculumWeek = Curriculum['weeks'][number]
type CurriculumMonth = Curriculum['months'][number]
type CurriculumPhase = Curriculum['phases'][number]

export interface MatchedCurriculumLesson {
  key: string
  item: CurriculumItem
  week: CurriculumWeek
  month: CurriculumMonth
  phase: CurriculumPhase
}

export interface CurriculumReference {
  id: string
  links: { title: string; url: string }[]
  attribution: string
  use: string
  access_note: string
}

const referencesById = new Map((referenceCatalog as CurriculumReference[]).map((reference) => [reference.id, reference]))

const lessonsByTitle = new Map<string, (typeof itemIndex)[number][]>()
for (const lesson of itemIndex) {
  const matches = lessonsByTitle.get(lesson.title) ?? []
  matches.push(lesson)
  lessonsByTitle.set(lesson.title, matches)
}

/**
 * Current schema has no persisted definition_key. Exact, unique title matching
 * lets the reader associate a database LearningItem at runtime without storing
 * curriculum content in progress rows or fabricating database IDs.
 */
export function getCurriculumDefinitionKey(title: string, estimatedMinutes: number): string | null {
  const matches = lessonsByTitle.get(title)
  if (matches?.length !== 1) return null
  const [lesson] = matches
  return lesson.estimated_minutes === estimatedMinutes ? lesson.definition_key : null
}

export async function loadCurriculumLesson(definitionKey: string): Promise<MatchedCurriculumLesson | null> {
  const { default: curriculum } = await import('../../docs/curriculum/ot-cybersecurity-24-month-curriculum.json')
  for (const week of curriculum.weeks) {
    const item = week.learning_items.find((candidate) => candidate.definition_key === definitionKey)
    if (!item) continue
    const month = curriculum.months.find((entry) => entry.definition_key === week.month_key)
    const phase = curriculum.phases.find((entry) => entry.definition_key === week.phase_key)
    return month && phase ? { key: definitionKey, item, week, month, phase } : null
  }
  return null
}

export async function loadCurriculumLessonsForMonth(monthNumber: number): Promise<MatchedCurriculumLesson[]> {
  const { default: curriculum } = await import('../../docs/curriculum/ot-cybersecurity-24-month-curriculum.json')
  const month = curriculum.months.find((entry) => entry.month_number === monthNumber)
  if (!month) return []

  const lessons: MatchedCurriculumLesson[] = []
  for (const week of curriculum.weeks.filter((entry) => entry.month_key === month.definition_key)) {
    const phase = curriculum.phases.find((entry) => entry.definition_key === week.phase_key)
    if (!phase) continue
    for (const item of week.learning_items) {
      lessons.push({ key: item.definition_key, item, week, month, phase })
    }
  }
  return lessons
}

export function getCurriculumReferences(ids: string[]): CurriculumReference[] {
  return ids.flatMap((id) => {
    const reference = referencesById.get(id)
    return reference ? [reference] : []
  })
}
