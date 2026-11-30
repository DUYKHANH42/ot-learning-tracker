import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { zipSync, strToU8 } from 'fflate'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createMigrationPlan, remapBackupDataWithMappings } from '../src/lib/backupMigrationPreview.ts'

const sourceOwnerId = 'a1111111-1111-4111-8111-111111111111'
const targetUserId = 'b2222222-2222-4222-8222-222222222222'
let tempDirectory
let backupModule
let previewModule
let executionModule
let planModule

const mockPlugin = {
  name: 'migration-preview-offline-mocks',
  setup(esbuild) {
    esbuild.onResolve({ filter: /lib\/supabase$/ }, () => ({
      path: 'supabase',
      namespace: 'migration-preview-test',
    }))
    esbuild.onResolve({ filter: /lib\/storage$/ }, () => ({
      path: 'storage',
      namespace: 'migration-preview-test',
    }))
    esbuild.onLoad({ filter: /.*/, namespace: 'migration-preview-test' }, ({ path: module }) => ({
      loader: 'js',
      contents: module === 'storage'
        ? `export const ALLOWED_EVIDENCE_MIME_TYPES = ['image/png', 'application/pdf'];
           export const EVIDENCE_BUCKET = 'evidence';
           export const MAX_FILE_SIZE_BYTES = 10485760;`
        : `const query = () => {
             const builder = {
               select() { return builder; },
               eq() { return builder; },
               in() { return builder; },
               limit() { return builder; },
               then(resolve, reject) {
                 globalThis.__migrationPreviewReads += 1;
                 return Promise.resolve({ data: [], error: null }).then(resolve, reject);
               },
               insert() { globalThis.__migrationPreviewWrites += 1; return builder; },
               update() { globalThis.__migrationPreviewWrites += 1; return builder; },
               delete() { globalThis.__migrationPreviewWrites += 1; return builder; },
               upsert() { globalThis.__migrationPreviewWrites += 1; return builder; }
             };
             return builder;
           };
           export const isSupabaseConfigured = true;
           export const getSupabaseProjectRef = () => 'jixgzxjmqianjvshwizk';
           export const supabase = {
             auth: { getUser: async () => ({ data: { user: { id: '${targetUserId}' } }, error: null }) },
             from: () => query(),
             storage: { from: () => ({ upload() { globalThis.__migrationPreviewWrites += 1; } }) }
           };`,
    }))
  },
}

async function bundleModule(entry, outputName) {
  const outfile = path.join(tempDirectory, outputName)
  const result = await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node24',
    write: false,
    plugins: [mockPlugin],
    logLevel: 'silent',
  })
  await writeFile(outfile, result.outputFiles[0].contents)
  return import(pathToFileURL(outfile).href)
}

before(async () => {
  tempDirectory = await mkdtemp(path.join(tmpdir(), 'ot-migration-preview-test-'))
  const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  backupModule = await bundleModule(path.join(repositoryRoot, 'src/services/backup.ts'), 'backup.mjs')
  previewModule = await bundleModule(path.join(repositoryRoot, 'src/services/stagingMigrationPreview.ts'), 'preview.mjs')
  planModule = await bundleModule(path.join(repositoryRoot, 'src/lib/stagingMigrationPlan.ts'), 'plan.mjs')
  executionModule = await bundleModule(path.join(repositoryRoot, 'src/services/stagingMigrationExecution.ts'), 'execution.mjs')
})

after(async () => {
  if (tempDirectory) await rm(tempDirectory, { recursive: true, force: true })
})

function emptyData() {
  return Object.fromEntries(backupModule.BACKUP_TABLES.map((table) => [table, []]))
}

