// Định nghĩa các kiểu dữ liệu cốt lõi khớp với docs/DATA_MODEL.md

export type LearningStatus = 'planned' | 'in_progress' | 'completed' | 'verified';

export type EvidenceLevel = 0 | 1 | 2 | 3 | 4;

export interface Profile {
  id: string; // references auth.users
  display_name: string | null;
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface Roadmap {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  start_date: string | null;
  target_end_date: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Phase {
  id: string;
  user_id: string;
  roadmap_id: string;
  title: string;
  phase_order: number;
  description: string | null;
  start_month: number | null;
  end_month: number | null;
  status: LearningStatus;
  created_at: string;
  updated_at: string;
}

export interface Week {
  id: string;
  user_id: string;
  phase_id: string;
  week_number: number;
  title: string;
  objectives: string | null;
  deliverables: string | null;
  start_date: string | null;
  end_date: string | null;
  status: LearningStatus;
  created_at: string;
  updated_at: string;
}

export interface LearningItem {
  id: string;
  user_id: string;
  week_id: string;
  title: string;
  content_markdown: string | null;
  estimated_minutes: number;
  status: LearningStatus;
  created_at: string;
  updated_at: string;
}

export interface StudySession {
  id: string;
  user_id: string;
  learning_item_id: string | null;
  phase_id: string | null;
  week_id: string | null;
  title: string;
  studied_at: string;
  duration_minutes: number;
  what_learned: string | null;
  blockers: string | null;
  next_action: string | null;
  evidence_level: EvidenceLevel;
  created_at: string;
  updated_at: string;
}

export interface Lab {
  id: string;
  user_id: string;
  phase_id: string | null;
  week_id: string | null;
  title: string;
  objective: string | null;
  lab_date: string;
  environment: string | null;
  tools: string | null;
  prerequisites: string | null;
  steps: string | null;
  expected_result: string | null;
  actual_result: string | null;
  troubleshooting: string | null;
  lessons_learned: string | null;
  status: LearningStatus;
  evidence_level: EvidenceLevel;
  created_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  user_id: string;
  phase_id: string | null;
  week_id: string | null;
  title: string;
  reviewed_at: string;
  score: number | null;
  max_score: number | null;
  weak_areas: string | null;
  reflection: string | null;
  next_review_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Skill {
  id: string;
  user_id: string;
  name: string;
  category: string;
  description: string | null;
  current_level: EvidenceLevel;
  target_level: EvidenceLevel;
  assessment_note: string | null;
  last_assessed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Evidence {
  id: string;
  user_id: string;
  study_session_id: string | null;
  lab_id: string | null;
  review_id: string | null;
  skill_id: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
  description: string | null;
  created_at: string;
}
