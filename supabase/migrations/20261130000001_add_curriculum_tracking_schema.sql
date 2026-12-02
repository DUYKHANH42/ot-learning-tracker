-- Phase 10.6: additive curriculum, requirement, milestone, and skill assessment schema.
-- Repository artifact only: review before applying to any database.

-- Evidence already has a globally unique primary key. This additional candidate
-- key permits owner-scoped composite foreign keys from new junction tables.
ALTER TABLE public.evidence
  ADD CONSTRAINT uq_evidence_id_user_id UNIQUE (id, user_id);

-- Monthly curriculum is attached to an existing phase. Month sequencing across
-- phases and phase start_month/end_month consistency remain application rules.
CREATE TABLE public.curriculum_months (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phase_id UUID NOT NULL,
  month_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  objectives TEXT,
  core_knowledge TEXT,
  expected_outcomes TEXT,
  monthly_deliverables TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT chk_curriculum_months_month_number CHECK (month_number BETWEEN 1 AND 24),
  CONSTRAINT fk_curriculum_months_phase FOREIGN KEY (phase_id, user_id)
    REFERENCES public.phases(id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_curriculum_months_phase_month UNIQUE (phase_id, month_number),
  CONSTRAINT uq_curriculum_months_id_phase_user UNIQUE (id, phase_id, user_id)
);

CREATE TRIGGER on_curriculum_months_updated
  BEFORE UPDATE ON public.curriculum_months
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Existing week numbering and records are deliberately left unchanged.
ALTER TABLE public.weeks ADD COLUMN month_id UUID;
ALTER TABLE public.weeks
  ADD CONSTRAINT fk_weeks_month_phase_user
  FOREIGN KEY (month_id, phase_id, user_id)
  REFERENCES public.curriculum_months(id, phase_id, user_id)
  ON DELETE SET NULL (month_id);

-- Optional classification; existing records remain NULL until explicitly classified.
ALTER TABLE public.learning_items ADD COLUMN item_type TEXT;
ALTER TABLE public.learning_items
  ADD CONSTRAINT chk_learning_items_item_type
  CHECK (item_type IS NULL OR item_type IN ('theory', 'practical', 'documentation', 'assessment'));

CREATE TABLE public.learning_item_competencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  learning_item_id UUID NOT NULL,
  skill_id UUID NOT NULL,
  target_level INTEGER NOT NULL,
  mapping_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT chk_learning_item_competencies_target_level CHECK (target_level BETWEEN 1 AND 4),
  CONSTRAINT fk_learning_item_competencies_item FOREIGN KEY (learning_item_id, user_id)
    REFERENCES public.learning_items(id, user_id) ON DELETE CASCADE,
  CONSTRAINT fk_learning_item_competencies_skill FOREIGN KEY (skill_id, user_id)
    REFERENCES public.skills(id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_learning_item_competencies_item_skill UNIQUE (learning_item_id, skill_id)
);

CREATE TRIGGER on_learning_item_competencies_updated
  BEFORE UPDATE ON public.learning_item_competencies
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- labs remains the existing lab-record/activity table (including its existing
-- planned/in-progress states), not a curriculum template table.
CREATE TABLE public.learning_item_labs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  learning_item_id UUID NOT NULL,
  lab_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fk_learning_item_labs_item FOREIGN KEY (learning_item_id, user_id)
    REFERENCES public.learning_items(id, user_id) ON DELETE CASCADE,
  CONSTRAINT fk_learning_item_labs_lab FOREIGN KEY (lab_id, user_id)
    REFERENCES public.labs(id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_learning_item_labs_item_lab UNIQUE (learning_item_id, lab_id)
);

CREATE TABLE public.evidence_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  learning_item_id UUID,
  lab_id UUID,
  title TEXT NOT NULL,
  description TEXT,
  acceptance_criteria TEXT,
  minimum_count INTEGER NOT NULL DEFAULT 1,
  is_mandatory BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT chk_evidence_requirements_parent CHECK (learning_item_id IS NOT NULL OR lab_id IS NOT NULL),
  CONSTRAINT fk_evidence_requirements_item FOREIGN KEY (learning_item_id, user_id)
    REFERENCES public.learning_items(id, user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_evidence_requirements_lab FOREIGN KEY (lab_id, user_id)
    REFERENCES public.labs(id, user_id) ON DELETE RESTRICT,
  CONSTRAINT uq_evidence_requirements_id_user UNIQUE (id, user_id)
);

CREATE TRIGGER on_evidence_requirements_updated
  BEFORE UPDATE ON public.evidence_requirements
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- These rows link requirements to real Evidence metadata rows; they do not
-- create Evidence records or claim that acceptance criteria have been met.
CREATE TABLE public.evidence_requirement_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requirement_id UUID NOT NULL,
  evidence_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fk_evidence_requirement_evidence_requirement FOREIGN KEY (requirement_id, user_id)
    REFERENCES public.evidence_requirements(id, user_id) ON DELETE CASCADE,
  CONSTRAINT fk_evidence_requirement_evidence_evidence FOREIGN KEY (evidence_id, user_id)
    REFERENCES public.evidence(id, user_id) ON DELETE CASCADE
);

