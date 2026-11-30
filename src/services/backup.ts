import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { ALLOWED_EVIDENCE_MIME_TYPES, EVIDENCE_BUCKET, MAX_FILE_SIZE_BYTES } from '../lib/storage'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import packageJson from '../../package.json'

export const BACKUP_FORMAT_VERSION = 2
export const STAGING_PROJECT_REF = 'kocihpymaazddfvcvmwt'
export const PRODUCTION_PROJECT_REF = 'jixgzxjmqianjvshwizk'
export const MAX_BACKUP_UNCOMPRESSED_BYTES = 100 * 1024 * 1024
export const MAX_BACKUP_ARCHIVE_BYTES = 120 * 1024 * 1024
const MAX_ARCHIVE_ENTRIES = 10000

const PAGE_SIZE = 500
const STORAGE_PAGE_SIZE = 100
export const BACKUP_TABLES = [
  'profiles',
  'roadmaps',
  'phases',
  'curriculum_months',
  'weeks',
  'learning_items',
  'study_sessions',
  'labs',
  'reviews',
  'skills',
  'evidence',
  'learning_item_competencies',
  'learning_item_labs',
  'evidence_requirements',
  'evidence_requirement_evidence',
  'milestones',
  'milestone_requirements',
  'skill_assessments',
  'skill_assessment_evidence',
] as const
const TABLES = BACKUP_TABLES

const LEGACY_TABLES = [
  'profiles', 'roadmaps', 'phases', 'weeks', 'learning_items',
  'study_sessions', 'labs', 'reviews', 'skills', 'evidence',
] as const

export type BackupTableName = (typeof TABLES)[number]
type TableName = BackupTableName
type Row = Record<string, unknown>
export type BackupData = Record<TableName, Row[]>

type ValueKind = 'string' | 'nullableString' | 'number' | 'nullableNumber' | 'boolean'
const SCHEMA: Record<TableName, Record<string, ValueKind>> = {
  profiles: { id: 'string', display_name: 'nullableString', timezone: 'string', created_at: 'string', updated_at: 'string' },
  roadmaps: { id: 'string', user_id: 'string', title: 'string', description: 'nullableString', start_date: 'nullableString', target_end_date: 'nullableString', is_active: 'boolean', created_at: 'string', updated_at: 'string' },
  phases: { id: 'string', user_id: 'string', roadmap_id: 'string', title: 'string', phase_order: 'number', description: 'nullableString', start_month: 'nullableNumber', end_month: 'nullableNumber', status: 'string', created_at: 'string', updated_at: 'string' },
  curriculum_months: { id: 'string', user_id: 'string', phase_id: 'string', month_number: 'number', title: 'string', objectives: 'nullableString', core_knowledge: 'nullableString', expected_outcomes: 'nullableString', monthly_deliverables: 'nullableString', created_at: 'string', updated_at: 'string' },
  weeks: { id: 'string', user_id: 'string', phase_id: 'string', month_id: 'nullableString', week_number: 'number', title: 'string', objectives: 'nullableString', deliverables: 'nullableString', start_date: 'nullableString', end_date: 'nullableString', status: 'string', created_at: 'string', updated_at: 'string' },
  learning_items: { id: 'string', user_id: 'string', week_id: 'string', title: 'string', content_markdown: 'nullableString', estimated_minutes: 'number', status: 'string', item_type: 'nullableString', created_at: 'string', updated_at: 'string' },
  study_sessions: { id: 'string', user_id: 'string', learning_item_id: 'nullableString', phase_id: 'nullableString', week_id: 'nullableString', title: 'string', studied_at: 'string', duration_minutes: 'number', what_learned: 'nullableString', blockers: 'nullableString', next_action: 'nullableString', evidence_level: 'number', created_at: 'string', updated_at: 'string' },
  labs: { id: 'string', user_id: 'string', phase_id: 'nullableString', week_id: 'nullableString', title: 'string', objective: 'nullableString', lab_date: 'string', environment: 'nullableString', tools: 'nullableString', prerequisites: 'nullableString', steps: 'nullableString', expected_result: 'nullableString', actual_result: 'nullableString', troubleshooting: 'nullableString', lessons_learned: 'nullableString', status: 'string', evidence_level: 'number', created_at: 'string', updated_at: 'string' },
  reviews: { id: 'string', user_id: 'string', phase_id: 'nullableString', week_id: 'nullableString', title: 'string', reviewed_at: 'string', score: 'nullableNumber', max_score: 'nullableNumber', weak_areas: 'nullableString', reflection: 'nullableString', next_review_at: 'nullableString', created_at: 'string', updated_at: 'string' },
  skills: { id: 'string', user_id: 'string', name: 'string', category: 'string', description: 'nullableString', current_level: 'number', target_level: 'number', assessment_note: 'nullableString', last_assessed_at: 'nullableString', created_at: 'string', updated_at: 'string' },
  evidence: { id: 'string', user_id: 'string', study_session_id: 'nullableString', lab_id: 'nullableString', review_id: 'nullableString', skill_id: 'nullableString', file_name: 'string', mime_type: 'string', file_size: 'number', storage_path: 'string', description: 'nullableString', created_at: 'string' },
  learning_item_competencies: { id: 'string', user_id: 'string', learning_item_id: 'string', skill_id: 'string', target_level: 'number', mapping_note: 'nullableString', created_at: 'string', updated_at: 'string' },
  learning_item_labs: { id: 'string', user_id: 'string', learning_item_id: 'string', lab_id: 'string', created_at: 'string' },
  evidence_requirements: { id: 'string', user_id: 'string', learning_item_id: 'nullableString', lab_id: 'nullableString', title: 'string', description: 'nullableString', acceptance_criteria: 'nullableString', minimum_count: 'number', is_mandatory: 'boolean', created_at: 'string', updated_at: 'string' },
  evidence_requirement_evidence: { id: 'string', user_id: 'string', requirement_id: 'string', evidence_id: 'string', created_at: 'string' },
  milestones: { id: 'string', user_id: 'string', phase_id: 'string', month_id: 'nullableString', title: 'string', description: 'nullableString', completion_criteria: 'nullableString', target_date: 'nullableString', created_at: 'string' },
  milestone_requirements: { id: 'string', user_id: 'string', milestone_id: 'string', requirement_type: 'string', learning_item_id: 'nullableString', lab_id: 'nullableString', evidence_requirement_id: 'nullableString', skill_id: 'nullableString', minimum_level: 'nullableNumber', description: 'nullableString' },
  skill_assessments: { id: 'string', user_id: 'string', skill_id: 'string', assessed_level: 'number', assessment_note: 'nullableString', assessment_method: 'nullableString', assessed_at: 'string', assessed_by: 'nullableString', created_at: 'string' },
  skill_assessment_evidence: { id: 'string', user_id: 'string', skill_assessment_id: 'string', evidence_id: 'string', created_at: 'string' },
}

