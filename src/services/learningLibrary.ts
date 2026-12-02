import { supabase } from '../lib/supabase'
import {
  deleteLibraryFile,
  downloadLibraryFile,
  resolveLibraryFileFormat,
  uploadLibraryFile,
} from '../lib/libraryStorage'
import type {
  LearningLibraryDocument,
  LibraryDocumentType,
  LibraryFileFormat,
} from '../types/database'

export type LibraryDocumentInsert = Omit<
  LearningLibraryDocument,
  'id' | 'created_at' | 'updated_at'
>

export type LibraryDocumentUpdate = Partial<
  Pick<
    LearningLibraryDocument,
    | 'phase_id'
    | 'week_id'
    | 'topic'
    | 'title'
    | 'description'
    | 'document_type'
    | 'content_text'
    | 'version'
    | 'is_legacy'
  >
>

export async function getLibraryDocuments(userId: string): Promise<LearningLibraryDocument[]> {
  const { data, error } = await supabase
    .from('learning_library_documents')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function createLibraryDocumentFromText(
  payload: Omit<LibraryDocumentInsert, 'storage_path' | 'mime_type' | 'file_size'>
): Promise<LearningLibraryDocument> {
  if (!payload.content_text?.trim()) {
    throw new Error('Nội dung tài liệu không được để trống.')
  }

  const { data, error } = await supabase
    .from('learning_library_documents')
    .insert({
      ...payload,
      storage_path: null,
      mime_type: payload.file_format === 'json' ? 'application/json' : payload.file_format === 'html' ? 'text/html' : 'text/markdown',
      file_size: null,
    })
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function createLibraryDocumentWithFile(
  meta: {
    user_id: string
    phase_id: string | null
    week_id: string | null
    topic: string
    title: string
    description: string | null
    document_type: LibraryDocumentType
    version: string
    is_legacy?: boolean
    legacy_source_key?: string | null
  },
  file: File
): Promise<LearningLibraryDocument> {
  const documentId = crypto.randomUUID()
  const fileFormat: LibraryFileFormat = resolveLibraryFileFormat(file.name, file.type)

  let inlineText: string | null = null
  if (fileFormat === 'md' || fileFormat === 'txt' || fileFormat === 'json') {
    try {
      const text = await file.text()
      if (text.length <= 500_000) inlineText = text
    } catch {
      inlineText = null
    }
  }

  const { path, mimeType, error: uploadError } = await uploadLibraryFile(meta.user_id, documentId, file)
  if (uploadError || !path) {
    throw uploadError || new Error('Tải tệp lên Learning Library thất bại.')
  }

  const { data, error } = await supabase
    .from('learning_library_documents')
    .insert({
      id: documentId,
      user_id: meta.user_id,
      phase_id: meta.phase_id,
      week_id: meta.week_id,
      topic: meta.topic.trim() || 'General',
      title: meta.title.trim(),
      description: meta.description,
      document_type: meta.document_type,
      file_format: fileFormat,
      storage_path: path,
      mime_type: mimeType,
      file_size: file.size,
      content_text: inlineText,
      version: meta.version.trim() || '1.0',
      is_legacy: Boolean(meta.is_legacy),
      legacy_source_key: meta.legacy_source_key ?? null,
    })
    .select('*')
    .single()

  if (error) {
    const cleanup = await deleteLibraryFile(path)
    if (cleanup.error) {
      throw new Error(`Lưu metadata thất bại (${error.message}) và không thể dọn file (${cleanup.error.message}).`)
    }
    throw error
  }

  return data
}

export async function updateLibraryDocument(
  id: string,
  userId: string,
  updates: LibraryDocumentUpdate
): Promise<LearningLibraryDocument> {
  const { data, error } = await supabase
    .from('learning_library_documents')
    .update(updates)
    .eq('id', id)
    .eq('user_id', userId)
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function deleteLibraryDocument(doc: LearningLibraryDocument): Promise<void> {
  const { data: removed, error: dbError } = await supabase
    .from('learning_library_documents')
    .delete()
    .eq('id', doc.id)
    .eq('user_id', doc.user_id)
    .select('*')
    .single()

  if (dbError) throw dbError
  if (!removed.storage_path) return

  const { error: storageError } = await deleteLibraryFile(removed.storage_path)
  if (!storageError) return

  const { error: restoreError } = await supabase.from('learning_library_documents').insert(removed)
  if (restoreError) {
    throw new Error(`Xóa file thất bại (${storageError.message}) và không thể khôi phục metadata (${restoreError.message}).`)
  }
  throw new Error(`Xóa file thất bại, bản ghi metadata đã được giữ nguyên: ${storageError.message}`)
}

export async function loadLibraryDocumentContent(doc: LearningLibraryDocument): Promise<{
  text?: string
  blob?: Blob
}> {
  if (doc.storage_path) {
    const blob = await downloadLibraryFile(doc.storage_path)
    if (doc.file_format === 'md' || doc.file_format === 'txt' || doc.file_format === 'json' || doc.file_format === 'html') {
      return { text: await blob.text(), blob }
    }
    return { blob }
  }
  return { text: doc.content_text ?? '' }
}

/**
 * Verify lossless conversion from legacy curriculum JSON markdown before persisting.
 * Does NOT overwrite or delete the original JSON source.
 */
export function verifyLosslessMarkdownConversion(originalMarkdown: string, convertedMarkdown: string): boolean {
  const normalize = (value: string) => value.replace(/\r\n/g, '\n').trim()
  const orig = normalize(originalMarkdown)
  const conv = normalize(convertedMarkdown)
  return orig.length > 0 && conv.includes(orig)
}