CREATE TABLE public.milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phase_id UUID NOT NULL,
  month_id UUID,
  title TEXT NOT NULL,
  description TEXT,
  completion_criteria TEXT,
  target_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fk_milestones_phase FOREIGN KEY (phase_id, user_id)
    REFERENCES public.phases(id, user_id) ON DELETE CASCADE,
  CONSTRAINT fk_milestones_month_phase_user FOREIGN KEY (month_id, phase_id, user_id)
    REFERENCES public.curriculum_months(id, phase_id, user_id)
    ON DELETE SET NULL (month_id),
  CONSTRAINT uq_milestones_id_user UNIQUE (id, user_id)
);

CREATE TABLE public.milestone_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  milestone_id UUID NOT NULL,
  requirement_type TEXT NOT NULL,
  learning_item_id UUID,
  lab_id UUID,
  evidence_requirement_id UUID,
  skill_id UUID,
  minimum_level INTEGER,
  description TEXT,
  CONSTRAINT chk_milestone_requirements_type CHECK (
    requirement_type IN ('learning_item', 'lab', 'evidence_requirement', 'skill')
  ),
  CONSTRAINT chk_milestone_requirements_exactly_one_target CHECK (
    num_nonnulls(learning_item_id, lab_id, evidence_requirement_id, skill_id) = 1
  ),
  CONSTRAINT chk_milestone_requirements_target_matches_type CHECK (
    (requirement_type = 'learning_item' AND learning_item_id IS NOT NULL
      AND lab_id IS NULL AND evidence_requirement_id IS NULL AND skill_id IS NULL)
    OR (requirement_type = 'lab' AND learning_item_id IS NULL
      AND lab_id IS NOT NULL AND evidence_requirement_id IS NULL AND skill_id IS NULL)
    OR (requirement_type = 'evidence_requirement' AND learning_item_id IS NULL
      AND lab_id IS NULL AND evidence_requirement_id IS NOT NULL AND skill_id IS NULL)
    OR (requirement_type = 'skill' AND learning_item_id IS NULL
      AND lab_id IS NULL AND evidence_requirement_id IS NULL AND skill_id IS NOT NULL)
  ),
  -- Explicit IS NOT NULL prevents CHECK's UNKNOWN result from accepting NULL
  -- for a skill target; non-skill targets must have no minimum level.
  CONSTRAINT chk_milestone_requirements_minimum_level CHECK (
    (requirement_type = 'skill' AND minimum_level IS NOT NULL AND minimum_level BETWEEN 1 AND 4)
    OR (requirement_type <> 'skill' AND minimum_level IS NULL)
  ),
  CONSTRAINT fk_milestone_requirements_milestone FOREIGN KEY (milestone_id, user_id)
    REFERENCES public.milestones(id, user_id) ON DELETE CASCADE,
  CONSTRAINT fk_milestone_requirements_item FOREIGN KEY (learning_item_id, user_id)
    REFERENCES public.learning_items(id, user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_milestone_requirements_lab FOREIGN KEY (lab_id, user_id)
    REFERENCES public.labs(id, user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_milestone_requirements_evidence_requirement FOREIGN KEY (evidence_requirement_id, user_id)
    REFERENCES public.evidence_requirements(id, user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_milestone_requirements_skill FOREIGN KEY (skill_id, user_id)
    REFERENCES public.skills(id, user_id) ON DELETE RESTRICT
);

CREATE TABLE public.skill_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  skill_id UUID NOT NULL,
  assessed_level INTEGER NOT NULL,
  assessment_note TEXT,
  assessment_method TEXT,
  assessed_at TIMESTAMPTZ NOT NULL,
  assessed_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT chk_skill_assessments_level CHECK (assessed_level BETWEEN 1 AND 4),
  CONSTRAINT fk_skill_assessments_skill FOREIGN KEY (skill_id, user_id)
    REFERENCES public.skills(id, user_id) ON DELETE RESTRICT,
  CONSTRAINT uq_skill_assessments_id_user UNIQUE (id, user_id)
);

CREATE TABLE public.skill_assessment_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  skill_assessment_id UUID NOT NULL,
  evidence_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fk_skill_assessment_evidence_assessment FOREIGN KEY (skill_assessment_id, user_id)
    REFERENCES public.skill_assessments(id, user_id) ON DELETE CASCADE,
  CONSTRAINT fk_skill_assessment_evidence_evidence FOREIGN KEY (evidence_id, user_id)
    REFERENCES public.evidence(id, user_id) ON DELETE CASCADE
);