const LEGACY_SCHEMA: Record<(typeof LEGACY_TABLES)[number], Record<string, ValueKind>> = {
  profiles: SCHEMA.profiles,
  roadmaps: SCHEMA.roadmaps,
  phases: SCHEMA.phases,
  weeks: { id: 'string', user_id: 'string', phase_id: 'string', week_number: 'number', title: 'string', objectives: 'nullableString', deliverables: 'nullableString', start_date: 'nullableString', end_date: 'nullableString', status: 'string', created_at: 'string', updated_at: 'string' },
  learning_items: { id: 'string', user_id: 'string', week_id: 'string', title: 'string', content_markdown: 'nullableString', estimated_minutes: 'number', status: 'string', created_at: 'string', updated_at: 'string' },
  study_sessions: SCHEMA.study_sessions,
  labs: SCHEMA.labs,
  reviews: SCHEMA.reviews,
  skills: SCHEMA.skills,
  evidence: SCHEMA.evidence,
}

export interface BackupFileEntry {
  archivePath: string
  storagePath: string
  size: number
  mimeType: string
  sha256: string
}

export interface BackupManifest {
  format: 'ot-learning-tracker-backup'
  formatVersion: number
  createdAt: string
  applicationVersion: string
  ownerId: string
  tables: Record<TableName, { count: number; columns: string[] }>
  recordsPath: string
  recordsSha256: string
  files: BackupFileEntry[]
  totalUncompressedBytes: number
  warnings: string[]
}

export interface BackupProgress {
  stage: string
  current?: number
  total?: number
}

export interface BackupResult {
  blob: Blob
  manifest: BackupManifest
}

export interface ValidationResult {
  manifest: BackupManifest
  data: BackupData
  fileBytes: Map<string, Uint8Array>
  recordsBytes: Uint8Array
  warnings: string[]
}

export interface MigrationArchiveValidation extends ValidationResult {
  archiveSha256: string
}

export function assertBackupDataValid(data: unknown, ownerId: string): asserts data is BackupData {
  validateData(data, ownerId)
}

export interface RestorePreflight {
  conflicts: string[]
  warnings: string[]
  alreadyPresent: number
  recordsToInsert: number
  filesToUpload: number
  filesAlreadyPresent: number
}

export interface RestoreProgress extends BackupProgress {
  insertedRecords?: number
  uploadedFiles?: number
}

export interface RestoreResult {
  insertedRecords: number
  uploadedFiles: number
  skippedRecords: number
  skippedFiles: number
}

export interface OnlineIntegrityResult {
  recordCount: number
  evidenceCount: number
  missingFiles: string[]
  unexpectedFiles: string[]
  sizeMismatches: string[]
  relationshipErrors: string[]
}

function fail(message: string): never {
  throw new Error(message)
}

async function requireOwner(expectedUserId?: string): Promise<string> {
  if (!isSupabaseConfigured) fail('Supabase is not configured. Backup and restore are unavailable.')
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) fail('Your authenticated session could not be verified. Sign in again and retry.')
  if (expectedUserId && expectedUserId !== data.user.id) fail('The backup belongs to a different account. Cross-account restore is not supported.')
  return data.user.id
}

async function fetchTable(table: TableName, ownerId: string): Promise<Row[]> {
  const ownerColumn = table === 'profiles' ? 'id' : 'user_id'
  const result: Row[] = []
  let offset = 0
  for (;;) {
    const { data, error } = await supabase.from(table).select('*').eq(ownerColumn, ownerId).order('id').range(offset, offset + PAGE_SIZE - 1)
    if (error) throw new Error(`Could not read ${table}: ${error.message}`)
    const page = (data ?? []) as Row[]
    result.push(...page)
    if (page.length === 0) return result
    offset += page.length
  }
}

async function fetchAllData(ownerId: string, onProgress?: (progress: BackupProgress) => void, validate = true): Promise<BackupData> {
  const output = {} as BackupData
  for (let index = 0; index < TABLES.length; index += 1) {
    const table = TABLES[index]
    onProgress?.({ stage: `Reading ${table}`, current: index + 1, total: TABLES.length })
    output[table] = await fetchTable(table, ownerId)
  }
  if (validate) validateData(output, ownerId)
  return output
}

interface ListedObject { storagePath: string; size: number; mimeType: string; updatedAt: string | null }

async function listOwnedObjects(ownerId: string, onProgress?: (progress: BackupProgress) => void): Promise<ListedObject[]> {
  const objects: ListedObject[] = []
  const folders = [ownerId]
  const seenFolders = new Set<string>()
  while (folders.length) {
    const folder = folders.shift()!
    if (seenFolders.has(folder)) fail('Storage returned a repeated folder path; the evidence inventory is unsafe to continue.')
    seenFolders.add(folder)
    let offset = 0
    for (;;) {
      const { data, error } = await supabase.storage.from(EVIDENCE_BUCKET).list(folder, { limit: STORAGE_PAGE_SIZE, offset, sortBy: { column: 'name', order: 'asc' } })
      if (error) throw new Error(`Could not enumerate private evidence Storage: ${error.message}`)
      const page = data ?? []
      for (const item of page) {
        if (!item.name || item.name === '.' || item.name === '..' || item.name.includes('/') || item.name.includes('\\')) fail('Storage returned an unsafe object name.')
        const path = `${folder}/${item.name}`
        if (item.id === null) folders.push(path)
        else {
          if (!path.startsWith(`${ownerId}/`)) fail('Storage returned an object outside the authenticated owner folder.')
          if (item.metadata?.size === undefined) fail(`Storage did not return file metadata for ${path}; the inventory cannot be verified.`)
          objects.push({ storagePath: path, size: Number(item.metadata.size), mimeType: item.metadata.mimetype || 'application/octet-stream', updatedAt: item.updated_at })
        }
      }
      onProgress?.({ stage: 'Enumerating private evidence files', current: objects.length })
      if (page.length === 0) break
      offset += page.length
    }
  }
  return objects.sort((a, b) => a.storagePath.localeCompare(b.storagePath))
}

function isPlainObject(value: unknown): value is Row {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
}

