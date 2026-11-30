import React, { useRef, useState } from 'react'
import {
  AlertTriangle, Archive, ArrowRightLeft, CheckCircle2, CircleAlert, Download, FileArchive,
  HardDriveDownload, LoaderCircle, RotateCcw, ShieldCheck, Upload,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import {
  checkOnlineIntegrity,
  createBackup,
  downloadBackup,
  formatBackupBytes,
  MAX_BACKUP_UNCOMPRESSED_BYTES,
  preflightRestore,
  STAGING_PROJECT_REF,
  restoreBackup,
  validateBackupFile,
} from '../services/backup'
import type {
  BackupProgress,
  BackupResult,
  OnlineIntegrityResult,
  RestorePreflight,
  RestoreProgress,
  RestoreResult,
  ValidationResult,
} from '../services/backup'
import { previewStagingToProductionMigration } from '../services/stagingMigrationPreview'
import type { StagingMigrationPreview } from '../services/stagingMigrationPreview'
import { createPersistedMigrationPlan, loadMigrationExecutionManifest } from '../lib/stagingMigrationPlan'
import type { MigrationExecutionManifest, PersistedMigrationPlan } from '../lib/stagingMigrationPlan'
import { executeStagingToProductionMigration, migrationImportConfirmation } from '../services/stagingMigrationExecution'

type Progress = BackupProgress | RestoreProgress
const cardClass = 'rounded-xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6'
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50'

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'The operation failed. Please try again.'
}

function downloadJson(value: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function ProgressMessage({ progress }: { progress: Progress | null }) {
  if (!progress) return null
  const percentage = progress.total && progress.current !== undefined
    ? Math.min(100, Math.round((progress.current / progress.total) * 100))
    : null
  return (
    <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3" role="status" aria-live="polite">
      <div className="flex items-center gap-2 text-sm text-slate-200">
        <LoaderCircle className="h-4 w-4 animate-spin text-emerald-400" />
        <span>{progress.stage}{percentage !== null ? ` · ${percentage}%` : ''}</span>
      </div>
      {percentage !== null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded bg-slate-800">
          <div className="h-full rounded bg-emerald-500 transition-all" style={{ width: `${percentage}%` }} />
        </div>
      )}
    </div>
  )
}

