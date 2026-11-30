import React, { useRef, useState } from 'react'
import {
  AlertTriangle, Archive, CheckCircle2, CircleAlert, Download, FileArchive,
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

type Progress = BackupProgress | RestoreProgress
const cardClass = 'rounded-xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6'
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50'

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'The operation failed. Please try again.'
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
            <p className="mt-2 text-sm leading-6 text-slate-400">Includes all ten user-owned database tables and every file found in your private Evidence bucket. Files are downloaded through the authenticated Supabase client and checksummed before the ZIP is offered.</p>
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

function Summary({ label, value }: { label: string; value: number }) {
  return <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3"><div className="text-xs text-slate-500">{label}</div><div className="mt-1 text-xl font-semibold text-white">{value}</div></div>
}

function FindingList({ title, values }: { title: string; values: string[] }) {
  if (!values.length) return null
  return <div className="mt-3"><div className="text-xs font-medium text-slate-300">{title} ({values.length})</div><ul className="mt-1 max-h-28 list-inside list-disc overflow-auto text-xs text-amber-200">{values.slice(0, 50).map((value) => <li key={value} className="break-all">{value}</li>)}</ul></div>
}
