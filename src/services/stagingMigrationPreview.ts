import { createMigrationPlan, type MigrationPlan, type MigrationTableCount } from '../lib/backupMigrationPreview'
import { getSupabaseProjectRef, isSupabaseConfigured, supabase } from '../lib/supabase'
import {
  assertBackupDataValid,
  BACKUP_TABLES,
  getBackupTableColumns,
  MAX_BACKUP_ARCHIVE_BYTES,
  PRODUCTION_PROJECT_REF,
  STAGING_PROJECT_REF,
  validateStagingMigrationArchiveBytes,
} from './backup'
import type { BackupProgress, BackupTableName, MigrationArchiveValidation } from './backup'

interface PreviewTableCount extends Omit<MigrationTableCount, 'inserts' | 'skips' | 'conflicts'> {
  inserts: number | null
  skips: number | null
  conflicts: number | null
}

export interface StagingMigrationPreview {
  status: 'PASS' | 'BLOCKED'
  sourceProjectId: string
  sourceOwnerId: string | null
  targetProjectId: string | null
  targetUserId: string | null
  archiveSha256: string | null
  tableCounts: PreviewTableCount[]
  plannedInserts: number | null
  plannedSkips: number | null
  conflicts: string[]
  missingReferences: string[]
  validationErrors: string[]
  warnings: string[]
  evidenceMetadataCount: number | null
  evidenceFileCount: number | null
  unlinkedEvidenceFileCount: number | null
  idMappingCount: number | null
  plan: MigrationPlan | null
}

type PreviewReadRow = Record<string, unknown>

function isPreviewReadRow(value: unknown): value is PreviewReadRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function emptyPreview(targetProjectId: string | null): StagingMigrationPreview {
  return {
    status: 'BLOCKED',
    sourceProjectId: STAGING_PROJECT_REF,
    sourceOwnerId: null,
    targetProjectId,
    targetUserId: null,
    archiveSha256: null,
    tableCounts: BACKUP_TABLES.map((table) => ({
      table,
      records: 0,
      inserts: null,
      skips: null,
      conflicts: null,
    })),
    plannedInserts: null,
    plannedSkips: null,
    conflicts: [],
    missingReferences: [],
    validationErrors: [],
    warnings: [],
    evidenceMetadataCount: null,
    evidenceFileCount: null,
    unlinkedEvidenceFileCount: null,
    idMappingCount: null,
    plan: null,
  }
}

function setTableCountsFromArchive(
  preview: StagingMigrationPreview,
  validation: MigrationArchiveValidation,
): void {
  preview.tableCounts = BACKUP_TABLES.map((table) => ({
    table,
    records: validation.data[table].length,
    inserts: null,
    skips: null,
    conflicts: null,
  }))
  preview.evidenceMetadataCount = validation.data.evidence.length
  preview.evidenceFileCount = validation.manifest.files.length
}

function isMissingReference(message: string): boolean {
  return /references?.*(missing|no .* mapping)|missing from this backup/i.test(message)
}

function finish(preview: StagingMigrationPreview): StagingMigrationPreview {
  if (preview.tableCounts.every((entry) => entry.inserts !== null && entry.skips !== null && entry.conflicts !== null)) {
    preview.plannedInserts = preview.tableCounts.reduce((sum, entry) => sum + (entry.inserts ?? 0), 0)
    preview.plannedSkips = preview.tableCounts.reduce((sum, entry) => sum + (entry.skips ?? 0), 0)
  }
  preview.status = preview.validationErrors.length || preview.missingReferences.length || preview.conflicts.length
    ? 'BLOCKED'
    : 'PASS'
  return preview
}

async function fetchTargetRows(
  table: BackupTableName,
  targetUserId: string,
  ids: readonly string[],
): Promise<Map<string, PreviewReadRow>> {
  const found = new Map<string, PreviewReadRow>()
  const ownerColumn = table === 'profiles' ? 'id' : 'user_id'
  const batches = ids.length ? Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) => ids.slice(index * 100, (index + 1) * 100)) : [[]]
  for (const batch of batches) {
    let query = supabase.from(table).select(getBackupTableColumns(table).join(',')).eq(ownerColumn, targetUserId)
    if (batch.length) query = query.in('id', [...batch])
    else query = query.limit(0)
    const { data, error } = await query
    if (error) throw new Error(`Could not read Production ${table} records for preview: ${error.message}`)
    for (const candidate of data ?? []) {
      if (!isPreviewReadRow(candidate)) throw new Error(`Production ${table} returned an invalid row shape during preview.`)
      found.set(String(candidate.id), candidate)
    }
  }
  return found
}

function recordValidationError(preview: StagingMigrationPreview, message: string): void {
  preview.validationErrors.push(message)
  if (isMissingReference(message)) preview.missingReferences.push(message)
}

