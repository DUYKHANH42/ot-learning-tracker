-- ====================================================================
-- OT LEARNING TRACKER: STORAGE MIGRATION & POLICIES
-- Thiết lập Storage Bucket 'learning-evidence' hoàn toàn private
-- Đường dẫn bắt buộc: {user_id}/{evidence_id}/{filename}
-- ====================================================================

-- 1. Tạo bucket 'learning-evidence' (public: false)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'learning-evidence',
  'learning-evidence',
  false,
  26214400, -- Giới hạn 25MB mỗi tệp
  ARRAY[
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
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 26214400,
  -- [L-02] Đảm bảo cập nhật allowed_mime_types chuẩn xác khi bucket đã tồn tại
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Storage Object RLS Policies
-- Cấu trúc đường dẫn: (storage.foldername(name))[1] là user_id (UUID)

-- Quyền đọc (Download / Signed URL): Chỉ chủ sở hữu
CREATE POLICY "evidence_storage_select_own" ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'learning-evidence' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Quyền tải lên (Upload): Chỉ vào thư mục user_id của chính mình
CREATE POLICY "evidence_storage_insert_own" ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'learning-evidence' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Quyền cập nhật (Update): Chỉ tệp trong thư mục user_id của chính mình
CREATE POLICY "evidence_storage_update_own" ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'learning-evidence' AND
    auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'learning-evidence' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Quyền xóa (Delete): Chỉ tệp trong thư mục user_id của chính mình
CREATE POLICY "evidence_storage_delete_own" ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'learning-evidence' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );
