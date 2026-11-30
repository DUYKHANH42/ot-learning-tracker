import type { BackupData, BackupFileEntry, BackupTableName } from '../services/backup'

type MigrationRow = Record<string, unknown>

export type ExistingMigrationRows = ReadonlyMap<
  BackupTableName,
  ReadonlyMap<string, MigrationRow>
>

export interface MigrationTableCount {
  table: BackupTableName
  records: number
  inserts: number
  skips: number
  conflicts: number
}

export interface MigrationPlan {
  ownerIdMapping: { source: string; target: string }
  data: BackupData
  idMappings: ReadonlyMap<BackupTableName, ReadonlyMap<string, string>>
  storagePathMappings: ReadonlyMap<string, string>
  tableCounts: MigrationTableCount[]
  conflicts: string[]
  missingReferences: string[]
  warnings: string[]
}

export type MigrationIdMappings = ReadonlyMap<BackupTableName, ReadonlyMap<string, string>>

const FOREIGN_KEYS: Partial<Record<BackupTableName, Record<string, BackupTableName>>> = {
  phases: { roadmap_id: 'roadmaps' },
  curriculum_months: { phase_id: 'phases' },
  weeks: { phase_id: 'phases', month_id: 'curriculum_months' },
  learning_items: { week_id: 'weeks' },
  study_sessions: {
    learning_item_id: 'learning_items',
    phase_id: 'phases',
    week_id: 'weeks',
  },
  labs: { phase_id: 'phases', week_id: 'weeks' },
  reviews: { phase_id: 'phases', week_id: 'weeks' },
  evidence: {
    study_session_id: 'study_sessions',
    lab_id: 'labs',
    review_id: 'reviews',
    skill_id: 'skills',
  },
  learning_item_competencies: {
    learning_item_id: 'learning_items',
    skill_id: 'skills',
  },
  learning_item_labs: {
    learning_item_id: 'learning_items',
    lab_id: 'labs',
  },
  evidence_requirements: {
    learning_item_id: 'learning_items',
    lab_id: 'labs',
  },
  evidence_requirement_evidence: {
    requirement_id: 'evidence_requirements',
    evidence_id: 'evidence',
  },
  milestones: { phase_id: 'phases', month_id: 'curriculum_months' },
  milestone_requirements: {
    milestone_id: 'milestones',
    learning_item_id: 'learning_items',
    lab_id: 'labs',
    evidence_requirement_id: 'evidence_requirements',
    skill_id: 'skills',
  },
  skill_assessments: { skill_id: 'skills' },
  skill_assessment_evidence: {
    skill_assessment_id: 'skill_assessments',
    evidence_id: 'evidence',
  },
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stable(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function allocateId(
  table: BackupTableName,
  mappings: ReadonlyMap<BackupTableName, Map<string, string>>,
  uuidFactory: () => string,
): string {
  const usedIds = mappings.get(table)!
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = uuidFactory()
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) &&
      ![...usedIds.values()].includes(id)) return id
  }
  throw new Error(`Could not allocate a unique UUID for ${table}.`)
}

function remapEvidencePath(
  sourcePath: unknown,
  sourceOwnerId: string,
  targetUserId: string,
  sourceEvidenceId: string,
  targetEvidenceId: string,
): string | null {
  if (typeof sourcePath !== 'string' || !sourcePath.startsWith(`${sourceOwnerId}/`)) return null
  const relativeParts = sourcePath.slice(sourceOwnerId.length + 1).split('/')
  if (relativeParts.length !== 2 || relativeParts[0] !== sourceEvidenceId ||
    relativeParts.some((part) => !part || part === '.' || part === '..')) return null
  return `${targetUserId}/${targetEvidenceId}/${relativeParts[1]}`
}