function validateData(data: unknown, ownerId: string): asserts data is BackupData {
  if (!isPlainObject(data) || Object.keys(data).length !== TABLES.length || TABLES.some((table) => !Array.isArray(data[table]))) fail('The backup record set does not match the supported database schema.')
  const rowsData = data as BackupData
  const maps = {} as Record<TableName, Map<string, Row>>
  for (const table of TABLES) {
    const rows = rowsData[table] as unknown[]
    const columns = SCHEMA[table]
    const ids = new Map<string, Row>()
    for (const [index, candidate] of rows.entries()) {
      if (!isPlainObject(candidate)) fail(`${table} row ${index + 1} is not a valid object.`)
      const keys = Object.keys(candidate).sort()
      const expected = Object.keys(columns).sort()
      if (keys.length !== expected.length || keys.some((key, keyIndex) => key !== expected[keyIndex])) fail(`${table} row ${index + 1} has missing or unsupported columns.`)
      for (const [column, kind] of Object.entries(columns)) {
        const value = candidate[column]
        const valid = kind === 'string' ? typeof value === 'string'
          : kind === 'nullableString' ? value === null || typeof value === 'string'
            : kind === 'number' ? typeof value === 'number' && Number.isFinite(value)
              : kind === 'nullableNumber' ? value === null || (typeof value === 'number' && Number.isFinite(value))
                : typeof value === 'boolean'
        if (!valid) fail(`${table}.${column} has an invalid value.`)
      }
      if (table === 'profiles') {
        if (candidate.id !== ownerId) fail('A profile row does not belong to the authenticated account.')
      } else if (candidate.user_id !== ownerId) fail(`A ${table} row belongs to another user.`)
      const id = candidate.id
      if (ids.has(String(id))) fail(`${table} contains a duplicate record ID.`)
      ids.set(String(id), candidate)
    }
    maps[table] = ids
  }

  const isInteger = (rows: Row[], column: string) => rows.every((row) => Number.isInteger(row[column]))
  if (!isInteger(rowsData.phases, 'phase_order')) fail('phases.phase_order must be an integer.')
  if (!isInteger(rowsData.curriculum_months, 'month_number') || rowsData.curriculum_months.some((row) => Number(row.month_number) < 1 || Number(row.month_number) > 24)) fail('curriculum_months.month_number is outside the database constraints.')
  if (!isInteger(rowsData.weeks, 'week_number')) fail('weeks.week_number must be an integer.')
  if (!rowsData.learning_items.every((row) => Number.isInteger(row.estimated_minutes) && Number(row.estimated_minutes) >= 0)) fail('learning_items.estimated_minutes is outside the database constraints.')
  if (!rowsData.learning_items.every((row) => row.item_type === null || ['theory', 'practical', 'documentation', 'assessment'].includes(String(row.item_type)))) fail('learning_items.item_type is not supported by the current schema.')
  if (!rowsData.study_sessions.every((row) => Number.isInteger(row.duration_minutes) && Number(row.duration_minutes) >= 0 && Number.isInteger(row.evidence_level) && Number(row.evidence_level) >= 0 && Number(row.evidence_level) <= 4)) fail('Study session duration or evidence level is outside the database constraints.')
  if (!rowsData.labs.every((row) => Number.isInteger(row.evidence_level) && Number(row.evidence_level) >= 0 && Number(row.evidence_level) <= 4)) fail('Lab evidence level is outside the database constraints.')
  if (!rowsData.skills.every((row) => Number.isInteger(row.current_level) && Number(row.current_level) >= 0 && Number(row.current_level) <= 4 && Number.isInteger(row.target_level) && Number(row.target_level) >= 0 && Number(row.target_level) <= 4)) fail('Skill levels are outside the database constraints.')
  if (!rowsData.evidence.every((row) => Number.isSafeInteger(row.file_size) && Number(row.file_size) > 0 && typeof row.storage_path === 'string')) fail('Evidence file size is outside the database constraints.')
  if (!isInteger(rowsData.learning_item_competencies, 'target_level') || rowsData.learning_item_competencies.some((row) => Number(row.target_level) < 1 || Number(row.target_level) > 4)) fail('Competency target level is outside the database constraints.')
  if (!isInteger(rowsData.evidence_requirements, 'minimum_count')) fail('Evidence requirement minimum_count must be an integer.')
  if (!isInteger(rowsData.skill_assessments, 'assessed_level') || rowsData.skill_assessments.some((row) => Number(row.assessed_level) < 1 || Number(row.assessed_level) > 4)) fail('Skill assessment level is outside the database constraints.')
  if (rowsData.milestone_requirements.some((row) => row.minimum_level !== null && !Number.isInteger(row.minimum_level))) fail('Milestone requirement minimum_level must be an integer or null.')

  const has = (table: TableName, id: unknown) => typeof id === 'string' && maps[table].has(id)
  const unique = (rows: Row[], keyOf: (row: Row) => string, message: string) => {
    const keys = rows.map(keyOf)
    if (new Set(keys).size !== keys.length) fail(message)
  }
  unique(rowsData.curriculum_months, (row) => `${row.phase_id}:${row.month_number}`, 'Curriculum months contain a duplicate phase/month pair.')
  unique(rowsData.learning_item_competencies, (row) => `${row.learning_item_id}:${row.skill_id}`, 'Competency mappings contain a duplicate item/skill pair.')
  unique(rowsData.learning_item_labs, (row) => `${row.learning_item_id}:${row.lab_id}`, 'Learning item lab links contain a duplicate item/lab pair.')
  for (const row of rowsData.phases) if (!has('roadmaps', row.roadmap_id)) fail('A phase references a roadmap missing from this backup.')
  for (const row of rowsData.curriculum_months) if (!has('phases', row.phase_id)) fail('A curriculum month references a phase missing from this backup.')
  for (const row of rowsData.weeks) {
    if (!has('phases', row.phase_id)) fail('A week references a phase missing from this backup.')
    if (row.month_id !== null) {
      const month = maps.curriculum_months.get(String(row.month_id))
      if (!month) fail('A week references a curriculum month missing from this backup.')
      if (month.phase_id !== row.phase_id) fail('A week and its curriculum month belong to different phases.')
    }
  }
  for (const row of rowsData.learning_items) if (!has('weeks', row.week_id)) fail('A learning item references a week missing from this backup.')
  for (const row of rowsData.study_sessions) {
    if (row.learning_item_id !== null && !has('learning_items', row.learning_item_id)) fail('A journal session references a learning item missing from this backup.')
    if (row.phase_id !== null && !has('phases', row.phase_id)) fail('A journal session references a phase missing from this backup.')
    if (row.week_id !== null && !has('weeks', row.week_id)) fail('A journal session references a week missing from this backup.')
  }
  for (const table of ['labs', 'reviews'] as const) for (const row of rowsData[table]) {
    if (row.phase_id !== null && !has('phases', row.phase_id)) fail(`A ${table} record references a phase missing from this backup.`)
    if (row.week_id !== null && !has('weeks', row.week_id)) fail(`A ${table} record references a week missing from this backup.`)
  }
  for (const row of rowsData.evidence) {
    if (row.study_session_id !== null && !has('study_sessions', row.study_session_id)) fail('Evidence references a journal session missing from this backup.')
    if (row.lab_id !== null && !has('labs', row.lab_id)) fail('Evidence references a lab missing from this backup.')
    if (row.review_id !== null && !has('reviews', row.review_id)) fail('Evidence references a review missing from this backup.')
    if (row.skill_id !== null && !has('skills', row.skill_id)) fail('Evidence references a skill missing from this backup.')
    if (typeof row.storage_path !== 'string' || !row.storage_path.startsWith(`${ownerId}/`) || row.storage_path.split('/').some((part) => !part || part === '.' || part === '..')) fail('Evidence has an invalid or foreign Storage path.')
  }
  for (const row of rowsData.learning_item_competencies) {
    if (!has('learning_items', row.learning_item_id)) fail('A competency mapping references a learning item missing from this backup.')
    if (!has('skills', row.skill_id)) fail('A competency mapping references a Skill missing from this backup.')
  }
  for (const row of rowsData.learning_item_labs) {
    if (!has('learning_items', row.learning_item_id)) fail('A learning item lab link references a learning item missing from this backup.')
    if (!has('labs', row.lab_id)) fail('A learning item lab link references a Lab missing from this backup.')
  }
  for (const row of rowsData.evidence_requirements) {
    if (row.learning_item_id === null && row.lab_id === null) fail('An evidence requirement must reference a learning item, a Lab, or both.')
    if (row.learning_item_id !== null && !has('learning_items', row.learning_item_id)) fail('An evidence requirement references a learning item missing from this backup.')
    if (row.lab_id !== null && !has('labs', row.lab_id)) fail('An evidence requirement references a Lab missing from this backup.')
  }
  for (const row of rowsData.evidence_requirement_evidence) {
    if (!has('evidence_requirements', row.requirement_id)) fail('An evidence link references a requirement missing from this backup.')
    if (!has('evidence', row.evidence_id)) fail('An evidence link references an Evidence record missing from this backup.')
  }
  for (const row of rowsData.milestones) {
    if (!has('phases', row.phase_id)) fail('A milestone references a phase missing from this backup.')
    if (row.month_id !== null) {
      const month = maps.curriculum_months.get(String(row.month_id))
      if (!month) fail('A milestone references a curriculum month missing from this backup.')
      if (month.phase_id !== row.phase_id) fail('A milestone and its curriculum month belong to different phases.')
    }
  }
  const milestoneTargets = rowsData.milestone_requirements.map((row) => {
    if (!has('milestones', row.milestone_id)) fail('A milestone requirement references a milestone missing from this backup.')
    const targets = ['learning_item', 'lab', 'evidence_requirement', 'skill'] as const
    const present = targets.filter((type) => row[`${type === 'evidence_requirement' ? 'evidence_requirement' : type}_id`] !== null)
    if (present.length !== 1 || present[0] !== row.requirement_type) fail('A milestone requirement must have exactly one target matching requirement_type.')
    const targetType = present[0]
    const targetColumn = targetType === 'evidence_requirement' ? 'evidence_requirement_id' : `${targetType}_id`
    const targetId = row[targetColumn]
    const targetTable: TableName = targetType === 'learning_item' ? 'learning_items'
      : targetType === 'lab' ? 'labs'
        : targetType === 'evidence_requirement' ? 'evidence_requirements' : 'skills'
    if (!has(targetTable, targetId)) fail(`A milestone requirement references a ${targetType} target missing from this backup.`)
    if (targetType === 'skill') {
      if (row.minimum_level === null || Number(row.minimum_level) < 1 || Number(row.minimum_level) > 4) fail('Skill milestone requirements need minimum_level from 1 to 4.')
    } else if (row.minimum_level !== null) fail('Non-skill milestone requirements must have a null minimum_level.')
    return `${row.milestone_id}:${targetType}:${targetId}`
  })
  if (new Set(milestoneTargets).size !== milestoneTargets.length) fail('A milestone contains a duplicate target requirement.')
  for (const row of rowsData.skill_assessments) if (!has('skills', row.skill_id)) fail('A skill assessment references a Skill missing from this backup.')
  for (const row of rowsData.skill_assessment_evidence) {
    if (!has('skill_assessments', row.skill_assessment_id)) fail('An assessment evidence link references an assessment missing from this backup.')
    if (!has('evidence', row.evidence_id)) fail('An assessment evidence link references an Evidence record missing from this backup.')
  }
  for (const table of ['phases', 'weeks', 'learning_items'] as const) for (const row of rowsData[table]) {
    if (!['planned', 'in_progress', 'completed', 'verified'].includes(String(row.status))) fail(`${table} contains a status not supported by the current schema.`)
  }
  for (const row of rowsData.labs) if (!['planned', 'in_progress', 'completed', 'verified'].includes(String(row.status))) fail('labs contains a status not supported by the current schema.')
}

