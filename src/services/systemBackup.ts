import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import packageJson from '../../package.json'
import { ALLOWED_LIBRARY_MIME_TYPES, LEARNING_LIBRARY_BUCKET, MAX_LIBRARY_FILE_SIZE_BYTES } from '../lib/libraryStorage'
import { ALLOWED_EVIDENCE_MIME_TYPES, EVIDENCE_BUCKET, MAX_FILE_SIZE_BYTES } from '../lib/storage'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import {
  BACKUP_TABLES,
  getBackupTableColumns,
  preflightRestore as preflightV12Restore,
  restoreBackup as restoreV12Backup,
  validateBackupFile as validateV12BackupFile,
  type BackupProgress,
  type OnlineIntegrityResult,
  type RestorePreflight,
  type RestoreProgress,
  type RestoreResult,
  type ValidationResult,
} from './backup'

export const SYSTEM_BACKUP_FORMAT_VERSION = 3
export const MAX_SYSTEM_UNCOMPRESSED_BYTES = 120 * 1024 * 1024
export const MAX_SYSTEM_ARCHIVE_BYTES = 140 * 1024 * 1024
const MAX_ENTRIES = 12000
const PAGE_SIZE = 500
const STORAGE_PAGE_SIZE = 100

export const EXTENSION_TABLES = [
  'learning_library_documents',
  'quizzes',
  'quiz_questions',
  'quiz_question_keys',
  'quiz_attempts',
] as const

export const FULL_BACKUP_TABLES = [
  ...BACKUP_TABLES,
  ...EXTENSION_TABLES,
] as const

export type FullBackupTableName = (typeof FULL_BACKUP_TABLES)[number]
type Row = Record<string, unknown>
export type FullBackupData = Record<FullBackupTableName, Row[]>

export type StorageBucketName = typeof EVIDENCE_BUCKET | typeof LEARNING_LIBRARY_BUCKET

export interface SystemBackupFileEntry {
  bucket: StorageBucketName
  archivePath: string
  storagePath: string
  size: number
  mimeType: string
  sha256: string
}

export interface SystemBackupManifest {
  format: 'ot-learning-tracker-backup'
  formatVersion: 3
  createdAt: string
  applicationVersion: string
  ownerId: string
  tables: Record<FullBackupTableName, { count: number; columns: string[] }>
  recordsPath: string
  recordsSha256: string
  files: SystemBackupFileEntry[]
  totalUncompressedBytes: number
  warnings: string[]
}

export interface SystemValidationResult {
  kind: 'v3' | 'legacy_v12'
  v3?: {
    manifest: SystemBackupManifest
    data: FullBackupData
    fileBytes: Map<string, Uint8Array> // keyed by `${bucket}:${storagePath}`
    recordsBytes: Uint8Array
    warnings: string[]
  }
  legacy?: ValidationResult
}

export interface SystemRestoreResult extends RestoreResult {
  tableBreakdown: Record<string, { inserted: number; skipped: number }>
  evidenceFilesUploaded: number
  libraryFilesUploaded: number
}

export interface SystemOnlineIntegrityResult extends OnlineIntegrityResult {
  libraryDocumentCount: number
  missingLibraryFiles: string[]
  unexpectedLibraryFiles: string[]
  librarySizeMismatches: string[]
  quizCount: number
  attemptCount: number
}

const EXTENSION_COLUMNS: Record<(typeof EXTENSION_TABLES)[number], string[]> = {
  learning_library_documents: [
    'id', 'user_id', 'phase_id', 'week_id', 'topic', 'title', 'description',
    'document_type', 'file_format', 'storage_path', 'mime_type', 'file_size',
    'content_text', 'version', 'is_legacy', 'legacy_source_key', 'created_at', 'updated_at',
  ],
  quizzes: [
    'id', 'user_id', 'phase_id', 'week_id', 'title', 'description', 'topic',
    'question_count_target', 'source_format', 'has_source_questions', 'created_at', 'updated_at',
  ],
  quiz_questions: [
    'id', 'user_id', 'quiz_id', 'question_number', 'question',
    'option_a', 'option_b', 'option_c', 'option_d', 'topic', 'difficulty',
    'created_at', 'updated_at',
  ],
  quiz_question_keys: [
    'id', 'user_id', 'question_id', 'correct_answer', 'explanation', 'created_at', 'updated_at',
  ],
  quiz_attempts: [
    'id', 'user_id', 'quiz_id', 'score', 'total_questions', 'correct_count',
    'started_at', 'submitted_at', 'answers', 'question_results', 'weak_topics', 'created_at',
  ],
}

function fail(message: string): never {
  throw new Error(message)
}

