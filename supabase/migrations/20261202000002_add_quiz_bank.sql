-- ====================================================================
-- OT LEARNING TRACKER: QUIZ BANK SCHEMA & SECURE RPC GRADING
-- Stage 4 & 5: Independent Quiz Bank + Answer Key Isolation + Attempt History
-- ====================================================================

CREATE TABLE IF NOT EXISTS public.quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phase_id UUID,
  week_id UUID,
  title TEXT NOT NULL,
  description TEXT,
  topic TEXT NOT NULL DEFAULT 'OT Fundamentals',
  question_count_target INTEGER NOT NULL DEFAULT 20 CHECK (question_count_target > 0),
  source_format TEXT NOT NULL DEFAULT 'manual'
    CHECK (source_format IN ('manual', 'json', 'xlsx', 'placeholder')),
  has_source_questions BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fk_quizzes_phase
    FOREIGN KEY (phase_id, user_id) REFERENCES public.phases(id, user_id) ON DELETE SET NULL (phase_id),
  CONSTRAINT fk_quizzes_week
    FOREIGN KEY (week_id, user_id) REFERENCES public.weeks(id, user_id) ON DELETE SET NULL (week_id),
  CONSTRAINT uq_quizzes_id_user_id UNIQUE (id, user_id)
);

DROP TRIGGER IF EXISTS on_quizzes_updated ON public.quizzes;
CREATE TRIGGER on_quizzes_updated
  BEFORE UPDATE ON public.quizzes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quiz_id UUID NOT NULL,
  question_number INTEGER NOT NULL CHECK (question_number > 0),
  question TEXT NOT NULL,
  option_a TEXT NOT NULL,
  option_b TEXT NOT NULL,
  option_c TEXT NOT NULL,
  option_d TEXT NOT NULL,
  topic TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'Medium' CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fk_quiz_questions_quiz
    FOREIGN KEY (quiz_id, user_id) REFERENCES public.quizzes(id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_quiz_questions_quiz_number UNIQUE (quiz_id, question_number),
  CONSTRAINT uq_quiz_questions_id_user_id UNIQUE (id, user_id)
);

DROP TRIGGER IF EXISTS on_quiz_questions_updated ON public.quiz_questions;
CREATE TRIGGER on_quiz_questions_updated
  BEFORE UPDATE ON public.quiz_questions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Answer keys are intentionally isolated from direct client SELECT.
-- Access is permitted ONLY via SECURITY DEFINER RPC functions after auth check.
CREATE TABLE IF NOT EXISTS public.quiz_question_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id UUID NOT NULL,
  correct_answer TEXT NOT NULL CHECK (correct_answer IN ('A', 'B', 'C', 'D')),
  explanation TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fk_quiz_keys_question
    FOREIGN KEY (question_id, user_id) REFERENCES public.quiz_questions(id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_quiz_keys_question UNIQUE (question_id)
);

DROP TRIGGER IF EXISTS on_quiz_question_keys_updated ON public.quiz_question_keys;
CREATE TRIGGER on_quiz_question_keys_updated
  BEFORE UPDATE ON public.quiz_question_keys
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Immutable attempt history: each submission inserts a new row; prior attempts are never overwritten.
CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quiz_id UUID NOT NULL,
  score NUMERIC NOT NULL CHECK (score >= 0),
  total_questions INTEGER NOT NULL CHECK (total_questions > 0),
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
  started_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  answers JSONB NOT NULL,
  question_results JSONB NOT NULL,
  weak_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Keep history append-only: a quiz with attempts cannot be deleted to cascade-delete them.
ALTER TABLE public.quiz_attempts
  DROP CONSTRAINT IF EXISTS fk_quiz_attempts_quiz;