-- Query and FK-supporting indexes. Existing indexes are retained unchanged.
CREATE INDEX idx_weeks_month_phase_user ON public.weeks(month_id, phase_id, user_id);
CREATE INDEX idx_curriculum_months_user_phase_number ON public.curriculum_months(user_id, phase_id, month_number);
CREATE INDEX idx_learning_item_competencies_user_item ON public.learning_item_competencies(user_id, learning_item_id);
CREATE INDEX idx_learning_item_competencies_user_skill ON public.learning_item_competencies(user_id, skill_id);
CREATE INDEX idx_learning_item_labs_user_item ON public.learning_item_labs(user_id, learning_item_id);
CREATE INDEX idx_learning_item_labs_user_lab ON public.learning_item_labs(user_id, lab_id);
CREATE INDEX idx_evidence_requirements_user_item ON public.evidence_requirements(user_id, learning_item_id);
CREATE INDEX idx_evidence_requirements_user_lab ON public.evidence_requirements(user_id, lab_id);
CREATE INDEX idx_evidence_requirement_evidence_user_requirement
  ON public.evidence_requirement_evidence(user_id, requirement_id);
CREATE INDEX idx_evidence_requirement_evidence_user_evidence ON public.evidence_requirement_evidence(user_id, evidence_id);
CREATE INDEX idx_milestones_user_phase ON public.milestones(user_id, phase_id);
CREATE INDEX idx_milestones_user_month ON public.milestones(user_id, month_id);
CREATE INDEX idx_milestone_requirements_user_milestone ON public.milestone_requirements(user_id, milestone_id);
CREATE UNIQUE INDEX uq_milestone_requirements_item_target
  ON public.milestone_requirements(user_id, learning_item_id, milestone_id) WHERE learning_item_id IS NOT NULL;
CREATE UNIQUE INDEX uq_milestone_requirements_lab_target
  ON public.milestone_requirements(user_id, lab_id, milestone_id) WHERE lab_id IS NOT NULL;
CREATE UNIQUE INDEX uq_milestone_requirements_evidence_target
  ON public.milestone_requirements(user_id, evidence_requirement_id, milestone_id)
  WHERE evidence_requirement_id IS NOT NULL;
CREATE UNIQUE INDEX uq_milestone_requirements_skill_target
  ON public.milestone_requirements(user_id, skill_id, milestone_id) WHERE skill_id IS NOT NULL;
CREATE INDEX idx_skill_assessments_user_skill_date
  ON public.skill_assessments(user_id, skill_id, assessed_at DESC);
CREATE INDEX idx_skill_assessment_evidence_user_assessment
  ON public.skill_assessment_evidence(user_id, skill_assessment_id);
CREATE INDEX idx_skill_assessment_evidence_user_evidence
  ON public.skill_assessment_evidence(user_id, evidence_id);

-- Owner-scoped RLS. Table grants are intentionally unchanged by this migration.
DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'curriculum_months', 'learning_item_competencies', 'learning_item_labs',
    'evidence_requirements', 'evidence_requirement_evidence', 'milestones',
    'milestone_requirements', 'skill_assessments', 'skill_assessment_evidence'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (auth.uid() = user_id)',
      table_name || '_select_own', table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id)',
      table_name || '_insert_own', table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)',
      table_name || '_update_own', table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (auth.uid() = user_id)',
      table_name || '_delete_own', table_name
    );
  END LOOP;
END;
$$;