async function requireOwner(expectedUserId?: string): Promise<string> {
  if (!isSupabaseConfigured) fail('Supabase chưa được cấu hình.')
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) fail('Không thể xác thực phiên đăng nhập. Vui lòng đăng nhập lại.')
  if (expectedUserId && expectedUserId !== data.user.id) {
    fail('Bản sao lưu thuộc về tài khoản khác. Không cho phép phục hồi chéo tài khoản.')
  }
  return data.user.id
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function isPlainObject(value: unknown): value is Row {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function columnsFor(table: FullBackupTableName): string[] {
  if ((BACKUP_TABLES as readonly string[]).includes(table)) {
    return [...getBackupTableColumns(table as (typeof BACKUP_TABLES)[number])]
  }
  return EXTENSION_COLUMNS[table as (typeof EXTENSION_TABLES)[number]]
}

async function fetchTable(table: FullBackupTableName, ownerId: string): Promise<Row[]> {
  if (table === 'quiz_question_keys') {
    const { data, error } = await supabase.rpc('export_owned_quiz_keys')
    if (error) throw new Error(`Không thể đọc ${table} qua RPC: ${error.message}`)
    return (data ?? []) as Row[]
  }
  const ownerColumn = table === 'profiles' ? 'id' : 'user_id'
  const result: Row[] = []
  let offset = 0
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq(ownerColumn, ownerId)
      .order('id')
      .range(offset, offset + PAGE_SIZE - 1)
    if (error) throw new Error(`Không thể đọc bảng ${table}: ${error.message}`)
    const page = (data ?? []) as Row[]
    result.push(...page)
    if (page.length < PAGE_SIZE) return result
    offset += page.length
  }
}

interface ListedObject {
  bucket: StorageBucketName
  storagePath: string
  size: number
  mimeType: string
}

async function listBucketOwnedObjects(
  bucket: StorageBucketName,
  ownerId: string,
  onProgress?: (progress: BackupProgress) => void
): Promise<ListedObject[]> {
  const objects: ListedObject[] = []
  const folders = [ownerId]
  const seen = new Set<string>()
  while (folders.length) {
    const folder = folders.shift()!
    if (seen.has(folder)) fail(`Phát hiện thư mục lặp trong Storage (${bucket}).`)
    seen.add(folder)
    let offset = 0
    for (;;) {
      const { data, error } = await supabase.storage
        .from(bucket)
        .list(folder, { limit: STORAGE_PAGE_SIZE, offset, sortBy: { column: 'name', order: 'asc' } })
      if (error) throw new Error(`Không thể liệt kê Storage (${bucket}): ${error.message}`)
      const page = data ?? []
      for (const item of page) {
        if (!item.name || item.name === '.' || item.name === '..' || item.name.includes('/') || item.name.includes('\\')) {
          fail(`Tên file không hợp lệ trong Storage (${bucket}).`)
        }
        const path = `${folder}/${item.name}`
        if (item.id === null) {
          folders.push(path)
        } else {
          if (!path.startsWith(`${ownerId}/`)) fail('Storage trả về tệp ngoài thư mục chủ sở hữu.')
          if (item.metadata?.size === undefined) fail(`Thiếu metadata dung lượng cho ${path}.`)
          objects.push({
            bucket,
            storagePath: path,
            size: Number(item.metadata.size),
            mimeType: item.metadata.mimetype || 'application/octet-stream',
          })
        }
      }
      onProgress?.({ stage: `Đang liệt kê ${bucket}`, current: objects.length })
      if (page.length < STORAGE_PAGE_SIZE) break
      offset += page.length
    }
  }
  return objects.sort((a, b) => a.storagePath.localeCompare(b.storagePath))
}

