import { supabase } from '../lib/supabase'
import type { Evidence } from '../types/database'
import { deleteEvidenceFile, getEvidenceSignedUrl, uploadEvidenceFile } from '../lib/storage'

type EvidenceInsert = Omit<Evidence, 'id' | 'created_at'>

export async function getEvidenceList(userId: string): Promise<Evidence[]> {
  const { data, error } = await supabase
    .from('evidence')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function getEvidenceByRelation(
  column: 'study_session_id' | 'lab_id' | 'review_id' | 'skill_id',
  relatedId: string
): Promise<Evidence[]> {
  const { data, error } = await supabase
    .from('evidence')
    .select('*')
    .eq(column, relatedId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function createEvidenceWithFile(
  meta: Omit<EvidenceInsert, 'file_name' | 'mime_type' | 'file_size' | 'storage_path'>,
  file: File,
  onStage?: (stage: 'uploading' | 'saving') => void
): Promise<Evidence> {
  const evidenceId = crypto.randomUUID()
  onStage?.('uploading')
  const { path, error: uploadError } = await uploadEvidenceFile(meta.user_id, evidenceId, file)
  if (uploadError || !path) throw uploadError || new Error('Evidence upload failed.')

  onStage?.('saving')
  const { data, error } = await supabase
    .from('evidence')
    .insert({
      ...meta,
      id: evidenceId,
      file_name: file.name,
      mime_type: file.type || 'application/octet-stream',
      file_size: file.size,
      storage_path: path,
    })
    .select()
    .single()

  if (error) {
    const cleanup = await deleteEvidenceFile(path)
    if (cleanup.error) {
      throw new Error(`Evidence record creation failed (${error.message}); uploaded object cleanup also failed (${cleanup.error.message}).`)
    }
    throw error
  }
  return data
}

export async function updateEvidenceMetadata(
  evidenceId: string,
  userId: string,
  updates: Pick<Evidence, 'description' | 'study_session_id' | 'lab_id' | 'review_id' | 'skill_id'>
): Promise<Evidence> {
  const { data, error } = await supabase
    .from('evidence')
    .update(updates)
    .eq('id', evidenceId)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deleteEvidenceRecord(evidence: Evidence): Promise<void> {
  // Delete metadata first. If object removal fails, restore the record so it
  // does not point at a missing object. Cross-service atomicity is unavailable.
  const { data: removed, error: dbError } = await supabase
    .from('evidence')
    .delete()
    .eq('id', evidence.id)
    .eq('user_id', evidence.user_id)
    .select('*')
    .single()

  if (dbError) throw dbError
  const { error: storageError } = await deleteEvidenceFile(removed.storage_path)
  if (!storageError) return

  const { error: restoreError } = await supabase.from('evidence').insert(removed)
  if (restoreError) {
    throw new Error(`Storage deletion failed (${storageError.message}) and the evidence record could not be restored (${restoreError.message}).`)
  }
  throw new Error(`Storage deletion failed. The evidence record was restored: ${storageError.message}`)
}

export async function getEvidenceDownloadUrl(storagePath: string): Promise<string> {
  const { signedUrl, error } = await getEvidenceSignedUrl(storagePath)
  if (error || !signedUrl) throw error || new Error('Unable to create a secure download link.')
  return signedUrl
}