export function remapBackupDataWithMappings(
  sourceData: BackupData,
  sourceOwnerId: string,
  targetUserId: string,
  tables: readonly BackupTableName[],
  idMappings: MigrationIdMappings,
): BackupData {
  const mappedData: BackupData = {
    profiles: [],
    roadmaps: [],
    phases: [],
    curriculum_months: [],
    weeks: [],
    learning_items: [],
    study_sessions: [],
    labs: [],
    reviews: [],
    skills: [],
    evidence: [],
    learning_item_competencies: [],
    learning_item_labs: [],
    evidence_requirements: [],
    evidence_requirement_evidence: [],
    milestones: [],
    milestone_requirements: [],
    skill_assessments: [],
    skill_assessment_evidence: [],
  }

  for (const table of tables) {
    const tableMapping = idMappings.get(table)
    if (!tableMapping) throw new Error(`The migration plan has no ID mapping for ${table}.`)

    for (const sourceRow of sourceData[table]) {
      const sourceId = String(sourceRow.id)
      const targetId = tableMapping.get(sourceId)
      if (!targetId) throw new Error(`The migration plan has no target ID for ${table} record ${sourceId}.`)

      const mappedRow: MigrationRow = {
        ...sourceRow,
        id: targetId,
        ...(Object.prototype.hasOwnProperty.call(sourceRow, 'user_id') ? { user_id: targetUserId } : {}),
      }

      for (const [column, referencedTable] of Object.entries(FOREIGN_KEYS[table] ?? {})) {
        const sourceReference = sourceRow[column]
        if (sourceReference === null) continue
        const mappedReference = idMappings.get(referencedTable)?.get(String(sourceReference))
        if (!mappedReference) {
          throw new Error(`${table}.${column} references an ID that has no ${referencedTable} mapping.`)
        }
        mappedRow[column] = mappedReference
      }

      if (table === 'skill_assessments' && sourceRow.assessed_by !== null) {
        if (sourceRow.assessed_by !== sourceOwnerId) {
          throw new Error(`skill_assessments record ${sourceId} has an assessed_by user ID that cannot be remapped.`)
        }
        mappedRow.assessed_by = targetUserId
      }

      if (table === 'evidence') {
        const mappedPath = remapEvidencePath(
          sourceRow.storage_path,
          sourceOwnerId,
          targetUserId,
          sourceId,
          targetId,
        )
        if (!mappedPath) throw new Error(`Evidence record ${sourceId} has a Storage path that cannot be remapped safely.`)
        mappedRow.storage_path = mappedPath
      }

      mappedData[table].push(mappedRow)
    }
  }

  return mappedData
}

