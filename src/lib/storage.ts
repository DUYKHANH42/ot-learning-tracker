import { supabase } from './supabase'

export const EVIDENCE_BUCKET = 'learning-evidence'
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024 // 25 MB
export const ALLOWED_EVIDENCE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/json',
  'application/vnd.tcpdump.pcap',
  'application/x-pcapng',
  'application/octet-stream',
] as const

/**
 * Xây dựng đường dẫn lưu trữ chuẩn theo DATA_MODEL:
 * user_uuid/evidence_uuid/filename
 */
export function buildEvidenceStoragePath(
  userId: string,
  evidenceId: string,
  fileName: string
): string {
  // Chuẩn hóa tên file, tránh các ký tự đặc biệt hoặc path traversal
  const sanitized = fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
  return `${userId}/${evidenceId}/${sanitized}`
}

/**
 * Tạo Signed URL có thời hạn để truy cập tệp bằng chứng trong private bucket.
 * Mặc định hết hạn sau 60 phút (3600s).
 */
export async function getEvidenceSignedUrl(
  storagePath: string,
  expiresInSeconds = 3600
): Promise<{ signedUrl: string | null; error: Error | null }> {
  try {
    const { data, error } = await supabase.storage
      .from(EVIDENCE_BUCKET)
      .createSignedUrl(storagePath, expiresInSeconds)

    if (error) {
      return { signedUrl: null, error }
    }
    return { signedUrl: data.signedUrl, error: null }
  } catch (err) {
    return { signedUrl: null, error: err as Error }
  }
}

/**
 * Tải lên tệp bằng chứng vào private bucket của người dùng.
 */
export async function uploadEvidenceFile(
  userId: string,
  evidenceId: string,
  file: File
): Promise<{ path: string | null; error: Error | null }> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      path: null,
      error: new Error(`Dung lượng tệp vượt quá giới hạn 25MB (kích thước hiện tại: ${(file.size / (1024 * 1024)).toFixed(2)}MB).`),
    }
  }

  const path = buildEvidenceStoragePath(userId, evidenceId, file.name)

  try {
    const { error } = await supabase.storage
      .from(EVIDENCE_BUCKET)
      .upload(path, file, {
        upsert: false,
        contentType: file.type || 'application/octet-stream',
      })

    if (error) {
      return { path: null, error }
    }

    return { path, error: null }
  } catch (err) {
    return { path: null, error: err as Error }
  }
}

/**
 * Xóa tệp bằng chứng khỏi private bucket.
 */
export async function deleteEvidenceFile(
  storagePath: string
): Promise<{ error: Error | null }> {
  try {
    const { error } = await supabase.storage
      .from(EVIDENCE_BUCKET)
      .remove([storagePath])

    return { error: error || null }
  } catch (err) {
    return { error: err as Error }
  }
}

/** Download a private object through the authenticated Supabase Storage client. */
export async function downloadEvidenceFile(storagePath: string): Promise<Blob> {
  const { data, error } = await supabase.storage
    .from(EVIDENCE_BUCKET)
    .download(storagePath)

  if (error) throw error
  return data
}
