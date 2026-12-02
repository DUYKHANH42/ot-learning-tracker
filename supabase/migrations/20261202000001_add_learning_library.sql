-- ====================================================================
-- OT LEARNING TRACKER: LEARNING LIBRARY SCHEMA & PRIVATE STORAGE
-- Stage 1: Additive migration for multi-format Learning Library.
-- Preserves existing 10 core tables, Phase 10.6 tables, and learning-evidence bucket.
-- ====================================================================

CREATE TABLE IF NOT EXISTS public.learning_library_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phase_id UUID,
  week_id UUID,
  topic TEXT NOT NULL DEFAULT 'General',
  title TEXT NOT NULL,
  description TEXT,
  document_type TEXT NOT NULL DEFAULT 'theory'
    CHECK (document_type IN ('theory', 'lab_guide', 'reference', 'diagram', 'notes', 'legacy_lesson')),
  file_format TEXT NOT NULL
    CHECK (file_format IN ('md', 'html', 'pdf', 'json', 'png', 'jpeg', 'webp', 'svg', 'txt')),
  storage_path TEXT,
  mime_type TEXT,
  file_size BIGINT CHECK (file_size IS NULL OR file_size > 0),
  content_text TEXT,
  version TEXT NOT NULL DEFAULT '1.0',
  is_legacy BOOLEAN NOT NULL DEFAULT false,
  legacy_source_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fk_library_docs_phase
    FOREIGN KEY (phase_id, user_id) REFERENCES public.phases(id, user_id) ON DELETE SET NULL (phase_id),
  CONSTRAINT fk_library_docs_week
    FOREIGN KEY (week_id, user_id) REFERENCES public.weeks(id, user_id) ON DELETE SET NULL (week_id),
  CONSTRAINT chk_library_docs_storage_path_owner
    CHECK (storage_path IS NULL OR storage_path LIKE user_id::text || '/%'),
  CONSTRAINT chk_library_docs_has_source
    CHECK (storage_path IS NOT NULL OR content_text IS NOT NULL)
);

DROP TRIGGER IF EXISTS on_learning_library_documents_updated ON public.learning_library_documents;
CREATE TRIGGER on_learning_library_documents_updated
  BEFORE UPDATE ON public.learning_library_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_library_docs_user_phase_week
  ON public.learning_library_documents(user_id, phase_id, week_id);
CREATE INDEX IF NOT EXISTS idx_library_docs_user_topic
  ON public.learning_library_documents(user_id, topic);
CREATE INDEX IF NOT EXISTS idx_library_docs_user_created
  ON public.learning_library_documents(user_id, created_at DESC);

ALTER TABLE public.learning_library_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "library_docs_select_own" ON public.learning_library_documents;
CREATE POLICY "library_docs_select_own" ON public.learning_library_documents
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "library_docs_insert_own" ON public.learning_library_documents;
CREATE POLICY "library_docs_insert_own" ON public.learning_library_documents
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "library_docs_update_own" ON public.learning_library_documents;
CREATE POLICY "library_docs_update_own" ON public.learning_library_documents
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "library_docs_delete_own" ON public.learning_library_documents;
CREATE POLICY "library_docs_delete_own" ON public.learning_library_documents
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.learning_library_documents TO authenticated;

-- Dedicated private Learning Library bucket; do not modify learning-evidence settings.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'learning-library',
  'learning-library',
  false,
  26214400, -- 25 MiB limit
  ARRAY[
    'text/markdown',
    'text/plain',
    'text/html',
    'application/pdf',
    'application/json',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/svg+xml'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "library_storage_select_own" ON storage.objects;
CREATE POLICY "library_storage_select_own" ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'learning-library' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "library_storage_insert_own" ON storage.objects;
CREATE POLICY "library_storage_insert_own" ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'learning-library' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "library_storage_update_own" ON storage.objects;
CREATE POLICY "library_storage_update_own" ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'learning-library' AND
    auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'learning-library' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "library_storage_delete_own" ON storage.objects;
CREATE POLICY "library_storage_delete_own" ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'learning-library' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- ====================================================================
-- WARNING: The following rollback statements are destructive. Never run any DROP TABLE
-- after real user data has been stored; doing so permanently deletes those records.
-- ROLLBACK REFERENCE (Manual execution only if reverting Stage 1):
-- DROP POLICY IF EXISTS "library_storage_delete_own" ON storage.objects;
-- DROP POLICY IF EXISTS "library_storage_update_own" ON storage.objects;
-- DROP POLICY IF EXISTS "library_storage_insert_own" ON storage.objects;
-- DROP POLICY IF EXISTS "library_storage_select_own" ON storage.objects;
-- DROP TABLE IF EXISTS public.learning_library_documents;
-- ====================================================================