function validateFullData(data: unknown, ownerId: string): asserts data is FullBackupData {
  if (!isPlainObject(data)) fail('Tập dữ liệu backup không phải JSON object hợp lệ.')
  for (const table of FULL_BACKUP_TABLES) {
    if (!Array.isArray(data[table])) {
      fail(`Bản sao lưu thiếu bảng bắt buộc "${table}".`)
    }
    const expectedCols = new Set(columnsFor(table))
    const seenIds = new Set<string>()
    for (const [idx, row] of (data[table] as unknown[]).entries()) {
      if (!isPlainObject(row)) fail(`${table} dòng ${idx + 1} không hợp lệ.`)
      for (const col of expectedCols) {
        if (!Object.prototype.hasOwnProperty.call(row, col)) {
          fail(`${table} dòng ${idx + 1} thiếu cột "${col}".`)
        }
      }
      if (table === 'profiles') {
        if (row.id !== ownerId) fail('Bản ghi profile không thuộc về tài khoản đang đăng nhập.')
      } else if (row.user_id !== ownerId) {
        fail(`Bản ghi trong ${table} thuộc về người dùng khác.`)
      }
      const id = String(row.id || '')
      if (!id || seenIds.has(id)) fail(`Trùng hoặc thiếu ID trong bảng ${table}.`)
      seenIds.add(id)
    }
  }

  // Referential checks across Library & Quiz Bank
  const typed = data as FullBackupData
  const quizIds = new Set(typed.quizzes.map(r => String(r.id)))
  const questionIds = new Set(typed.quiz_questions.map(r => String(r.id)))
  const phaseIds = new Set(typed.phases.map(r => String(r.id)))
  const weekIds = new Set(typed.weeks.map(r => String(r.id)))

  for (const doc of typed.learning_library_documents) {
    if (doc.phase_id !== null && !phaseIds.has(String(doc.phase_id))) fail('Tài liệu Learning Library tham chiếu phase không tồn tại trong backup.')
    if (doc.week_id !== null && !weekIds.has(String(doc.week_id))) fail('Tài liệu Learning Library tham chiếu week không tồn tại trong backup.')
    if (doc.storage_path !== null) {
      const sp = String(doc.storage_path)
      if (!sp.startsWith(`${ownerId}/`) || sp.split('/').some(p => !p || p === '.' || p === '..')) {
        fail('Tài liệu Learning Library có đường dẫn Storage không hợp lệ.')
      }
    }
  }
  for (const q of typed.quizzes) {
    if (q.phase_id !== null && !phaseIds.has(String(q.phase_id))) fail('Quiz tham chiếu phase không tồn tại trong backup.')
    if (q.week_id !== null && !weekIds.has(String(q.week_id))) fail('Quiz tham chiếu week không tồn tại trong backup.')
  }
  for (const qq of typed.quiz_questions) {
    if (!quizIds.has(String(qq.quiz_id))) fail('Câu hỏi Quiz tham chiếu quiz_id không tồn tại trong backup.')
  }
  for (const key of typed.quiz_question_keys) {
    if (!questionIds.has(String(key.question_id))) fail('Đáp án Quiz tham chiếu question_id không tồn tại trong backup.')
  }
  for (const att of typed.quiz_attempts) {
    if (!quizIds.has(String(att.quiz_id))) fail('Lịch sử Quiz attempt tham chiếu quiz_id không tồn tại trong backup.')
  }
}

export async function exportDatabaseOnlyJson(
  onProgress?: (progress: BackupProgress) => void
): Promise<{ blob: Blob; recordCount: number; tableCounts: Record<string, number> }> {
  const ownerId = await requireOwner()
  const data = {} as FullBackupData
  const tableCounts: Record<string, number> = {}
  let recordCount = 0

  for (let i = 0; i < FULL_BACKUP_TABLES.length; i += 1) {
    const table = FULL_BACKUP_TABLES[i]
    onProgress?.({ stage: `Đang xuất JSON: ${table}`, current: i + 1, total: FULL_BACKUP_TABLES.length })
    const rows = await fetchTable(table, ownerId)
    data[table] = rows
    tableCounts[table] = rows.length
    recordCount += rows.length
  }

  validateFullData(data, ownerId)
  const payload = {
    format: 'ot-learning-tracker-database-json',
    formatVersion: SYSTEM_BACKUP_FORMAT_VERSION,
    scope: 'database-metadata-only',
    warning: 'Tệp JSON này chỉ chứa dữ liệu bảng CSDL và metadata, KHÔNG phải bản sao của các tệp gốc trong Evidence Vault hoặc Learning Library.',
    exportedAt: new Date().toISOString(),
    applicationVersion: packageJson.version,
    ownerId,
    tableCounts,
    records: data,
  }
  return {
    blob: new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }),
    recordCount,
    tableCounts,
  }
}

function archivePathFor(bucket: StorageBucketName, storagePath: string, ownerId: string): string {
  if (!storagePath.startsWith(`${ownerId}/`)) fail('Storage path không thuộc về chủ sở hữu.')
  const rel = storagePath.slice(ownerId.length + 1)
  const parts = rel.split('/')
  if (parts.length < 2 || parts.some(p => !p || p === '.' || p === '..' || p.includes(':'))) {
    fail(`Storage path không an toàn: ${storagePath}`)
  }
  return bucket === EVIDENCE_BUCKET ? `evidence-files/${rel}` : `library-files/${rel}`
}