export const BackupPage: React.FC = () => {
  const { user, isConfigured } = useAuth()
  const fileInput = useRef<HTMLInputElement>(null)
  const migrationFileInput = useRef<HTMLInputElement>(null)
  const migrationPlanInput = useRef<HTMLInputElement>(null)
  const migrationExecutionManifestInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [success, setSuccess] = useState('')
  const [backup, setBackup] = useState<BackupResult | null>(null)
  const [validation, setValidation] = useState<ValidationResult | null>(null)
  const [preflight, setPreflight] = useState<RestorePreflight | null>(null)
  const [selectedName, setSelectedName] = useState('')
  const [restoreConfirmed, setRestoreConfirmed] = useState(false)
  const [restoreResult, setRestoreResult] = useState<RestoreResult | null>(null)
  const [integrity, setIntegrity] = useState<OnlineIntegrityResult | null>(null)
  const [migrationFileName, setMigrationFileName] = useState('')
  const [migrationSourceConfirmed, setMigrationSourceConfirmed] = useState(false)
  const [migrationPreview, setMigrationPreview] = useState<StagingMigrationPreview | null>(null)
  const [migrationPlan, setMigrationPlan] = useState<PersistedMigrationPlan | null>(null)
  const [migrationConfirmation, setMigrationConfirmation] = useState('')
  const [migrationExecutionManifest, setMigrationExecutionManifest] = useState<MigrationExecutionManifest | null>(null)
  const [migrationExecutionSummary, setMigrationExecutionSummary] = useState('')

  const resetMessages = () => { setError(''); setNotice(''); setSuccess(''); setRestoreResult(null) }

  const handleCreateBackup = async () => {
    resetMessages()
    setBackup(null)
    setProgress({ stage: 'Verifying signed-in account' })
    setBusy(true)
    try {
      const result = await createBackup(setProgress)
      setBackup(result)
      const date = new Date(result.manifest.createdAt).toISOString().replace(/[:.]/g, '-')
      downloadBackup(result.blob, `ot-learning-tracker-backup-${date}.zip`)
      const records = Object.values(result.manifest.tables).reduce((sum, table) => sum + table.count, 0)
      setSuccess(`Backup created and downloaded: ${records} database records, ${result.manifest.files.length} private files, ${formatBackupBytes(result.manifest.totalUncompressedBytes)} uncompressed.`)
      if (result.manifest.warnings.length) setNotice(`${result.manifest.warnings.length} unlinked Storage file(s) were included and are listed in the backup summary.`)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const handleValidateFile = async (file?: File) => {
    resetMessages()
    setValidation(null)
    setPreflight(null)
    setRestoreConfirmed(false)
    setSelectedName(file?.name || '')
    if (!file) return
    if (!user?.id) {
      setError('A signed-in account is required to validate a backup.')
      return
    }
    setBusy(true)
    setProgress({ stage: 'Verifying signed-in account' })
    try {
      const result = await validateBackupFile(file, user.id, setProgress)
      setValidation(result)
      setProgress({ stage: 'Checking same-owner records and Storage conflicts' })
      const check = await preflightRestore(result, user.id, setProgress)
      setPreflight(check)
      setSuccess('Archive integrity checks passed. Review the preview and conflicts before restoring.')
    } catch (caught) {
      setError(messageOf(caught))
      if (fileInput.current) fileInput.current.value = ''
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const handleRestore = async () => {
    if (!validation || !preflight || preflight.conflicts.length || !restoreConfirmed) return
    resetMessages()
    setBusy(true)
    setProgress({ stage: 'Rechecking authenticated account before restore' })
    try {
      const result = await restoreBackup(validation, preflight, setProgress)
      setRestoreResult(result)
      setSuccess(`Restore completed: ${result.insertedRecords} records and ${result.uploadedFiles} files added. ${result.skippedRecords} existing records and ${result.skippedFiles} identical files were left unchanged.`)
      setValidation(null)
      setPreflight(null)
      setRestoreConfirmed(false)
      if (fileInput.current) fileInput.current.value = ''
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const handleIntegrity = async () => {
    resetMessages()
    setIntegrity(null)
    setBusy(true)
    setProgress({ stage: 'Verifying account data and private Storage' })
    try {
      const result = await checkOnlineIntegrity(user?.id, setProgress)
      setIntegrity(result)
      setSuccess('Online integrity inspection completed. Checks compare rows, relationships, Storage paths, and recorded file sizes.')
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const handleMigrationPreview = async () => {
    const file = migrationFileInput.current?.files?.[0]
    if (!file) return
    setError('')
    setNotice('')
    setSuccess('')
    setMigrationPreview(null)
    setMigrationPlan(null)
    setMigrationExecutionManifest(null)
    setMigrationExecutionSummary('')
    setMigrationConfirmation('')
    setBusy(true)
    setProgress({ stage: 'Preparing read-only Staging-to-Production preview' })
    try {
      const result = await previewStagingToProductionMigration(file, migrationSourceConfirmed, setProgress)
      setMigrationPreview(result)
      if (result.status === 'PASS' && result.plan && result.sourceOwnerId && result.targetUserId && result.archiveSha256) {
        const persistedPlan = await createPersistedMigrationPlan({
          archiveSha256: result.archiveSha256,
          sourceOwnerId: result.sourceOwnerId,
          targetUserId: result.targetUserId,
          evidenceFileCount: result.evidenceFileCount ?? 0,
          idMappings: result.plan.idMappings,
          tableCounts: result.plan.tableCounts,
        })
        setMigrationPlan(persistedPlan)
        setMigrationExecutionManifest(loadMigrationExecutionManifest(window.localStorage, persistedPlan))
      }
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const handleMigrationPlanFile = async (file?: File) => {
    setError('')
    setMigrationPlan(null)
    setMigrationExecutionManifest(null)
    setMigrationExecutionSummary('')
    setMigrationConfirmation('')
    if (!file) return
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('The selected migration plan must be a JSON object.')
      }
      setMigrationPlan(parsed as PersistedMigrationPlan)
      setMigrationExecutionManifest(null)
    } catch (caught) {
      setError(messageOf(caught))
      if (migrationPlanInput.current) migrationPlanInput.current.value = ''
    }
  }

  const handleMigrationExecutionManifestFile = async (file?: File) => {
    setError('')
    setMigrationExecutionManifest(null)
    if (!file) return
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('The selected execution manifest must be a JSON object.')
      }
      setMigrationExecutionManifest(parsed as MigrationExecutionManifest)
    } catch (caught) {
      setError(messageOf(caught))
      if (migrationExecutionManifestInput.current) migrationExecutionManifestInput.current.value = ''
    }
  }

  const handleMigrationImport = async () => {
    const archiveFile = migrationFileInput.current?.files?.[0]
    if (!archiveFile || !migrationPlan || !migrationSourceConfirmed) return
    setError('')
    setNotice('')
    setSuccess('')
    setMigrationExecutionSummary('')
    setBusy(true)
    setProgress({ stage: 'Validating the saved plan and authenticated Production account' })
    try {
      const result = await executeStagingToProductionMigration({
        archiveBytes: new Uint8Array(await archiveFile.arrayBuffer()),
        planValue: migrationPlan,
        executionManifestValue: migrationExecutionManifest ?? undefined,
        confirmation: migrationConfirmation,
        storage: window.localStorage,
        onProgress: setProgress,
        onManifest: setMigrationExecutionManifest,
      })
      setMigrationExecutionManifest(result.manifest)
      setMigrationExecutionSummary(
        `Verified ${result.verifiedRecords} records. Inserted ${result.insertedRecords}; left ${result.skippedRecords} unchanged; ${result.remainingRecords} remaining.`,
      )
      setSuccess('Migration completed and all mapped records were verified. The execution manifest is saved in this browser.')
    } catch (caught) {
      setError(messageOf(caught))
      const current = migrationPlan
      if (current) {
        try {
          setMigrationExecutionManifest(loadMigrationExecutionManifest(window.localStorage, current))
        } catch (manifestError) {
          setNotice(messageOf(manifestError))
        }
      }
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const counts = validation?.manifest.tables
  const totalRecords = counts ? Object.values(counts).reduce((sum, item) => sum + item.count, 0) : 0

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-2.5 text-emerald-400"><HardDriveDownload className="h-6 w-6" /></div>
          <div>
            <h1 className="text-2xl font-bold text-white">Backup &amp; Restore</h1>
            <p className="mt-1 text-sm text-slate-400">A portable, owner-bound backup of your learning records and private evidence files.</p>
          </div>
        </div>
      </header>

      {!isConfigured && <div className="rounded-lg border border-amber-700/50 bg-amber-950/30 p-4 text-sm text-amber-200">Supabase is not configured. Backup, restore, and integrity checks are unavailable.</div>}
      {!user && isConfigured && <div className="rounded-lg border border-amber-700/50 bg-amber-950/30 p-4 text-sm text-amber-200">Sign in to use account backup and restore.</div>}
      {error && <div className="flex gap-3 rounded-lg border border-red-800/70 bg-red-950/30 p-4 text-sm text-red-200" role="alert"><CircleAlert className="mt-0.5 h-5 w-5 shrink-0" /><span>{error}</span></div>}
      {notice && <div className="flex gap-3 rounded-lg border border-amber-800/70 bg-amber-950/20 p-4 text-sm text-amber-200" role="status"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /><span>{notice}</span></div>}
      {success && <div className="flex gap-3 rounded-lg border border-emerald-800/70 bg-emerald-950/30 p-4 text-sm text-emerald-200" role="status"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /><span>{success}</span></div>}
      {busy && <ProgressMessage progress={progress} />}

      <section className={cardClass} aria-labelledby="backup-heading">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <h2 id="backup-heading" className="flex items-center gap-2 text-lg font-semibold text-white"><Archive className="h-5 w-5 text-emerald-400" />Create a full backup</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">Includes all 19 user-owned database tables and every file found in your private Evidence bucket. Files are downloaded through the authenticated Supabase client and checksummed before the ZIP is offered.</p>
          </div>
          <button className={buttonClass} onClick={handleCreateBackup} disabled={busy || !user || !isConfigured}>
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Create and download
          </button>
        </div>
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs leading-5 text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>Browser safety limit: {formatBackupBytes(MAX_BACKUP_UNCOMPRESSED_BYTES)} uncompressed and 120 MiB ZIP. The operation stops with an error if it cannot include and validate every record or file. Auth credentials are never exported.</span>
        </div>
        {backup && <div className="mt-4 rounded-lg border border-slate-800 p-4 text-sm text-slate-300">
          <div className="font-medium text-white">Latest backup · {new Date(backup.manifest.createdAt).toLocaleString()}</div>
          <p className="mt-1">{formatBackupBytes(backup.blob.size)} ZIP · {backup.manifest.files.length} files · {formatBackupBytes(backup.manifest.totalUncompressedBytes)} payload</p>
          {backup.manifest.warnings.length > 0 && <ul className="mt-2 list-inside list-disc text-amber-300">{backup.manifest.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
        </div>}
      </section>

      <section className={cardClass} aria-labelledby="restore-heading">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-slate-800 p-2 text-sky-300"><RotateCcw className="h-5 w-5" /></div>
          <div>
            <h2 id="restore-heading" className="text-lg font-semibold text-white">Validate and restore</h2>
            <p className="mt-1 text-sm leading-6 text-slate-400">Restore is insert-only. Existing records with identical content and identical files are skipped. Any differing ID or Storage path conflict blocks the operation; nothing is overwritten or deleted.</p>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-500 hover:bg-slate-800/60">
            <Upload className="h-4 w-4" /> Select backup ZIP
            <input ref={fileInput} type="file" accept=".zip,application/zip" className="sr-only" disabled={busy || !user || !isConfigured} onChange={(event) => void handleValidateFile(event.target.files?.[0])} />
          </label>
          {selectedName && <span className="max-w-full truncate text-sm text-slate-400">{selectedName}</span>}
          {validation && <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Archive valid</span>}
        </div>

        {validation && counts && preflight && <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Summary label="Database records" value={totalRecords} />
            <Summary label="Evidence files" value={validation.manifest.files.length} />
            <Summary label="Records to insert" value={preflight.recordsToInsert} />
            <Summary label="Files to upload" value={preflight.filesToUpload} />
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-sm font-semibold text-white">Table and file inventory</h3>
            <div className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(counts).map(([table, value]) => <div key={table} className="flex justify-between gap-4 text-slate-400"><span>{table}</span><span className="font-mono text-slate-200">{value.count}</span></div>)}
            </div>
            <p className="mt-3 text-xs text-slate-500">Created {new Date(validation.manifest.createdAt).toLocaleString()} · source version {validation.manifest.applicationVersion} · {formatBackupBytes(validation.manifest.totalUncompressedBytes)} uncompressed</p>
          </div>
          {validation.warnings.length > 0 && <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 p-3 text-sm text-amber-200"><div className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" /> Archive warnings</div><ul className="mt-2 list-inside list-disc text-xs">{validation.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>}
          {preflight.warnings.length > 0 && <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 p-3 text-sm text-amber-200"><div className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" /> Restore notes</div><ul className="mt-2 list-inside list-disc text-xs">{preflight.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>}
          {preflight.alreadyPresent > 0 && <p className="text-xs text-slate-400">{preflight.alreadyPresent} identical record(s) and {preflight.filesAlreadyPresent} identical file(s) are already present and will be left unchanged.</p>}
          {preflight.conflicts.length > 0 && <div className="rounded-lg border border-red-800/70 bg-red-950/30 p-4 text-sm text-red-200"><div className="font-semibold">Restore blocked · {preflight.conflicts.length} conflict(s)</div><ul className="mt-2 max-h-40 list-inside list-disc overflow-auto text-xs">{preflight.conflicts.slice(0, 50).map((conflict) => <li key={conflict}>{conflict}</li>)}</ul>{preflight.conflicts.length > 50 && <p className="mt-2 text-xs">Only the first 50 conflicts are shown.</p>}<p className="mt-2 text-xs">Resolve conflicts in the application, then validate the archive again. Restore will not overwrite existing data.</p></div>}
          <label className="flex items-start gap-3 rounded-lg border border-slate-800 p-3 text-sm text-slate-300">
            <input className="mt-0.5 accent-emerald-500" type="checkbox" checked={restoreConfirmed} disabled={busy || preflight.conflicts.length > 0} onChange={(event) => setRestoreConfirmed(event.target.checked)} />
            <span>I confirm this archive belongs to my signed-in account and want to add the listed missing records and files.</span>
          </label>
          <button className={buttonClass} onClick={() => void handleRestore()} disabled={busy || !restoreConfirmed || preflight.conflicts.length > 0}>
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
            Restore missing data
          </button>
        </div>}
      </section>

      <section className={cardClass} aria-labelledby="migration-preview-heading">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-slate-800 p-2 text-violet-300"><ArrowRightLeft className="h-5 w-5" /></div>
          <div>
            <h2 id="migration-preview-heading" className="text-lg font-semibold text-white">Staging → Production migration preview</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-400">
              Validate a Staging backup and inspect insert, skip, and conflict counts for the currently authenticated Production account.
              This is preview-only: it performs authenticated reads and does not change database records or Storage files.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-500 hover:bg-slate-800/60">
              <Upload className="h-4 w-4" /> Select Staging backup ZIP
              <input
                ref={migrationFileInput}
                type="file"
                accept=".zip,application/zip"
                className="sr-only"
                disabled={busy || !user || !isConfigured}
                onChange={(event) => {
                  setMigrationFileName(event.target.files?.[0]?.name || '')
                  setMigrationSourceConfirmed(false)
                  setMigrationPreview(null)
                  setMigrationPlan(null)
                  setMigrationExecutionManifest(null)
                  setMigrationExecutionSummary('')
                  setMigrationConfirmation('')
                }}
              />
            </label>
            {migrationFileName && <span className="ml-3 inline-block max-w-full truncate align-middle text-sm text-slate-400">{migrationFileName}</span>}
            <label className="ml-3 inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-500 hover:bg-slate-800/60">
              <Upload className="h-4 w-4" /> Load saved migration plan
              <input
                ref={migrationPlanInput}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                disabled={busy || !user || !isConfigured}
                onChange={(event) => void handleMigrationPlanFile(event.target.files?.[0])}
              />
            </label>
            <label className="ml-3 inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-500 hover:bg-slate-800/60">
              <Upload className="h-4 w-4" /> Load execution manifest
              <input
                ref={migrationExecutionManifestInput}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                disabled={busy || !user || !isConfigured}
                onChange={(event) => void handleMigrationExecutionManifestFile(event.target.files?.[0])}
              />
            </label>
            <label className="mt-4 flex max-w-3xl items-start gap-3 rounded-lg border border-amber-900/60 bg-amber-950/20 p-3 text-sm text-amber-100">
              <input
                className="mt-0.5 accent-amber-500"
                type="checkbox"
                checked={migrationSourceConfirmed}
                disabled={busy}
                onChange={(event) => {
                  setMigrationSourceConfirmed(event.target.checked)
                  setMigrationPreview(null)
                }}
              />
              <span>
                I confirm this selected backup was exported from Staging project <code>{STAGING_PROJECT_REF}</code>.
                Backup format v2 does not cryptographically attest its source project.
              </span>
            </label>
          </div>
          <button
            className={buttonClass}
            onClick={() => void handleMigrationPreview()}
            disabled={busy || !user || !isConfigured || !migrationFileName || !migrationSourceConfirmed}
          >
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Run read-only preview
          </button>
        </div>

        {migrationPlan && <div className="mt-5 space-y-3 rounded-lg border border-violet-900/60 bg-violet-950/15 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-violet-100">Persistent migration plan</h3>
              <p className="mt-1 break-all font-mono text-xs text-slate-400">Plan SHA-256: {migrationPlan.planSha256}</p>
              <p className="mt-1 text-xs text-slate-400">Mapping version {migrationPlan.mappingVersion} · {migrationPlan.plannedInserts} planned inserts · {migrationPlan.plannedSkips} planned skips</p>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg border border-violet-800 px-3 py-2 text-sm font-medium text-violet-100 hover:bg-violet-950/50"
              onClick={() => downloadJson(migrationPlan, `ot-learning-tracker-migration-plan-${migrationPlan.planSha256.slice(0, 12)}.json`)}
              disabled={busy}
            >
              <Download className="h-4 w-4" /> Download plan
            </button>
          </div>

          <p className="text-xs leading-5 text-slate-400">
            The plan stores every table-qualified source-to-target UUID mapping and is bound to the archive hash and authenticated Production account.
            The execution manifest is saved locally in this browser after each batch; export it to keep a portable resume copy.
          </p>
          <label className="block text-xs font-medium text-slate-300">
            To authorize this specific import, type exactly:
            <code className="mt-1 block break-all rounded bg-slate-950 p-2 font-mono text-amber-200">
              {migrationImportConfirmation(migrationPlan)}
            </code>
            <input
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              value={migrationConfirmation}
              onChange={(event) => setMigrationConfirmation(event.target.value)}
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
              aria-label="Exact Production import confirmation"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={buttonClass}
              onClick={() => void handleMigrationImport()}
              disabled={busy || !user || !isConfigured || !migrationSourceConfirmed || !migrationFileName ||
                migrationConfirmation !== migrationImportConfirmation(migrationPlan)}
            >
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowRightLeft className="h-4 w-4" />}
              Import missing records into Production
            </button>
            {migrationExecutionManifest && (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
                onClick={() => downloadJson(migrationExecutionManifest, `ot-learning-tracker-migration-execution-${migrationExecutionManifest.planSha256.slice(0, 12)}.json`)}
                disabled={busy}
              >
                <Download className="h-4 w-4" /> Download execution manifest
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Import uses authenticated, RLS-scoped reads and insert-only writes. It stops on conflicts, never updates or deletes records, and does not upload evidence files.
          </p>
          {migrationExecutionManifest && (
            <div className="text-xs text-slate-300" role="status">
              Manifest status: <strong>{migrationExecutionManifest.status}</strong>
              {migrationExecutionManifest.lastError && <p className="mt-1 text-amber-200">{migrationExecutionManifest.lastError}</p>}
              {migrationExecutionSummary && <p className="mt-1">{migrationExecutionSummary}</p>}
            </div>
          )}
        </div>}

        {migrationPreview && <div className="mt-5 space-y-4">
          <div className={`flex items-center gap-2 rounded-lg border p-3 text-sm font-semibold ${migrationPreview.status === 'PASS' ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-200' : 'border-red-800/70 bg-red-950/30 text-red-200'}`}>
            {migrationPreview.status === 'PASS' ? <CheckCircle2 className="h-4 w-4" /> : <CircleAlert className="h-4 w-4" />}
            {migrationPreview.status} · Preview only; no database or Storage writes were performed.
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <PreviewValue label="Source project" value={migrationPreview.sourceProjectId} />
            <PreviewValue label="Source owner" value={migrationPreview.sourceOwnerId || 'Unavailable'} />
            <PreviewValue label="Target project" value={migrationPreview.targetProjectId || 'Not a Supabase project URL'} />
            <PreviewValue label="Authenticated target user" value={migrationPreview.targetUserId || 'Unavailable'} />
            <PreviewValue label="Backup ZIP SHA-256" value={migrationPreview.archiveSha256 || 'Unavailable'} />
            <PreviewValue label="Generated ID mappings" value={migrationPreview.idMappingCount === null ? 'Unavailable' : String(migrationPreview.idMappingCount)} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Summary label="Planned inserts" value={migrationPreview.plannedInserts ?? '—'} />
            <Summary label="Identical skips" value={migrationPreview.plannedSkips ?? '—'} />
            <Summary label="Evidence metadata" value={migrationPreview.evidenceMetadataCount ?? '—'} />
            <Summary label="Archived evidence files" value={migrationPreview.evidenceFileCount ?? '—'} />
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="min-w-full divide-y divide-slate-800 text-left text-xs">
              <thead className="bg-slate-950/70 text-slate-400">
                <tr>
                  <th className="px-3 py-2 font-medium">Table</th>
                  <th className="px-3 py-2 text-right font-medium">Records</th>
                  <th className="px-3 py-2 text-right font-medium">Inserts</th>
                  <th className="px-3 py-2 text-right font-medium">Skips</th>
                  <th className="px-3 py-2 text-right font-medium">Conflicts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {migrationPreview.tableCounts.map((entry) => (
                  <tr key={entry.table} className="text-slate-300">
                    <td className="px-3 py-2 font-mono">{entry.table}</td>
                    <td className="px-3 py-2 text-right">{entry.records}</td>
                    <td className="px-3 py-2 text-right">{entry.inserts ?? '—'}</td>
                    <td className="px-3 py-2 text-right">{entry.skips ?? '—'}</td>
                    <td className="px-3 py-2 text-right">{entry.conflicts ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <FindingList title="Missing references" values={migrationPreview.missingReferences} />
          <FindingList title="Validation errors" values={migrationPreview.validationErrors} />
          <FindingList title="Conflicts" values={migrationPreview.conflicts} />
          <FindingList title="Review notes" values={migrationPreview.warnings} />
          <p className="text-xs leading-5 text-slate-500">
            {migrationPreview.unlinkedEvidenceFileCount === null
              ? 'Evidence file links could not be fully analyzed.'
              : `${migrationPreview.unlinkedEvidenceFileCount} archived file(s) have no mapped Evidence record.`}
            {' '}Files remain in the selected archive; this preview never uploads them. A separate, explicitly approved migration step would be required.
          </p>
        </div>}
      </section>

      <section className={cardClass} aria-labelledby="integrity-heading">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="integrity-heading" className="flex items-center gap-2 text-lg font-semibold text-white"><FileArchive className="h-5 w-5 text-sky-300" />Integrity checks</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">Validate a selected archive above to check its manifest, schema, relationships, paths, sizes, and SHA-256 hashes. Inspect current records and private Storage for missing, unexpected, and wrong-sized files here.</p>
          </div>
          <button className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50" onClick={handleIntegrity} disabled={busy || !user || !isConfigured}>
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Check current data
          </button>
        </div>
        {integrity && <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/40 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">{integrity.missingFiles.length || integrity.unexpectedFiles.length || integrity.sizeMismatches.length || integrity.relationshipErrors.length ? <AlertTriangle className="h-4 w-4 text-amber-400" /> : <CheckCircle2 className="h-4 w-4 text-emerald-400" />}{integrity.missingFiles.length || integrity.unexpectedFiles.length || integrity.sizeMismatches.length || integrity.relationshipErrors.length ? 'Review integrity findings' : 'No integrity issues found'}</div>
          <p className="mt-1 text-xs text-slate-400">{integrity.recordCount} records · {integrity.evidenceCount} evidence records</p>
          <FindingList title="Missing files" values={integrity.missingFiles} />
          <FindingList title="Unexpected Storage objects" values={integrity.unexpectedFiles} />
          <FindingList title="File-size mismatches" values={integrity.sizeMismatches} />
          <FindingList title="Relationship errors" values={integrity.relationshipErrors} />
          <p className="mt-3 text-xs text-slate-500">Live Storage does not store a trusted SHA-256 baseline in this schema. Checksum mismatches are verified against a selected backup’s manifest.</p>
        </div>}
      </section>

      {restoreResult && <div className="rounded-lg border border-slate-700 bg-slate-900/70 p-4 text-sm text-slate-300"><span className="font-semibold text-white">Restore result:</span> {restoreResult.insertedRecords} inserted records, {restoreResult.uploadedFiles} uploaded files, {restoreResult.skippedRecords} records skipped, {restoreResult.skippedFiles} files skipped.</div>}
      <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-900/40 p-4 text-xs leading-5 text-slate-500"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /><p>Database and Storage writes cannot share one transaction. If a restore fails partway through, already-added data is retained and reported; retrying the same archive skips identical records and files. The restore never deletes or overwrites data.</p></div>
    </div>
  )
}

function Summary({ label, value }: { label: string; value: number | string }) {
  return <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3"><div className="text-xs text-slate-500">{label}</div><div className="mt-1 text-xl font-semibold text-white">{value}</div></div>
}

function PreviewValue({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3"><div className="text-xs text-slate-500">{label}</div><div className="mt-1 break-all font-mono text-xs text-slate-200">{value}</div></div>
}

function FindingList({ title, values }: { title: string; values: string[] }) {
  if (!values.length) return null
  return <div className="mt-3"><div className="text-xs font-medium text-slate-300">{title} ({values.length})</div><ul className="mt-1 max-h-28 list-inside list-disc overflow-auto text-xs text-amber-200">{values.slice(0, 50).map((value) => <li key={value} className="break-all">{value}</li>)}</ul></div>
}