function validateLegacyRows(data: unknown, ownerId: string): asserts data is Record<(typeof LEGACY_TABLES)[number], Row[]> {
  if (!isPlainObject(data) || Object.keys(data).length !== LEGACY_TABLES.length || LEGACY_TABLES.some((table) => !Array.isArray(data[table]))) {
    fail('The version 1 backup record set does not match its supported schema.')
  }
  for (const table of LEGACY_TABLES) {
    const columns = LEGACY_SCHEMA[table]
    const ids = new Set<string>()
    for (const [index, candidate] of (data[table] as unknown[]).entries()) {
      if (!isPlainObject(candidate)) fail(`${table} row ${index + 1} is not a valid object.`)
      const actualKeys = Object.keys(candidate).sort()
      const expectedKeys = Object.keys(columns).sort()
      if (actualKeys.length !== expectedKeys.length || actualKeys.some((key, keyIndex) => key !== expectedKeys[keyIndex])) {
        fail(`${table} row ${index + 1} has missing or unsupported columns for a version 1 backup.`)
      }
      for (const [column, kind] of Object.entries(columns)) {
        const value = candidate[column]
        const valid = kind === 'string' ? typeof value === 'string'
          : kind === 'nullableString' ? value === null || typeof value === 'string'
            : kind === 'number' ? typeof value === 'number' && Number.isFinite(value)
              : kind === 'nullableNumber' ? value === null || (typeof value === 'number' && Number.isFinite(value))
                : typeof value === 'boolean'
        if (!valid) fail(`${table}.${column} has an invalid value in this version 1 backup.`)
      }
      if (table === 'profiles') {
        if (candidate.id !== ownerId) fail('A profile row does not belong to the authenticated account.')
      } else if (candidate.user_id !== ownerId) fail(`A ${table} row belongs to another user.`)
      if (ids.has(String(candidate.id))) fail(`${table} contains a duplicate record ID.`)
      ids.add(String(candidate.id))
    }
  }
}