export async function createFullSystemBackup(
  onProgress?: (progress: BackupProgress) => void
): Promise<{ blob: Blob; manifest: SystemBackupManifest }> {
  const ownerId = await requireOwner()
  const data = {} as FullBackupData
  for (let i = 0; i < FULL_BACKUP_TABLES.length; i += 1) {
    const table = FULL_BACKUP_TABLES[i]
    onProgress?.({ stage: `Đang đọc bảng ${table}`, current: i + 1, total: FULL_BACKUP_TABLES.length })
    data[table] = await fetchTable(table, ownerId)
  }
  validateFullData(data, ownerId)

  const recordsBytes = strToU8(JSON.stringify(data))
  if (recordsBytes.byteLength > MAX_SYSTEM_UNCOMPRESSED_BYTES) {
    fail('Dữ liệu CSDL vượt quá giới hạn 120 MiB của trình duyệt.')
  }

  const [evidenceObjects, libraryObjects] = await Promise.all([
    listBucketOwnedObjects(EVIDENCE_BUCKET, ownerId, onProgress),
    listBucketOwnedObjects(LEARNING_LIBRARY_BUCKET, ownerId, onProgress),
  ])
  const allObjects = [...evidenceObjects, ...libraryObjects]

  const zipFiles: Record<string, Uint8Array> = { 'database/records.json': recordsBytes }
  const entries: SystemBackupFileEntry[] = []
  const warnings: string[] = []
  let totalBytes = recordsBytes.byteLength

  const evidencePaths = new Set(data.evidence.map(r => String(r.storage_path)))
  const libraryPaths = new Set(
    data.learning_library_documents
      .map(r => r.storage_path)
      .filter((p): p is string => typeof p === 'string' && p.length > 0)
  )

  for (let i = 0; i < allObjects.length; i += 1) {
    const obj = allObjects[i]
    onProgress?.({ stage: `Đang tải & kiểm tra SHA-256 (${obj.bucket})`, current: i + 1, total: allObjects.length })
    const archivePath = archivePathFor(obj.bucket, obj.storagePath, ownerId)
    if (zipFiles[archivePath]) fail(`Trùng đường dẫn trong archive: ${archivePath}`)
    const { data: blob, error } = await supabase.storage.from(obj.bucket).download(obj.storagePath)
    if (error || !blob) fail(`Không thể tải file ${obj.storagePath} từ ${obj.bucket}: ${error?.message || 'empty'}`)
    if (blob.size !== obj.size) fail(`Dung lượng thay đổi trong lúc sao lưu cho ${obj.storagePath}.`)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    totalBytes += bytes.byteLength
    if (totalBytes > MAX_SYSTEM_UNCOMPRESSED_BYTES) {
      fail('Tổng dung lượng dữ liệu và file vượt quá 120 MiB.')
    }
    const mimeType = blob.type || obj.mimeType || 'application/octet-stream'
    zipFiles[archivePath] = bytes
    entries.push({
      bucket: obj.bucket,
      archivePath,
      storagePath: obj.storagePath,
      size: bytes.byteLength,
      mimeType,
      sha256: await sha256(bytes),
    })
    if (obj.bucket === EVIDENCE_BUCKET && !evidencePaths.has(obj.storagePath)) {
      warnings.push(`File Evidence chưa liên kết DB: ${obj.storagePath}`)
    }
    if (obj.bucket === LEARNING_LIBRARY_BUCKET && !libraryPaths.has(obj.storagePath)) {
      warnings.push(`File Learning Library chưa liên kết DB: ${obj.storagePath}`)
    }
  }

  for (const row of data.evidence) {
    const match = entries.find(e => e.bucket === EVIDENCE_BUCKET && e.storagePath === row.storage_path)
    if (!match) fail(`Bản ghi Evidence ${row.id} bị thiếu file gốc trong Storage; dừng sao lưu để tránh backup thiếu.`)
  }
  for (const doc of data.learning_library_documents) {
    if (!doc.storage_path) continue
    const match = entries.find(e => e.bucket === LEARNING_LIBRARY_BUCKET && e.storagePath === doc.storage_path)
    if (!match) fail(`Tài liệu Library ${doc.id} bị thiếu file gốc trong Storage; dừng sao lưu.`)
  }

  const tableManifest = Object.fromEntries(
    FULL_BACKUP_TABLES.map(t => [t, { count: data[t].length, columns: columnsFor(t) }])
  ) as SystemBackupManifest['tables']

  const manifest: SystemBackupManifest = {
    format: 'ot-learning-tracker-backup',
    formatVersion: SYSTEM_BACKUP_FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    applicationVersion: packageJson.version,
    ownerId,
    tables: tableManifest,
    recordsPath: 'database/records.json',
    recordsSha256: await sha256(recordsBytes),
    files: entries,
    totalUncompressedBytes: totalBytes,
    warnings,
  }
  zipFiles['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))

  onProgress?.({ stage: 'Đang nén và xác thực lại ZIP v3' })
  const archive = zipSync(zipFiles, { level: 1 })
  if (archive.byteLength > MAX_SYSTEM_ARCHIVE_BYTES) fail('File ZIP vượt quá giới hạn 140 MiB.')
  await validateV3ArchiveBytes(archive, ownerId)
  return { blob: new Blob([archive], { type: 'application/zip' }), manifest }
}

function safeArchivePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.startsWith('\\') || /^[a-zA-Z]:/.test(path) || path.includes('\\') || path.includes('\0')) {
    return false
  }
  const parts = path.split('/')
  return parts.every(p => p && p !== '.' && p !== '..')
}

