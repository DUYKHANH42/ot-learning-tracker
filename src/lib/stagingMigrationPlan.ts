import type { BackupData, BackupTableName } from '../services/backup'
import { BACKUP_TABLES, assertBackupDataValid, PRODUCTION_PROJECT_REF, STAGING_PROJECT_REF } from '../services/backup'
import type { MigrationIdMappings, MigrationTableCount } from './backupMigrationPreview'
import { remapBackupDataWithMappings } from './backupMigrationPreview'

export const MIGRATION_PLAN_FORMAT = 'ot-learning-tracker-migration-plan'
export const MIGRATION_PLAN_VERSION = 1
export const MIGRATION_MAPPING_VERSION = 1
export const MIGRATION_EXECUTION_FORMAT = 'ot-learning-tracker-migration-execution'
export const MIGRATION_EXECUTION_VERSION = 1

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const EXECUTION_STATUSES = ['pending', 'inserted', 'skipped', 'conflict'] as const

export interface PersistedMigrationPlan {
  format: typeof MIGRATION_PLAN_FORMAT
  formatVersion: typeof MIGRATION_PLAN_VERSION
  mappingVersion: typeof MIGRATION_MAPPING_VERSION
  createdAt: string
  archiveSha256: string
  sourceProjectId: string
  sourceOriginConfirmed: true
  sourceOwnerId: string
  targetProjectId: string
  targetUserId: string
  evidenceMetadataCount: number
  evidenceFileCount: number
  idMappings: Record<BackupTableName, Record<string, string>>
  tableCounts: MigrationTableCount[]
  plannedInserts: number
  plannedSkips: number
  planSha256: string
}

export type MigrationExecutionRecordStatus = typeof EXECUTION_STATUSES[number]

export interface MigrationExecutionManifest {
  format: typeof MIGRATION_EXECUTION_FORMAT
  formatVersion: typeof MIGRATION_EXECUTION_VERSION
  planSha256: string
  archiveSha256: string
  targetProjectId: string
  targetUserId: string
  createdAt: string
  updatedAt: string
  status: 'ready' | 'running' | 'paused' | 'complete'
  records: Record<BackupTableName, Record<string, MigrationExecutionRecordStatus>>
  lastError: string | null
}

