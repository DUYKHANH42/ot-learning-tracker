import React, { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Clock3, Loader2, Save, ShieldCheck, UserRound } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useProfileSettings } from '../contexts/ProfileSettingsContext'
import { formatTimestamp, isValidTimeZone } from '../lib/dateTime'
import { recoverMissingProfile, updateProfile } from '../services/profiles'

const cardClass = 'rounded-xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6'
const inputClass = 'mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500'
const labelClass = 'text-sm font-medium text-slate-200'

export const SettingsPage: React.FC = () => {
  const { user, session } = useAuth()
  const { profile, loading, error: loadError, reloadProfile, setProfile } = useProfileSettings()
  const [displayName, setDisplayName] = useState('')
  const [timezone, setTimezone] = useState('Asia/Ho_Chi_Minh')
  const [saving, setSaving] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const recoveryLock = useRef(false)

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name ?? '')
      setTimezone(profile.timezone)
    }
  }, [profile])

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!user || !profile) return
    const normalizedName = displayName.trim()
    const normalizedTimezone = timezone.trim()
    if (!normalizedTimezone || !isValidTimeZone(normalizedTimezone)) {
      setError('Enter a valid IANA timezone, for example Asia/Ho_Chi_Minh or UTC.')
      setSuccess('')
      return
    }
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const saved = await updateProfile(user.id, {
        display_name: normalizedName || null,
        timezone: normalizedTimezone,
      })
      setProfile(saved)
      setSuccess('Profile and timezone settings were saved.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save settings. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const canRecoverProfile = Boolean(
    user && session && session.user.id === user.id && !loading && !loadError && !profile,
  )

  const handleRecoverProfile = async () => {
    if (!canRecoverProfile || !user || recoveryLock.current) return
    recoveryLock.current = true
    setRecovering(true)
    setError('')
    setSuccess('')
    try {
      const result = await recoverMissingProfile(user.id)
      if (result.profile.id !== user.id) throw new Error('The returned profile does not match the signed-in account.')
      const refreshed = await reloadProfile()
      if (!refreshed || refreshed.id !== user.id) {
        setError('The profile was created or found, but Settings could not reload it. Use Retry profile load before continuing.')
        return
      }
      setSuccess(result.created ? 'Your missing profile was created and loaded.' : 'Your profile already existed and has been loaded without changes.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to recover the missing profile.')
    } finally {
      recoveryLock.current = false
      setRecovering(false)
    }
  }

  const dirty = Boolean(profile && (displayName !== (profile.display_name ?? '') || timezone !== profile.timezone))

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">Settings &amp; Personalization</h1>
        <p className="mt-1 text-sm text-slate-400">Manage the profile and regional setting supported by your account.</p>
      </header>

      {loadError && <div className="flex items-start gap-3 rounded-lg border border-red-800/70 bg-red-950/30 p-4 text-sm text-red-200" role="alert"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><div className="flex-1">Could not load profile settings: {loadError}</div><button className="text-red-100 underline" onClick={() => void reloadProfile()}>Retry</button></div>}
      {error && <div className="flex items-start gap-3 rounded-lg border border-red-800/70 bg-red-950/30 p-4 text-sm text-red-200" role="alert"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div>}
      {success && <div className="flex items-start gap-3 rounded-lg border border-emerald-800/70 bg-emerald-950/30 p-4 text-sm text-emerald-200" role="status"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /><span>{success}</span></div>}

      {loading ? (
        <div className={`${cardClass} flex items-center gap-3 text-sm text-slate-400`} role="status"><Loader2 className="h-5 w-5 animate-spin text-emerald-400" />Loading profile settings…</div>
      ) : loadError ? null : !profile ? (
        <div className={`${cardClass} space-y-3`}>
          <div className="text-sm font-medium text-white">No profile record was returned for this account.</div>
          <p className="text-sm text-slate-400">Profile records are normally created by the existing Supabase Auth signup trigger. You can explicitly create a profile for the currently authenticated account; this does not modify Auth data or overwrite an existing profile.</p>
          <button className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800" onClick={() => void reloadProfile()}>Retry profile load</button>
          {canRecoverProfile && <button disabled={recovering} onClick={() => void handleRecoverProfile()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">
            {recovering ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserRound className="h-4 w-4" />}
            {recovering ? 'Creating profile…' : 'Create missing profile'}
          </button>}
          {!user || !session || session.user.id !== user.id ? <p className="text-xs text-amber-300">A verified signed-in session is required before profile recovery is available.</p> : null}
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          <section className={cardClass} aria-labelledby="profile-heading">
            <h2 id="profile-heading" className="flex items-center gap-2 text-lg font-semibold text-white"><UserRound className="h-5 w-5 text-emerald-400" />Profile</h2>
            <p className="mt-1 text-sm text-slate-400">These values are stored on your own profile record.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>
                Display name
                <input className={inputClass} value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="name" placeholder="Your display name" />
                <span className="mt-1 block text-xs font-normal text-slate-500">Leave blank to clear the optional display name.</span>
              </label>
              <label className={labelClass}>
                Timezone (IANA)
                <input className={inputClass} value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Asia/Ho_Chi_Minh" autoCapitalize="off" spellCheck={false} />
                <span className="mt-1 block text-xs font-normal text-slate-500">Example: Asia/Ho_Chi_Minh, Asia/Singapore, Europe/London, or UTC.</span>
              </label>
            </div>
            <button type="submit" disabled={saving || !dirty} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? 'Saving…' : 'Save profile settings'}
            </button>
          </section>

          <section className={cardClass} aria-labelledby="regional-heading">
            <h2 id="regional-heading" className="flex items-center gap-2 text-lg font-semibold text-white"><Clock3 className="h-5 w-5 text-sky-300" />Regional and date display</h2>
            <div className="mt-3 space-y-2 text-sm text-slate-400">
              <p>Timestamp values remain stored as their original instants. The selected timezone changes how timestamps are displayed and how new date-and-time entries are interpreted.</p>
              <p>Calendar date fields (PostgreSQL <code className="text-slate-300">DATE</code>) are formatted without converting them through a timezone, so their saved day is preserved.</p>
              <p>Date formatting currently uses the application’s Vietnamese locale. A separate date-format preference is not available in the profile schema and is not presented as a saved option.</p>
            </div>
            <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
              <div>Current profile timezone: <span className="font-mono text-slate-200">{profile.timezone}</span></div>
              <div className="mt-1">Current time there: <span className="text-slate-200">{formatTimestamp(new Date().toISOString(), profile.timezone, true)}</span></div>
            </div>
          </section>
        </form>
      )}

      <section className={cardClass} aria-labelledby="appearance-heading">
        <h2 id="appearance-heading" className="text-lg font-semibold text-white">Appearance</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">The application currently uses its existing dark interface throughout. Light and system themes are not available because the project has no theme provider or persisted theme preference; no unsaved theme controls are shown.</p>
      </section>

      <section className={cardClass} aria-labelledby="learning-heading">
        <h2 id="learning-heading" className="text-lg font-semibold text-white">Learning preferences</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">The current schema does not store learning goals, notification preferences, or personalization options. Learning plans and progress remain managed in their existing modules.</p>
      </section>

      <section className={cardClass} aria-labelledby="account-heading">
        <h2 id="account-heading" className="flex items-center gap-2 text-lg font-semibold text-white"><ShieldCheck className="h-5 w-5 text-slate-300" />Account information</h2>
        <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div><div className="text-xs text-slate-500">Signed-in email (read-only)</div><div className="mt-1 break-all text-slate-200">{user?.email || 'Unavailable'}</div></div>
          <div><div className="text-xs text-slate-500">Account created</div><div className="mt-1 text-slate-200">{user?.created_at ? formatTimestamp(user.created_at, profile?.timezone || 'Asia/Ho_Chi_Minh') : 'Unavailable'}</div></div>
        </div>
        <p className="mt-3 text-xs text-slate-500">Email and authentication details are read from Supabase Auth and are not editable through the profile form.</p>
      </section>
    </div>
  )
}