async function validateV3ArchiveBytes(archive: Uint8Array, ownerId: string) {
  let total = 0
  const seen = new Set<string>()
  const archiveFiles = unzipSync(archive, {
    filter: (entry) => {
      if (!safeArchivePath(entry.name)) fail('Archive chứa đường dẫn không an toàn.')
      if (seen.size >= MAX_ENTRIES) fail('Archive vượt quá số lượng file tối đa.')
      if (seen.has(entry.name)) fail('Archive chứa tệp trùng lặp.')
      seen.add(entry.name)
      total += entry.originalSize
      if (!Number.isFinite(entry.originalSize) || entry.originalSize < 0 || total > MAX_SYSTEM_UNCOMPRESSED_BYTES) {
        fail('Archive giải nén vượt quá giới hạn 120 MiB.')
      }
      return true
    },
  })

  const manifestBytes = archiveFiles['manifest.json']
  const recordsBytes = archiveFiles['database/records.json']
  if (!manifestBytes || !recordsBytes) fail('Archive thiếu manifest.json hoặc database/records.json.')

  let parsedManifest: unknown
  let parsedData: unknown
  try {
    parsedManifest = JSON.parse(strFromU8(manifestBytes))
    parsedData = JSON.parse(strFromU8(recordsBytes))
  } catch {
    fail('manifest.json hoặc records.json bị hỏng (JSON không hợp lệ).')
  }

  if (!isPlainObject(parsedManifest) || parsedManifest.format !== 'ot-learning-tracker-backup' || parsedManifest.formatVersion !== 3) {
    fail('Không phải định dạng backup v3.')
  }
  if (parsedManifest.ownerId !== ownerId) {
    fail('Bản sao lưu thuộc về tài khoản khác. Không cho phép phục hồi chéo tài khoản.')
  }

  const manifest = parsedManifest as unknown as SystemBackupManifest
  if (await sha256(recordsBytes) !== manifest.recordsSha256) {
    fail('Sai checksum SHA-256 của database/records.json. Tệp có thể đã bị chỉnh sửa hoặc hỏng.')
  }

  validateFullData(parsedData, ownerId)
  const data = parsedData as FullBackupData

  const fileBytes = new Map<string, Uint8Array>()
  const expectedArchivePaths = new Set(['manifest.json', 'database/records.json'])

  for (const entry of manifest.files) {
    if (!entry || !entry.archivePath || !entry.storagePath || !entry.bucket) fail('Manifest chứa entry file không hợp lệ.')
    if (entry.bucket !== EVIDENCE_BUCKET && entry.bucket !== LEARNING_LIBRARY_BUCKET) fail(`Bucket không hợp lệ: ${entry.bucket}`)
    if (!safeArchivePath(entry.archivePath)) fail(`Đường dẫn archive không an toàn: ${entry.archivePath}`)
    if (!entry.storagePath.startsWith(`${ownerId}/`)) fail('File trong backup có storagePath ngoài chủ sở hữu.')

    const maxSize = entry.bucket === EVIDENCE_BUCKET ? MAX_FILE_SIZE_BYTES : MAX_LIBRARY_FILE_SIZE_BYTES
    const allowedMimes = entry.bucket === EVIDENCE_BUCKET ? ALLOWED_EVIDENCE_MIME_TYPES : ALLOWED_LIBRARY_MIME_TYPES
    if (entry.size <= 0 || entry.size > maxSize || !(allowedMimes as readonly string[]).includes(entry.mimeType)) {
      fail(`Kích thước hoặc MIME type không hợp lệ cho ${entry.archivePath}.`)
    }

    const bytes = archiveFiles[entry.archivePath]
    if (!bytes) fail(`Thiếu tệp ${entry.archivePath} trong archive.`)
    if (bytes.byteLength !== entry.size) fail(`Sai kích thước tệp ${entry.archivePath}.`)
    if (await sha256(bytes) !== entry.sha256) fail(`Sai checksum SHA-256 cho ${entry.archivePath}.`)

    const mapKey = `${entry.bucket}:${entry.storagePath}`
    if (fileBytes.has(mapKey) || expectedArchivePaths.has(entry.archivePath)) fail('Trùng file trong manifest.')
    fileBytes.set(mapKey, bytes)
    expectedArchivePaths.add(entry.archivePath)
  }

  const actualKeys = Object.keys(archiveFiles)
  if (actualKeys.length !== expectedArchivePaths.size || actualKeys.some(k => !expectedArchivePaths.has(k))) {
    fail('Archive chứa tệp lạ không nằm trong manifest.')
  }

  for (const row of data.evidence) {
    if (!fileBytes.has(`${EVIDENCE_BUCKET}:${row.storage_path}`)) {
      fail(`Evidence ${row.id} thiếu file đính kèm trong archive.`)
    }
  }
  for (const doc of data.learning_library_documents) {
    if (doc.storage_path && !fileBytes.has(`${LEARNING_LIBRARY_BUCKET}:${doc.storage_path}`)) {
      fail(`Tài liệu Learning Library ${doc.id} thiếu file đính kèm trong archive.`)
    }
  }

  return { manifest, data, fileBytes, recordsBytes, warnings: manifest.warnings || [] }
}