export interface MigrationPlanValidationContext {
  archiveSha256: string
  sourceOwnerId: string
  targetProjectId: string
  targetUserId: string
  evidenceFileCount: number
  sourceData: BackupData
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stable(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function mappingRecord(mappings: MigrationIdMappings): Record<BackupTableName, Record<string, string>> {
  return Object.fromEntries(BACKUP_TABLES.map((table) => [
    table,
    Object.fromEntries(mappings.get(table) ?? []),
  ])) as Record<BackupTableName, Record<string, string>>
}

function mappingMaps(value: Record<BackupTableName, Record<string, string>>): MigrationIdMappings {
  return new Map(BACKUP_TABLES.map((table) => [table, new Map(Object.entries(value[table]))]))
}

function planPayload(plan: Omit<PersistedMigrationPlan, 'planSha256'> | PersistedMigrationPlan): Omit<PersistedMigrationPlan, 'planSha256'> {
  const { planSha256: _ignored, ...payload } = plan as PersistedMigrationPlan
  return payload
}

export async function createPersistedMigrationPlan(input: {
  archiveSha256: string
  sourceOwnerId: string
  targetUserId: string
  evidenceFileCount: number
  idMappings: MigrationIdMappings
  tableCounts: MigrationTableCount[]
}): Promise<PersistedMigrationPlan> {
  if (!/^[0-9a-f]{64}$/i.test(input.archiveSha256)) throw new Error('The migration plan requires a valid archive SHA-256.')
  const payload = {
    format: MIGRATION_PLAN_FORMAT,
    formatVersion: MIGRATION_PLAN_VERSION,
    mappingVersion: MIGRATION_MAPPING_VERSION,
    createdAt: new Date().toISOString(),
    archiveSha256: input.archiveSha256.toLowerCase(),
    sourceProjectId: STAGING_PROJECT_REF,
    sourceOriginConfirmed: true,
    sourceOwnerId: input.sourceOwnerId,
    targetProjectId: PRODUCTION_PROJECT_REF,
    targetUserId: input.targetUserId,
    evidenceMetadataCount: input.tableCounts.find((count) => count.table === 'evidence')?.records ?? 0,
    evidenceFileCount: input.evidenceFileCount,
    idMappings: mappingRecord(input.idMappings),
    tableCounts: input.tableCounts.map((count) => ({ ...count })),
    plannedInserts: input.tableCounts.reduce((sum, count) => sum + count.inserts, 0),
    plannedSkips: input.tableCounts.reduce((sum, count) => sum + count.skips, 0),
  } satisfies Omit<PersistedMigrationPlan, 'planSha256'>

  return { ...payload, planSha256: await sha256(stable(payload)) }
}

export async function validatePersistedMigrationPlan(
  value: unknown,
  context: MigrationPlanValidationContext,
): Promise<PersistedMigrationPlan> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Migration plan must be a JSON object.')
  const plan = value as Partial<PersistedMigrationPlan>
  if (plan.format !== MIGRATION_PLAN_FORMAT || plan.formatVersion !== MIGRATION_PLAN_VERSION) {
    throw new Error('Unsupported migration plan format or version.')
  }
  if (plan.mappingVersion !== MIGRATION_MAPPING_VERSION) throw new Error('Unsupported migration ID mapping version.')
  if (plan.sourceProjectId !== STAGING_PROJECT_REF || plan.targetProjectId !== context.targetProjectId ||
    context.targetProjectId !== PRODUCTION_PROJECT_REF) {
    throw new Error('Migration plan source or target project does not match the approved environments.')
  }
  if (plan.sourceOriginConfirmed !== true) throw new Error('Staging source confirmation is missing from this migration plan.')
  if (plan.archiveSha256 !== context.archiveSha256.toLowerCase() ||
    plan.sourceOwnerId !== context.sourceOwnerId || plan.targetUserId !== context.targetUserId) {
    throw new Error('Migration plan archive, source owner, or authenticated Production account changed; create a new preview.')
  }
  if (!Array.isArray(plan.tableCounts) || !plan.idMappings || !plan.planSha256 ||
    typeof plan.createdAt !== 'string' || plan.evidenceMetadataCount !== context.sourceData.evidence.length ||
    plan.evidenceFileCount !== context.evidenceFileCount || !Number.isInteger(plan.evidenceFileCount) ||
    plan.evidenceFileCount < 0) {
    throw new Error('Migration plan is missing required fields.')
  }
  if (await sha256(stable(planPayload(plan as PersistedMigrationPlan))) !== plan.planSha256) {
    throw new Error('Migration plan checksum is invalid.')
  }

  const idMappings = plan.idMappings as Record<BackupTableName, Record<string, string>>
  if (Object.keys(idMappings).length !== BACKUP_TABLES.length ||
    BACKUP_TABLES.some((table) => !idMappings[table] || typeof idMappings[table] !== 'object' ||
      Array.isArray(idMappings[table]))) {
    throw new Error('Migration plan must contain a table-qualified mapping for all 19 tables.')
  }

  const countsByTable = new Map(plan.tableCounts.map((entry) => [entry.table, entry]))
  if (countsByTable.size !== BACKUP_TABLES.length || BACKUP_TABLES.some((table) => !countsByTable.has(table))) {
    throw new Error('Migration plan table counts do not match the 19-table backup schema.')
  }
  for (const table of BACKUP_TABLES) {
    const expectedIds = context.sourceData[table].map((row) => String(row.id)).sort()
    const tableMapping = idMappings[table]
    const sourceIds = Object.keys(tableMapping).sort()
    if (expectedIds.length !== sourceIds.length || expectedIds.some((id, index) => id !== sourceIds[index])) {
      throw new Error(`Migration plan mapping for ${table} does not match the selected archive.`)
    }
    const targetIds = Object.values(tableMapping)
    if (targetIds.some((id) => !UUID_PATTERN.test(id)) || new Set(targetIds).size !== targetIds.length) {
      throw new Error(`Migration plan contains invalid or duplicate target UUIDs for ${table}.`)
    }
    const count = countsByTable.get(table)!
    if (count.records !== expectedIds.length ||
      ![count.inserts, count.skips, count.conflicts].every((number) => Number.isInteger(number) && number >= 0) ||
      count.inserts + count.skips + count.conflicts !== count.records) {
      throw new Error(`Migration plan counts are invalid for ${table}.`)
    }
  }

  const profile = context.sourceData.profiles[0]
  if (profile && idMappings.profiles[String(profile.id)] !== context.targetUserId) {
    throw new Error('The Production profile mapping must point to the authenticated target user.')
  }
  const planMappings = mappingMaps(idMappings)
  const mappedData = remapBackupDataWithMappings(
    context.sourceData,
    context.sourceOwnerId,
    context.targetUserId,
    BACKUP_TABLES,
    planMappings,
  )
  assertBackupDataValid(mappedData, context.targetUserId)

  const plannedInserts = plan.tableCounts.reduce((sum, count) => sum + count.inserts, 0)
  const plannedSkips = plan.tableCounts.reduce((sum, count) => sum + count.skips, 0)
  if (plan.plannedInserts !== plannedInserts || plan.plannedSkips !== plannedSkips) {
    throw new Error('Migration plan summary counts do not match its per-table counts.')
  }

  return plan as PersistedMigrationPlan
}

export function migrationIdMappingsFromPlan(plan: PersistedMigrationPlan): MigrationIdMappings {
  return mappingMaps(plan.idMappings)
}

export function createMigrationExecutionManifest(
  plan: PersistedMigrationPlan,
  now = new Date().toISOString(),
): MigrationExecutionManifest {
  return {
    format: MIGRATION_EXECUTION_FORMAT,
    formatVersion: MIGRATION_EXECUTION_VERSION,
    planSha256: plan.planSha256,
    archiveSha256: plan.archiveSha256,
    targetProjectId: plan.targetProjectId,
    targetUserId: plan.targetUserId,
    createdAt: now,
    updatedAt: now,
    status: 'ready',
    records: Object.fromEntries(BACKUP_TABLES.map((table) => [
      table,
      Object.fromEntries(Object.keys(plan.idMappings[table]).map((id) => [id, 'pending'])),
    ])) as Record<BackupTableName, Record<string, MigrationExecutionRecordStatus>>,
    lastError: null,
  }
}

export function validateMigrationExecutionManifest(
  value: unknown,
  plan: PersistedMigrationPlan,
): MigrationExecutionManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Execution manifest must be a JSON object.')
  const manifest = value as Partial<MigrationExecutionManifest>
  if (manifest.format !== MIGRATION_EXECUTION_FORMAT || manifest.formatVersion !== MIGRATION_EXECUTION_VERSION ||
    manifest.planSha256 !== plan.planSha256 || manifest.archiveSha256 !== plan.archiveSha256 ||
    manifest.targetProjectId !== plan.targetProjectId || manifest.targetUserId !== plan.targetUserId) {
    throw new Error('Execution manifest does not match this exact migration plan and target account.')
  }
  if (!manifest.records || !Array.isArray(Object.keys(manifest.records)) ||
    !['ready', 'running', 'paused', 'complete'].includes(String(manifest.status))) {
    throw new Error('Execution manifest is incomplete or has an invalid status.')
  }
  for (const table of BACKUP_TABLES) {
    const statuses = manifest.records[table]
    const ids = Object.keys(plan.idMappings[table]).sort()
    if (!statuses || Object.keys(statuses).sort().join('\0') !== ids.join('\0') ||
      Object.values(statuses).some((status) => !EXECUTION_STATUSES.includes(status))) {
      throw new Error(`Execution manifest records do not match the plan for ${table}.`)
    }
  }
  return manifest as MigrationExecutionManifest
}

export function saveMigrationExecutionManifest(
  storage: Pick<Storage, 'setItem'>,
  manifest: MigrationExecutionManifest,
): void {
  storage.setItem(`ot-learning-tracker:migration:${manifest.planSha256}`, JSON.stringify(manifest))
}

export function loadMigrationExecutionManifest(
  storage: Pick<Storage, 'getItem'>,
  plan: PersistedMigrationPlan,
): MigrationExecutionManifest | null {
  const value = storage.getItem(`ot-learning-tracker:migration:${plan.planSha256}`)
  if (value === null) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error('Saved execution manifest is not valid JSON.')
  }
  return validateMigrationExecutionManifest(parsed, plan)
}

