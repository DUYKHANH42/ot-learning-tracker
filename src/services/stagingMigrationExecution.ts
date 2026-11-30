import {
  assertBackupDataValid,
  BACKUP_TABLES,
  getBackupTableColumns,
  PRODUCTION_PROJECT_REF,
  validateStagingMigrationArchiveBytes,
} from './backup'
import type { BackupProgress, BackupTableName } from './backup'
import { getSupabaseProjectRef, supabase } from '../lib/supabase'
import { remapBackupDataWithMappings } from '../lib/backupMigrationPreview'
import {
  createMigrationExecutionManifest,
  loadMigrationExecutionManifest,
  migrationIdMappingsFromPlan,
  saveMigrationExecutionManifest,
  validateMigrationExecutionManifest,
  validatePersistedMigrationPlan,
} from '../lib/stagingMigrationPlan'
import type {
  MigrationExecutionManifest,
  MigrationExecutionRecordStatus,
  PersistedMigrationPlan,
} from '../lib/stagingMigrationPlan'

type MigrationRow = Record<string, unknown>

const INSERT_BATCH_SIZE = 50

function isMigrationRow(value: unknown): value is MigrationRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function migrationImportConfirmation(plan: PersistedMigrationPlan): string {
  return `IMPORT TO PRODUCTION ${plan.targetProjectId} ${plan.planSha256}`
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stable(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function assertExpectedCurriculumTotals(data: Record<BackupTableName, MigrationRow[]>): void {
  const expected: Partial<Record<BackupTableName, number>> = {
    phases: 7,
    curriculum_months: 24,
    weeks: 96,
    learning_items: 288,
    learning_item_competencies: 288,
    evidence_requirements: 96,
    milestones: 24,
  }
  for (const [table, count] of Object.entries(expected)) {
    if (data[table as BackupTableName].length !== count) {
      throw new Error(`The archive contains ${data[table as BackupTableName].length} ${table} records; expected ${count}. Create and review a new migration preview.`)
    }
  }
}

async function assertProductionIdentity(targetUserId: string): Promise<void> {
  if (getSupabaseProjectRef() !== PRODUCTION_PROJECT_REF) {
    throw new Error(`The authenticated client is not connected to Production project ${PRODUCTION_PROJECT_REF}.`)
  }
  const { data, error } = await supabase.auth.getUser()
  if (error || data.user?.id !== targetUserId) {
    throw new Error('The authenticated Production project or user changed. No further migration records were written.')
  }
}

async function fetchTargetRows(
  table: BackupTableName,
  targetUserId: string,
  ids: readonly string[],
): Promise<Map<string, MigrationRow>> {
  const found = new Map<string, MigrationRow>()
  const ownerColumn = table === 'profiles' ? 'id' : 'user_id'
  for (let start = 0; start < ids.length; start += 100) {
    const batch = ids.slice(start, start + 100)
    if (!batch.length) continue
    const { data, error } = await supabase.from(table)
      .select(getBackupTableColumns(table).join(','))
      .eq(ownerColumn, targetUserId)
      .in('id', [...batch])
    if (error) throw new Error(`Could not read authenticated Production ${table} records: ${error.message}`)
    for (const candidate of data ?? []) {
      if (!isMigrationRow(candidate)) throw new Error(`Production ${table} returned an invalid row shape during migration.`)
      found.set(String(candidate.id), candidate)
    }
  }
  return found
}

function sourceIdForTargetId(
  table: BackupTableName,
  targetId: string,
  mapping: ReadonlyMap<string, string>,
): string {
  for (const [sourceId, mappedId] of mapping) {
    if (mappedId === targetId) return sourceId
  }
  throw new Error(`Migration plan has no source ID for ${table} target record ${targetId}.`)
}

function targetAndSourceIds(
  table: BackupTableName,
  rows: readonly MigrationRow[],
  mapping: ReadonlyMap<string, string>,
): string[] {
  const ids = new Set<string>()
  for (const row of rows) {
    const targetId = String(row.id)
    ids.add(targetId)
    const sourceId = sourceIdForTargetId(table, targetId, mapping)
    if (table !== 'profiles' && sourceId !== targetId) ids.add(sourceId)
  }
  return [...ids]
}

function updateRecordStatus(
  manifest: MigrationExecutionManifest,
  table: BackupTableName,
  sourceId: string,
  status: MigrationExecutionRecordStatus,
): void {
  manifest.records[table][sourceId] = status
}

export interface StagingMigrationExecutionResult {
  insertedRecords: number
  skippedRecords: number
  verifiedRecords: number
  remainingRecords: number
  manifest: MigrationExecutionManifest
}

export async function executeStagingToProductionMigration(input: {
  archiveBytes: Uint8Array
  planValue: unknown
  executionManifestValue?: unknown
  confirmation: string
  storage: Pick<Storage, 'getItem' | 'setItem'>
  onProgress?: (progress: BackupProgress) => void
  onManifest?: (manifest: MigrationExecutionManifest) => void
}): Promise<StagingMigrationExecutionResult> {
  if (getSupabaseProjectRef() !== PRODUCTION_PROJECT_REF) {
    throw new Error(`Import is available only for Production project ${PRODUCTION_PROJECT_REF}.`)
  }

  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData.user) throw new Error('Sign in to the Production account before importing.')
  const targetUserId = authData.user.id

  const archiveValidation = await validateStagingMigrationArchiveBytes(input.archiveBytes)
  const plan = await validatePersistedMigrationPlan(input.planValue, {
    archiveSha256: archiveValidation.archiveSha256,
    sourceOwnerId: archiveValidation.manifest.ownerId,
    targetProjectId: PRODUCTION_PROJECT_REF,
    targetUserId,
    evidenceFileCount: archiveValidation.manifest.files.length,
    sourceData: archiveValidation.data,
  })
  if (input.confirmation !== migrationImportConfirmation(plan)) {
    throw new Error(`Explicit confirmation is required. Type exactly: ${migrationImportConfirmation(plan)}`)
  }
  if (archiveValidation.data.evidence.length || archiveValidation.manifest.files.length) {
    throw new Error('This plan includes evidence metadata or files. Evidence migration is not enabled; no records were written.')
  }

  const mappings = migrationIdMappingsFromPlan(plan)
  const mappedData = remapBackupDataWithMappings(
    archiveValidation.data,
    archiveValidation.manifest.ownerId,
    targetUserId,
    BACKUP_TABLES,
    mappings,
  )
  assertBackupDataValid(mappedData, targetUserId)
  assertExpectedCurriculumTotals(mappedData)

  const savedManifest = input.executionManifestValue
    ? validateMigrationExecutionManifest(input.executionManifestValue, plan)
    : loadMigrationExecutionManifest(input.storage, plan)
  let manifest = savedManifest ?? createMigrationExecutionManifest(plan)

  const persistManifest = () => {
    manifest.updatedAt = new Date().toISOString()
    saveMigrationExecutionManifest(input.storage, manifest)
    input.onManifest?.(manifest)
  }

  manifest.status = 'running'
  manifest.lastError = null
  persistManifest()
  input.onProgress?.({ stage: 'Revalidating authenticated Production identity and all mapped records' })

  let preservedProfile: MigrationRow | null = null
  try {
    await assertProductionIdentity(targetUserId)
    for (const table of BACKUP_TABLES) {
      const tableMapping = mappings.get(table)!
      const targetIds = targetAndSourceIds(table, mappedData[table], tableMapping)
      const rows = await fetchTargetRows(table, targetUserId, targetIds)

      for (const expected of mappedData[table]) {
        const targetId = String(expected.id)
        const sourceId = sourceIdForTargetId(table, targetId, tableMapping)
        const existing = rows.get(targetId)
        if (table === 'profiles' && existing) {
          preservedProfile = { ...existing }
          updateRecordStatus(manifest, table, sourceId, 'skipped')
        } else if (table !== 'profiles' && sourceId !== targetId && rows.has(sourceId)) {
          updateRecordStatus(manifest, table, sourceId, 'conflict')
        } else if (!existing) {
          updateRecordStatus(manifest, table, sourceId, 'pending')
        } else if (stable(existing) === stable(expected)) {
          updateRecordStatus(manifest, table, sourceId, 'skipped')
        } else {
          updateRecordStatus(manifest, table, sourceId, 'conflict')
        }
      }
      input.onProgress?.({ stage: `Preflight checked Production ${table}`, current: BACKUP_TABLES.indexOf(table) + 1, total: BACKUP_TABLES.length })
    }
    persistManifest()

    const conflicts = BACKUP_TABLES.flatMap((table) =>
      Object.entries(manifest.records[table])
        .filter(([, status]) => status === 'conflict')
        .map(([sourceId]) => `${table} source record ${sourceId} conflicts with an existing Production record.`),
    )
    if (conflicts.length) {
      manifest.status = 'paused'
      manifest.lastError = conflicts[0]
      persistManifest()
      throw new Error(`Migration blocked by ${conflicts.length} Production record conflict(s). No import writes were started.`)
    }

    for (const table of BACKUP_TABLES) {
      const pendingRows = mappedData[table].filter((row) => {
        const sourceId = sourceIdForTargetId(table, String(row.id), mappings.get(table)!)
        return manifest.records[table][sourceId] === 'pending'
      })
      for (let start = 0; start < pendingRows.length; start += INSERT_BATCH_SIZE) {
        await assertProductionIdentity(targetUserId)
        const batch = pendingRows.slice(start, start + INSERT_BATCH_SIZE)
        const tableMapping = mappings.get(table)!
        const freshRows = await fetchTargetRows(
          table,
          targetUserId,
          targetAndSourceIds(table, batch, tableMapping),
        )
        const insertRows: MigrationRow[] = []
        for (const expected of batch) {
          const targetId = String(expected.id)
          const sourceId = sourceIdForTargetId(table, targetId, tableMapping)
          const existing = freshRows.get(targetId)
          if (table !== 'profiles' && sourceId !== targetId && freshRows.has(sourceId)) {
            updateRecordStatus(manifest, table, sourceId, 'conflict')
          } else if (!existing) {
            updateRecordStatus(manifest, table, sourceId, 'pending')
            insertRows.push(expected)
          } else if (stable(existing) === stable(expected)) {
            updateRecordStatus(manifest, table, sourceId, 'skipped')
          } else {
            updateRecordStatus(manifest, table, sourceId, 'conflict')
          }
        }
        persistManifest()

        if (batch.some((row) => {
          const sourceId = sourceIdForTargetId(table, String(row.id), tableMapping)
          return manifest.records[table][sourceId] === 'conflict'
        })) {
          throw new Error(`Production changed during import; ${table} now has a conflicting record. Import stopped without overwriting data.`)
        }

        if (!insertRows.length) continue
        const { error } = await supabase.from(table).insert(insertRows)
        if (error) {
          manifest.status = 'paused'
          manifest.lastError = `Insert into ${table} failed: ${error.message}`
          persistManifest()
          throw new Error(`Insert into Production ${table} failed. The execution manifest is saved; resume only with the same plan. ${error.message}`)
        }
        for (const row of insertRows) {
          const sourceId = sourceIdForTargetId(table, String(row.id), tableMapping)
          updateRecordStatus(manifest, table, sourceId, 'inserted')
        }
        persistManifest()
        input.onProgress?.({ stage: `Inserted Production ${table} records`, current: Math.min(start + batch.length, pendingRows.length), total: pendingRows.length })
      }
    }

    await assertProductionIdentity(targetUserId)
    input.onProgress?.({ stage: 'Verifying all migrated Production records and relationships' })
    let verifiedRecords = 0
    for (const table of BACKUP_TABLES) {
      const expectedRows = mappedData[table]
      const actualRows = await fetchTargetRows(table, targetUserId, expectedRows.map((row) => String(row.id)))
      for (const expected of expectedRows) {
        const actual = actualRows.get(String(expected.id))
        if (!actual) throw new Error(`Post-import verification could not find ${table} record ${expected.id}.`)
        if (table === 'profiles' && preservedProfile) {
          if (stable(actual) !== stable(preservedProfile)) throw new Error('The Production profile changed during migration verification.')
        } else if (stable(actual) !== stable(expected)) {
          throw new Error(`Post-import verification found changed content or relationships in ${table} record ${expected.id}.`)
        }
        verifiedRecords += 1
      }
    }

    const statuses = BACKUP_TABLES.flatMap((table) => Object.values(manifest.records[table]))
    const insertedRecords = statuses.filter((status) => status === 'inserted').length
    const skippedRecords = statuses.filter((status) => status === 'skipped').length
    const remainingRecords = statuses.filter((status) => status === 'pending' || status === 'conflict').length
    if (remainingRecords) throw new Error(`Post-import verification left ${remainingRecords} unresolved record(s).`)

    manifest.status = 'complete'
    manifest.lastError = null
    persistManifest()
    return { insertedRecords, skippedRecords, verifiedRecords, remainingRecords, manifest }
  } catch (error) {
    if (manifest.status !== 'paused') manifest.status = 'paused'
    manifest.lastError = error instanceof Error ? error.message : 'Migration execution failed.'
    persistManifest()
    throw error
  }
}