export async function validateSystemBackupFile(
  file: File,
  ownerId?: string,
  onProgress?: (progress: BackupProgress) => void
): Promise<SystemValidationResult> {
  const verifiedOwner = await requireOwner(ownerId)
  if (!file.name.toLowerCase().endsWith('.zip')) fail('Vui lòng chọn tệp nén .zip.')
  if (file.size > MAX_SYSTEM_ARCHIVE_BYTES) fail('Tệp vượt quá giới hạn 140 MiB.')
  onProgress?.({ stage: 'Đang đọc và kiểm tra bản sao lưu' })
  const bytes = new Uint8Array(await file.arrayBuffer())

  // Peek manifest to detect v3 vs v1/v2
  let formatVersion = 0
  try {
    const peek = unzipSync(bytes, { filter: (e) => e.name === 'manifest.json' })
    const mBytes = peek['manifest.json']
    if (!mBytes) fail('Archive thiếu manifest.json.')
    const m = JSON.parse(strFromU8(mBytes)) as { format?: string; formatVersion?: number }
    if (m.format !== 'ot-learning-tracker-backup') fail('Định dạng backup không hợp lệ.')
    formatVersion = Number(m.formatVersion)
  } catch (err) {
    fail(err instanceof Error ? err.message : 'Không thể đọc manifest của bản backup.')
  }

  if (formatVersion === 3) {
    const v3 = await validateV3ArchiveBytes(bytes, verifiedOwner)
    return { kind: 'v3', v3 }
  }
  const legacy = await validateV12BackupFile(file, verifiedOwner, onProgress)
  return { kind: 'legacy_v12', legacy }
}

async function fetchCurrentRowsByIds(table: FullBackupTableName, ownerId: string, ids: string[]): Promise<Map<string, Row>> {
  const found = new Map<string, Row>()
  if (table === 'quiz_question_keys') {
    const allKeys = await fetchTable('quiz_question_keys', ownerId)
    const idSet = new Set(ids)
    for (const row of allKeys) {
      if (idSet.has(String(row.id))) found.set(String(row.id), row)
    }
    return found
  }
  const ownerColumn = table === 'profiles' ? 'id' : 'user_id'
  for (let start = 0; start < ids.length; start += 100) {
    const slice = ids.slice(start, start + 100)
    if (!slice.length) continue
    const { data, error } = await supabase.from(table).select('*').eq(ownerColumn, ownerId).in('id', slice)
    if (error) throw new Error(`Không thể đối chiếu ${table}: ${error.message}`)
    for (const row of (data ?? []) as Row[]) found.set(String(row.id), row)
  }
  return found
}