ALTER TABLE public.quiz_attempts
  ADD CONSTRAINT fk_quiz_attempts_quiz
  FOREIGN KEY (quiz_id, user_id) REFERENCES public.quizzes(id, user_id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_quizzes_user_phase_week ON public.quizzes(user_id, phase_id, week_id);
CREATE INDEX IF NOT EXISTS idx_quiz_questions_user_quiz ON public.quiz_questions(user_id, quiz_id, question_number);
CREATE INDEX IF NOT EXISTS idx_quiz_keys_user_question ON public.quiz_question_keys(user_id, question_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_quiz_date ON public.quiz_attempts(user_id, quiz_id, submitted_at DESC);

-- RLS setup
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_question_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;

-- quizzes policies
DROP POLICY IF EXISTS "quizzes_select_own" ON public.quizzes;
CREATE POLICY "quizzes_select_own" ON public.quizzes FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "quizzes_insert_own" ON public.quizzes;
CREATE POLICY "quizzes_insert_own" ON public.quizzes FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "quizzes_update_own" ON public.quizzes;
CREATE POLICY "quizzes_update_own" ON public.quizzes FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "quizzes_delete_own" ON public.quizzes;
CREATE POLICY "quizzes_delete_own" ON public.quizzes FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- quiz_questions policies (contains NO correct_answer or explanation)
DROP POLICY IF EXISTS "quiz_questions_select_own" ON public.quiz_questions;
CREATE POLICY "quiz_questions_select_own" ON public.quiz_questions FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "quiz_questions_insert_own" ON public.quiz_questions;
CREATE POLICY "quiz_questions_insert_own" ON public.quiz_questions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "quiz_questions_update_own" ON public.quiz_questions;
CREATE POLICY "quiz_questions_update_own" ON public.quiz_questions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "quiz_questions_delete_own" ON public.quiz_questions;
CREATE POLICY "quiz_questions_delete_own" ON public.quiz_questions FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- quiz_question_keys: NO authenticated RLS policy and NO table grants (RPC-only access)
REVOKE ALL ON TABLE public.quiz_question_keys FROM PUBLIC, anon, authenticated;

-- quiz_attempts are readable by their owner; all client table writes are revoked below.
DROP POLICY IF EXISTS "quiz_attempts_select_own" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_select_own" ON public.quiz_attempts FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "quiz_attempts_insert_own" ON public.quiz_attempts;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quizzes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quiz_questions TO authenticated;
REVOKE ALL ON TABLE public.quiz_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.quiz_attempts TO authenticated;

-- ====================================================================
-- SECURE RPC FUNCTIONS
-- ====================================================================

-- 1. Import or replace quiz questions + answer keys atomically
CREATE OR REPLACE FUNCTION public.import_quiz_with_questions(
  p_quiz JSONB,
  p_questions JSONB,
  p_replace_quiz_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_quiz_id UUID;
  v_q JSONB;
  v_q_id UUID;
  v_phase_id UUID;
  v_week_id UUID;
  v_title TEXT;
  v_topic TEXT;
  v_source_format TEXT;
  v_target_count INTEGER;
  v_seen_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_questions IS NULL OR jsonb_typeof(p_questions) <> 'array' OR jsonb_array_length(p_questions) = 0 THEN
    RAISE EXCEPTION 'Questions array must not be empty.';
  END IF;

  v_title := NULLIF(BTRIM(COALESCE(p_quiz->>'title', '')), '');
  IF v_title IS NULL THEN
    RAISE EXCEPTION 'Quiz title is required.';
  END IF;

  v_topic := COALESCE(NULLIF(BTRIM(COALESCE(p_quiz->>'topic', '')), ''), 'OT Fundamentals');
  v_source_format := COALESCE(NULLIF(p_quiz->>'source_format', ''), 'json');
  v_target_count := COALESCE((p_quiz->>'question_count_target')::INTEGER, jsonb_array_length(p_questions));
  v_phase_id := NULLIF(p_quiz->>'phase_id', '')::UUID;
  v_week_id := NULLIF(p_quiz->>'week_id', '')::UUID;

  IF p_replace_quiz_id IS NOT NULL THEN
    SELECT id INTO v_quiz_id
    FROM public.quizzes
    WHERE id = p_replace_quiz_id AND user_id = v_uid
    FOR UPDATE;

    IF v_quiz_id IS NULL THEN
      RAISE EXCEPTION 'Target quiz not found or unauthorized.';
    END IF;

    UPDATE public.quizzes
    SET
      phase_id = v_phase_id,
      week_id = v_week_id,
      title = v_title,
      description = NULLIF(p_quiz->>'description', ''),
      topic = v_topic,
      question_count_target = v_target_count,
      source_format = v_source_format,
      has_source_questions = true
    WHERE id = v_quiz_id AND user_id = v_uid;

    DELETE FROM public.quiz_questions
    WHERE quiz_id = v_quiz_id AND user_id = v_uid;
  ELSE
    INSERT INTO public.quizzes (
      user_id, phase_id, week_id, title, description, topic,
      question_count_target, source_format, has_source_questions
    )
    VALUES (
      v_uid, v_phase_id, v_week_id, v_title, NULLIF(p_quiz->>'description', ''),
      v_topic, v_target_count, v_source_format, true
    )
    RETURNING id INTO v_quiz_id;
  END IF;

  FOR v_q IN SELECT * FROM jsonb_array_elements(p_questions)
  LOOP
    v_seen_count := v_seen_count + 1;
    INSERT INTO public.quiz_questions (
      user_id, quiz_id, question_number, question,
      option_a, option_b, option_c, option_d, topic, difficulty
    )
    VALUES (
      v_uid,
      v_quiz_id,
      (v_q->>'question_number')::INTEGER,
      BTRIM(v_q->>'question'),
      BTRIM(v_q->>'option_a'),
      BTRIM(v_q->>'option_b'),
      BTRIM(v_q->>'option_c'),
      BTRIM(v_q->>'option_d'),
      COALESCE(NULLIF(BTRIM(COALESCE(v_q->>'topic', '')), ''), v_topic),
      COALESCE(NULLIF(BTRIM(COALESCE(v_q->>'difficulty', '')), ''), 'Medium')
    )
    RETURNING id INTO v_q_id;

    INSERT INTO public.quiz_question_keys (
      user_id, question_id, correct_answer, explanation
    )
    VALUES (
      v_uid,
      v_q_id,
      UPPER(BTRIM(v_q->>'correct_answer')),
      BTRIM(v_q->>'explanation')
    );
  END LOOP;

  IF v_seen_count = 0 THEN
    RAISE EXCEPTION 'No questions imported.';
  END IF;

  RETURN v_quiz_id;
END;
$$;

REVOKE ALL ON FUNCTION public.import_quiz_with_questions(JSONB, JSONB, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_quiz_with_questions(JSONB, JSONB, UUID) TO authenticated;

-- 2. Grade a quiz submission server-side inside PostgreSQL and persist an immutable attempt
CREATE OR REPLACE FUNCTION public.submit_quiz_attempt(
  p_quiz_id UUID,
  p_answers JSONB,
  p_started_at TIMESTAMPTZ
)
RETURNS public.quiz_attempts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_quiz_owner UUID;
  v_total INTEGER := 0;
  v_correct INTEGER := 0;
  v_results JSONB := '[]'::jsonb;
  v_weak_topics JSONB := '[]'::jsonb;
  v_rec RECORD;
  v_selected TEXT;
  v_is_correct BOOLEAN;
  v_attempt public.quiz_attempts;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT user_id INTO v_quiz_owner
  FROM public.quizzes
  WHERE id = p_quiz_id AND user_id = v_uid;

  IF v_quiz_owner IS NULL THEN
    RAISE EXCEPTION 'Quiz not found or unauthorized.';
  END IF;

  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'Answers payload must be a JSON object.';
  END IF;

  FOR v_rec IN
    SELECT
      q.id AS question_id,
      q.question_number,
      q.question,
      q.option_a,
      q.option_b,
      q.option_c,
      q.option_d,
      q.topic,
      q.difficulty,
      k.correct_answer,
      k.explanation
    FROM public.quiz_questions q
    JOIN public.quiz_question_keys k
      ON k.question_id = q.id AND k.user_id = q.user_id
    WHERE q.quiz_id = p_quiz_id AND q.user_id = v_uid
    ORDER BY q.question_number ASC
  LOOP
    v_total := v_total + 1;
    v_selected := UPPER(BTRIM(COALESCE(p_answers->>v_rec.question_id::text, p_answers->>v_rec.question_number::text, '')));
    v_is_correct := (v_selected = v_rec.correct_answer);
    IF v_is_correct THEN
      v_correct := v_correct + 1;
    END IF;

    v_results := v_results || jsonb_build_array(
      jsonb_build_object(
        'question_id', v_rec.question_id,
        'question_number', v_rec.question_number,
        'question', v_rec.question,
        'topic', v_rec.topic,
        'difficulty', v_rec.difficulty,
        'selected_answer', NULLIF(v_selected, ''),
        'correct_answer', v_rec.correct_answer,
        'is_correct', v_is_correct,
        'explanation', v_rec.explanation
      )
    );
  END LOOP;

  IF v_total = 0 THEN
    RAISE EXCEPTION 'This quiz has no imported questions to grade.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'topic', topic_stat.topic,
        'incorrect_count', topic_stat.incorrect_count,
        'total_count', topic_stat.total_count
      )
    ),
    '[]'::jsonb
  ) INTO v_weak_topics
  FROM (
    SELECT
      elem->>'topic' AS topic,
      COUNT(*) FILTER (WHERE (elem->>'is_correct')::boolean = false) AS incorrect_count,
      COUNT(*) AS total_count
    FROM jsonb_array_elements(v_results) AS elem
    GROUP BY elem->>'topic'
    HAVING COUNT(*) FILTER (WHERE (elem->>'is_correct')::boolean = false) > 0
    ORDER BY incorrect_count DESC, topic ASC
  ) AS topic_stat;

  INSERT INTO public.quiz_attempts (
    user_id, quiz_id, score, total_questions, correct_count,
    started_at, submitted_at, answers, question_results, weak_topics
  )
  VALUES (
    v_uid,
    p_quiz_id,
    ROUND((v_correct::numeric / v_total::numeric) * 100, 2),
    v_total,
    v_correct,
    COALESCE(p_started_at, timezone('utc'::text, now())),
    timezone('utc'::text, now()),
    p_answers,
    v_results,
    v_weak_topics
  )
  RETURNING * INTO v_attempt;

  RETURN v_attempt;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_quiz_attempt(UUID, JSONB, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_quiz_attempt(UUID, JSONB, TIMESTAMPTZ) TO authenticated;

-- 3. Controlled Backup export/restore RPCs for quiz_question_keys (never used during quiz taking)
CREATE OR REPLACE FUNCTION public.export_owned_quiz_keys()
RETURNS SETOF public.quiz_question_keys
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  RETURN QUERY
  SELECT * FROM public.quiz_question_keys
  WHERE user_id = v_uid
  ORDER BY id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.export_owned_quiz_keys() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_owned_quiz_keys() TO authenticated;

CREATE OR REPLACE FUNCTION public.restore_owned_quiz_keys(p_rows JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row JSONB;
  v_inserted INTEGER := 0;
  v_id UUID;
  v_question_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'Invalid quiz_question_keys backup payload.';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_id := (v_row->>'id')::UUID;
    v_question_id := (v_row->>'question_id')::UUID;

    IF (v_row->>'user_id')::UUID <> v_uid THEN
      RAISE EXCEPTION 'Cross-user quiz key restore denied.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.quiz_question_keys WHERE id = v_id AND user_id = v_uid) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.quiz_question_keys (
      id, user_id, question_id, correct_answer, explanation, created_at, updated_at
    )
    VALUES (
      v_id,
      v_uid,
      v_question_id,
      v_row->>'correct_answer',
      v_row->>'explanation',
      COALESCE((v_row->>'created_at')::timestamptz, timezone('utc'::text, now())),
      COALESCE((v_row->>'updated_at')::timestamptz, timezone('utc'::text, now()))
    );
    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_owned_quiz_keys(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_owned_quiz_keys(JSONB) TO authenticated;

-- ====================================================================
-- WARNING: The following rollback statements are destructive. Never run any DROP TABLE
-- after real user data has been stored; doing so permanently deletes those records.
-- ROLLBACK REFERENCE (Manual execution only if reverting Stage 4 & 5):
-- DROP FUNCTION IF EXISTS public.restore_owned_quiz_keys(JSONB);
-- DROP FUNCTION IF EXISTS public.export_owned_quiz_keys();
-- DROP FUNCTION IF EXISTS public.submit_quiz_attempt(UUID, JSONB, TIMESTAMPTZ);
-- DROP FUNCTION IF EXISTS public.import_quiz_with_questions(JSONB, JSONB, UUID);
-- DROP TABLE IF EXISTS public.quiz_attempts;
-- DROP TABLE IF EXISTS public.quiz_question_keys;
-- DROP TABLE IF EXISTS public.quiz_questions;
-- DROP TABLE IF EXISTS public.quizzes;
-- ====================================================================