function validateLegacyManifestTables(manifestTables: unknown, data: Record<(typeof LEGACY_TABLES)[number], Row[]>): void {
  if (!isPlainObject(manifestTables) || Object.keys(manifestTables).length !== LEGACY_TABLES.length ||
    LEGACY_TABLES.some((table) => !Object.prototype.hasOwnProperty.call(manifestTables, table))) fail('Version 1 backup table inventory is invalid.')
  for (const table of LEGACY_TABLES) {
    const entry = manifestTables[table]
    if (!isPlainObject(entry) || !Array.isArray(entry.columns) || entry.count !== data[table].length) fail(`Manifest table count or schema mismatch for ${table}.`)
    const expectedColumns = Object.keys(LEGACY_SCHEMA[table]).sort()
    if (JSON.stringify([...entry.columns].sort()) !== JSON.stringify(expectedColumns)) fail(`Manifest table count or schema mismatch for ${table}.`)
  }
}

function normalizeLegacyData(data: Record<(typeof LEGACY_TABLES)[number], Row[]>): BackupData {
  const normalized = Object.fromEntries(TABLES.map((table) => [table, []])) as unknown as BackupData
  for (const table of LEGACY_TABLES) {
    if (table === 'weeks') normalized.weeks = data.weeks.map((row) => ({ ...row, month_id: null }))
    else if (table === 'learning_items') normalized.learning_items = data.learning_items.map((row) => ({ ...row, item_type: null }))
    else normalized[table] = data[table]
  }
  // Version 1 archives predate the Phase 10.6 curriculum tracking tables.
  // Empty arrays preserve compatibility without inventing learner records.
  return normalized
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function tableManifest(data: BackupData): BackupManifest['tables'] {
  return Object.fromEntries(TABLES.map((table) => [table, { count: data[table].length, columns: Object.keys(SCHEMA[table]) }])) as BackupManifest['tables']
}

function relativeArchivePath(storagePath: string, ownerId: string): string {
  if (!storagePath.startsWith(`${ownerId}/`)) fail('Storage path does not belong to the authenticated owner.')
  const relative = storagePath.slice(ownerId.length + 1)
  const parts = relative.split('/')
  if (parts.length < 2 || parts.some((part) => !part || part === '.' || part === '..' || part.includes(':'))) fail('Storage path cannot be safely represented in the archive.')
  return `evidence-files/${relative}`
}

export async function createBackup(onProgress?: (progress: BackupProgress) => void): Promise<BackupResult> {
  const ownerId = await requireOwner()
  const data = await fetchAllData(ownerId, onProgress)
  await requireOwner(ownerId)
  const recordsBytes = strToU8(JSON.stringify(data))
  if (recordsBytes.byteLength > MAX_BACKUP_UNCOMPRESSED_BYTES) fail('Database export exceeds this browser backup’s 100 MiB safety limit. No archive was generated.')
  const objects = await listOwnedObjects(ownerId, onProgress)
  const evidencePaths = new Set(data.evidence.map((row) => row.storage_path as string))
  const warnings: string[] = []
  const entries: BackupFileEntry[] = []
  let totalBytes = recordsBytes.byteLength
  const zipFiles: Record<string, Uint8Array> = { 'database/records.json': recordsBytes }

  for (let index = 0; index < objects.length; index += 1) {
    const object = objects[index]
    onProgress?.({ stage: 'Downloading and hashing private evidence', current: index + 1, total: objects.length })
    const archivePath = relativeArchivePath(object.storagePath, ownerId)
    if (zipFiles[archivePath]) fail('Storage contains duplicate archive paths; backup stopped.')
    const { data: blob, error } = await supabase.storage.from(EVIDENCE_BUCKET).download(object.storagePath)
    if (error || !blob) throw new Error(`Could not download ${object.storagePath}: ${error?.message || 'Storage returned no file.'}`)
    if (blob.size !== object.size) fail(`File size changed or metadata is unavailable for ${object.storagePath}; backup stopped.`)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    totalBytes += bytes.byteLength
    if (totalBytes > MAX_BACKUP_UNCOMPRESSED_BYTES) fail('Database and evidence exceed this browser backup’s 100 MiB safety limit. No archive was generated.')
    const mimeType = blob.type || object.mimeType || 'application/octet-stream'
    zipFiles[archivePath] = bytes
    entries.push({ archivePath, storagePath: object.storagePath, size: bytes.byteLength, mimeType, sha256: await sha256(bytes) })
    if (!evidencePaths.has(object.storagePath)) warnings.push(`Unlinked Storage object included: ${object.storagePath}`)
  }

  for (const row of data.evidence) {
    const entry = entries.find((file) => file.storagePath === row.storage_path)
    if (!entry) fail(`Evidence record ${row.id} references a missing Storage object; backup stopped.`)
    if (entry.size !== row.file_size) fail(`Evidence record ${row.id} has a file-size mismatch; backup stopped.`)
    if (entry.mimeType !== row.mime_type) fail(`Evidence record ${row.id} has a MIME type mismatch; backup stopped.`)
  }

  onProgress?.({ stage: 'Checking that records and Storage did not change during backup' })
  await requireOwner(ownerId)
  const currentData = await fetchAllData(ownerId)
  for (const table of TABLES) {
    const original = data[table]
    const current = currentData[table]
    if (original.length !== current.length || original.some((row, index) => stable(row) !== stable(current[index]))) {
      fail(`The ${table} records changed while the backup was being created. No archive was generated; retry when data is stable.`)
    }
  }
  const currentObjects = await listOwnedObjects(ownerId)
  if (objects.length !== currentObjects.length || objects.some((object, index) => stable(object) !== stable(currentObjects[index]))) {
    fail('The private evidence Storage inventory changed while the backup was being created. No archive was generated; retry when files are stable.')
  }
  await requireOwner(ownerId)
  const manifest: BackupManifest = {
    format: 'ot-learning-tracker-backup',
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    applicationVersion: packageJson.version,
    ownerId,
    tables: tableManifest(data),
    recordsPath: 'database/records.json',
    recordsSha256: await sha256(recordsBytes),
    files: entries,
    totalUncompressedBytes: totalBytes,
    warnings,
  }
  zipFiles['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))
  onProgress?.({ stage: 'Packaging and validating archive' })
  const archive = zipSync(zipFiles, { level: 1 })
  if (archive.byteLength > MAX_BACKUP_ARCHIVE_BYTES) fail('The completed archive exceeds the 120 MiB download limit. No archive was offered for download.')
  const validation = validateArchiveBytes(archive, { kind: 'same-account', ownerId })
  if (await sha256(validation.recordsBytes) !== manifest.recordsSha256) fail('Generated archive records checksum validation failed; no backup was offered for download.')
  for (const entry of manifest.files) {
    const bytes = validation.fileBytes.get(entry.storagePath)
    if (!bytes || await sha256(bytes) !== entry.sha256) fail(`Generated archive checksum validation failed for ${entry.archivePath}; no backup was offered for download.`)
  }
  if (validation.manifest.recordsSha256 !== manifest.recordsSha256 || validation.manifest.files.length !== entries.length) fail('Generated archive validation failed; no backup was offered for download.')
  await requireOwner(ownerId)
  return { blob: new Blob([archive], { type: 'application/zip' }), manifest }
}

function safeArchivePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.startsWith('\\') || /^[a-zA-Z]:/.test(path) || path.includes('\\') || path.includes('\0')) return false
  const parts = path.split('/')
  return parts.every((part) => part && part !== '.' && part !== '..')
}