export async function preflightSystemRestore(
  validation: SystemValidationResult,
  ownerId?: string,
  onProgress?: (progress: BackupProgress) => void
): Promise<RestorePreflight> {
  if (validation.kind === 'legacy_v12' && validation.legacy) {
    return preflightV12Restore(validation.legacy, ownerId, onProgress)
  }
  const v3 = validation.v3!
  const verifiedOwner = await requireOwner(ownerId || v3.manifest.ownerId)
  const conflicts: string[] = []
  const warnings: string[] = [...v3.warnings]
  let alreadyPresent = 0
  let recordsToInsert = 0

  for (const table of FULL_BACKUP_TABLES) {
    const rows = v3.data[table]
    const existing = await fetchCurrentRowsByIds(table, verifiedOwner, rows.map(r => String(r.id)))
    for (const row of rows) {
      const cur = existing.get(String(row.id))
      if (!cur) recordsToInsert += 1
      else if (table === 'profiles') {
        alreadyPresent += 1
        if (stable(cur) !== stable(row)) warnings.push('Hồ sơ profile hiện tại sẽ được giữ nguyên, không ghi đè từ backup.')
      } else if (stable(cur) === stable(row)) {
        alreadyPresent += 1
      } else {
        conflicts.push(`${table} ID ${row.id} đã tồn tại với nội dung khác.`)
      }
    }
    onProgress?.({ stage: `Đang đối chiếu ${table}` })
  }

  const [evLive, libLive] = await Promise.all([
    listBucketOwnedObjects(EVIDENCE_BUCKET, verifiedOwner, onProgress),
    listBucketOwnedObjects(LEARNING_LIBRARY_BUCKET, verifiedOwner, onProgress),
  ])
  const liveMap = new Map([...evLive, ...libLive].map(o => [`${o.bucket}:${o.storagePath}`, o]))

  let filesToUpload = 0
  let filesAlreadyPresent = 0
  for (const entry of v3.manifest.files) {
    const key = `${entry.bucket}:${entry.storagePath}`
    const live = liveMap.get(key)
    if (!live) {
      filesToUpload += 1
    } else {
      const { data, error } = await supabase.storage.from(entry.bucket).download(entry.storagePath)
      if (error || !data) {
        conflicts.push(`Không thể xác minh file đang tồn tại: ${entry.bucket}/${entry.storagePath}`)
      } else {
        const hash = await sha256(new Uint8Array(await data.arrayBuffer()))
        if (live.size === entry.size && hash === entry.sha256) filesAlreadyPresent += 1
        else conflicts.push(`File ${entry.bucket}/${entry.storagePath} đã tồn tại với nội dung khác.`)
      }
    }
  }

  return {
    conflicts,
    warnings: [...new Set(warnings)],
    alreadyPresent,
    recordsToInsert,
    filesToUpload,
    filesAlreadyPresent,
  }
}

export async function restoreSystemBackup(
  validation: SystemValidationResult,
  preflight: RestorePreflight,
  onProgress?: (progress: RestoreProgress) => void
): Promise<SystemRestoreResult> {
  if (validation.kind === 'legacy_v12' && validation.legacy) {
    const res = await restoreV12Backup(validation.legacy, preflight, onProgress)
    return {
      ...res,
      tableBreakdown: {},
      evidenceFilesUploaded: res.uploadedFiles,
      libraryFilesUploaded: 0,
    }
  }

  const v3 = validation.v3!
  const ownerId = await requireOwner(v3.manifest.ownerId)
  if (preflight.conflicts.length) fail('Phục hồi bị chặn do xung đột dữ liệu. Không có dữ liệu nào bị ghi đè.')

  let uploadedFiles = 0
  let evidenceFilesUploaded = 0
  let libraryFilesUploaded = 0
  let insertedRecords = 0
  let skippedRecords = 0
  let skippedFiles = 0
  const tableBreakdown: Record<string, { inserted: number; skipped: number }> = {}

  for (let i = 0; i < v3.manifest.files.length; i += 1) {
    const entry = v3.manifest.files[i]
    const { data: existing, error: dlErr } = await supabase.storage.from(entry.bucket).download(entry.storagePath)
    if (!dlErr && existing) {
      const hash = await sha256(new Uint8Array(await existing.arrayBuffer()))
      if (hash !== entry.sha256) fail(`File ${entry.storagePath} đã thay đổi sau khi kiểm tra preflight.`)
      skippedFiles += 1
      continue
    }
    const bytes = v3.fileBytes.get(`${entry.bucket}:${entry.storagePath}`)
    if (!bytes) fail(`Thiếu dữ liệu byte cho ${entry.archivePath}.`)
    const blob = new Blob([bytes], { type: entry.mimeType })
    const { error } = await supabase.storage.from(entry.bucket).upload(entry.storagePath, blob, {
      upsert: false,
      contentType: entry.mimeType,
    })
    if (error) fail(`Tải lên ${entry.bucket}/${entry.storagePath} thất bại: ${error.message}`)
    uploadedFiles += 1
    if (entry.bucket === EVIDENCE_BUCKET) evidenceFilesUploaded += 1
    else libraryFilesUploaded += 1
    onProgress?.({ stage: `Đang phục hồi file (${entry.bucket})`, current: i + 1, total: v3.manifest.files.length, uploadedFiles })
  }

  const insertOrder: FullBackupTableName[] = [...FULL_BACKUP_TABLES]
  for (const table of insertOrder) {
    const allRows = v3.data[table]
    const existing = await fetchCurrentRowsByIds(table, ownerId, allRows.map(r => String(r.id)))
    const pending = allRows.filter(r => !existing.has(String(r.id)))
    const tableSkipped = allRows.length - pending.length
    skippedRecords += tableSkipped

    let tableInserted = 0
    if (table === 'quiz_question_keys' && pending.length > 0) {
      const { data: insertedCount, error } = await supabase.rpc('restore_owned_quiz_keys', { p_rows: pending })
      if (error) fail(`Phục hồi quiz_question_keys thất bại: ${error.message}`)
      tableInserted = Number(insertedCount ?? pending.length)
      insertedRecords += tableInserted
    } else {
      for (let start = 0; start < pending.length; start += 25) {
        const batch = pending.slice(start, start + 25)
        const { error } = await supabase.from(table).insert(batch)
        if (error) fail(`Phục hồi bảng ${table} thất bại: ${error.message}`)
        tableInserted += batch.length
        insertedRecords += batch.length
        onProgress?.({ stage: `Đang phục hồi ${table}`, current: Math.min(start + batch.length, pending.length), total: pending.length, insertedRecords, uploadedFiles })
      }
    }
    tableBreakdown[table] = { inserted: tableInserted, skipped: tableSkipped }
  }

  return {
    insertedRecords,
    uploadedFiles,
    skippedRecords,
    skippedFiles,
    tableBreakdown,
    evidenceFilesUploaded,
    libraryFilesUploaded,
  }
}