export function createMigrationPlan(
  sourceData: BackupData,
  sourceOwnerId: string,
  targetUserId: string,
  tables: readonly BackupTableName[],
  existingRows: ExistingMigrationRows,
  files: readonly BackupFileEntry[],
  uuidFactory: () => string = () => crypto.randomUUID(),
): MigrationPlan {
  const mutableMappings = new Map<BackupTableName, Map<string, string>>(
    tables.map((table) => [table, new Map<string, string>()]),
  )
  const mappedData: BackupData = {
    profiles: [],
    roadmaps: [],
    phases: [],
    curriculum_months: [],
    weeks: [],
    learning_items: [],
    study_sessions: [],
    labs: [],
    reviews: [],
    skills: [],
    evidence: [],
    learning_item_competencies: [],
    learning_item_labs: [],
    evidence_requirements: [],
    evidence_requirement_evidence: [],
    milestones: [],
    milestone_requirements: [],
    skill_assessments: [],
    skill_assessment_evidence: [],
  }
  const tableCounts: MigrationTableCount[] = tables.map((table) => ({
    table,
    records: sourceData[table].length,
    inserts: 0,
    skips: 0,
    conflicts: 0,
  }))
  const conflicts: string[] = []
  const missingReferences: string[] = []
  const warnings: string[] = []

  const profile = sourceData.profiles[0]
  if (profile) mutableMappings.get('profiles')!.set(String(profile.id), targetUserId)

  for (const table of tables) {
    const counts = tableCounts.find((entry) => entry.table === table)!
    const idMap = mutableMappings.get(table)!
    const targetRows = existingRows.get(table)

    for (const sourceRow of sourceData[table]) {
      const sourceId = String(sourceRow.id)
      const existingId = table === 'profiles' ? targetUserId : sourceId
      const existing = targetRows?.get(existingId)

      if (table === 'profiles') {
        const mappedProfile = { ...sourceRow, id: targetUserId }
        if (existing) {
          mappedData.profiles.push({ ...existing })
          counts.skips += 1
          if (stable(existing) !== stable(mappedProfile)) {
            warnings.push('The existing Production profile will be preserved; Staging profile settings will not be merged.')
          }
        } else {
          mappedData.profiles.push(mappedProfile)
          counts.inserts += 1
        }
        continue
      }

      const targetId = existing ? sourceId : allocateId(table, mutableMappings, uuidFactory)
      idMap.set(sourceId, targetId)
      let rowHasConflict = false
      const mappedRow: MigrationRow = {
        ...sourceRow,
        id: targetId,
        user_id: targetUserId,
      }

      for (const [column, referencedTable] of Object.entries(FOREIGN_KEYS[table] ?? {})) {
        const sourceReference = sourceRow[column]
        if (sourceReference === null) continue
        const mappedReference = mutableMappings.get(referencedTable)?.get(String(sourceReference))
        if (!mappedReference) {
          const message = `${table}.${column} references an ID that has no ${referencedTable} mapping.`
          missingReferences.push(message)
          conflicts.push(message)
          rowHasConflict = true
          continue
        }
        mappedRow[column] = mappedReference
      }

      if (table === 'skill_assessments' && sourceRow.assessed_by !== null) {
        if (sourceRow.assessed_by === sourceOwnerId) {
          mappedRow.assessed_by = targetUserId
        } else {
          const message = `skill_assessments record ${sourceId} has an assessed_by user ID that cannot be remapped.`
          conflicts.push(message)
          rowHasConflict = true
        }
      }

      if (table === 'evidence') {
        const mappedPath = remapEvidencePath(
          sourceRow.storage_path,
          sourceOwnerId,
          targetUserId,
          sourceId,
          targetId,
        )
        if (!mappedPath) {
          const message = `Evidence record ${sourceId} has a Storage path that cannot be remapped safely.`
          conflicts.push(message)
          rowHasConflict = true
        } else {
          mappedRow.storage_path = mappedPath
        }
      }

      mappedData[table].push(mappedRow)
      if (existing && stable(existing) === stable(mappedRow) && !rowHasConflict) {
        counts.skips += 1
      } else if (existing && stable(existing) !== stable(mappedRow)) {
        conflicts.push(`${table} record ${sourceId} exists in Production with different content.`)
        rowHasConflict = true
      } else if (!existing && !rowHasConflict) {
        counts.inserts += 1
      }
      if (rowHasConflict) counts.conflicts += 1
    }
  }

  const storagePathMappings = new Map<string, string>()
  for (const evidence of sourceData.evidence) {
    const mappedPath = remapEvidencePath(
      evidence.storage_path,
      sourceOwnerId,
      targetUserId,
      String(evidence.id),
      mutableMappings.get('evidence')!.get(String(evidence.id))!,
    )
    if (mappedPath) storagePathMappings.set(String(evidence.storage_path), mappedPath)
  }
  for (const file of files) {
    if (!storagePathMappings.has(file.storagePath)) {
      warnings.push('The archive contains an unlinked Storage file; its target path requires separate review.')
    }
  }

  return {
    ownerIdMapping: { source: sourceOwnerId, target: targetUserId },
    data: mappedData,
    idMappings: mutableMappings,
    storagePathMappings,
    tableCounts,
    conflicts,
    missingReferences,
    warnings: [...new Set(warnings)],
  }
}