type ArchiveOwnerMode = { kind: 'same-account'; ownerId: string } | { kind: 'migration-source' }

function validateArchiveBytes(archive: Uint8Array, ownerMode: ArchiveOwnerMode): ValidationResult {
  if (archive.byteLength > MAX_BACKUP_ARCHIVE_BYTES) fail('The selected archive exceeds the 120 MiB safety limit.')
  let total = 0
  const seenNames = new Set<string>()
  const archiveFiles = unzipSync(archive, { filter: (entry) => {
    if (!safeArchivePath(entry.name)) fail('Archive contains an unsafe path.')
    if (seenNames.size >= MAX_ARCHIVE_ENTRIES) fail('Archive contains more entries than the supported safety limit.')
    if (seenNames.has(entry.name)) fail('Archive contains duplicate file entries.')
    seenNames.add(entry.name)
    total += entry.originalSize
    if (!Number.isFinite(entry.originalSize) || entry.originalSize < 0 || total > MAX_BACKUP_UNCOMPRESSED_BYTES) fail('Archive expands beyond the 100 MiB safety limit.')
    return true
  } })
  const manifestBytes = archiveFiles['manifest.json']
  const recordsBytes = archiveFiles['database/records.json']
  if (!manifestBytes || !recordsBytes) fail('Archive is missing its manifest or database records.')
  let manifest: BackupManifest
  let data: BackupData
  let parsedManifest: unknown
  let parsedData: unknown
  try {
    parsedManifest = JSON.parse(strFromU8(manifestBytes))
    parsedData = JSON.parse(strFromU8(recordsBytes))
  } catch {
    fail('Archive manifest or database records contain invalid JSON.')
  }
  if (!isPlainObject(parsedManifest) || parsedManifest.format !== 'ot-learning-tracker-backup' ||
    (parsedManifest.formatVersion !== 1 && parsedManifest.formatVersion !== BACKUP_FORMAT_VERSION)) fail('This backup format or version is not supported.')
  const migrationSource = ownerMode.kind === 'migration-source'
  if (migrationSource && parsedManifest.formatVersion !== BACKUP_FORMAT_VERSION) {
    fail('Staging-to-Production preview requires backup format version 2 with all 19 tables.')
  }
  if (migrationSource && (typeof parsedManifest.ownerId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parsedManifest.ownerId))) {
    fail('The backup manifest does not contain a valid source owner ID.')
  }
  const ownerId = migrationSource ? String(parsedManifest.ownerId) : ownerMode.ownerId
  if (!migrationSource && parsedManifest.ownerId !== ownerId) fail('The backup belongs to a different account. Cross-account restore is not supported.')
  if (parsedManifest.recordsPath !== 'database/records.json' || typeof parsedManifest.recordsSha256 !== 'string') fail('Archive manifest is invalid.')
  if (!Array.isArray(parsedManifest.files) || !isPlainObject(parsedManifest.tables) || typeof parsedManifest.totalUncompressedBytes !== 'number') fail('Archive manifest is missing required inventory data.')
  if (!Array.isArray(parsedManifest.warnings) || typeof parsedManifest.createdAt !== 'string' || typeof parsedManifest.applicationVersion !== 'string') fail('Archive manifest is missing required descriptive metadata.')
  if (migrationSource && Object.keys(parsedManifest.tables).length !== TABLES.length) {
    fail('The backup inventory must contain exactly the 19 supported tables.')
  }
  if (migrationSource) {
    const sourceProjectRef = parsedManifest.sourceProjectRef ?? parsedManifest.sourceProjectId
    if (sourceProjectRef !== undefined && sourceProjectRef !== STAGING_PROJECT_REF) {
      fail('The archive identifies a different source project than the expected Staging project.')
    }
  }

  if (parsedManifest.formatVersion === 1) {
    validateLegacyRows(parsedData, ownerId)
    validateLegacyManifestTables(parsedManifest.tables, parsedData)
    data = normalizeLegacyData(parsedData)
    // Normalize the in-memory manifest for the restore pipeline. The original
    // recordsBytes remain untouched so the version 1 checksum still verifies.
    manifest = { ...parsedManifest, formatVersion: BACKUP_FORMAT_VERSION, tables: tableManifest(data) } as BackupManifest
  } else {
    data = parsedData as BackupData
    manifest = parsedManifest as unknown as BackupManifest
  }
  validateData(data, ownerId)
  const warnings: string[] = []
  const filesByStoragePath = new Map<string, BackupFileEntry>()
  const expectedArchivePaths = new Set(['manifest.json', 'database/records.json'])
  for (const file of manifest.files) {
    if (!isPlainObject(file) || typeof file.archivePath !== 'string' || typeof file.storagePath !== 'string' || typeof file.sha256 !== 'string' || typeof file.size !== 'number' || typeof file.mimeType !== 'string') fail('Manifest contains an invalid file entry.')
    if (!safeArchivePath(file.archivePath) || !file.archivePath.startsWith('evidence-files/')) fail('Manifest contains an unsafe evidence path.')
    if (!file.storagePath.startsWith(`${ownerId}/`) || file.storagePath.split('/').some((part) => !part || part === '.' || part === '..')) fail('Manifest contains a foreign or unsafe Storage path.')
    if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > MAX_FILE_SIZE_BYTES || !(ALLOWED_EVIDENCE_MIME_TYPES as readonly string[]).includes(file.mimeType)) fail(`File size or type is not supported for ${file.archivePath}.`)
    if (filesByStoragePath.has(file.storagePath) || expectedArchivePaths.has(file.archivePath)) fail('Manifest contains duplicate file paths.')
    filesByStoragePath.set(file.storagePath, file)
    expectedArchivePaths.add(file.archivePath)
    const bytes = archiveFiles[file.archivePath]
    if (!bytes) fail(`Archive is missing ${file.archivePath}.`)
    if (bytes.byteLength !== file.size) fail(`File size mismatch for ${file.archivePath}.`)
  }
  const archiveNames = Object.keys(archiveFiles)
  if (archiveNames.length !== expectedArchivePaths.size || archiveNames.some((name) => !expectedArchivePaths.has(name))) fail('Archive contains missing or unexpected entries not listed in the manifest.')
  const evidencePaths = new Set(data.evidence.map((row) => row.storage_path as string))
  for (const evidence of data.evidence) {
    const file = filesByStoragePath.get(evidence.storage_path as string)
    if (!file) fail(`Evidence record ${evidence.id} has no archived Storage file.`)
    if (file.size !== evidence.file_size) fail(`Evidence record ${evidence.id} has a file-size mismatch.`)
    if (file.mimeType !== evidence.mime_type) fail(`Evidence record ${evidence.id} has a MIME type mismatch.`)
  }
  for (const path of filesByStoragePath.keys()) if (!evidencePaths.has(path)) warnings.push(`Unlinked Storage object is present: ${path}`)
  const counts = tableManifest(data)
  for (const table of TABLES) {
    const entry = manifest.tables[table]
    if (!entry || !Array.isArray(entry.columns) || entry.count !== counts[table].count ||
      JSON.stringify([...entry.columns].sort()) !== JSON.stringify([...counts[table].columns].sort())) fail(`Manifest table count or schema mismatch for ${table}.`)
  }
  const payloadBytes = recordsBytes.byteLength + manifest.files.reduce((sum, file) => sum + file.size, 0)
  if (manifest.totalUncompressedBytes !== payloadBytes) fail('Archive total size does not match its manifest.')
  return {
    manifest,
    data,
    fileBytes: new Map([...filesByStoragePath].map(([path, entry]) => [path, archiveFiles[entry.archivePath]])),
    recordsBytes,
    warnings,
  }
}