export async function checkFullOnlineIntegrity(
  ownerId?: string,
  onProgress?: (progress: BackupProgress) => void
): Promise<SystemOnlineIntegrityResult> {
  const verifiedOwner = await requireOwner(ownerId)
  const data = {} as FullBackupData
  for (let i = 0; i < FULL_BACKUP_TABLES.length; i += 1) {
    const table = FULL_BACKUP_TABLES[i]
    onProgress?.({ stage: `Kiểm tra bảng ${table}`, current: i + 1, total: FULL_BACKUP_TABLES.length })
    data[table] = await fetchTable(table, verifiedOwner)
  }

  const [evObjects, libObjects] = await Promise.all([
    listBucketOwnedObjects(EVIDENCE_BUCKET, verifiedOwner, onProgress),
    listBucketOwnedObjects(LEARNING_LIBRARY_BUCKET, verifiedOwner, onProgress),
  ])

  const evMap = new Map(evObjects.map(o => [o.storagePath, o]))
  const evPaths = new Set(data.evidence.map(r => String(r.storage_path)))
  const missingFiles: string[] = []
  const sizeMismatches: string[] = []
  for (const row of data.evidence) {
    const path = String(row.storage_path)
    const obj = evMap.get(path)
    if (!obj) missingFiles.push(path)
    else if (obj.size !== Number(row.file_size)) sizeMismatches.push(path)
  }

  const libMap = new Map(libObjects.map(o => [o.storagePath, o]))
  const libPaths = new Set(
    data.learning_library_documents
      .map(d => d.storage_path)
      .filter((p): p is string => typeof p === 'string' && p.length > 0)
  )
  const missingLibraryFiles: string[] = []
  const librarySizeMismatches: string[] = []
  const relationshipErrors: string[] = []
  for (const doc of data.learning_library_documents) {
    const storagePath = doc.storage_path
    if (storagePath === null || storagePath === undefined) continue
    if (typeof storagePath !== 'string' || storagePath.length === 0) {
      relationshipErrors.push(`Library document ${String(doc.id)} has an invalid Storage path.`)
      continue
    }

    const fileSize = doc.file_size
    let expectedSize: number | null = null
    if (fileSize !== null && fileSize !== undefined) {
      expectedSize = typeof fileSize === 'number'
        ? fileSize
        : typeof fileSize === 'string' && fileSize.trim() !== ''
          ? Number(fileSize)
          : Number.NaN
      if (!Number.isFinite(expectedSize) || expectedSize <= 0) {
        relationshipErrors.push(`Library document ${String(doc.id)} has an invalid file size.`)
        continue
      }
    }

    const obj = libMap.get(storagePath)
    if (!obj) missingLibraryFiles.push(storagePath)
    else if (expectedSize !== null && obj.size !== expectedSize) librarySizeMismatches.push(storagePath)
  }

  try { validateFullData(data, verifiedOwner) } catch (err) {
    relationshipErrors.push(err instanceof Error ? err.message : 'Lỗi quan hệ dữ liệu.')
  }

  return {
    recordCount: FULL_BACKUP_TABLES.reduce((sum, t) => sum + data[t].length, 0),
    evidenceCount: data.evidence.length,
    missingFiles,
    unexpectedFiles: evObjects.filter(o => !evPaths.has(o.storagePath)).map(o => o.storagePath),
    sizeMismatches,
    relationshipErrors,
    libraryDocumentCount: data.learning_library_documents.length,
    missingLibraryFiles,
    unexpectedLibraryFiles: libObjects.filter(o => !libPaths.has(o.storagePath)).map(o => o.storagePath),
    librarySizeMismatches,
    quizCount: data.quizzes.length,
    attemptCount: data.quiz_attempts.length,
  }
}