async function sha256(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function makeArchive({ version = 2, data = emptyData(), recordsSha256, files = [] } = {}) {
  const records = strToU8(JSON.stringify(data))
  const manifest = {
    format: 'ot-learning-tracker-backup',
    formatVersion: version,
    createdAt: '2026-01-01T00:00:00.000Z',
    applicationVersion: 'test',
    ownerId: sourceOwnerId,
    tables: backupModule.getBackupTableManifest(data),
    recordsPath: 'database/records.json',
    recordsSha256: recordsSha256 || await sha256(records),
    files: files.map(({ bytes, ...entry }) => entry),
    totalUncompressedBytes: records.byteLength + files.reduce((total, file) => total + file.bytes.byteLength, 0),
    warnings: [],
  }
  const archiveEntries = {
    'manifest.json': strToU8(JSON.stringify(manifest)),
    'database/records.json': records,
  }
  for (const file of files) archiveEntries[file.archivePath] = file.bytes
  return zipSync(archiveEntries)
}

test('rejects invalid archives and non-v2 migration backups', async () => {
  await assert.rejects(backupModule.validateStagingMigrationArchiveBytes(Uint8Array.of(1, 2, 3)))
  await assert.rejects(
    backupModule.validateStagingMigrationArchiveBytes(await makeArchive({ version: 1 })),
    /requires backup format version 2/,
  )
})

test('rejects a records checksum mismatch', async () => {
  await assert.rejects(
    backupModule.validateStagingMigrationArchiveBytes(await makeArchive({ recordsSha256: '0'.repeat(64) })),
    /records checksum does not match/,
  )
})

test('rejects an evidence file checksum mismatch', async () => {
  const data = emptyData()
  const evidenceId = 'c3333333-3333-4333-8333-333333333333'
  const storagePath = `${sourceOwnerId}/${evidenceId}/evidence.png`
  data.evidence.push({
    id: evidenceId,
    user_id: sourceOwnerId,
    study_session_id: null,
    lab_id: null,
    review_id: null,
    skill_id: null,
    file_name: 'evidence.png',
    mime_type: 'image/png',
    file_size: 2,
    storage_path: storagePath,
    description: null,
    created_at: '2026-01-01T00:00:00.000Z',
  })
  const archivePath = `evidence-files/${evidenceId}/evidence.png`
  const file = {
    archivePath,
    storagePath,
    size: 2,
    mimeType: 'image/png',
    sha256: '0'.repeat(64),
    bytes: Uint8Array.of(1, 2),
  }
  await assert.rejects(
    backupModule.validateStagingMigrationArchiveBytes(await makeArchive({ data, files: [file] })),
    /Checksum mismatch for/,
  )
})

test('blocks records that do not belong to the manifest owner', async () => {
  const data = emptyData()
  data.roadmaps.push({
    id: 'c3333333-3333-4333-8333-333333333333',
    user_id: targetUserId,
    title: 'Roadmap',
    description: null,
    start_date: null,
    target_end_date: null,
    is_active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  })
  await assert.rejects(
    backupModule.validateStagingMigrationArchiveBytes(await makeArchive({ data })),
    /belongs to another user/,
  )
})

test('reports missing source references in the archive', async () => {
  const data = emptyData()
  data.phases.push({
    id: 'd4444444-4444-4444-8444-444444444444',
    user_id: sourceOwnerId,
    roadmap_id: 'e5555555-5555-4555-8555-555555555555',
    title: 'Phase',
    phase_order: 1,
    description: null,
    start_month: 1,
    end_month: 2,
    status: 'not_started',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  })
  await assert.rejects(
    backupModule.validateStagingMigrationArchiveBytes(await makeArchive({ data })),
    /phase references a roadmap missing from this backup/,
  )
})

test('creates table-qualified IDs, remaps foreign keys, skips identical rows, and flags conflicts', () => {
  const data = emptyData()
  const roadmap = {
    id: 'f6666666-6666-4666-8666-666666666666',
    user_id: sourceOwnerId,
    title: 'Roadmap',
    description: null,
    start_date: null,
    target_end_date: null,
    is_active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  }
  data.roadmaps.push(roadmap)
  data.phases.push({
    id: 'a7777777-7777-4777-8777-777777777777',
    user_id: sourceOwnerId,
    roadmap_id: roadmap.id,
    title: 'Phase',
    phase_order: 1,
    description: null,
    start_month: 1,
    end_month: 2,
    status: 'not_started',
    created_at: roadmap.created_at,
    updated_at: roadmap.updated_at,
  })

  const generated = [
    'b8888888-8888-4888-8888-888888888888',
    'c9999999-9999-4999-8999-999999999999',
  ]
  const plan = createMigrationPlan(
    data,
    sourceOwnerId,
    targetUserId,
    backupModule.BACKUP_TABLES,
    new Map(),
    [],
    () => generated.shift(),
  )
  assert.deepEqual(plan.ownerIdMapping, { source: sourceOwnerId, target: targetUserId })
  const roadmapTargetId = plan.idMappings.get('roadmaps').get(roadmap.id)
  assert.notEqual(roadmapTargetId, roadmap.id)
  assert.equal(plan.data.phases[0].roadmap_id, roadmapTargetId)
  assert.equal(plan.tableCounts.find((entry) => entry.table === 'roadmaps').inserts, 1)

  const identicalTarget = { ...roadmap, user_id: targetUserId }
  const skipPlan = createMigrationPlan(
    { ...emptyData(), roadmaps: [roadmap] },
    sourceOwnerId,
    targetUserId,
    backupModule.BACKUP_TABLES,
    new Map([['roadmaps', new Map([[roadmap.id, identicalTarget]])]]),
    [],
  )
  assert.equal(skipPlan.tableCounts.find((entry) => entry.table === 'roadmaps').skips, 1)

  const conflictingTarget = { ...identicalTarget, title: 'Different content' }
  const conflictPlan = createMigrationPlan(
    { ...emptyData(), roadmaps: [roadmap] },
    sourceOwnerId,
    targetUserId,
    backupModule.BACKUP_TABLES,
    new Map([['roadmaps', new Map([[roadmap.id, conflictingTarget]])]]),
    [],
  )
  assert.equal(conflictPlan.tableCounts.find((entry) => entry.table === 'roadmaps').conflicts, 1)
  assert.match(conflictPlan.conflicts[0], /different content/)
})

test('preserves existing Production profile settings', () => {
  const data = emptyData()
  data.profiles.push({
    id: sourceOwnerId,
    display_name: 'Staging profile',
    timezone: 'UTC',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  })
  const productionProfile = {
    id: targetUserId,
    display_name: 'Production profile',
    timezone: 'Australia/Sydney',
    created_at: '2025-01-01T00:00:00.000Z',
    updated_at: '2025-01-02T00:00:00.000Z',
  }
  const plan = createMigrationPlan(
    data,
    sourceOwnerId,
    targetUserId,
    backupModule.BACKUP_TABLES,
    new Map([['profiles', new Map([[targetUserId, productionProfile]])]]),
    [],
  )
  assert.deepEqual(plan.data.profiles[0], productionProfile)
  assert.equal(plan.tableCounts.find((entry) => entry.table === 'profiles').skips, 1)
  assert.ok(plan.warnings.some((warning) => warning.includes('will be preserved')))
})

test('previews valid data with authenticated reads and zero writes', async () => {
  const archive = await makeArchive()
  globalThis.__migrationPreviewReads = 0
  globalThis.__migrationPreviewWrites = 0
  const result = await previewModule.previewStagingToProductionMigration(
    new File([archive], 'staging-backup.zip', { type: 'application/zip' }),
    true,
  )
  assert.equal(result.status, 'PASS')
  assert.equal(result.sourceOwnerId, sourceOwnerId)
  assert.equal(result.targetUserId, targetUserId)
  assert.equal(result.tableCounts.length, 19)
  assert.equal(result.archiveSha256.length, 64)
  assert.ok(globalThis.__migrationPreviewReads >= 19)
  assert.equal(globalThis.__migrationPreviewWrites, 0)
})

test('persists and validates the exact table-qualified mapping and execution manifest', async () => {
  const data = emptyData()
  const roadmap = {
    id: 'f6666666-6666-4666-8666-666666666666',
    user_id: sourceOwnerId,
    title: 'Roadmap',
    description: null,
    start_date: null,
    target_end_date: null,
    is_active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  }
  data.roadmaps.push(roadmap)
  const mappings = new Map(backupModule.BACKUP_TABLES.map((table) => [table, new Map()]))
  mappings.get('roadmaps').set(roadmap.id, 'b8888888-8888-4888-8888-888888888888')
  const tableCounts = backupModule.BACKUP_TABLES.map((table) => ({
    table,
    records: data[table].length,
    inserts: data[table].length,
    skips: 0,
    conflicts: 0,
  }))
  const archive = await makeArchive({ data })
  const archiveHash = await sha256(archive)
  const plan = await planModule.createPersistedMigrationPlan({
    archiveSha256: archiveHash,
    sourceOwnerId,
    targetUserId,
    evidenceFileCount: 0,
    idMappings: mappings,
    tableCounts,
  })

  const validatedPlan = await planModule.validatePersistedMigrationPlan(JSON.parse(JSON.stringify(plan)), {
    archiveSha256: archiveHash,
    sourceOwnerId,
    targetProjectId: 'jixgzxjmqianjvshwizk',
    targetUserId,
    evidenceFileCount: 0,
    sourceData: data,
  })
  assert.equal(validatedPlan.planSha256, plan.planSha256)
  assert.equal(planModule.migrationIdMappingsFromPlan(validatedPlan).get('roadmaps').get(roadmap.id), mappings.get('roadmaps').get(roadmap.id))
  const mapped = remapBackupDataWithMappings(
    data,
    sourceOwnerId,
    targetUserId,
    backupModule.BACKUP_TABLES,
    planModule.migrationIdMappingsFromPlan(validatedPlan),
  )
  assert.equal(mapped.roadmaps[0].id, mappings.get('roadmaps').get(roadmap.id))
  assert.equal(mapped.roadmaps[0].user_id, targetUserId)

  const manifest = planModule.createMigrationExecutionManifest(validatedPlan, '2026-01-02T00:00:00.000Z')
  assert.equal(manifest.records.roadmaps[roadmap.id], 'pending')
  assert.equal(planModule.validateMigrationExecutionManifest(JSON.parse(JSON.stringify(manifest)), validatedPlan).planSha256, plan.planSha256)
  const savedValues = new Map()
  const fakeStorage = {
    getItem: (key) => savedValues.get(key) ?? null,
    setItem: (key, value) => savedValues.set(key, value),
  }
  manifest.records.roadmaps[roadmap.id] = 'inserted'
  manifest.status = 'paused'
  planModule.saveMigrationExecutionManifest(fakeStorage, manifest)
  const resumed = planModule.loadMigrationExecutionManifest(fakeStorage, validatedPlan)
  assert.equal(resumed.records.roadmaps[roadmap.id], 'inserted')
  assert.equal(resumed.status, 'paused')
  assert.equal(planModule.migrationIdMappingsFromPlan(validatedPlan).get('roadmaps').get(roadmap.id), mappings.get('roadmaps').get(roadmap.id))

  await assert.rejects(
    planModule.validatePersistedMigrationPlan(plan, {
      archiveSha256: '0'.repeat(64),
      sourceOwnerId,
      targetProjectId: 'jixgzxjmqianjvshwizk',
      targetUserId,
      evidenceFileCount: 0,
      sourceData: data,
    }),
    /archive, source owner, or authenticated Production account changed/,
  )

  const tampered = JSON.parse(JSON.stringify(plan))
  tampered.idMappings.roadmaps[roadmap.id] = 'c9999999-9999-4999-8999-999999999999'
  await assert.rejects(
    planModule.validatePersistedMigrationPlan(tampered, {
      archiveSha256: archiveHash,
      sourceOwnerId,
      targetProjectId: 'jixgzxjmqianjvshwizk',
      targetUserId,
      evidenceFileCount: 0,
      sourceData: data,
    }),
    /checksum is invalid/,
  )
})

test('does not perform Production writes without exact plan confirmation', async () => {
  const data = emptyData()
  const archive = await makeArchive({ data })
  const archiveHash = await sha256(archive)
  const mappings = new Map(backupModule.BACKUP_TABLES.map((table) => [table, new Map()]))
  const tableCounts = backupModule.BACKUP_TABLES.map((table) => ({
    table,
    records: 0,
    inserts: 0,
    skips: 0,
    conflicts: 0,
  }))
  const plan = await planModule.createPersistedMigrationPlan({
    archiveSha256: archiveHash,
    sourceOwnerId,
    targetUserId,
    evidenceFileCount: 0,
    idMappings: mappings,
    tableCounts,
  })
  globalThis.__migrationPreviewWrites = 0
  await assert.rejects(
    executionModule.executeStagingToProductionMigration({
      archiveBytes: archive,
      planValue: plan,
      confirmation: 'not the exact confirmation',
      storage: { getItem: () => null, setItem: () => {} },
    }),
    /Explicit confirmation is required/,
  )
  assert.equal(globalThis.__migrationPreviewWrites, 0)
})
