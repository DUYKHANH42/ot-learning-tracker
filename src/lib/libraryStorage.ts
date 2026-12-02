import { supabase } from './supabase'

export const LEARNING_LIBRARY_BUCKET = 'learning-library'
export const MAX_LIBRARY_FILE_SIZE_BYTES = 25 * 1024 * 1024 // 25 MiB

export const ALLOWED_LIBRARY_MIME_TYPES = [
  'text/markdown',
  'text/plain',
  'text/html',
  'application/pdf',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
] as const

const EXTENSION_TO_MIME: Record<string, (typeof ALLOWED_LIBRARY_MIME_TYPES)[number]> = {
  md: 'text/markdown',
  markdown: 'text/markdown',
  txt: 'text/plain',
  html: 'text/html',
  htm: 'text/html',
  pdf: 'application/pdf',
  json: 'application/json',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
}

export function resolveLibraryMimeType(file: File): string {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (file.type && (ALLOWED_LIBRARY_MIME_TYPES as readonly string[]).includes(file.type)) {
    return file.type
  }
  return EXTENSION_TO_MIME[ext] || file.type || 'application/octet-stream'
}

export function resolveLibraryFileFormat(fileName: string, mimeType: string): 'md' | 'html' | 'pdf' | 'json' | 'png' | 'jpeg' | 'webp' | 'svg' | 'txt' {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'md' || ext === 'markdown' || mimeType === 'text/markdown') return 'md'
  if (ext === 'html' || ext === 'htm' || mimeType === 'text/html') return 'html'
  if (ext === 'pdf' || mimeType === 'application/pdf') return 'pdf'
  if (ext === 'json' || mimeType === 'application/json') return 'json'
  if (ext === 'png' || mimeType === 'image/png') return 'png'
  if (ext === 'jpg' || ext === 'jpeg' || mimeType === 'image/jpeg') return 'jpeg'
  if (ext === 'webp' || mimeType === 'image/webp') return 'webp'
  if (ext === 'svg' || mimeType === 'image/svg+xml') return 'svg'
  return 'txt'
}

export function buildLibraryStoragePath(
  userId: string,
  documentId: string,
  fileName: string
): string {
  const sanitized = fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
  return `${userId}/${documentId}/${sanitized}`
}

export async function uploadLibraryFile(
  userId: string,
  documentId: string,
  file: File
): Promise<{ path: string | null; mimeType: string; error: Error | null }> {
  const mimeType = resolveLibraryMimeType(file)
  if (file.size <= 0) {
    return { path: null, mimeType, error: new Error('Tệp tin rỗng không thể tải lên.') }
  }
  if (file.size > MAX_LIBRARY_FILE_SIZE_BYTES) {
    return {
      path: null,
      mimeType,
      error: new Error(`Dung lượng tệp vượt quá giới hạn 25 MiB (${(file.size / (1024 * 1024)).toFixed(2)} MiB).`),
    }
  }
  if (!(ALLOWED_LIBRARY_MIME_TYPES as readonly string[]).includes(mimeType)) {
    return {
      path: null,
      mimeType,
      error: new Error(`Định dạng "${mimeType}" chưa được hỗ trợ trong Learning Library.`),
    }
  }

  const path = buildLibraryStoragePath(userId, documentId, file.name)
  try {
    const { error } = await supabase.storage
      .from(LEARNING_LIBRARY_BUCKET)
      .upload(path, file, { upsert: false, contentType: mimeType })

    if (error) return { path: null, mimeType, error }
    return { path, mimeType, error: null }
  } catch (err) {
    return { path: null, mimeType, error: err as Error }
  }
}

export async function downloadLibraryFile(storagePath: string): Promise<Blob> {
  const { data, error } = await supabase.storage
    .from(LEARNING_LIBRARY_BUCKET)
    .download(storagePath)

  if (error) throw error
  return data
}

export async function getLibrarySignedUrl(
  storagePath: string,
  expiresInSeconds = 3600
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(LEARNING_LIBRARY_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds)

  if (error || !data?.signedUrl) {
    throw error || new Error('Không thể tạo liên kết tải tài liệu an toàn.')
  }
  return data.signedUrl
}

export async function deleteLibraryFile(storagePath: string): Promise<{ error: Error | null }> {
  try {
    const { error } = await supabase.storage
      .from(LEARNING_LIBRARY_BUCKET)
      .remove([storagePath])
    return { error: error || null }
  } catch (err) {
    return { error: err as Error }
  }
}