export async function validateBackupFile(file: File, ownerId?: string, onProgress?: (progress: BackupProgress) => void): Promise<ValidationResult> {
  const verifiedOwner = await requireOwner(ownerId)
  if (!file.name.toLowerCase().endsWith('.zip')) fail('Select a ZIP backup archive.')
  if (file.size > MAX_BACKUP_ARCHIVE_BYTES) fail('The selected archive exceeds the 120 MiB safety limit.')
  onProgress?.({ stage: 'Reading and validating archive' })
  const archive = new Uint8Array(await file.arrayBuffer())
  const result = validateArchiveBytes(archive, { kind: 'same-account', ownerId: verifiedOwner })
  if (await sha256(result.recordsBytes) !== result.manifest.recordsSha256) fail('Database records checksum does not match the manifest.')
  for (let index = 0; index < result.manifest.files.length; index += 1) {
    const entry = result.manifest.files[index]
    const bytes = result.fileBytes.get(entry.storagePath)
    if (!bytes || await sha256(bytes) !== entry.sha256) fail(`Checksum mismatch for ${entry.archivePath}.`)
    onProgress?.({ stage: 'Checking file checksums', current: index + 1, total: result.manifest.files.length })
  }
  return result
}

export async function validateStagingMigrationArchiveBytes(archive: Uint8Array, archiveSha256?: string): Promise<MigrationArchiveValidation> {
  const validation = validateArchiveBytes(archive, { kind: 'migration-source' })
  if (await sha256(validation.recordsBytes) !== validation.manifest.recordsSha256) {
    fail('Database records checksum does not match the manifest.')
  }
  for (const entry of validation.manifest.files) {
    const bytes = validation.fileBytes.get(entry.storagePath)
    if (!bytes || await sha256(bytes) !== entry.sha256) fail(`Checksum mismatch for ${entry.archivePath}.`)
  }
  const extendedManifest = validation.manifest as BackupManifest & {
    sourceProjectId?: unknown
    sourceProjectRef?: unknown
  }
  if (extendedManifest.sourceProjectId === undefined && extendedManifest.sourceProjectRef === undefined) {
    validation.warnings.push('Backup format v2 does not attest its source project; Staging origin depends on explicit user confirmation.')
  }
  return { ...validation, archiveSha256: archiveSha256 ?? await sha256(archive) }
}