async function hashArchive(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function previewStagingToProductionMigration(
  file: File,
  sourceConfirmed: boolean,
  onProgress?: (progress: BackupProgress) => void,
): Promise<StagingMigrationPreview> {
  const preview = emptyPreview(getSupabaseProjectRef())

  try {
    if (!isSupabaseConfigured) throw new Error('Supabase is not configured.')
    if (preview.targetProjectId !== PRODUCTION_PROJECT_REF) {
      throw new Error(`Preview is available only when the authenticated client is configured for Production project ${PRODUCTION_PROJECT_REF}.`)
    }

    onProgress?.({ stage: 'Verifying the authenticated Production account' })
    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError || !authData.user) throw new Error('The authenticated Production account could not be verified. Sign in again and retry.')
    const targetUserId = authData.user.id
    preview.targetUserId = targetUserId

    if (!file.name.toLowerCase().endsWith('.zip')) throw new Error('Select a ZIP backup archive.')
    if (file.size > MAX_BACKUP_ARCHIVE_BYTES) throw new Error('The selected archive exceeds the 120 MiB safety limit.')
    onProgress?.({ stage: 'Validating source archive, all 19 tables, and file hashes' })
    const bytes = new Uint8Array(await file.arrayBuffer())
    preview.archiveSha256 = await hashArchive(bytes)
    const validation = await validateStagingMigrationArchiveBytes(bytes, preview.archiveSha256)
    preview.sourceOwnerId = validation.manifest.ownerId
    preview.archiveSha256 = validation.archiveSha256
    preview.warnings.push(...validation.warnings)
    setTableCountsFromArchive(preview, validation)

    if (!sourceConfirmed) {
      throw new Error(`Confirm that this archive was exported from Staging project ${STAGING_PROJECT_REF} before previewing it against Production.`)
    }
    if (preview.targetProjectId !== PRODUCTION_PROJECT_REF) {
      throw new Error('The active Supabase project changed during preview. No target records were read.')
    }

    onProgress?.({ stage: 'Reading matching records through authenticated Production access' })
    const existingRows = new Map<BackupTableName, ReadonlyMap<string, PreviewReadRow>>()
    for (let index = 0; index < BACKUP_TABLES.length; index += 1) {
      const table = BACKUP_TABLES[index]
      const ids = table === 'profiles'
        ? [targetUserId]
        : validation.data[table].map((row) => String(row.id))
      const current = await fetchTargetRows(table, targetUserId, ids)
      existingRows.set(table, current)
      onProgress?.({ stage: `Checking Production ${table} records`, current: index + 1, total: BACKUP_TABLES.length })
    }

    const plan = createMigrationPlan(
      validation.data,
      validation.manifest.ownerId,
      targetUserId,
      BACKUP_TABLES,
      existingRows,
      validation.manifest.files,
    )
    preview.plan = plan
    preview.tableCounts = plan.tableCounts.map((entry) => ({ ...entry }))
    preview.conflicts.push(...plan.conflicts)
    preview.missingReferences.push(...plan.missingReferences)
    preview.warnings.push(...plan.warnings)
    preview.unlinkedEvidenceFileCount = Math.max(0, validation.manifest.files.length - plan.storagePathMappings.size)
    preview.idMappingCount = [...plan.idMappings.values()].reduce((sum, mapping) => sum + mapping.size, 0)

    try {
      assertBackupDataValid(plan.data, targetUserId)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Remapped references failed validation.'
      recordValidationError(preview, message)
    }

    onProgress?.({ stage: 'Checking newly generated record IDs against Production' })
    for (const table of BACKUP_TABLES) {
      if (table === 'profiles') continue
      const mapping = plan.idMappings.get(table)
      if (!mapping) continue
      const generatedIds = [...mapping.entries()]
        .filter(([sourceId, targetId]) => sourceId !== targetId)
        .map(([, targetId]) => targetId)
      if (!generatedIds.length) continue

      try {
        const collisions = await fetchTargetRows(table, targetUserId, generatedIds)
        if (collisions.size) {
          const tableCount = preview.tableCounts.find((entry) => entry.table === table)!
          const collisionIds = new Set(collisions.keys())
          const collidedSourceIds = [...mapping.entries()]
            .filter(([, targetId]) => collisionIds.has(targetId))
            .map(([sourceId]) => sourceId)
          tableCount.inserts = Math.max(0, (tableCount.inserts ?? 0) - collidedSourceIds.length)
          tableCount.conflicts = (tableCount.conflicts ?? 0) + collidedSourceIds.length
          for (const sourceId of collidedSourceIds) {
            preview.conflicts.push(`${table} record ${sourceId} has a generated ID that already exists in Production.`)
          }
        }
      } catch (error) {
        const tableCount = preview.tableCounts.find((entry) => entry.table === table)!
        tableCount.inserts = 0
        tableCount.skips = 0
        tableCount.conflicts = tableCount.records
        recordValidationError(preview, error instanceof Error ? error.message : `Could not verify generated IDs for ${table}.`)
      }
    }

    preview.warnings.push('Records with different IDs are not merged by title or name; review possible duplicates manually.')
    preview.warnings.push('Preview performs no database or Storage writes. Evidence files are not uploaded or inspected in Production.')
    return finish(preview)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Migration preview could not be completed.'
    recordValidationError(preview, message)
    return finish(preview)
  }
}
