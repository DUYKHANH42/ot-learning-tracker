-- ====================================================================
-- OT LEARNING TRACKER: INITIAL DATABASE SCHEMA & ROW LEVEL SECURITY
-- Khớp chính xác 10 bảng theo docs/DATA_MODEL.md
-- ====================================================================

-- 1. Hàm cập nhật trường updated_at tự động (với search_path an toàn)
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

-- 2. profiles (Gắn với auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TRIGGER on_profiles_updated
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Trigger tự động tạo hồ sơ profile khi người dùng đăng ký qua Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, timezone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'timezone', 'Asia/Ho_Chi_Minh')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 3. roadmaps
CREATE TABLE IF NOT EXISTS public.roadmaps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  start_date DATE,
  target_end_date DATE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TRIGGER on_roadmaps_updated
  BEFORE UPDATE ON public.roadmaps
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 4. phases
CREATE TABLE IF NOT EXISTS public.phases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  roadmap_id UUID NOT NULL REFERENCES public.roadmaps(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  phase_order INTEGER NOT NULL DEFAULT 1,
  description TEXT,
  start_month INTEGER,
  end_month INTEGER,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'completed', 'verified')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TRIGGER on_phases_updated
  BEFORE UPDATE ON public.phases
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 5. weeks
CREATE TABLE IF NOT EXISTS public.weeks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phase_id UUID NOT NULL REFERENCES public.phases(id) ON DELETE CASCADE,
  week_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  objectives TEXT,
  deliverables TEXT,
  start_date DATE,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'completed', 'verified')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TRIGGER on_weeks_updated
  BEFORE UPDATE ON public.weeks
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 6. learning_items
CREATE TABLE IF NOT EXISTS public.learning_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_id UUID NOT NULL REFERENCES public.weeks(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content_markdown TEXT,
  estimated_minutes INTEGER NOT NULL DEFAULT 0 CHECK (estimated_minutes >= 0),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'completed', 'verified')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TRIGGER on_learning_items_updated
  BEFORE UPDATE ON public.learning_items
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 7. study_sessions
CREATE TABLE IF NOT EXISTS public.study_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  learning_item_id UUID REFERENCES public.learning_items(id) ON DELETE SET NULL,
  phase_id UUID REFERENCES public.phases(id) ON DELETE SET NULL,
  week_id UUID REFERENCES public.weeks(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  studied_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  duration_minutes INTEGER NOT NULL DEFAULT 0 CHECK (duration_minutes >= 0),
  what_learned TEXT,
  blockers TEXT,
  next_action TEXT,
  evidence_level INTEGER NOT NULL DEFAULT 0 CHECK (evidence_level >= 0 AND evidence_level <= 4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TRIGGER on_study_sessions_updated
  BEFORE UPDATE ON public.study_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 8. labs
CREATE TABLE IF NOT EXISTS public.labs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phase_id UUID REFERENCES public.phases(id) ON DELETE SET NULL,
  week_id UUID REFERENCES public.weeks(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  objective TEXT,
  lab_date DATE NOT NULL DEFAULT CURRENT_DATE,
  environment TEXT,
  tools TEXT,
  prerequisites TEXT,
  steps TEXT,
  expected_result TEXT,
  actual_result TEXT,
  troubleshooting TEXT,
  lessons_learned TEXT,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'completed', 'verified')),
  evidence_level INTEGER NOT NULL DEFAULT 0 CHECK (evidence_level >= 0 AND evidence_level <= 4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TRIGGER on_labs_updated
  BEFORE UPDATE ON public.labs
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 9. reviews
CREATE TABLE IF NOT EXISTS public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phase_id UUID REFERENCES public.phases(id) ON DELETE SET NULL,
  week_id UUID REFERENCES public.weeks(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  score NUMERIC,
  max_score NUMERIC,
  weak_areas TEXT,
  reflection TEXT,
  next_review_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TRIGGER on_reviews_updated
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 10. skills
CREATE TABLE IF NOT EXISTS public.skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  current_level INTEGER NOT NULL DEFAULT 0 CHECK (current_level >= 0 AND current_level <= 4),
  target_level INTEGER NOT NULL DEFAULT 3 CHECK (target_level >= 0 AND target_level <= 4),
  assessment_note TEXT,
  last_assessed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TRIGGER on_skills_updated
  BEFORE UPDATE ON public.skills
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 11. evidence
CREATE TABLE IF NOT EXISTS public.evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  study_session_id UUID REFERENCES public.study_sessions(id) ON DELETE SET NULL,
  lab_id UUID REFERENCES public.labs(id) ON DELETE SET NULL,
  review_id UUID REFERENCES public.reviews(id) ON DELETE SET NULL,
  skill_id UUID REFERENCES public.skills(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL CHECK (file_size > 0),
  storage_path TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ====================================================================
-- INDEXES CHO HIỆU NĂNG VÀ LỌC THEO USER
-- ====================================================================
CREATE INDEX IF NOT EXISTS idx_roadmaps_user_id ON public.roadmaps(user_id);
CREATE INDEX IF NOT EXISTS idx_phases_user_roadmap ON public.phases(user_id, roadmap_id);
CREATE INDEX IF NOT EXISTS idx_weeks_user_phase ON public.weeks(user_id, phase_id);
CREATE INDEX IF NOT EXISTS idx_learning_items_user_week ON public.learning_items(user_id, week_id);
CREATE INDEX IF NOT EXISTS idx_study_sessions_user_date ON public.study_sessions(user_id, studied_at DESC);
CREATE INDEX IF NOT EXISTS idx_labs_user_date ON public.labs(user_id, lab_date DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_user_date ON public.reviews(user_id, reviewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_skills_user_category ON public.skills(user_id, category);
CREATE INDEX IF NOT EXISTS idx_evidence_user_id ON public.evidence(user_id);

-- ====================================================================
-- ROW LEVEL SECURITY (RLS) TRÊN 100% BẢNG ỨNG DỤNG
-- ====================================================================

-- 1. profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_delete_own" ON public.profiles
  FOR DELETE USING (auth.uid() = id);

-- 2. roadmaps
ALTER TABLE public.roadmaps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "roadmaps_select_own" ON public.roadmaps
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "roadmaps_insert_own" ON public.roadmaps
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "roadmaps_update_own" ON public.roadmaps
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "roadmaps_delete_own" ON public.roadmaps
  FOR DELETE USING (auth.uid() = user_id);

-- 3. phases
ALTER TABLE public.phases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "phases_select_own" ON public.phases
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "phases_insert_own" ON public.phases
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "phases_update_own" ON public.phases
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "phases_delete_own" ON public.phases
  FOR DELETE USING (auth.uid() = user_id);

-- 4. weeks
ALTER TABLE public.weeks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "weeks_select_own" ON public.weeks
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "weeks_insert_own" ON public.weeks
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "weeks_update_own" ON public.weeks
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "weeks_delete_own" ON public.weeks
  FOR DELETE USING (auth.uid() = user_id);

-- 5. learning_items
ALTER TABLE public.learning_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "learning_items_select_own" ON public.learning_items
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "learning_items_insert_own" ON public.learning_items
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "learning_items_update_own" ON public.learning_items
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "learning_items_delete_own" ON public.learning_items
  FOR DELETE USING (auth.uid() = user_id);

-- 6. study_sessions
ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "study_sessions_select_own" ON public.study_sessions
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "study_sessions_insert_own" ON public.study_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "study_sessions_update_own" ON public.study_sessions
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "study_sessions_delete_own" ON public.study_sessions
  FOR DELETE USING (auth.uid() = user_id);

-- 7. labs
ALTER TABLE public.labs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "labs_select_own" ON public.labs
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "labs_insert_own" ON public.labs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "labs_update_own" ON public.labs
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "labs_delete_own" ON public.labs
  FOR DELETE USING (auth.uid() = user_id);

-- 8. reviews
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "reviews_select_own" ON public.reviews
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "reviews_insert_own" ON public.reviews
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "reviews_update_own" ON public.reviews
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "reviews_delete_own" ON public.reviews
  FOR DELETE USING (auth.uid() = user_id);

-- 9. skills
ALTER TABLE public.skills ENABLE ROW LEVEL SECURITY;

CREATE POLICY "skills_select_own" ON public.skills
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "skills_insert_own" ON public.skills
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "skills_update_own" ON public.skills
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "skills_delete_own" ON public.skills
  FOR DELETE USING (auth.uid() = user_id);

-- 10. evidence
ALTER TABLE public.evidence ENABLE ROW LEVEL SECURITY;

CREATE POLICY "evidence_select_own" ON public.evidence
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "evidence_insert_own" ON public.evidence
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "evidence_update_own" ON public.evidence
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "evidence_delete_own" ON public.evidence
  FOR DELETE USING (auth.uid() = user_id);