async function fetchCurrentRows(table: TableName, ownerId: string, ids: string[]): Promise<Map<string, Row>> {
  const found = new Map<string, Row>()
  const key = 'id'
  for (let start = 0; start < ids.length; start += 100) {
    const slice = ids.slice(start, start + 100)
    if (slice.length === 0) continue
    const ownerColumn = table === 'profiles' ? 'id' : 'user_id'
    const { data, error } = await supabase.from(table).select('*').eq(ownerColumn, ownerId).in(key, slice)
    if (error) throw new Error(`Could not check existing ${table} records: ${error.message}`)
    for (const row of (data ?? []) as Row[]) found.set(String(row.id), row)
  }
  return found
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (isPlainObject(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}

export async function preflightRestore(validation: ValidationResult, ownerId?: string, onProgress?: (progress: BackupProgress) => void): Promise<RestorePreflight> {
  const verifiedOwner = await requireOwner(ownerId || validation.manifest.ownerId)
  const conflicts: string[] = []
  const warnings: string[] = []
  let alreadyPresent = 0
  let recordsToInsert = 0
  for (const table of TABLES) {
    const rows = validation.data[table]
    const existing = await fetchCurrentRows(table, verifiedOwner, rows.map((row) => String(row.id)))
    for (const row of rows) {
      const current = existing.get(String(row.id))
      if (!current) recordsToInsert += 1
      else if (table === 'profiles') {
        alreadyPresent += 1
        if (stable(current) !== stable(row)) warnings.push('The existing profile will be preserved; profile settings from the backup are not merged.')
      } else if (stable(current) === stable(row)) alreadyPresent += 1
      else conflicts.push(`${table} record ${row.id} already exists with different content`)
    }
    onProgress?.({ stage: `Checking existing ${table} records` })
  }

  const liveObjects = await listOwnedObjects(verifiedOwner, onProgress)
  const liveByPath = new Map(liveObjects.map((item) => [item.storagePath, item]))
  let filesToUpload = 0
  let filesAlreadyPresent = 0
  for (const entry of validation.manifest.files) {
    const current = liveByPath.get(entry.storagePath)
    if (!current) filesToUpload += 1
    else {
      const { data, error } = await supabase.storage.from(EVIDENCE_BUCKET).download(entry.storagePath)
      if (error || !data) {
        conflicts.push(`Existing Storage object ${entry.storagePath} could not be verified`)
      } else {
        const currentHash = await sha256(new Uint8Array(await data.arrayBuffer()))
        if (current.size === entry.size && currentHash === entry.sha256) filesAlreadyPresent += 1
        else conflicts.push(`Storage object ${entry.storagePath} already exists with different content`)
      }
    }
  }
  await requireOwner(verifiedOwner)
  return { conflicts, warnings: [...new Set(warnings)], alreadyPresent, recordsToInsert, filesToUpload, filesAlreadyPresent }
}

export async function restoreBackup(
  validation: ValidationResult,
  preflight: RestorePreflight,
  onProgress?: (progress: RestoreProgress) => void,
): Promise<RestoreResult> {
  const ownerId = await requireOwner(validation.manifest.ownerId)
  if (preflight.conflicts.length) fail('Restore is blocked by conflicting existing records or files. No data was changed.')
  const uploadedPaths = new Set<string>()
  let uploadedFiles = 0
  let insertedRecords = 0
  try {
    for (let index = 0; index < validation.manifest.files.length; index += 1) {
      await requireOwner(ownerId)
      const entry = validation.manifest.files[index]
      const { data: existing, error: downloadError } = await supabase.storage.from(EVIDENCE_BUCKET).download(entry.storagePath)
      if (!downloadError && existing) {
        const hash = await sha256(new Uint8Array(await existing.arrayBuffer()))
        if (hash !== entry.sha256) fail(`Storage changed after preflight at ${entry.storagePath}.`)
        continue
      }
      const bytes = validation.fileBytes.get(entry.storagePath)
      if (!bytes) fail(`Validated file bytes are unavailable for ${entry.storagePath}.`)
      const blob = new Blob([bytes], { type: entry.mimeType })
      const { error } = await supabase.storage.from(EVIDENCE_BUCKET).upload(entry.storagePath, blob, { upsert: false, contentType: entry.mimeType })
      if (error) fail(`Could not upload ${entry.storagePath}: ${error.message}`)
      uploadedPaths.add(entry.storagePath)
      uploadedFiles += 1
      onProgress?.({ stage: 'Restoring private evidence files', current: index + 1, total: validation.manifest.files.length, uploadedFiles })
    }

    const order: TableName[] = [
      'profiles', 'roadmaps', 'phases', 'curriculum_months', 'weeks', 'learning_items',
      'study_sessions', 'labs', 'reviews', 'skills', 'evidence',
      'learning_item_competencies', 'learning_item_labs', 'evidence_requirements',
      'evidence_requirement_evidence', 'milestones', 'milestone_requirements',
      'skill_assessments', 'skill_assessment_evidence',
    ]
    for (const table of order) {
      await requireOwner(ownerId)
      const current = await fetchCurrentRows(table, ownerId, validation.data[table].map((row) => String(row.id)))
      const pending = validation.data[table].filter((row) => !current.has(String(row.id)))
      for (let start = 0; start < pending.length; start += 25) {
        const batch = pending.slice(start, start + 25)
        const { error } = await supabase.from(table).insert(batch)
        if (error) fail(`Could not insert ${table}: ${error.message}`)
        insertedRecords += batch.length
        onProgress?.({ stage: `Restoring ${table}`, current: Math.min(start + batch.length, pending.length), total: pending.length, insertedRecords, uploadedFiles })
      }
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'The operation stopped unexpectedly.'
    throw new Error(`Restore incomplete: ${insertedRecords} records and ${uploadedFiles} files were confirmed restored before it stopped. Existing data was not overwritten or deleted. ${reason} Retrying the same archive is safe after reviewing the cause.`)
  }
  return { insertedRecords, uploadedFiles, skippedRecords: validation.manifest.tables.profiles.count + TABLES.slice(1).reduce((sum, table) => sum + validation.manifest.tables[table].count, 0) - insertedRecords, skippedFiles: validation.manifest.files.length - uploadedPaths.size }
}

export async function checkOnlineIntegrity(ownerId?: string, onProgress?: (progress: BackupProgress) => void): Promise<OnlineIntegrityResult> {
  const verifiedOwner = await requireOwner(ownerId)
  const data = await fetchAllData(verifiedOwner, onProgress, false)
  const objects = await listOwnedObjects(verifiedOwner, onProgress)
  const objectMap = new Map(objects.map((item) => [item.storagePath, item]))
  const evidencePaths = new Set(data.evidence.map((row) => String(row.storage_path)))
  const missingFiles: string[] = []
  const sizeMismatches: string[] = []
  const relationshipErrors: string[] = []
  for (const row of data.evidence) {
    const path = String(row.storage_path)
    const object = objectMap.get(path)
    if (!object) missingFiles.push(path)
    else if (object.size !== Number(row.file_size)) sizeMismatches.push(path)
  }
  try { validateData(data, verifiedOwner) } catch (error) { relationshipErrors.push(error instanceof Error ? error.message : 'Database relationships could not be validated.') }
  await requireOwner(verifiedOwner)
  const recordCount = TABLES.reduce((sum, table) => sum + data[table].length, 0)
  return {
    recordCount,
    evidenceCount: data.evidence.length,
    missingFiles,
    unexpectedFiles: objects.filter((object) => !evidencePaths.has(object.storagePath)).map((object) => object.storagePath),
    sizeMismatches,
    relationshipErrors,
  }
}

export function downloadBackup(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function formatBackupBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function getBackupTableNames(): readonly TableName[] { return TABLES }
export function getBackupTableColumns(table: TableName): readonly string[] { return Object.keys(SCHEMA[table]) }
export function getBackupTableManifest(data: BackupData): BackupManifest['tables'] { return tableManifest(data) }
